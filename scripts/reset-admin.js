import { resetAdmin } from '../server/auth.js';

const created = resetAdmin();
if (!created) {
  console.error('Não foi possível gerar novas credenciais.');
  process.exit(1);
}

const line = '='.repeat(56);
console.log(`\n${line}`);
console.log('  NOVAS CREDENCIAIS DE ADMINISTRADOR');
console.log(line);
console.log(`  usuário : ${created.username}`);
console.log(`  senha   : ${created.password}`);
console.log(line);
console.log('  Guarde isso. A senha não será exibida novamente.');
console.log(`${line}\n`);
process.exit(0);
