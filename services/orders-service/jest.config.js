/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.[jt]sx?$': 'babel-jest',
  },
  // Mapeia o caminho do módulo compartilhado para que o Jest possa encontrá-lo
  moduleNameMapper: {
    '^../common/events.js$': '<rootDir>/../../common/events.js',
  },
  // Um array vazio instrui o Jest a não ignorar nenhum arquivo para transformação,
  // garantindo que o Babel processe tanto o código local quanto o do diretório 'common'.
  // Por padrão, o Jest ignora a transformação de tudo em node_modules.
  // Esta regra instrui o Jest a NÃO ignorar o diretório 'common' para transformação.
  transformIgnorePatterns: ['/node_modules/'],
};

export default config;
