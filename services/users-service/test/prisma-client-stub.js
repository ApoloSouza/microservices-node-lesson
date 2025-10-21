export class PrismaClient {
  constructor() {
    // Retorna o mock injetado pelo teste
    return globalThis.__mockPrisma;
  }
}

