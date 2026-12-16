/* Reglas del negocio compartidas por las rutas, el agente y el importador */
import crypto from 'node:crypto';
import CATALOGO from './catalogo.js';
import { CONFIG } from './config.js';
import { q, tx, getDoc, setDoc, Servicios, Actividad, Auditoria } from './db.js';
import { hashPassword, uid } from './cifrado.js';

export { CATALOGO };
export const CATS = CATALOGO.categorias.map(c => c.id);
export const NEEDS = CATALOGO.necesidades.map(n => n.id);
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(2, '0') + ':00');
export const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
export const ahora = () => new Date().toISOString();

export const IMAGENES_INICIALES = { hero: 'img/fotos/lydda-portada.webp', box: 'img/fotos/aromaterapia.webp', domicilio: 'img/fotos/domicilio.webp', nosotros: 'img/fotos/9d569315.webp' };
/** Imagen válida: un asset público del frontend (img/...) o una subida al panel (/api/img/<id>.<ext>) */
export const esImagen = v => typeof v === 'string' && !v.includes('..') && (/^img\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(v) || /^\/api\/img\/[a-f0-9]{12}\.(jpg|png|webp)$/.test(v));

export const AGENTE_DEFECTO = {
  activo: true, horasAbandono: 2, maxRecordatorios: 2, horasEntreRecordatorios: 24, diasSeguimiento: 30, urlSitio: 'https://ithamar.cl',
  plantillaAbandono: 'Hola {nombre} 🌷 Soy Lydda de ITHAMAR. Vi que estabas reservando {servicio} y no alcanzaste a terminar. ¿Te ayudo a elegir tu horario? Puedes retomarlo aquí: {link}',
  plantillaSeguimiento: 'Hola {nombre} 🌷 Ya pasó un mes desde tu última sesión de {servicio} en ITHAMAR. Tu cuerpo agradece la constancia: ¿agendamos tu próximo momento de calma? {link}',
  asuntoAbandono: 'Tu reserva en ITHAMAR quedó pendiente', asuntoSeguimiento: 'Es momento de tu pausa en ITHAMAR',
  smtp: { host: '', port: 465, usuario: '', clave: '', remitente: '' },
};

export function configInicial() {
  return {
    whatsapp: '56949064818', whatsappTexto: '+56 9 4906 4818', instagram: 'ithamar.cl',
    correo: '', direccion: 'Capellán Abarzúa 176', comuna: 'Providencia', razonSocial: '', rut: '',
    descuento: 10, promoActiva: true,
    horarios: range(9, 20), horariosSabado: range(9, 13),
    diasAtencion: [1, 2, 3, 4, 5, 6], diasAnticipacion: 21,
    abonoPct: 10, recargoDomicilio: 5000,
    imagenes: { ...IMAGENES_INICIALES },
  };
}
export const serviciosIniciales = () => CATALOGO.servicios.map((x, i) => ({ id: uid(), activo: true, orden: i + 1, necesidades: [], ...x }));

/* Versión del catálogo: al subirla, actualizarCatalogo() aplica los cambios a una base ya existente. */
export const CATALOGO_VERSION = 3;

/** Lleva una base existente a la versión actual del catálogo, sin tocar lo que la administradora editó. */
export async function actualizarCatalogo() {
  const meta = (await getDoc('meta')) || {};
  const v = meta.catalogoV ?? 2;
  if (v >= CATALOGO_VERSION) return [];
  const cambios = [];
  await tx(async c => {
    if (v < 3) {
      // v3: nueva necesidad «Quiero reducir y reafirmar» → servicios de la categoría reductivo
      for (const s of await Servicios.todos('', [], c)) {
        if (s.categoria !== 'reductivo' || (s.necesidades || []).includes('reducir')) continue;
        await Servicios.guardar({ ...s, necesidades: [...(s.necesidades || []), 'reducir'] }, c);
        cambios.push(s.nombre);
      }
    }
    await setDoc('meta', { ...meta, catalogoV: CATALOGO_VERSION }, c);
  });
  return cambios;
}

/** Crea la base con los datos iniciales si está vacía. Devuelve la clave inicial generada (si hubo). */
export async function sembrar() {
  if (await getDoc('admin')) return null;
  const generada = !CONFIG.adminClaveInicial;
  const clave = CONFIG.adminClaveInicial || crypto.randomBytes(9).toString('base64url');
  await tx(async c => {
    await setDoc('admin', { usuario: CONFIG.adminUsuarioInicial, ...hashPassword(clave), debeCambiar: true }, c);
    await setDoc('sitio', configInicial(), c);
    await setDoc('agente', structuredClone(AGENTE_DEFECTO), c);
    await setDoc('seguidos', {}, c);
    await setDoc('meta', { catalogoV: CATALOGO_VERSION }, c);
    for (const s of serviciosIniciales()) await Servicios.insertar(s, c);
  });
  return { usuario: CONFIG.adminUsuarioInicial, clave, generada };
}

export const getSitio = async c => (await getDoc('sitio', c)) || configInicial();
export async function getAgente(c) {
  const a = { ...structuredClone(AGENTE_DEFECTO), ...((await getDoc('agente', c)) || {}) };
  a.smtp = { ...AGENTE_DEFECTO.smtp, ...(a.smtp || {}) };
  return a;
}
export const getSeguidos = async c => (await getDoc('seguidos', c)) || {};

/* ---------- Medición anónima y auditoría ---------- */
export const TIPOS = ['visita', 'promo_abierta', 'promo_cerrada', 'agenda_inicio', 'servicio_elegido', 'whatsapp_click', 'empresas_click', 'puerta_box', 'puerta_domicilio', 'puerta_regalo', 'instagram_click', 'privacidad_abierta', 'reserva', 'suscripcion', 'giftcard', 'asistente_inicio', 'asistente_resultado', 'lead'];

let ultimaLimpiezaStats = '';
export async function track(tipo, detalle = '') {
  const d = hoy(), claves = [tipo, ...(detalle ? [tipo + ':' + detalle] : [])];
  for (const k of claves) {
    await q(`INSERT INTO stats_diarias (fecha, clave, n) VALUES ($1, $2, 1)
             ON CONFLICT (fecha, clave) DO UPDATE SET n = stats_diarias.n + 1`, [d, k]);
  }
  await Actividad.agregar({ fecha: ahora(), tipo, detalle });
  if (ultimaLimpiezaStats !== d) { // una vez al día: conservar 400 días
    ultimaLimpiezaStats = d;
    const limite = new Date(Date.now() - 400 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
    await q('DELETE FROM stats_diarias WHERE fecha < $1', [limite]);
  }
}
export const audit = (accion, detalle = '', c) => Auditoria.agregar({ fecha: ahora(), accion, detalle }, c);

export async function statsPorDia(desde) {
  const r = await q('SELECT fecha, clave, n FROM stats_diarias WHERE fecha >= $1', [desde]);
  const out = {};
  for (const { fecha, clave, n } of r.rows) (out[fecha] ||= {})[clave] = n;
  return out;
}

/* ---------- CSV (con protección contra inyección de fórmulas) ---------- */
export function toCsv(rows, cols) {
  const qv = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return '﻿' + [cols.map(c => qv(c[1])).join(';'), ...rows.map(r => cols.map(c => qv(typeof c[0] === 'function' ? c[0](r) : r[c[0]])).join(';'))].join('\n');
}

export const telKey = t => String(t || '').replace(/\D/g, '').slice(-8);
