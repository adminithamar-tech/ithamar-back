/*
 * ITHAMAR — API del sitio y del panel de administración
 *   Iniciar:  npm start   (desarrollo: npm run dev)
 *   API:      http://localhost:3000/api
 * Requiere PostgreSQL y las variables de .env (ver .env.example).
 */
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { CONFIG } from './config.js';
import { migrar, pool } from './db.js';
import { sembrar, actualizarCatalogo, CATALOGO_VERSION } from './negocio.js';
import { cicloAgente } from './agente.js';
import publicas from './rutas/publicas.js';
import admin, { limpiarSesiones } from './rutas/admin.js';
import { HttpError } from './validacion.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', CONFIG.trustProxy ? 1 : false);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"],
      connectSrc: ["'self'"], fontSrc: ["'self'", 'data:'], frameAncestors: ["'none'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"],
    },
  },
  strictTransportSecurity: CONFIG.trustProxy ? { maxAge: 31536000 } : false,
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'same-origin' },
  frameguard: { action: 'deny' },
}));
app.use((req, res, next) => { res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); next(); });

// CORS: solo si el frontend vive en otro dominio (ALLOWED_ORIGINS), con credenciales para el panel
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && CONFIG.allowedOrigins.includes(origin)) {
    res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});

app.use('/api', publicas);
app.use('/api/admin', admin);
app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));

// Frontend compilado (opcional): un solo servicio para sitio + API
if (CONFIG.frontDist) {
  app.use('/assets', express.static(path.join(CONFIG.frontDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(CONFIG.frontDist, { index: false, maxAge: '1d' }));
  app.get('*', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(CONFIG.frontDist, 'index.html')));
}
app.use((req, res) => res.status(404).json({ error: 'No encontrado' }));

// Errores: siempre JSON en español
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Archivo o datos demasiado grandes' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.status === 404) return res.status(404).json({ error: 'No encontrado' });
  console.error(err);
  res.status(500).json({ error: 'Error interno' });
});

await migrar();
const inicial = await sembrar();
const catalogo = await actualizarCatalogo();
if (catalogo.length) console.log(`  Catálogo actualizado a v${CATALOGO_VERSION}: ${catalogo.join(', ')}`);
app.listen(CONFIG.port, CONFIG.host, () => {
  console.log(`\n  🌷 ITHAMAR API funcionando en http://localhost:${CONFIG.port}/api${CONFIG.frontDist ? `\n  Sitio:  http://localhost:${CONFIG.port}\n  Panel:  http://localhost:${CONFIG.port}/admin` : ''}\n`);
  if (inicial) {
    console.log(`  Base de datos creada. Acceso inicial al panel →  usuario: ${inicial.usuario}   clave: ${inicial.generada ? inicial.clave : '(la de ADMIN_CLAVE_INICIAL)'}`);
    console.log('  (se pedirá cambiarla al entrar; esta clave no se volverá a mostrar)\n');
  }
});

const cada = (ms, fn, nombre) => setInterval(() => fn().catch(e => console.error(nombre + ':', e.message)), ms);
cada(15 * 60e3, cicloAgente, 'Agente');
cada(60 * 60e3, limpiarSesiones, 'Sesiones');
setTimeout(() => cicloAgente().catch(e => console.error('Agente:', e.message)), 20e3);

const cerrar = () => pool.end().finally(() => process.exit(0));
process.on('SIGTERM', cerrar); process.on('SIGINT', cerrar);
