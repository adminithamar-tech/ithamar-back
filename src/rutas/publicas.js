/* API pública: la usa el sitio (sin sesión) */
import express from 'express';
import crypto from 'node:crypto';
import { limitar } from '../limites.js';
import { q, tx, Servicios, Reservas, Suscriptores, Leads, GiftCards } from '../db.js';
import { huella, uid } from '../cifrado.js';
import { CATALOGO, TIPOS, getSitio, track, range, ahora, telKey } from '../negocio.js';
import {
  HttpError, validar, entero, isEmail, isDate, isTime, idHex,
  sEvento, sGiftcard, sLead, sReserva, sSuscriptor,
} from '../validacion.js';

export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const json = limit => express.json({ limit, type: () => true });

const limiteEventos = limitar({ windowMs: 60e3, limit: 60, handler: (req, res) => res.status(429).json({ ok: false }) });
const limiteFormularios = limitar({ windowMs: 60e3, limit: 20, handler: (req, res) => res.status(429).json({ error: 'Demasiadas solicitudes seguidas. Espera un minuto e intenta de nuevo.' }) });

const r = express.Router();

r.get('/site', ah(async (req, res) => {
  const config = await getSitio();
  const servicios = await Servicios.todos('WHERE activo');
  res.json({
    config: {
      whatsapp: config.whatsapp, whatsappTexto: config.whatsappTexto, instagram: config.instagram, correo: config.correo, direccion: config.direccion,
      comuna: config.comuna, razonSocial: config.razonSocial, rut: config.rut, descuento: config.descuento, promoActiva: config.promoActiva,
      horarios: config.horarios, horariosSabado: config.horariosSabado || range(9, 13), abonoPct: config.abonoPct ?? 10, recargoDomicilio: config.recargoDomicilio ?? 5000,
      diasAtencion: config.diasAtencion, diasAnticipacion: config.diasAnticipacion, imagenes: config.imagenes || {}, testimonios: config.testimonios || [],
    },
    servicios: servicios.map(({ orden, ...s }) => s),
    categorias: CATALOGO.categorias, necesidades: CATALOGO.necesidades, complementos: CATALOGO.complementos,
    politicas: CATALOGO.politicas, negocio: CATALOGO.negocio,
  });
}));

r.post('/evento', limiteEventos, json(2e3), ah(async (req, res) => {
  const b = validar(sEvento, req.body);
  if (!TIPOS.includes(b.tipo) || ['reserva', 'suscripcion', 'giftcard', 'lead'].includes(b.tipo)) return res.status(400).json({ ok: false });
  await track(b.tipo, b.detalle);
  res.json({ ok: true });
}));

r.post('/giftcards', limiteFormularios, json(4e3), ah(async (req, res) => {
  const b = validar(sGiftcard, req.body);
  if (!b.servicio) throw new HttpError(400, 'Elige el servicio a regalar');
  const g = { id: uid(), creada: ahora(), estado: 'pendiente', ...b, codigo: 'GC-' + crypto.randomBytes(3).toString('hex').toUpperCase(), emitida: null, vence: null, notaInterna: '' };
  await GiftCards.insertar(g);
  await track('giftcard', g.servicio);
  res.status(201).json({ ok: true, codigo: g.codigo });
}));

r.post('/leads', limiteFormularios, json(8e3), ah(async (req, res) => {
  const b = validar(sLead, req.body);
  const id = idHex.safeParse(b.id).success ? b.id : null;
  const datos = {
    nombre: b.nombre, telefono: b.telefono, correo: b.correo.toLowerCase(), servicio: b.servicio, paso: b.paso, valor: entero(b.valor) || null,
    modalidad: b.modalidad === 'domicilio' ? 'domicilio' : (b.modalidad === 'box' ? 'box' : ''), origen: b.origen === 'asistente' ? 'asistente' : 'agenda',
  };
  if (!b.consentimientoContacto) throw new HttpError(400, 'Sin autorización de contacto');
  if (!datos.telefono && !isEmail(datos.correo)) throw new HttpError(400, 'Falta un teléfono o correo');
  if (datos.correo && !isEmail(datos.correo)) datos.correo = '';
  const now = ahora();
  let l = id && await Leads.uno(id);
  if (l) {
    if (l.estado === 'convertido') return res.json({ ok: true, id: l.id });
    for (const [k, v] of Object.entries(datos)) if (v) l[k] = v;
    l.actualizado = now;
    if (b.aceptaSeguimiento) l.aceptaSeguimiento = true;
    await Leads.guardar(l);
  } else {
    l = { id: uid(), creado: now, actualizado: now, estado: 'abierto', recordatorios: [], consentimientoContacto: { fecha: now }, aceptaSeguimiento: b.aceptaSeguimiento, ...datos };
    await Leads.insertar(l);
    await track('lead', datos.origen);
    await q('DELETE FROM leads WHERE id IN (SELECT id FROM leads ORDER BY creado DESC OFFSET 3000)');
  }
  res.json({ ok: true, id: l.id });
}));

r.get('/disponibilidad', ah(async (req, res) => {
  const f = String(req.query.fecha || '');
  if (!isDate(f)) throw new HttpError(400, 'Fecha inválida');
  const config = await getSitio();
  const bloqueados = (config.bloqueos || []).filter(x => x.fecha === f).map(x => x.hora);
  const { rows } = await q("SELECT hora FROM reservas WHERE fecha = $1 AND estado <> 'cancelada'", [f]);
  res.json({ ocupados: [...new Set([...rows.map(x => x.hora), ...bloqueados])] });
}));

r.post('/reservas', limiteFormularios, json(2e4), ah(async (req, res) => {
  const b = validar(sReserva, req.body);
  const rv = {
    id: uid(), creada: ahora(), estado: 'pendiente', origen: 'web', servicio: b.servicio, modalidad: b.modalidad === 'domicilio' ? 'domicilio' : 'box',
    fecha: b.fecha, hora: b.hora, nombre: b.nombre, telefono: b.telefono, correo: b.correo, direccion: b.direccion, antecedentes: b.antecedentes,
    notaInterna: '', consentimiento: b.consentimiento, valor: entero(b.valor) || null, abono: entero(b.abono) || null, codigo: b.codigo,
    aceptaSeguimiento: b.aceptaSeguimiento, leadId: idHex.safeParse(b.leadId).success ? b.leadId : '',
  };
  if (!rv.consentimiento) throw new HttpError(400, 'Debes aceptar la Política de Privacidad');
  if (!rv.nombre || !rv.telefono || !isDate(rv.fecha) || !isTime(rv.hora) || !rv.servicio) throw new HttpError(400, 'Faltan datos de la reserva');
  if (rv.modalidad === 'domicilio' && !rv.direccion) throw new HttpError(400, 'Indica la dirección');
  if (rv.correo && !isEmail(rv.correo)) throw new HttpError(400, 'Correo inválido');
  try { await Reservas.insertar(rv); }
  catch (e) { if (e.code === '23505') throw new HttpError(409, 'Ese horario acaba de ser tomado. Elige otro, por favor.'); throw e; }
  await track('reserva', rv.servicio);
  // Si venía de una reserva a medias, el contacto queda como recuperado
  const tel = telKey(rv.telefono);
  await tx(async c => {
    for (const l of await Leads.todos("WHERE estado <> 'convertido'", [], c)) {
      if (l.id === rv.leadId || (tel && telKey(l.telefono) === tel)) { l.estado = 'convertido'; l.reservaId = rv.id; l.actualizado = ahora(); await Leads.guardar(l, c); }
    }
  });
  res.status(201).json({ ok: true, id: rv.id });
}));

r.post('/suscriptores', limiteFormularios, json(1e4), ah(async (req, res) => {
  const b = validar(sSuscriptor, req.body);
  const s = { nombre: b.nombre, correo: b.correo.toLowerCase(), telefono: b.telefono };
  if (!s.nombre || !isEmail(s.correo)) throw new HttpError(400, 'Ingresa tu nombre y un correo válido');
  if (!b.aceptaPrivacidad || !b.aceptaComunicaciones) throw new HttpError(400, 'Necesitamos ambas autorizaciones');
  const { descuento } = await getSitio();
  const h = huella(s.correo);
  // Todo lo de la transacción usa su conexión (c). track() pide otra conexión del pool:
  // llamarlo dentro de la transacción bloqueaba el backend con 10+ inscripciones simultáneas.
  const nueva = await tx(async c => {
    const { rows } = await q('SELECT id FROM suscriptores WHERE correo_huella = $1 FOR UPDATE', [h], c);
    if (rows[0]) {
      const prev = await Suscriptores.uno(rows[0].id, c);
      await Suscriptores.guardar({ ...prev, ...s, actualizado: ahora() }, c);
      return false;
    }
    const fecha = ahora();
    await Suscriptores.insertar({ id: uid(), ...s, fecha, codigo: 'BIENVENIDA' + descuento, consentimiento: { privacidad: true, comunicaciones: true, fecha }, usado: false }, c, { correo_huella: h });
    return true;
  });
  if (nueva) await track('suscripcion');
  res.status(201).json({ ok: true, codigo: 'BIENVENIDA' + descuento });
}));

// Imágenes subidas desde el panel (públicas, se guardan en PostgreSQL)
r.get('/img/:archivo', ah(async (req, res) => {
  const m = /^([a-f0-9]{12})\.(jpg|png|webp)$/.exec(req.params.archivo);
  if (!m) throw new HttpError(404, 'No encontrado');
  const { rows } = await q('SELECT mime, datos FROM imagenes WHERE id = $1 AND ext = $2', [m[1], m[2]]);
  if (!rows[0]) throw new HttpError(404, 'No encontrado');
  res.set({ 'Content-Type': rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  res.send(rows[0].datos);
}));

export default r;
