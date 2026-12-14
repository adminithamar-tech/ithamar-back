/*
 * ITHAMAR — servidor del sitio + panel de administración
 * Sin dependencias: solo necesita Node.js 18 o superior.
 *   Iniciar:  node server.js
 *   Sitio:    http://localhost:3000
 *   Panel:    http://localhost:3000/admin
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tls = require('tls');
const net = require('net');

/* Configuración por variables de entorno (ver .env.ejemplo) */
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
// Carpeta del frontend: ../frontend si existe (estructura de producción) o esta misma carpeta (desarrollo)
const ROOT = path.resolve(process.env.FRONT_DIR || (fs.existsSync(path.join(__dirname, '..', 'frontend', 'index.html')) ? path.join(__dirname, '..', 'frontend') : __dirname));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');           // fotos subidas desde el panel (persisten junto a los datos)
const TRUST_PROXY = process.env.TRUST_PROXY === '1';           // activar detrás de un proxy/hosting con HTTPS
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const CLAVE_INICIAL = 'ithamar2026';
const USUARIO_INICIAL = 'ithamar';
const SESSION_HOURS = 12;

/* ---------- Base de datos (archivo JSON) ---------- */
const CATALOGO = require(path.join(ROOT, 'catalogo.js'));
const CATS = CATALOGO.categorias.map(c => c.id);
const NEEDS = CATALOGO.necesidades.map(n => n.id);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(2, '0') + ':00');
function limpiarServicio(b, base = {}) {
  const s = { ...base };
  const txt = (k, n) => { if (k in b) s[k] = str(b[k], n); };
  if ('nombre' in b) s.nombre = str(b.nombre, 100) || s.nombre;
  if ('categoria' in b && CATS.includes(b.categoria)) s.categoria = b.categoria;
  txt('imagen', 200); txt('descripcion', 900); txt('duracion', 40); txt('incluye', 200); txt('zonas', 400); txt('idealPara', 500); txt('nota', 900); txt('destacado', 40);
  if ('precio' in b) s.precio = b.precio === '' || b.precio === null ? null : (parseInt(b.precio, 10) || null);
  if ('activo' in b) s.activo = !!b.activo;
  if ('desde' in b) s.desde = !!b.desde;
  if ('soloCasaMora' in b) s.soloCasaMora = !!b.soloCasaMora;
  if ('tipo' in b) s.tipo = b.tipo === 'producto' ? 'producto' : '';
  if ('orden' in b) s.orden = parseInt(b.orden, 10) || s.orden;
  if (Array.isArray(b.necesidades)) s.necesidades = b.necesidades.filter(n => NEEDS.includes(n));
  if (Array.isArray(b.opciones)) s.opciones = b.opciones.slice(0, 12).map(o => {
    const r = { nombre: str(o.nombre, 80), duracion: str(o.duracion, 40), precio: parseInt(o.precio, 10) || 0 };
    if (o.pack3) r.pack3 = parseInt(o.pack3, 10) || 0; if (o.pack6) r.pack6 = parseInt(o.pack6, 10) || 0;
    return r;
  }).filter(o => o.nombre && o.precio > 0);
  return s;
}
const seedServicios = () => CATALOGO.servicios.map((x, i) => ({ id: uid(), activo: true, orden: i + 1, necesidades: [], ...x }));

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(pw, { salt, hash }) {
  const h = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
}
function uid() { return crypto.randomBytes(6).toString('hex'); }

function seed() {
  return {
    admin: { usuario: USUARIO_INICIAL, ...hashPassword(CLAVE_INICIAL), debeCambiar: true },
    config: {
      whatsapp: '56949064818', whatsappTexto: '+56 9 4906 4818', instagram: 'ithamar.cl',
      correo: '', direccion: 'Capellán Abarzúa 176', comuna: 'Providencia', razonSocial: '', rut: '',
      descuento: 10, promoActiva: true,
      horarios: range(9, 20), horariosSabado: range(9, 13),
      diasAtencion: [1, 2, 3, 4, 5, 6], diasAnticipacion: 21,
      abonoPct: 10, recargoDomicilio: 5000,
      imagenes: { hero: 'img/fotos/lydda-portada.webp', box: 'img/fotos/aromaterapia.webp', domicilio: 'img/fotos/domicilio.webp', nosotros: 'img/fotos/9d569315.webp' },
    },
    catalogoV: 2, servicios: seedServicios(), reservas: [], suscriptores: [],
  };
}

let db;
function loadDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) { db = seed(); saveDb(); console.log('Base de datos creada en ' + DB_FILE); }
  else db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  if ((db.catalogoV || 1) < 2) { // migración al catálogo con precios reales
    db.serviciosAnteriores = db.servicios; db.servicios = seedServicios(); db.catalogoV = 2;
    const c = db.config; c.horarios = range(9, 20); c.horariosSabado = range(9, 13); c.diasAnticipacion = 21; c.abonoPct = 10; c.recargoDomicilio = 5000;
    if (!c.direccion) c.direccion = 'Capellán Abarzúa 176';
    c.imagenes = { hero: 'img/fotos/lydda-portada.webp', box: 'img/fotos/aromaterapia.webp', domicilio: 'img/fotos/domicilio.webp', nosotros: 'img/fotos/9d569315.webp' };
    saveDb(); console.log('Catálogo actualizado con precios y servicios nuevos (copia del anterior en data/db.json → serviciosAnteriores)');
  }
  db.leads = db.leads || []; db.envios = db.envios || [];
  db.agente = Object.assign({
    activo: true, horasAbandono: 2, maxRecordatorios: 2, horasEntreRecordatorios: 24, diasSeguimiento: 30, urlSitio: 'https://ithamar.cl',
    plantillaAbandono: 'Hola {nombre} 🌷 Soy Lydda de ITHAMAR. Vi que estabas reservando {servicio} y no alcanzaste a terminar. ¿Te ayudo a elegir tu horario? Puedes retomarlo aquí: {link}',
    plantillaSeguimiento: 'Hola {nombre} 🌷 Ya pasó un mes desde tu última sesión de {servicio} en ITHAMAR. Tu cuerpo agradece la constancia: ¿agendamos tu próximo momento de calma? {link}',
    asuntoAbandono: 'Tu reserva en ITHAMAR quedó pendiente', asuntoSeguimiento: 'Es momento de tu pausa en ITHAMAR',
    smtp: { host: '', port: 465, usuario: '', clave: '', remitente: '' },
  }, db.agente || {});
  db.stats = db.stats || {}; db.actividad = db.actividad || []; db.auditoria = db.auditoria || []; db.giftcards = db.giftcards || [];
}
/* ---------- Registro de actividad (anónimo) y auditoría del panel ---------- */
const TIPOS = ['visita', 'promo_abierta', 'promo_cerrada', 'agenda_inicio', 'servicio_elegido', 'whatsapp_click', 'empresas_click', 'puerta_box', 'puerta_domicilio', 'puerta_regalo', 'instagram_click', 'privacidad_abierta', 'reserva', 'suscripcion', 'giftcard', 'asistente_inicio', 'asistente_resultado', 'lead'];
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
function track(tipo, detalle = '') {
  const d = hoy(); db.stats[d] = db.stats[d] || {}; db.stats[d][tipo] = (db.stats[d][tipo] || 0) + 1;
  if (detalle) { const k = tipo + ':' + detalle; db.stats[d][k] = (db.stats[d][k] || 0) + 1; }
  db.actividad.unshift({ fecha: new Date().toISOString(), tipo, detalle }); if (db.actividad.length > 600) db.actividad.length = 600;
  const dias = Object.keys(db.stats).sort(); while (dias.length > 400) delete db.stats[dias.shift()];
}
function audit(accion, detalle = '') { db.auditoria.unshift({ fecha: new Date().toISOString(), accion, detalle }); if (db.auditoria.length > 600) db.auditoria.length = 600; }
let pendingSave = null;
function saveSoon() { if (!pendingSave) pendingSave = setTimeout(() => { pendingSave = null; saveDb(); }, 2000); }
const evLimit = new Map(); // ip -> {n, desde}

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/* ---------- Utilidades HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const SEC_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', ...(process.env.TRUST_PROXY === '1' ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };

function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { ...SEC_HEADERS, 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Archivo o datos demasiado grandes'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('JSON inválido'), { code: 400 })); } });
    req.on('error', reject);
  });
}
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = v => /^\d{2}:\d{2}$/.test(v);
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0])); }

function serveStatic(req, res, urlPath) {
  let rel;
  try { rel = path.posix.normalize(decodeURIComponent(urlPath)); } catch { return send(res, 400, 'Ruta inválida'); }
  if (rel.includes('\0') || rel.includes('\\')) return send(res, 400, 'Ruta inválida');
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin/index.html';
  // Solo se publican estas rutas (ya normalizadas); data/, server.js, etc. quedan privados
  if (!(rel === '/index.html' || rel === '/catalogo.js' || rel === '/config.js' || rel === '/robots.txt' || rel === '/sitemap.xml' || rel.startsWith('/img/') || rel.startsWith('/fonts/') || rel.startsWith('/admin/'))) return send(res, 404, 'No encontrado');
  let file = path.join(ROOT, rel), base = ROOT;
  if (rel.startsWith('/img/uploads/')) { base = UPLOAD_DIR; file = path.join(UPLOAD_DIR, rel.slice('/img/uploads/'.length)); if (!fs.existsSync(file)) { base = ROOT; file = path.join(ROOT, rel); } }
  if (!file.startsWith(base + path.sep)) return send(res, 403, 'Prohibido');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'No encontrado');
    send(res, 200, data, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': (rel.startsWith('/img/') || rel.startsWith('/fonts/')) ? 'public, max-age=86400' : 'no-cache' });
  });
}

/* ---------- Sesiones y seguridad de login ---------- */
const sessions = new Map(); // token -> expira
const fails = new Map();    // ip -> {n, hasta}
function newSession() { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, Date.now() + SESSION_HOURS * 3600e3); return t; }
function authed(req) { const t = cookies(req).sid; const exp = t && sessions.get(t); if (exp && exp > Date.now()) return t; if (t) sessions.delete(t); return null; }
let cookieSegura = false;
function sessionCookie(t, maxAge) { return `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${cookieSegura ? '; Secure' : ''}`; }

/* ---------- CSV ---------- */
function toCsv(rows, cols) {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return '﻿' + [cols.map(c => q(c[1])).join(';'), ...rows.map(r => cols.map(c => q(typeof c[0] === 'function' ? c[0](r) : r[c[0]])).join(';'))].join('\n');
}

/* ---------- Rutas ---------- */
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname, m = req.method;
  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;
  cookieSegura = TRUST_PROXY ? req.headers['x-forwarded-proto'] === 'https' : false;

  // CORS solo para la API pública, y solo si el frontend vive en otro dominio (ALLOWED_ORIGINS)
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin) && p.startsWith('/api/') && !p.startsWith('/api/admin/')) {
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (m === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }

  if (!p.startsWith('/api/')) return m === 'GET' ? serveStatic(req, res, p) : send(res, 405, 'Método no permitido');

  /* --- API pública --- */
  if (p === '/api/site' && m === 'GET') {
    const { config } = db;
    return send(res, 200, {
      config: { whatsapp: config.whatsapp, whatsappTexto: config.whatsappTexto, instagram: config.instagram, correo: config.correo, direccion: config.direccion, comuna: config.comuna, razonSocial: config.razonSocial, rut: config.rut, descuento: config.descuento, promoActiva: config.promoActiva, horarios: config.horarios, horariosSabado: config.horariosSabado || range(9, 13), abonoPct: config.abonoPct ?? 10, recargoDomicilio: config.recargoDomicilio ?? 5000, diasAtencion: config.diasAtencion, diasAnticipacion: config.diasAnticipacion, imagenes: config.imagenes || {}, testimonios: config.testimonios || [] },
      servicios: db.servicios.filter(s => s.activo).sort((a, b) => a.orden - b.orden).map(({ orden, ...s }) => s),
    });
  }
  if (p === '/api/evento' && m === 'POST') {
    const now = Date.now(), l = evLimit.get(ip) || { n: 0, desde: now };
    if (now - l.desde > 60e3) { l.n = 0; l.desde = now; }
    if (++l.n > 60) return send(res, 429, { ok: false });
    evLimit.set(ip, l);
    const b = await readBody(req, 2e3), tipo = str(b.tipo, 40);
    if (!TIPOS.includes(tipo) || ['reserva', 'suscripcion', 'giftcard', 'lead'].includes(tipo)) return send(res, 400, { ok: false });
    track(tipo, str(b.detalle, 60)); saveSoon();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/giftcards' && m === 'POST') {
    const b = await readBody(req, 4e3);
    const g = { id: uid(), creada: new Date().toISOString(), estado: 'pendiente', servicio: str(b.servicio, 80), para: str(b.para, 80), de: str(b.de, 80), dedicatoria: str(b.dedicatoria, 300), codigo: 'GC-' + crypto.randomBytes(3).toString('hex').toUpperCase(), emitida: null, vence: null, notaInterna: '' };
    if (!g.servicio) return send(res, 400, { error: 'Elige el servicio a regalar' });
    db.giftcards.unshift(g); track('giftcard', g.servicio); saveDb();
    return send(res, 201, { ok: true, codigo: g.codigo });
  }
  if (p === '/api/leads' && m === 'POST') {
    const b = await readBody(req, 8e3);
    const id = /^[a-f0-9]{12}$/.test(b.id || '') ? b.id : null;
    let l = id && db.leads.find(x => x.id === id);
    const datos = { nombre: str(b.nombre, 100), telefono: str(b.telefono, 30), correo: str(b.correo, 120).toLowerCase(), servicio: str(b.servicio, 200), paso: str(b.paso, 40), valor: parseInt(b.valor, 10) || null, modalidad: b.modalidad === 'domicilio' ? 'domicilio' : (b.modalidad === 'box' ? 'box' : ''), origen: b.origen === 'asistente' ? 'asistente' : 'agenda' };
    if (b.consentimientoContacto !== true) return send(res, 400, { error: 'Sin autorización de contacto' });
    if (!datos.telefono && !isEmail(datos.correo)) return send(res, 400, { error: 'Falta un teléfono o correo' });
    if (datos.correo && !isEmail(datos.correo)) datos.correo = '';
    const now = new Date().toISOString();
    if (l) { if (l.estado === 'convertido') return send(res, 200, { ok: true, id: l.id }); for (const [k, v] of Object.entries(datos)) if (v) l[k] = v; l.actualizado = now; }
    else { l = { id: uid(), creado: now, actualizado: now, estado: 'abierto', recordatorios: [], consentimientoContacto: { fecha: now }, aceptaSeguimiento: b.aceptaSeguimiento === true, ...datos }; db.leads.unshift(l); track('lead', datos.origen); }
    if (b.aceptaSeguimiento === true) l.aceptaSeguimiento = true;
    if (db.leads.length > 3000) db.leads.length = 3000;
    saveSoon(); return send(res, 200, { ok: true, id: l.id });
  }
  if (p === '/api/disponibilidad' && m === 'GET') {
    const f = url.searchParams.get('fecha');
    if (!isDate(f || '')) return send(res, 400, { error: 'Fecha inválida' });
    const bloqueados = (db.config.bloqueos || []).filter(b => b.fecha === f).map(b => b.hora);
    return send(res, 200, { ocupados: [...new Set([...db.reservas.filter(r => r.fecha === f && r.estado !== 'cancelada').map(r => r.hora), ...bloqueados])] });
  }
  if (p === '/api/reservas' && m === 'POST') {
    const b = await readBody(req, 2e4);
    const r = { id: uid(), creada: new Date().toISOString(), estado: 'pendiente', origen: 'web',
      servicio: str(b.servicio, 200), modalidad: b.modalidad === 'domicilio' ? 'domicilio' : 'box', fecha: str(b.fecha, 10), hora: str(b.hora, 5),
      nombre: str(b.nombre, 100), telefono: str(b.telefono, 30), correo: str(b.correo, 120), direccion: str(b.direccion, 200), antecedentes: str(b.antecedentes, 1000), notaInterna: '', consentimiento: b.consentimiento === true, valor: parseInt(b.valor, 10) || null, abono: parseInt(b.abono, 10) || null, codigo: str(b.codigo, 30), aceptaSeguimiento: b.aceptaSeguimiento === true, leadId: /^[a-f0-9]{12}$/.test(b.leadId || '') ? b.leadId : '' };
    if (!r.consentimiento) return send(res, 400, { error: 'Debes aceptar la Política de Privacidad' });
    if (!r.nombre || !r.telefono || !isDate(r.fecha) || !isTime(r.hora) || !r.servicio) return send(res, 400, { error: 'Faltan datos de la reserva' });
    if (r.modalidad === 'domicilio' && !r.direccion) return send(res, 400, { error: 'Indica la dirección' });
    if (r.correo && !isEmail(r.correo)) return send(res, 400, { error: 'Correo inválido' });
    if (db.reservas.some(x => x.fecha === r.fecha && x.hora === r.hora && x.estado !== 'cancelada')) return send(res, 409, { error: 'Ese horario acaba de ser tomado. Elige otro, por favor.' });
    db.reservas.push(r); track('reserva', r.servicio);
    const tel = r.telefono.replace(/\D/g, '').slice(-8);
    db.leads.forEach(l => { if (l.estado !== 'convertido' && (l.id === r.leadId || (tel && (l.telefono || '').replace(/\D/g, '').slice(-8) === tel))) { l.estado = 'convertido'; l.reservaId = r.id; l.actualizado = new Date().toISOString(); } });
    saveDb();
    return send(res, 201, { ok: true, id: r.id });
  }
  if (p === '/api/suscriptores' && m === 'POST') {
    const b = await readBody(req, 1e4);
    const s = { nombre: str(b.nombre, 100), correo: str(b.correo, 120).toLowerCase(), telefono: str(b.telefono, 30) };
    if (!s.nombre || !isEmail(s.correo)) return send(res, 400, { error: 'Ingresa tu nombre y un correo válido' });
    if (b.aceptaPrivacidad !== true || b.aceptaComunicaciones !== true) return send(res, 400, { error: 'Necesitamos ambas autorizaciones' });
    const prev = db.suscriptores.find(x => x.correo === s.correo);
    if (prev) Object.assign(prev, s, { actualizado: new Date().toISOString() });
    else { track('suscripcion'); db.suscriptores.push({ id: uid(), ...s, fecha: new Date().toISOString(), codigo: 'BIENVENIDA' + db.config.descuento, consentimiento: { privacidad: true, comunicaciones: true, fecha: new Date().toISOString() }, usado: false }); }
    saveDb();
    return send(res, 201, { ok: true, codigo: 'BIENVENIDA' + db.config.descuento });
  }

  /* --- Login --- */
  if (p === '/api/admin/login' && m === 'POST') {
    const f = fails.get(ip);
    if (f && f.n >= 5 && f.hasta > Date.now()) return send(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
    const b = await readBody(req, 2e3);
    const userOk = str(b.usuario, 60).toLowerCase() === (db.admin.usuario || USUARIO_INICIAL);
    const passOk = checkPassword(str(b.clave, 200), db.admin);
    if (!userOk || !passOk) {
      const n = (f && f.hasta > Date.now() ? f.n : 0) + 1; fails.set(ip, { n, hasta: Date.now() + 15 * 60e3 });
      audit('Intento de acceso fallido', 'IP ' + ip); saveSoon();
      return send(res, 401, { error: 'Usuario o clave incorrectos' });
    }
    fails.delete(ip); audit('Inicio de sesión'); saveSoon();
    const t = newSession();
    return send(res, 200, { ok: true, debeCambiar: !!db.admin.debeCambiar }, { 'Set-Cookie': sessionCookie(t, SESSION_HOURS * 3600) });
  }

  /* --- Todo lo de abajo requiere sesión --- */
  if (!p.startsWith('/api/admin/')) return send(res, 404, { error: 'No encontrado' });
  const token = authed(req);
  if (!token) return send(res, 401, { error: 'Sesión expirada' });

  if (p === '/api/admin/logout' && m === 'POST') { sessions.delete(token); return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) }); }
  if (p === '/api/admin/me' && m === 'GET') return send(res, 200, { ok: true, debeCambiar: !!db.admin.debeCambiar, usuario: db.admin.usuario || USUARIO_INICIAL });
  if (p === '/api/admin/password' && m === 'POST') {
    const b = await readBody(req, 2e3);
    if (!checkPassword(str(b.actual, 200), db.admin)) return send(res, 400, { error: 'La clave actual no es correcta' });
    const nueva = str(b.nueva, 200);
    if (nueva.length < 8) return send(res, 400, { error: 'La nueva clave debe tener al menos 8 caracteres' });
    const nu = str(b.nuevoUsuario, 60).toLowerCase();
    if (nu && !/^[a-z0-9._-]{3,40}$/.test(nu)) return send(res, 400, { error: 'El usuario debe tener 3 a 40 letras o números, sin espacios' });
    db.admin = { usuario: nu || db.admin.usuario || USUARIO_INICIAL, ...hashPassword(nueva), debeCambiar: false }; audit('Cambio de usuario/clave'); saveDb();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/data' && m === 'GET') {
    const { admin, agente, ...rest } = db; return send(res, 200, rest);
  }
  if (p === '/api/admin/config' && m === 'PUT') {
    const b = await readBody(req, 2e4), c = db.config;
    for (const k of ['whatsappTexto', 'instagram', 'correo', 'direccion', 'comuna', 'razonSocial', 'rut']) if (k in b) c[k] = str(b[k], 200);
    if ('whatsapp' in b) c.whatsapp = str(b.whatsapp, 20).replace(/\D/g, '');
    if ('descuento' in b) c.descuento = Math.max(0, Math.min(90, parseInt(b.descuento, 10) || 0));
    if ('promoActiva' in b) c.promoActiva = !!b.promoActiva;
    if ('horarios' in b && Array.isArray(b.horarios)) c.horarios = b.horarios.map(h => str(h, 5)).filter(isTime).sort();
    if ('horariosSabado' in b && Array.isArray(b.horariosSabado)) c.horariosSabado = b.horariosSabado.map(h => str(h, 5)).filter(isTime).sort();
    if ('abonoPct' in b) c.abonoPct = Math.max(0, Math.min(100, parseInt(b.abonoPct, 10) || 0));
    if ('recargoDomicilio' in b) c.recargoDomicilio = Math.max(0, parseInt(b.recargoDomicilio, 10) || 0);
    if ('diasAtencion' in b && Array.isArray(b.diasAtencion)) c.diasAtencion = b.diasAtencion.map(Number).filter(d => d >= 0 && d <= 6);
    if ('diasAnticipacion' in b) c.diasAnticipacion = Math.max(1, Math.min(60, parseInt(b.diasAnticipacion, 10) || 14));
    if (b.imagenes && typeof b.imagenes === 'object') { c.imagenes = c.imagenes || {}; for (const k of ['hero', 'box', 'domicilio', 'nosotros']) if (typeof b.imagenes[k] === 'string' && /^img\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(b.imagenes[k]) && !b.imagenes[k].includes('..')) c.imagenes[k] = b.imagenes[k]; }
    if (Array.isArray(b.testimonios)) c.testimonios = b.testimonios.slice(0, 30).map(t => ({ nombre: str(t.nombre, 60), servicio: str(t.servicio, 80), texto: str(t.texto, 500) })).filter(t => t.nombre && t.texto);
    if ('bloqueos' in b && Array.isArray(b.bloqueos)) c.bloqueos = b.bloqueos.filter(x => isDate(x.fecha) && isTime(x.hora)).map(x => ({ fecha: x.fecha, hora: x.hora }));
    audit('Configuración actualizada', Object.keys(b).join(', ')); saveDb(); return send(res, 200, { ok: true, config: c });
  }

  // Servicios
  if (p === '/api/admin/servicios' && m === 'POST') {
    const b = await readBody(req, 2e4);
    const s = limpiarServicio(b, { id: uid(), nombre: '', categoria: 'masajes', imagen: 'img/fotos/l45-2.webp', descripcion: '', precio: null, duracion: '', necesidades: [], activo: b.activo !== false, orden: db.servicios.length + 1 });
    if (!s.nombre) return send(res, 400, { error: 'El servicio necesita un nombre' });
    db.servicios.push(s); audit('Servicio creado', s.nombre); saveDb(); return send(res, 201, s);
  }
  let mm;
  if ((mm = p.match(/^\/api\/admin\/servicios\/([a-f0-9]+)$/))) {
    const s = db.servicios.find(x => x.id === mm[1]);
    if (!s) return send(res, 404, { error: 'Servicio no encontrado' });
    if (m === 'DELETE') { db.servicios = db.servicios.filter(x => x !== s); audit('Servicio eliminado', s.nombre); saveDb(); return send(res, 200, { ok: true }); }
    if (m === 'PUT') {
      const b = await readBody(req, 2e4);
      Object.assign(s, limpiarServicio(b, s));
      audit('Servicio editado', s.nombre);
      saveDb(); return send(res, 200, s);
    }
  }

  // Reservas
  if (p === '/api/admin/reservas' && m === 'POST') {
    const b = await readBody(req, 2e4);
    const r = { id: uid(), creada: new Date().toISOString(), estado: 'confirmada', origen: 'manual', servicio: str(b.servicio, 200), modalidad: b.modalidad === 'domicilio' ? 'domicilio' : 'box', fecha: str(b.fecha, 10), hora: str(b.hora, 5), nombre: str(b.nombre, 100), telefono: str(b.telefono, 30), correo: str(b.correo, 120), direccion: str(b.direccion, 200), antecedentes: str(b.antecedentes, 1000), notaInterna: str(b.notaInterna, 1000), consentimiento: true };
    if (!r.nombre || !isDate(r.fecha) || !isTime(r.hora)) return send(res, 400, { error: 'Completa nombre, fecha y hora' });
    db.reservas.push(r); audit('Reserva manual creada', `${r.nombre} · ${r.fecha} ${r.hora}`); saveDb(); return send(res, 201, r);
  }
  if ((mm = p.match(/^\/api\/admin\/reservas\/([a-f0-9]+)$/))) {
    const r = db.reservas.find(x => x.id === mm[1]);
    if (!r) return send(res, 404, { error: 'Reserva no encontrada' });
    if (m === 'DELETE') { db.reservas = db.reservas.filter(x => x !== r); audit('Reserva eliminada', `${r.nombre} · ${r.fecha} ${r.hora}`); saveDb(); return send(res, 200, { ok: true }); }
    if (m === 'PUT') {
      const b = await readBody(req, 2e4);
      if ('estado' in b && ['pendiente', 'confirmada', 'realizada', 'cancelada'].includes(b.estado)) { r.estado = b.estado; audit('Reserva ' + b.estado, `${r.nombre} · ${r.fecha} ${r.hora}`); }
      if ('notaInterna' in b) r.notaInterna = str(b.notaInterna, 1000);
      if ('fecha' in b && isDate(b.fecha)) r.fecha = b.fecha;
      if ('hora' in b && isTime(b.hora)) r.hora = b.hora;
      saveDb(); return send(res, 200, r);
    }
  }

  // Suscriptores
  if ((mm = p.match(/^\/api\/admin\/suscriptores\/([a-f0-9]+)$/))) {
    const s = db.suscriptores.find(x => x.id === mm[1]);
    if (!s) return send(res, 404, { error: 'Suscriptor no encontrado' });
    if (m === 'DELETE') { db.suscriptores = db.suscriptores.filter(x => x !== s); audit('Suscriptor eliminado', s.correo); saveDb(); return send(res, 200, { ok: true }); }
    if (m === 'PUT') { const b = await readBody(req, 2e3); if ('usado' in b) s.usado = !!b.usado; saveDb(); return send(res, 200, s); }
  }

  // Gift cards
  if ((mm = p.match(/^\/api\/admin\/giftcards\/([a-f0-9]+)$/))) {
    const g = db.giftcards.find(x => x.id === mm[1]);
    if (!g) return send(res, 404, { error: 'Gift card no encontrada' });
    if (m === 'DELETE') { db.giftcards = db.giftcards.filter(x => x !== g); audit('Gift card eliminada', g.codigo); saveDb(); return send(res, 200, { ok: true }); }
    if (m === 'PUT') {
      const b = await readBody(req, 4e3);
      if ('estado' in b && ['pendiente', 'emitida', 'canjeada', 'vencida', 'cancelada'].includes(b.estado)) {
        g.estado = b.estado;
        if (b.estado === 'emitida' && !g.emitida) { g.emitida = hoy(); const [y, mo, d] = g.emitida.split('-').map(Number); const e = new Date(Date.UTC(y, mo - 1 + 2, d)); g.vence = e.toISOString().slice(0, 10); }
        audit('Gift card ' + b.estado, g.codigo);
      }
      if ('notaInterna' in b) g.notaInterna = str(b.notaInterna, 500);
      saveDb(); return send(res, 200, g);
    }
  }
  // Estadísticas
  if (p === '/api/admin/stats' && m === 'GET') {
    const n = Math.max(7, Math.min(365, parseInt(url.searchParams.get('dias'), 10) || 30));
    const serie = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' }); serie.push({ fecha: d, ...(db.stats[d] || {}) }); }
    return send(res, 200, { serie, actividad: db.actividad.slice(0, 150), auditoria: db.auditoria.slice(0, 150) });
  }
  // Agente de seguimiento
  if (p === '/api/admin/agente' && m === 'GET') {
    const { smtp, ...cfg } = db.agente;
    return send(res, 200, { config: { ...cfg, smtp: { ...smtp, clave: smtp.clave ? '••••••' : '' } }, correoActivo: smtpListo(), abandonados: colaAbandonos(), seguimientos: colaSeguimientos(), envios: db.envios.slice(0, 100), leads: db.leads.slice(0, 200) });
  }
  if (p === '/api/admin/agente' && m === 'PUT') {
    const b = await readBody(req, 2e4), a = db.agente;
    if ('activo' in b) a.activo = !!b.activo;
    for (const k of ['horasAbandono', 'maxRecordatorios', 'horasEntreRecordatorios', 'diasSeguimiento']) if (k in b) a[k] = Math.max(0, Math.min(365, parseInt(b[k], 10) || 0));
    for (const k of ['plantillaAbandono', 'plantillaSeguimiento', 'asuntoAbandono', 'asuntoSeguimiento', 'urlSitio']) if (k in b) a[k] = str(b[k], 1000);
    if (b.smtp && typeof b.smtp === 'object') { const s2 = a.smtp; s2.host = str(b.smtp.host, 120); s2.port = parseInt(b.smtp.port, 10) || 465; s2.usuario = str(b.smtp.usuario, 120); s2.remitente = str(b.smtp.remitente, 160); if (b.smtp.clave && b.smtp.clave !== '••••••') s2.clave = str(b.smtp.clave, 200); }
    audit('Agente de seguimiento configurado'); saveDb(); return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/agente/marcar' && m === 'POST') {
    const b = await readBody(req, 2e3);
    if (b.tipo === 'abandono') {
      const l = db.leads.find(x => x.id === b.id); if (!l) return send(res, 404, { error: 'No encontrado' });
      if (b.accion === 'descartar') l.estado = 'descartado'; else { l.recordatorios.push({ fecha: new Date().toISOString(), canal: 'whatsapp' }); l.estado = 'recordado'; registrarEnvio('abandono', 'whatsapp', l.nombre || l.telefono, 'enviado por Lydda'); }
      audit(b.accion === 'descartar' ? 'Carrito descartado' : 'Recordatorio de carrito enviado', l.nombre || l.telefono);
    } else if (b.tipo === 'seguimiento') {
      const key = str(b.id, 60); db.seguidos = db.seguidos || {};
      if (b.accion === 'descartar') db.seguidos[key] = { ...(db.seguidos[key] || {}), baja: true };
      else { db.seguidos[key] = { ...(db.seguidos[key] || {}), ultimo: new Date().toISOString() }; registrarEnvio('seguimiento', 'whatsapp', key, 'enviado por Lydda'); }
      audit(b.accion === 'descartar' ? 'Cliente excluido del seguimiento' : 'Seguimiento mensual enviado', key);
    } else return send(res, 400, { error: 'Tipo inválido' });
    saveDb(); return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/agente/prueba' && m === 'POST') {
    const b = await readBody(req, 2e3);
    if (!smtpListo()) return send(res, 400, { error: 'Completa los datos del correo (servidor, usuario, clave y remitente)' });
    try { await enviarCorreo(str(b.para, 120) || db.agente.smtp.usuario, 'Prueba del agente ITHAMAR', 'Si recibes este correo, el agente de seguimiento puede enviar recordatorios automáticos. 🌷'); return send(res, 200, { ok: true }); }
    catch (e) { return send(res, 502, { error: 'No se pudo enviar: ' + e.message }); }
  }
  // Exportaciones y respaldo
  if (p === '/api/admin/export/suscriptores.csv' && m === 'GET')
    return send(res, 200, toCsv(db.suscriptores, [['nombre', 'Nombre'], ['correo', 'Correo'], ['telefono', 'Teléfono'], ['codigo', 'Código'], [r => r.usado ? 'Sí' : 'No', 'Código usado'], [r => r.fecha.slice(0, 10), 'Fecha suscripción']]), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="suscriptores-ithamar.csv"' });
  if (p === '/api/admin/export/reservas.csv' && m === 'GET')
    return send(res, 200, toCsv(db.reservas, [['fecha', 'Fecha'], ['hora', 'Hora'], ['servicio', 'Servicio'], ['modalidad', 'Modalidad'], ['estado', 'Estado'], ['nombre', 'Nombre'], ['telefono', 'Teléfono'], ['correo', 'Correo'], ['direccion', 'Dirección'], ['antecedentes', 'Antecedentes'], ['notaInterna', 'Nota interna'], ['origen', 'Origen']]), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="reservas-ithamar.csv"' });
  if (p === '/api/admin/backup' && m === 'GET') {
    const { admin, ...rest } = db; rest.agente = { ...db.agente, smtp: { ...db.agente.smtp, clave: '' } };
    return send(res, 200, JSON.stringify(rest, null, 2), { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="respaldo-ithamar-${new Date().toISOString().slice(0, 10)}.json"` });
  }

  // Subir imagen (JPG, PNG o WEBP; máx. ~5 MB)
  if (p === '/api/admin/upload' && m === 'POST') {
    const b = await readBody(req, 7.5e6);
    const mt = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(b.dataUrl || ''));
    if (!mt) return send(res, 400, { error: 'Sube una imagen JPG, PNG o WEBP' });
    const buf = Buffer.from(mt[2], 'base64');
    const ok = (mt[1] === 'jpeg' && buf[0] === 0xFF && buf[1] === 0xD8) || (mt[1] === 'png' && buf[0] === 0x89 && buf[1] === 0x50) || (mt[1] === 'webp' && buf.slice(8, 12).toString() === 'WEBP');
    if (!ok) return send(res, 400, { error: 'El archivo no es una imagen válida' });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const name = `${Date.now()}-${uid()}.${mt[1] === 'jpeg' ? 'jpg' : mt[1]}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    return send(res, 201, { url: 'img/uploads/' + name });
  }

  return send(res, 404, { error: 'No encontrado' });
}

/* ---------- Agente: colas, plantillas y envío ---------- */
const horas = iso => (Date.now() - new Date(iso).getTime()) / 36e5;
function plantilla(t, d) { return String(t || '').replace(/\{(\w+)\}/g, (_, k) => d[k] ?? ''); }
const linkAgenda = () => (db.agente.urlSitio || '').replace(/\/$/, '') + '/#agenda';
function waLink(tel, texto) { let n = String(tel || '').replace(/\D/g, ''); if (n.length === 9) n = '56' + n; if (n.length === 8) n = '569' + n; return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : ''; }
function colaAbandonos() {
  const a = db.agente;
  return db.leads.filter(l => ['abierto', 'recordado'].includes(l.estado) && horas(l.actualizado) >= a.horasAbandono && l.recordatorios.length < a.maxRecordatorios
    && (!l.recordatorios.length || horas(l.recordatorios.at(-1).fecha) >= a.horasEntreRecordatorios))
    .map(l => { const msg = plantilla(a.plantillaAbandono, { nombre: (l.nombre || '').split(' ')[0], servicio: l.servicio || 'tu sesión', link: linkAgenda() }); return { ...l, mensaje: msg, whatsapp: waLink(l.telefono, msg) }; });
}
function colaSeguimientos() {
  const a = db.agente, porCliente = new Map(); db.seguidos = db.seguidos || {};
  db.reservas.filter(r => r.aceptaSeguimiento && ['realizada', 'confirmada'].includes(r.estado)).forEach(r => {
    const key = (r.telefono || '').replace(/\D/g, '').slice(-8) || r.correo; if (!key) return;
    const prev = porCliente.get(key); if (!prev || prev.fecha < r.fecha) porCliente.set(key, r);
  });
  const hoyD = hoy(), out = [];
  porCliente.forEach((r, key) => {
    const s = db.seguidos[key] || {}; if (s.baja) return;
    const dias = (new Date(hoyD) - new Date(r.fecha)) / 864e5; if (dias < a.diasSeguimiento) return;
    if (s.ultimo && horas(s.ultimo) < a.diasSeguimiento * 24) return;
    if (db.reservas.some(x => ((x.telefono || '').replace(/\D/g, '').slice(-8) || x.correo) === key && x.fecha > r.fecha && x.estado !== 'cancelada')) return;
    const servicio = String(r.servicio || '').split(' · ')[0];
    const msg = plantilla(a.plantillaSeguimiento, { nombre: (r.nombre || '').split(' ')[0], servicio, link: linkAgenda() });
    out.push({ id: key, nombre: r.nombre, telefono: r.telefono, correo: r.correo, servicio, ultimaVisita: r.fecha, dias: Math.round(dias), mensaje: msg, whatsapp: waLink(r.telefono, msg) });
  });
  return out;
}
function registrarEnvio(tipo, canal, a, estado) { db.envios.unshift({ fecha: new Date().toISOString(), tipo, canal, a, estado }); if (db.envios.length > 500) db.envios.length = 500; }
const smtpListo = () => { const s = db.agente.smtp; return !!(s.host && s.usuario && s.clave && s.remitente); };
function enviarCorreo(para, asunto, texto) {
  const s = db.agente.smtp;
  return new Promise((resolve, reject) => {
    const sock = s.port === 465 ? tls.connect({ host: s.host, port: s.port, servername: s.host }) : net.connect({ host: s.host, port: s.port });
    sock.setEncoding('utf8'); sock.setTimeout(20000, () => { sock.destroy(); reject(new Error('Tiempo de espera agotado')); });
    const b64 = v => Buffer.from(v, 'utf8').toString('base64');
    const cuerpo = texto.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    const pasos = [['EHLO ithamar.cl', 250], ['AUTH LOGIN', 334], [b64(s.usuario), 334], [b64(s.clave), 235], [`MAIL FROM:<${s.usuario}>`, 250], [`RCPT TO:<${para}>`, 250], ['DATA', 354],
      [`From: ${s.remitente}\r\nTo: <${para}>\r\nSubject: =?UTF-8?B?${b64(asunto)}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(cuerpo).replace(/.{76}/g, '$&\r\n')}\r\n.`, 250], ['QUIT', 221]];
    let i = -1, buf = '';
    sock.on('data', d => {
      buf += d; const lines = buf.split('\r\n'); const last = lines.filter(Boolean).at(-1) || ''; if (!/^\d{3} /.test(last)) return; buf = '';
      const code = parseInt(last, 10);
      if (i === -1) { if (code !== 220) return fail(last); } else if (code !== pasos[i][1]) return fail(last);
      i++; if (i >= pasos.length) { sock.end(); return resolve(); } sock.write(pasos[i][0] + '\r\n');
    });
    function fail(m) { sock.destroy(); reject(new Error(m.slice(0, 120))); }
    sock.on('error', reject);
  });
}
async function cicloAgente() {
  if (!db.agente.activo || !smtpListo()) return;
  const a = db.agente;
  for (const l of colaAbandonos()) {
    if (!l.correo) continue;
    try { await enviarCorreo(l.correo, a.asuntoAbandono, l.mensaje); const real = db.leads.find(x => x.id === l.id); real.recordatorios.push({ fecha: new Date().toISOString(), canal: 'correo' }); real.estado = 'recordado'; registrarEnvio('abandono', 'correo', l.correo, 'enviado'); }
    catch (e) { registrarEnvio('abandono', 'correo', l.correo, 'error: ' + e.message); }
  }
  for (const c of colaSeguimientos()) {
    if (!c.correo) continue;
    try { await enviarCorreo(c.correo, a.asuntoSeguimiento, c.mensaje); db.seguidos[c.id] = { ...(db.seguidos[c.id] || {}), ultimo: new Date().toISOString() }; registrarEnvio('seguimiento', 'correo', c.correo, 'enviado'); }
    catch (e) { registrarEnvio('seguimiento', 'correo', c.correo, 'error: ' + e.message); }
  }
  saveDb();
}

loadDb();
setInterval(() => cicloAgente().catch(e => console.error('Agente:', e.message)), 15 * 60e3);
setTimeout(() => cicloAgente().catch(() => {}), 20e3);
http.createServer((req, res) => {
  handle(req, res).catch(err => { console.error(err); if (!res.headersSent) send(res, err.code === 413 || err.code === 400 ? err.code : 500, { error: err.code ? err.message : 'Error interno' }); });
}).listen(PORT, HOST, () => {
  console.log(`\n  🌷 ITHAMAR funcionando\n  Sitio:  http://localhost:${PORT}\n  Panel:  http://localhost:${PORT}/admin\n`);
  if (db.admin.debeCambiar) console.log(`  Acceso inicial al panel →  usuario: ${db.admin.usuario || USUARIO_INICIAL}   clave: ${CLAVE_INICIAL}\n  (se pedirá cambiarla al entrar)\n`);
  console.log('  Para detener: Ctrl + C\n');
});
