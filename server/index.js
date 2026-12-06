import { ensureStorage } from './storage.js';
import { ensureAdmin } from './auth.js';
import { createApp } from './app.js';
import { PORT, HOST, NODE_ENV } from './config.js';

ensureStorage();

const created = ensureAdmin();
if (created) {
  const line = '='.repeat(56);
  console.log(`\n${line}`);
  console.log('  PRIMEIRO ACESSO — credenciais de administrador');
  console.log(line);
  console.log(`  usuário : ${created.username}`);
  console.log(`  senha   : ${created.password}`);
  console.log(line);
  console.log('  Guarde isso. A senha não será exibida novamente.');
  console.log('  Perdeu? rode: npm run admin:reset');
  console.log(`${line}\n`);
}

const app = createApp();
const server = app.listen(PORT, HOST, () => {
  console.log(`dsc06 rodando em http://localhost:${PORT}`);
  console.log(`visualização pública · upload em http://localhost:${PORT}/admin`);
});

server.headersTimeout = 20 * 1000;
server.requestTimeout = 30 * 60 * 1000;
server.keepAliveTimeout = 5 * 1000;

if (NODE_ENV === 'production' && !process.env.TRUST_PROXY) {
  console.warn(
    '[aviso] TRUST_PROXY não definido. Atrás de nginx/proxy, use TRUST_PROXY=1 para o rate limit enxergar o IP real.'
  );
}

function shutdown(signal) {
  console.log(`\n${signal} recebido, encerrando...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
