/* API del panel de administración (requiere sesión, salvo el login) */
import express from 'express';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { CONFIG } from '../config.js';
import { q, tx, getDoc, setDoc, Servicios, Reservas, Suscriptores, Leads, GiftCards, Actividad, Auditoria, Envios } from '../db.js';
import { uid, sha256, hashPassword, checkPassword } from '../cifrado.js';
import { CATS, NEEDS, getSitio, getAgente, getSeguidos, audit, hoy, ahora, statsPorDia, toCsv, esImagen } from '../negocio.js';
import { colaAbandonos, colaSeguimientos, registrarEnvio, smtpListo, enviarCorreo } from '../agente.js';
import {
  HttpError, validar, entero, clamp, isEmail, isDate, isTime,
  sLogin, sPassword, sConfig, sServicio, sReservaAdmin, sReservaEdit, sSuscriptorEdit, sGiftEdit, sAgente, sMarcar, sPrueba, sUpload,
} from '../validacion.js';
import { ah } from './publicas.js';

const json = limit => express.json({ limit, type: () => true });
const r = express.Router();

/* ---------- Sesiones (en PostgreSQL; se guarda solo el hash del token) ---------- */
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]));
const cookieSesion = (req, t, maxAge) => `sid=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${CONFIG.trustProxy && req.secure ? '; Secure' : ''}`;
async function crearSesion() {
  const t = crypto.randomBytes(32).toString('hex');
  await q(`INSERT INTO sesiones (token_hash, expira) VALUES ($1, now() + make_interval(hours => $2))`, [sha256(t), CONFIG.sessionHours]);
  return t;
}
async function sesionValida(req) {
  const t = cookies(req).sid;
  if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const { rows } = await q('SELECT 1 FROM sesiones WHERE token_hash = $1 AND expira > now()', [sha256(t)]);
  return rows[0] ? t : null;
}
export const limpiarSesiones = () => q('DELETE FROM sesiones WHERE expira <= now()');

/* ---------- Login ---------- */
const limiteLogin = rateLimit({
  windowMs: 15 * 60e3, limit: 5, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' }),
});

r.post('/login', limiteLogin, json(2e3), ah(async (req, res) => {
  const b = validar(sLogin, req.body);
  const admin = await getDoc('admin');
  const userOk = b.usuario.toLowerCase() === admin.usuario;
  const passOk = checkPassword(b.clave, admin);
  if (!userOk || !passOk) {
    await audit('Intento de acceso fallido', 'IP ' + req.ip);
    throw new HttpError(401, 'Usuario o clave incorrectos');
  }
  await audit('Inicio de sesión');
  const t = await crearSesion();
  res.set('Set-Cookie', cookieSesion(req, t, CONFIG.sessionHours * 3600)).json({ ok: true, debeCambiar: !!admin.debeCambiar });
}));

/* --- Todo lo de abajo requiere sesión --- */
r.use(ah(async (req, res, next) => {
  const t = await sesionValida(req);
  if (!t) throw new HttpError(401, 'Sesión expirada');
  req.sesion = t; next();
}));

r.post('/logout', ah(async (req, res) => {
  await q('DELETE FROM sesiones WHERE token_hash = $1', [sha256(req.sesion)]);
  res.set('Set-Cookie', cookieSesion(req, '', 0)).json({ ok: true });
}));

r.get('/me', ah(async (req, res) => {
  const admin = await getDoc('admin');
  res.json({ ok: true, debeCambiar: !!admin.debeCambiar, usuario: admin.usuario });
}));

r.post('/password', json(2e3), ah(async (req, res) => {
  const b = validar(sPassword, req.body);
  const admin = await getDoc('admin');
  if (!checkPassword(b.actual, admin)) throw new HttpError(400, 'La clave actual no es correcta');
  if (b.nueva.length < 8) throw new HttpError(400, 'La nueva clave debe tener al menos 8 caracteres');
  const nu = b.nuevoUsuario.toLowerCase();
  if (nu && !/^[a-z0-9._-]{3,40}$/.test(nu)) throw new HttpError(400, 'El usuario debe tener 3 a 40 letras o números, sin espacios');
  await setDoc('admin', { usuario: nu || admin.usuario, ...hashPassword(b.nueva), debeCambiar: false });
  // Cerrar las demás sesiones abiertas
  await q('DELETE FROM sesiones WHERE token_hash <> $1', [sha256(req.sesion)]);
  await audit('Cambio de usuario/clave');
  res.json({ ok: true });
}));

/* ---------- Datos del panel ---------- */
async function todo() {
  const [config, servicios, reservas, suscriptores, giftcards, leads, envios, actividad, auditoria, seguidos, meta] = await Promise.all([
    getSitio(), Servicios.todos(), Reservas.todos(), Suscriptores.todos(), GiftCards.todos(), Leads.todos(), Envios.ultimos(),
    Actividad.ultimos(), Auditoria.ultimos(), getSeguidos(), getDoc('meta'),
  ]);
  const desde = new Date(Date.now() - 400 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
  return { config, catalogoV: meta?.catalogoV ?? 2, servicios, reservas, suscriptores, giftcards, leads, envios, stats: await statsPorDia(desde), actividad, auditoria, seguidos };
}
r.get('/data', ah(async (req, res) => res.json(await todo())));

r.put('/config', json(2e4), ah(async (req, res) => {
  const b = validar(sConfig, req.body), c = await getSitio();
  for (const k of ['whatsappTexto', 'instagram', 'correo', 'direccion', 'comuna', 'razonSocial', 'rut']) if (k in b) c[k] = b[k];
  if ('whatsapp' in b) c.whatsapp = b.whatsapp.replace(/\D/g, '');
  if ('descuento' in b) c.descuento = clamp(entero(b.descuento, 0), 0, 90);
  if ('promoActiva' in b) c.promoActiva = b.promoActiva;
  if (b.horarios) c.horarios = b.horarios.filter(isTime).sort();
  if (b.horariosSabado) c.horariosSabado = b.horariosSabado.filter(isTime).sort();
  if ('abonoPct' in b) c.abonoPct = clamp(entero(b.abonoPct, 0), 0, 100);
  if ('recargoDomicilio' in b) c.recargoDomicilio = Math.max(0, entero(b.recargoDomicilio, 0));
  if (b.diasAtencion) c.diasAtencion = b.diasAtencion.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  if ('diasAnticipacion' in b) c.diasAnticipacion = clamp(entero(b.diasAnticipacion, 14) || 14, 1, 60);
  if (b.imagenes) { c.imagenes = c.imagenes || {}; for (const k of ['hero', 'box', 'domicilio', 'nosotros']) if (esImagen(b.imagenes[k])) c.imagenes[k] = b.imagenes[k]; }
  if (b.testimonios) c.testimonios = b.testimonios.filter(t => t.nombre && t.texto);
  if (b.bloqueos) c.bloqueos = b.bloqueos.filter(x => isDate(x.fecha) && isTime(x.hora));
  await setDoc('sitio', c);
  await audit('Configuración actualizada', Object.keys(b).join(', '));
  res.json({ ok: true, config: c });
}));

/* ---------- Servicios ---------- */
function limpiarServicio(b, base = {}) {
  const s = { ...base };
  if ('nombre' in b) s.nombre = b.nombre || s.nombre;
  if ('categoria' in b && CATS.includes(b.categoria)) s.categoria = b.categoria;
  if ('imagen' in b) { if (!esImagen(b.imagen)) throw new HttpError(400, 'La imagen del servicio no es válida'); s.imagen = b.imagen; }
  for (const k of ['descripcion', 'duracion', 'incluye', 'zonas', 'idealPara', 'nota', 'destacado']) if (k in b) s[k] = b[k];
  if ('precio' in b) s.precio = b.precio === '' || b.precio === null ? null : (entero(b.precio) || null);
  for (const k of ['activo', 'desde', 'soloCasaMora']) if (k in b) s[k] = b[k];
  if ('tipo' in b) s.tipo = b.tipo === 'producto' ? 'producto' : '';
  if ('orden' in b) s.orden = entero(b.orden) || s.orden;
  if (b.necesidades) s.necesidades = b.necesidades.filter(n => NEEDS.includes(n));
  if (b.opciones) s.opciones = b.opciones.slice(0, 12).map(o => {
    const x = { nombre: o.nombre, duracion: o.duracion, precio: entero(o.precio, 0) || 0 };
    if (o.pack3) x.pack3 = entero(o.pack3, 0) || 0; if (o.pack6) x.pack6 = entero(o.pack6, 0) || 0;
    return x;
  }).filter(o => o.nombre && o.precio > 0);
  return s;
}
const idParam = ah(async (req, res, next) => { if (!/^[a-f0-9]+$/.test(req.params.id)) throw new HttpError(404, 'No encontrado'); next(); });

r.post('/servicios', json(2e4), ah(async (req, res) => {
  const b = validar(sServicio, req.body);
  const s = limpiarServicio(b, { id: uid(), nombre: '', categoria: 'masajes', imagen: 'img/fotos/l45-2.webp', descripcion: '', precio: null, duracion: '', necesidades: [], activo: b.activo !== false, orden: (await Servicios.contar()) + 1 });
  if (!s.nombre) throw new HttpError(400, 'El servicio necesita un nombre');
  await Servicios.insertar(s);
  await audit('Servicio creado', s.nombre);
  res.status(201).json(s);
}));
r.route('/servicios/:id').all(idParam)
  .put(json(2e4), ah(async (req, res) => {
    const s = await Servicios.uno(req.params.id);
    if (!s) throw new HttpError(404, 'Servicio no encontrado');
    const n = limpiarServicio(validar(sServicio, req.body), s);
    await Servicios.guardar(n);
    await audit('Servicio editado', n.nombre);
    res.json(n);
  }))
  .delete(ah(async (req, res) => {
    const s = await Servicios.uno(req.params.id);
    if (!s) throw new HttpError(404, 'Servicio no encontrado');
    await Servicios.borrar(s.id);
    await audit('Servicio eliminado', s.nombre);
    res.json({ ok: true });
  }));

/* ---------- Reservas ---------- */
const choque = e => { if (e.code === '23505') throw new HttpError(409, 'Ya hay una reserva a esa hora'); throw e; };
r.post('/reservas', json(2e4), ah(async (req, res) => {
  const b = validar(sReservaAdmin, req.body);
  const rv = { id: uid(), creada: ahora(), estado: 'confirmada', origen: 'manual', ...b, modalidad: b.modalidad === 'domicilio' ? 'domicilio' : 'box', consentimiento: true };
  if (!rv.nombre || !isDate(rv.fecha) || !isTime(rv.hora)) throw new HttpError(400, 'Completa nombre, fecha y hora');
  await Reservas.insertar(rv).catch(choque);
  await audit('Reserva manual creada', `${rv.nombre} · ${rv.fecha} ${rv.hora}`);
  res.status(201).json(rv);
}));
r.route('/reservas/:id').all(idParam)
  .put(json(2e4), ah(async (req, res) => {
    const rv = await Reservas.uno(req.params.id);
    if (!rv) throw new HttpError(404, 'Reserva no encontrada');
    const b = validar(sReservaEdit, req.body);
    let accion = '';
    if ('estado' in b && ['pendiente', 'confirmada', 'realizada', 'cancelada'].includes(b.estado)) { rv.estado = b.estado; accion = 'Reserva ' + b.estado; }
    if ('notaInterna' in b) rv.notaInterna = b.notaInterna;
    if ('fecha' in b && isDate(b.fecha)) rv.fecha = b.fecha;
    if ('hora' in b && isTime(b.hora)) rv.hora = b.hora;
    await Reservas.guardar(rv).catch(choque);
    if (accion) await audit(accion, `${rv.nombre} · ${rv.fecha} ${rv.hora}`);
    res.json(rv);
  }))
  .delete(ah(async (req, res) => {
    const rv = await Reservas.uno(req.params.id);
    if (!rv) throw new HttpError(404, 'Reserva no encontrada');
    await Reservas.borrar(rv.id);
    await audit('Reserva eliminada', `${rv.nombre} · ${rv.fecha} ${rv.hora}`);
    res.json({ ok: true });
  }));

/* ---------- Suscriptores ---------- */
r.route('/suscriptores/:id').all(idParam)
  .put(json(2e3), ah(async (req, res) => {
    const s = await Suscriptores.uno(req.params.id);
    if (!s) throw new HttpError(404, 'Suscriptor no encontrado');
    const b = validar(sSuscriptorEdit, req.body);
    if ('usado' in b) s.usado = b.usado;
    await Suscriptores.guardar(s);
    res.json(s);
  }))
  .delete(ah(async (req, res) => {
    const s = await Suscriptores.uno(req.params.id);
    if (!s) throw new HttpError(404, 'Suscriptor no encontrado');
    await Suscriptores.borrar(s.id);
    await audit('Suscriptor eliminado', s.correo);
    res.json({ ok: true });
  }));

/* ---------- Gift cards ---------- */
r.route('/giftcards/:id').all(idParam)
  .put(json(4e3), ah(async (req, res) => {
    const g = await GiftCards.uno(req.params.id);
    if (!g) throw new HttpError(404, 'Gift card no encontrada');
    const b = validar(sGiftEdit, req.body);
    if ('estado' in b && ['pendiente', 'emitida', 'canjeada', 'vencida', 'cancelada'].includes(b.estado)) {
      g.estado = b.estado;
      if (b.estado === 'emitida' && !g.emitida) { // vigencia de 2 meses
        g.emitida = hoy();
        const [y, mo, d] = g.emitida.split('-').map(Number);
        g.vence = new Date(Date.UTC(y, mo - 1 + 2, d)).toISOString().slice(0, 10);
      }
      await audit('Gift card ' + b.estado, g.codigo);
    }
    if ('notaInterna' in b) g.notaInterna = b.notaInterna;
    await GiftCards.guardar(g);
    res.json(g);
  }))
  .delete(ah(async (req, res) => {
    const g = await GiftCards.uno(req.params.id);
    if (!g) throw new HttpError(404, 'Gift card no encontrada');
    await GiftCards.borrar(g.id);
    await audit('Gift card eliminada', g.codigo);
    res.json({ ok: true });
  }));

/* ---------- Estadísticas ---------- */
r.get('/stats', ah(async (req, res) => {
  const n = clamp(entero(req.query.dias, 30) || 30, 7, 365);
  const fechas = [];
  for (let i = n - 1; i >= 0; i--) fechas.push(new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' }));
  const stats = await statsPorDia(fechas[0]);
  res.json({ serie: fechas.map(fecha => ({ fecha, ...(stats[fecha] || {}) })), actividad: await Actividad.ultimos(150), auditoria: await Auditoria.ultimos(150) });
}));

/* ---------- Agente de seguimiento ---------- */
r.get('/agente', ah(async (req, res) => {
  const [a, leads, reservas, seguidos, envios] = await Promise.all([getAgente(), Leads.todos(), Reservas.todos(), getSeguidos(), Envios.ultimos(100)]);
  const { smtp, ...cfg } = a;
  res.json({
    config: { ...cfg, smtp: { ...smtp, clave: smtp.clave ? '••••••' : '' } }, correoActivo: smtpListo(smtp),
    abandonados: colaAbandonos(leads, a), seguimientos: colaSeguimientos(reservas, a, seguidos), envios, leads: leads.slice(0, 200),
  });
}));
r.put('/agente', json(2e4), ah(async (req, res) => {
  const b = validar(sAgente, req.body), a = await getAgente();
  if ('activo' in b) a.activo = b.activo;
  for (const k of ['horasAbandono', 'maxRecordatorios', 'horasEntreRecordatorios', 'diasSeguimiento']) if (k in b) a[k] = clamp(entero(b[k], 0), 0, 365);
  for (const k of ['plantillaAbandono', 'plantillaSeguimiento', 'asuntoAbandono', 'asuntoSeguimiento', 'urlSitio']) if (k in b) a[k] = b[k];
  if (b.smtp) {
    const s = a.smtp;
    s.host = b.smtp.host; s.port = entero(b.smtp.port, 465) || 465; s.usuario = b.smtp.usuario; s.remitente = b.smtp.remitente;
    if (b.smtp.clave && b.smtp.clave !== '••••••') s.clave = b.smtp.clave;
  }
  await setDoc('agente', a);
  await audit('Agente de seguimiento configurado');
  res.json({ ok: true });
}));
r.post('/agente/marcar', json(2e3), ah(async (req, res) => {
  const b = validar(sMarcar, req.body);
  if (b.tipo === 'abandono') {
    const l = await Leads.uno(b.id);
    if (!l) throw new HttpError(404, 'No encontrado');
    if (b.accion === 'descartar') l.estado = 'descartado';
    else { l.recordatorios = [...(l.recordatorios || []), { fecha: ahora(), canal: 'whatsapp' }]; l.estado = 'recordado'; await registrarEnvio('abandono', 'whatsapp', l.nombre || l.telefono, 'enviado por Lydda'); }
    await Leads.guardar(l);
    await audit(b.accion === 'descartar' ? 'Carrito descartado' : 'Recordatorio de carrito enviado', l.nombre || l.telefono);
  } else if (b.tipo === 'seguimiento') {
    const seguidos = await getSeguidos(), key = b.id;
    if (b.accion === 'descartar') seguidos[key] = { ...(seguidos[key] || {}), baja: true };
    else { seguidos[key] = { ...(seguidos[key] || {}), ultimo: ahora() }; await registrarEnvio('seguimiento', 'whatsapp', key, 'enviado por Lydda'); }
    await setDoc('seguidos', seguidos);
    await audit(b.accion === 'descartar' ? 'Cliente excluido del seguimiento' : 'Seguimiento mensual enviado', key);
  } else throw new HttpError(400, 'Tipo inválido');
  res.json({ ok: true });
}));
r.post('/agente/prueba', json(2e3), ah(async (req, res) => {
  const b = validar(sPrueba, req.body), a = await getAgente();
  if (!smtpListo(a.smtp)) throw new HttpError(400, 'Completa los datos del correo (servidor, usuario, clave y remitente)');
  const para = b.para || a.smtp.usuario;
  if (!isEmail(para)) throw new HttpError(400, 'Correo de destino inválido');
  try { await enviarCorreo(a.smtp, para, 'Prueba del agente ITHAMAR', 'Si recibes este correo, el agente de seguimiento puede enviar recordatorios automáticos. 🌷'); }
  catch (e) { throw new HttpError(502, 'No se pudo enviar: ' + e.message); }
  res.json({ ok: true });
}));

/* ---------- Exportaciones y respaldo ---------- */
const csv = (res, nombre, contenido) => res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}"` }).send(contenido);
r.get('/export/suscriptores.csv', ah(async (req, res) => csv(res, 'suscriptores-ithamar.csv', toCsv(await Suscriptores.todos(),
  [['nombre', 'Nombre'], ['correo', 'Correo'], ['telefono', 'Teléfono'], ['codigo', 'Código'], [x => x.usado ? 'Sí' : 'No', 'Código usado'], [x => String(x.fecha).slice(0, 10), 'Fecha suscripción']]))));
r.get('/export/reservas.csv', ah(async (req, res) => csv(res, 'reservas-ithamar.csv', toCsv(await Reservas.todos(),
  [['fecha', 'Fecha'], ['hora', 'Hora'], ['servicio', 'Servicio'], ['modalidad', 'Modalidad'], ['estado', 'Estado'], ['nombre', 'Nombre'], ['telefono', 'Teléfono'], ['correo', 'Correo'], ['direccion', 'Dirección'], ['antecedentes', 'Antecedentes'], ['notaInterna', 'Nota interna'], ['origen', 'Origen']]))));
r.get('/backup', ah(async (req, res) => {
  const datos = await todo(), a = await getAgente();
  datos.agente = { ...a, smtp: { ...a.smtp, clave: '' } };
  res.set({ 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="respaldo-ithamar-${ahora().slice(0, 10)}.json"` }).send(JSON.stringify(datos, null, 2));
}));

/* ---------- Subir imagen (JPG, PNG o WEBP; máx. ~5 MB) → PostgreSQL ---------- */
r.post('/upload', json(7.5e6), ah(async (req, res) => {
  const b = validar(sUpload, req.body);
  const mt = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(b.dataUrl);
  if (!mt) throw new HttpError(400, 'Sube una imagen JPG, PNG o WEBP');
  const buf = Buffer.from(mt[2], 'base64');
  const ok = (mt[1] === 'jpeg' && buf[0] === 0xFF && buf[1] === 0xD8) || (mt[1] === 'png' && buf[0] === 0x89 && buf[1] === 0x50) || (mt[1] === 'webp' && buf.subarray(8, 12).toString() === 'WEBP');
  if (!ok) throw new HttpError(400, 'El archivo no es una imagen válida');
  const id = uid(), ext = mt[1] === 'jpeg' ? 'jpg' : mt[1];
  await q('INSERT INTO imagenes (id, ext, mime, datos) VALUES ($1, $2, $3, $4)', [id, ext, 'image/' + mt[1], buf]);
  res.status(201).json({ url: `/api/img/${id}.${ext}` });
}));

export default r;
