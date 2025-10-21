// services/orders-service/src/index.test.js
import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';

const mockChannel = { publish: jest.fn() };
const mockPrisma = {
  order: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

// Mock the actual dependency used by the application: @prisma/client
// We mock the constructor of PrismaClient to return our mock object.
jest.unstable_mockModule('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => mockPrisma),
}));

jest.unstable_mockModule('./amqp.js', () => ({
  createChannel: jest.fn().mockResolvedValue({ ch: mockChannel }),
}));

describe('Orders Service', () => {
  let app, server, request;
  
  // Importa o app e dependências DEPOIS de definir os mocks
  beforeAll(async () => {
    // Mock da função global 'fetch' usada para chamar o users-service
    global.fetch = jest.fn();
    const supertest = (await import('supertest')).default;
    const appModule = await import('./index.js');
    app = appModule.app;
    server = appModule.server;
    request = supertest(app);
  });
  
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll((done) => {
    server.close(done);
  });

  it('deve criar um pedido com sucesso quando o usuário é válido', async () => {
    // 1. ARRANGE (Preparação)
    const userId = 'user-valido-123';
    const orderData = {
      userId,
      items: '[{"sku":"BOOK-XYZ","qty":1}]', // Prisma espera uma string JSON
      total: 99.9,
    };

    const mockUser = { id: userId, name: 'Usuário Teste' };
    const mockCreatedOrder = { id: 'order-abc-456', status: 'created', ...orderData };

    // Simula uma resposta de sucesso do users-service
    fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockUser),
    });

    // Simula a criação do pedido no banco de dados
    mockPrisma.order.create.mockResolvedValue(mockCreatedOrder);

    // 2. ACT (Ação)
    const response = await request
      .post('/')
      .send(orderData);

    // 3. ASSERT (Verificação)
    // Verifica a resposta da API
    expect(response.status).toBe(201);
    expect(response.body).toEqual(mockCreatedOrder);

    // Verifica se o users-service foi chamado corretamente
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(`http://localhost:3001/${userId}`, expect.any(Object));

    // Verifica se o pedido foi salvo no banco de dados com os dados corretos
    expect(mockPrisma.order.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.order.create).toHaveBeenCalledWith({ data: { ...orderData, status: 'created' } });

    // Verifica se o evento 'order.created' foi publicado
    expect(mockChannel.publish).toHaveBeenCalledTimes(1);
    expect(mockChannel.publish).toHaveBeenCalledWith(
      'app.topic',
      'order.created',
      Buffer.from(JSON.stringify(mockCreatedOrder))
    );
  });

  it('deve retornar 404 se o usuário não for encontrado', async () => {
    // 1. ARRANGE
    const userId = 'user-invalido-404';
    const orderData = {
      userId,
      items: '[{"sku":"BOOK-XYZ","qty":1}]',
      total: 99.9,
    };

    // Simula uma resposta de "não encontrado" do users-service
    fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ error: 'User not found' }),
    });

    // 2. ACT
    const response = await request
      .post('/')
      .send(orderData);

    // 3. ASSERT
    // O circuit breaker vai abrir e retornar 503
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: 'users-service indisponível e usuário não encontrado no cache' });

    // Garante que, em caso de falha, nada foi salvo ou publicado
    expect(mockPrisma.order.create).not.toHaveBeenCalled();
    expect(mockChannel.publish).not.toHaveBeenCalled();
  });

  it('deve cancelar um pedido com sucesso', async () => {
    // 1. ARRANGE
    const orderId = 'order-to-cancel-123';
    const existingOrder = { id: orderId, status: 'created', userId: 'user-1' };
    const cancelledOrder = { ...existingOrder, status: 'cancelled' };

    // Simula a busca e a atualização no banco de dados
    mockPrisma.order.findUnique.mockResolvedValue(existingOrder);
    mockPrisma.order.update.mockResolvedValue(cancelledOrder);

    // 2. ACT
    const response = await request.post(`/${orderId}/cancel`);

    // 3. ASSERT
    expect(response.status).toBe(200);
    expect(response.body).toEqual(cancelledOrder);

    // Verifica se a atualização foi chamada
    expect(mockPrisma.order.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { status: 'cancelled', updatedAt: expect.any(Date) },
    });

    // Verifica se o evento de cancelamento foi publicado
    expect(mockChannel.publish).toHaveBeenCalledTimes(1);
    expect(mockChannel.publish).toHaveBeenCalledWith(
      'app.topic',
      'order.cancelled',
      Buffer.from(JSON.stringify(cancelledOrder)),
      { persistent: true }
    );
  });

  it('deve retornar 404 se o pedido a ser cancelado não for encontrado', async () => {
    // 1. ARRANGE
    const orderId = 'non-existent-order-404';
    mockPrisma.order.findUnique.mockResolvedValue(null);

    // 2. ACT
    const response = await request.post(`/${orderId}/cancel`);

    // 3. ASSERT
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'not found' });

    // Garante que nenhuma atualização ou publicação ocorreu
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    expect(mockChannel.publish).not.toHaveBeenCalled();
  });
});
