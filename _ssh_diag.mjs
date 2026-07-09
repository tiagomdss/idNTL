import { Client } from 'ssh2';
import { readFileSync } from 'fs';

// Credenciais vindas de variáveis de ambiente (não ficam no código)
const HOST = process.env.SSH_HOST || 'mx1.antares.com.br';
const USER = process.env.SSH_USER || 'root';
const PASS = process.env.SSH_PASS;

if (!PASS) {
  console.error('ERRO: defina SSH_PASS=<senha> antes de rodar');
  process.exit(1);
}

const conn = new Client();

const run = (cmd) => new Promise((resolve) => {
  let out = '';
  let err = '';
  conn.exec(cmd, (err, stream) => {
    if (err) { resolve({ cmd, err: err.message, out: '', code: -1 }); return; }
    stream.on('data', (d) => { out += d.toString(); });
    stream.stderr.on('data', (d) => { err += d.toString(); });
    stream.on('close', (code) => {
      resolve({ cmd, out, err, code });
    });
  });
});

conn.on('ready', async () => {
  console.log('=== CONEXÃO SSH ESTABELECIDA ===\n');

  const cmds = [
    'hostname',
    'systemctl status postfix --no-pager 2>&1 | head -20',
    'mailq 2>&1 | head -40',
    'tail -80 /var/log/mail.log 2>&1 || tail -80 /var/log/maillog 2>&1 || journalctl -u postfix --no-pager -n 80',
    'postconf -n 2>&1',
    'echo "teste diagnostic" | mail -s "DIAG test" -a "From:financeiro@admedical.com.br" root 2>&1; echo "exit: $?"',
    'cat /etc/mailname 2>&1',
    'ls /etc/postfix/ 2>&1',
    'cat /var/log/mail.log 2>&1 | grep -iE "financeiro|admedical|error|reject" | tail -40 || true',
  ];

  for (const cmd of cmds) {
    const r = await run(cmd);
    console.log('\n════════════════════════════════════════');
    console.log('▶ CMD:', cmd);
    console.log('────────────────────────────────────────');
    if (r.out) console.log(r.out.trim());
    if (r.err) console.log('[STDERR]', r.err.trim());
    console.log('[EXIT]', r.code);
  }

  conn.end();
});

conn.on('error', (err) => {
  console.error('Falha na conexão SSH:', err.message);
  process.exit(1);
});

conn.on('close', () => {
  console.log('\n=== CONEXÃO ENCERRADA ===');
});

conn.connect({
  host: HOST,
  port: 22,
  username: USER,
  password: PASS,
  readyTimeout: 20000,
  algorithms: {
    serverHostKey: ['ssh-ed25519', 'ssh-rsa', 'ecdsa-sha2-nistp256'],
  },
});
