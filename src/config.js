/* Configuración por variables de entorno (ver .env.example) */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

function fallar(msg) {
  console.error(`\n  ✖ Configuración inválida: ${msg}\n    Revisa el archivo .env (puedes copiar .env.example).\n`);
  process.exit(1);
}

const env = process.env;

if (!env.DATABASE_URL) fallar('falta DATABASE_URL (conexión a PostgreSQL).');
if (!/^[0-9a-fA-F]{64}$/.test(env.ENCRYPTION_KEY || '')) {
  fallar('ENCRYPTION_KEY debe tener 64 caracteres hexadecimales (32 bytes).\n    Genérala con:  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
}

const frontDist = env.FRONT_DIST ? path.resolve(env.FRONT_DIST) : '';
if (frontDist && !fs.existsSync(path.join(frontDist, 'index.html'))) fallar(`FRONT_DIST (${frontDist}) no contiene index.html. Compila el frontend con "npm run build".`);

export const CONFIG = {
  port: Number(env.PORT) || 3000,
  host: env.HOST || (env.PORT ? '0.0.0.0' : '127.0.0.1'),
  databaseUrl: env.DATABASE_URL,
  databaseSsl: env.DATABASE_SSL === '1',
  encryptionKey: Buffer.from(env.ENCRYPTION_KEY, 'hex'),
  trustProxy: env.TRUST_PROXY === '1',
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim().replace(/\/$/, '')).filter(Boolean),
  frontDist,
  adminUsuarioInicial: (env.ADMIN_USUARIO_INICIAL || 'ithamar').trim().toLowerCase(),
  adminClaveInicial: env.ADMIN_CLAVE_INICIAL || '',
  sessionHours: 12,
};
