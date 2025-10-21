export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Orders Service API',
    version: '1.0.0',
    description: 'API para criação e cancelamento de pedidos',
  },
  servers: [{ url: 'http://localhost:3002' }],
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        responses: {
          200: {
            description: 'OK',
            content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' }, service: { type: 'string' } } } } },
          },
        },
      },
    },
    '/': {
      get: {
        summary: 'Listar pedidos',
        responses: {
          200: {
            description: 'Lista de pedidos',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Order' } } } },
          },
        },
      },
      post: {
        summary: 'Criar pedido',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateOrderInput' },
            },
          },
        },
        responses: {
          201: { description: 'Pedido criado', content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } },
          400: { description: 'Payload inválido' },
          503: { description: 'Users indisponível e sem cache' },
        },
      },
    },
    '/{id}/cancel': {
      post: {
        summary: 'Cancelar pedido',
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Cancelado', content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } },
          404: { description: 'Pedido não encontrado' },
        },
      },
    },
  },
  components: {
    schemas: {
      OrderItem: {
        type: 'object',
        properties: {
          sku: { type: 'string' },
          qty: { type: 'integer' },
        },
        required: ['sku', 'qty'],
      },
      CreateOrderInput: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
          items: { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
          total: { type: 'number' },
        },
        required: ['userId', 'items', 'total'],
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          items: { type: 'string', description: 'Itens em string JSON' },
          total: { type: 'number' },
          status: { type: 'string', enum: ['created', 'cancelled'] },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
    },
  },
};

