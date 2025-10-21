// src/index.js
import express from 'express';
import morgan from 'morgan';
import { createChannel } from './amqp.js';
import { ROUTING_KEYS } from './events.js';
import { PrismaClient } from '@prisma/client';
import { retryWithBackoff } from './retry.js';
import { createCircuitBreaker } from './circuit.js';
import { openApiSpec } from './openapi.js';

const app = express();
app.use(express.json());
app.use(morgan('dev'));

const prisma = new PrismaClient();

const PORT = process.env.NODE_ENV === 'test' ? 0 : (process.env.PORT || 3002);
const USERS_BASE_URL = process.env.USERS_BASE_URL || 'http://localhost:3001';
const HTTP_TIMEOUT_MS = Number(process.env.HTTP_TIMEOUT_MS || 2000);
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@ms_rabbitmq:5672';
const EXCHANGE = process.env.EXCHANGE || 'app.topic';
const QUEUE = process.env.QUEUE || 'orders.q';
const ROUTING_KEY_USER_CREATED = process.env.ROUTING_KEY_USER_CREATED || ROUTING_KEYS.USER_CREATED;

// Cache local de usuários (alimentado por eventos)
const userCache = new Map();
let amqp = null;

// Inicializa AMQP e consumo de eventos (não roda em testes)
{
  (async () => {
    try {
      amqp = await createChannel(RABBITMQ_URL, EXCHANGE);
      console.log('[orders] AMQP connected');

      if (process.env.NODE_ENV !== 'test') {
        await amqp.ch.assertQueue(QUEUE, { durable: true });
        await amqp.ch.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY_USER_CREATED);
        await amqp.ch.bindQueue(QUEUE, EXCHANGE, ROUTING_KEYS.USER_UPDATED);

        amqp.ch.consume(QUEUE, async (msg) => {
          if (!msg) return;
          try {
            const user = JSON.parse(msg.content.toString());
            userCache.set(user.id, user);
            console.log('[orders] consumed event -> cached user:', user.id);
            amqp.ch.ack(msg);
          } catch (err) {
            console.error('[orders] consume error:', err.message);
            amqp.ch.nack(msg, false, false);
          }
        });
      }
    } catch (err) {
      console.error('[orders] AMQP connection failed:', err.message);
    }
  })();
}

app.get('/health', (req, res) => res.json({ ok: true, service: 'orders' }));

// OpenAPI JSON
app.get('/openapi.json', (_req, res) => res.json(openApiSpec));

// Swagger UI se a dependência estiver instalada
(async () => {
  try {
    // lazy import para não falhar em ambientes sem a lib
    const swaggerUi = await import('swagger-ui-express');
    // @ts-ignore - compat ESM/CJS default
    const ui = swaggerUi.default || swaggerUi;
    app.use('/docs', ui.serve, ui.setup(openApiSpec));
  } catch {
    // Fallback sem dependência: HTML usando CDN do swagger-ui-dist
    app.get('/docs', (_req, res) => {
      res.type('html').send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Orders API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>body { margin:0; padding:0; } #swagger-ui { height: 100vh; }</style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = function () {
        window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' });
      };
    </script>
  </body>
  </html>`);
    });
  }
})();

app.get('/', async (req, res) => {
  const all = await prisma.order.findMany();
  res.json(all);
});

// Função auxiliar: fetch com timeout
async function fetchWithTimeout(url, ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

// Circuit breaker para o users-service
const usersBreaker = createCircuitBreaker(async (userId) => {
  const resp = await retryWithBackoff(async () => {
    const res = await fetchWithTimeout(`${USERS_BASE_URL}/${userId}`, HTTP_TIMEOUT_MS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  }, 3, 400);
  return resp;
}, 'users-service');

// Criar novo pedido
app.post('/', async (req, res) => {
  const { userId, items, total } = req.body || {};
  let normalizedItems = Array.isArray(items)
    ? items
    : (typeof items === 'string'
        ? (() => { try { return JSON.parse(items); } catch { return null; } })()
        : null);
  if (!userId || !Array.isArray(normalizedItems) || typeof total !== 'number') {
    return res.status(400).json({ error: 'userId, items[], total<number> são obrigatórios' });
  }

  // Valida usuário via Circuit Breaker + Retry + Cache
  try {
    const resp = await usersBreaker.fire(userId);
    if (!resp.ok) return res.status(400).json({ error: 'usuário inválido' });
  } catch (err) {
    console.warn('[orders] users-service falhou após retries/circuit, tentando cache...', err.message);
    if (!userCache.has(userId)) {
      return res.status(503).json({ error: 'users-service indisponível e usuário não encontrado no cache' });
    }
  }

  // Cria o pedido no banco
  const order = await prisma.order.create({
    data: { userId, items: JSON.stringify(normalizedItems), total, status: 'created' },
  });

  try {
    if (amqp?.ch) {
      amqp.ch.publish(EXCHANGE, ROUTING_KEYS.ORDER_CREATED, Buffer.from(JSON.stringify(order)));
      console.log('[orders] published event:', ROUTING_KEYS.ORDER_CREATED, order.id);
    }
  } catch (err) {
    console.error('[orders] publish error:', err.message);
  }

  res.status(201).json(order);
});

// Cancelar pedido
app.post('/:id/cancel', async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.order.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'not found' });
  if (existing.status === 'cancelled') return res.json(existing);

  const cancelled = await prisma.order.update({
    where: { id },
    data: { status: 'cancelled', updatedAt: new Date() },
  });

  try {
    if (amqp?.ch) {
      amqp.ch.publish(EXCHANGE, ROUTING_KEYS.ORDER_CANCELLED, Buffer.from(JSON.stringify(cancelled)), { persistent: true });
      console.log('[orders] published event:', ROUTING_KEYS.ORDER_CANCELLED, id);
    }
  } catch (err) {
    console.error('[orders] publish error:', err.message);
  }

  res.json(cancelled);
});

const server = app.listen(PORT, () => {
  console.log(`[orders] listening on http://localhost:${PORT}`);
  console.log(`[orders] users base url: ${USERS_BASE_URL}`);
});

// Exporta o app e o server para uso nos testes
export { app, server };
