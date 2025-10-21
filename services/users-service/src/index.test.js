// services/users-service/src/index.test.js
import { describe, it, expect, beforeAll } from '@jest/globals';

describe('Users Service (via Gateway)', () => {
  let request;

  beforeAll(async () => {
    const supertest = (await import('supertest')).default;
    // Usa o gateway como base; ele roteia para /users
    request = supertest('http://localhost:3000');
  });

  it('cria usuário (POST /users) e retorna 201', async () => {
    const email = `alice_${Date.now()}@example.com`;
    const payload = { name: 'Alice', email };
    const res = await request.post('/users/').send(payload);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Alice', email });
    expect(res.body.id).toBeDefined();
  });

  it('retorna 404 quando usuário não existe (GET /users/:id)', async () => {
    const res = await request.get('/users/u_404_not_exists');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'user not found' });
  });

  it('atualiza usuário (PUT /users/:id) e retorna 200', async () => {
    // cria primeiro
    const email = `bob_${Date.now()}@example.com`;
    const created = await request.post('/users/').send({ name: 'Bob', email });
    expect(created.status).toBe(201);
    const id = created.body.id;

    // atualiza
    const updated = await request.put(`/users/${id}`).send({ name: 'Bobby' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ id, name: 'Bobby', email });
  });

  it('deleta usuário (DELETE /users/:id) e retorna 204', async () => {
    // cria primeiro
    const email = `charlie_${Date.now()}@example.com`;
    const created = await request.post('/users/').send({ name: 'Charlie', email });
    expect(created.status).toBe(201);
    const id = created.body.id;

    // deleta
    const del = await request.delete(`/users/${id}`);
    expect(del.status).toBe(204);
  });
});
