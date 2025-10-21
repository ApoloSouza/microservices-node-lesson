export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Users Service API',
    version: '1.0.0',
    description: 'API de usuários: CRUD e publicação de eventos',
  },
  servers: [{ url: 'http://localhost:3001' }],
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
        summary: 'Listar usuários',
        responses: {
          200: { description: 'Lista de usuários', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/User' } } } } },
        },
      },
      post: {
        summary: 'Criar usuário',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateUserInput' },
            },
          },
        },
        responses: {
          201: { description: 'Criado', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          400: { description: 'Payload inválido' },
          409: { description: 'Email já existe' },
        },
      },
    },
    '/{id}': {
      get: {
        summary: 'Obter usuário por ID',
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          404: { description: 'Não encontrado' },
        },
      },
      put: {
        summary: 'Atualizar usuário',
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateUserInput' } } },
        },
        responses: {
          200: { description: 'Atualizado', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          400: { description: 'Payload inválido' },
          404: { description: 'Não encontrado' },
        },
      },
      delete: {
        summary: 'Remover usuário',
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        responses: {
          204: { description: 'Removido' },
          404: { description: 'Não encontrado' },
        },
      },
    },
  },
  components: {
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
        required: ['id', 'name', 'email'],
      },
      CreateUserInput: {
        type: 'object',
        properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' } },
        required: ['name', 'email'],
      },
      UpdateUserInput: {
        type: 'object',
        properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' } },
        anyOf: [
          { required: ['name'] },
          { required: ['email'] },
        ],
      },
    },
  },
};

