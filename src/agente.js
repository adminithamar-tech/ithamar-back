/* Agente de seguimiento: reservas sin terminar y recordatorio mensual, por correo (Nodemailer) o WhatsApp asistido */
import nodemailer from 'nodemailer';
import { Leads, Reservas, Envios, setDoc } from './db.js';
import { getAgente, getSeguidos, hoy, ahora, telKey } from './negocio.js';

const horas = iso => (Date.now() - new Date(iso).getTime()) / 36e5;
const plantilla = (t, d) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => d[k] ?? '');
const linkAgenda = a => (a.urlSitio || '').replace(/\/$/, '') + '/#agenda';
export function waLink(tel, texto) {
  let n = String(tel || '').replace(/\D/g, '');
  if (n.length === 9) n = '56' + n; if (n.length === 8) n = '569' + n;
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : '';
}

export function colaAbandonos(leads, a) {
  return leads.filter(l => ['abierto', 'recordado'].includes(l.estado) && horas(l.actualizado) >= a.horasAbandono && (l.recordatorios || []).length < a.maxRecordatorios
    && (!(l.recordatorios || []).length || horas(l.recordatorios.at(-1).fecha) >= a.horasEntreRecordatorios))
    .map(l => { const msg = plantilla(a.plantillaAbandono, { nombre: (l.nombre || '').split(' ')[0], servicio: l.servicio || 'tu sesión', link: linkAgenda(a) }); return { ...l, mensaje: msg, whatsapp: waLink(l.telefono, msg) }; });
}

export function colaSeguimientos(reservas, a, seguidos) {
  const porCliente = new Map();
  const clave = r => telKey(r.telefono) || r.correo;
  reservas.filter(r => r.aceptaSeguimiento && ['realizada', 'confirmada'].includes(r.estado)).forEach(r => {
    const key = clave(r); if (!key) return;
    const prev = porCliente.get(key); if (!prev || prev.fecha < r.fecha) porCliente.set(key, r);
  });
  const hoyD = hoy(), out = [];
  porCliente.forEach((r, key) => {
    const s = seguidos[key] || {}; if (s.baja) return;
    const dias = (new Date(hoyD) - new Date(r.fecha)) / 864e5; if (dias < a.diasSeguimiento) return;
    if (s.ultimo && horas(s.ultimo) < a.diasSeguimiento * 24) return;
    if (reservas.some(x => clave(x) === key && x.fecha > r.fecha && x.estado !== 'cancelada')) return;
    const servicio = String(r.servicio || '').split(' · ')[0];
    const msg = plantilla(a.plantillaSeguimiento, { nombre: (r.nombre || '').split(' ')[0], servicio, link: linkAgenda(a) });
    out.push({ id: key, nombre: r.nombre, telefono: r.telefono, correo: r.correo, servicio, ultimaVisita: r.fecha, dias: Math.round(dias), mensaje: msg, whatsapp: waLink(r.telefono, msg) });
  });
  return out;
}

export const registrarEnvio = (tipo, canal, a, estado) => Envios.agregar({ fecha: ahora(), tipo, canal, a, estado });
export const smtpListo = s => !!(s.host && s.usuario && s.clave && s.remitente);

export async function enviarCorreo(smtp, para, asunto, texto) {
  const port = Number(smtp.port) || 465;
  const t = nodemailer.createTransport({
    host: smtp.host, port, secure: port === 465, auth: { user: smtp.usuario, pass: smtp.clave },
    connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 20000,
  });
  await t.sendMail({ from: smtp.remitente, sender: smtp.usuario, to: para, subject: asunto, text: texto });
}

export async function cicloAgente() {
  const a = await getAgente();
  if (!a.activo || !smtpListo(a.smtp)) return;
  const leads = await Leads.todos();
  for (const l of colaAbandonos(leads, a)) {
    if (!l.correo) continue;
    try {
      await enviarCorreo(a.smtp, l.correo, a.asuntoAbandono, l.mensaje);
      const real = await Leads.uno(l.id);
      if (real) { real.recordatorios = [...(real.recordatorios || []), { fecha: ahora(), canal: 'correo' }]; real.estado = 'recordado'; await Leads.guardar(real); }
      await registrarEnvio('abandono', 'correo', l.correo, 'enviado');
    } catch (e) { await registrarEnvio('abandono', 'correo', l.correo, 'error: ' + e.message); }
  }
  const seguidos = await getSeguidos();
  for (const c of colaSeguimientos(await Reservas.todos(), a, seguidos)) {
    if (!c.correo) continue;
    try {
      await enviarCorreo(a.smtp, c.correo, a.asuntoSeguimiento, c.mensaje);
      seguidos[c.id] = { ...(seguidos[c.id] || {}), ultimo: ahora() };
      await setDoc('seguidos', seguidos);
      await registrarEnvio('seguimiento', 'correo', c.correo, 'enviado');
    } catch (e) { await registrarEnvio('seguimiento', 'correo', c.correo, 'error: ' + e.message); }
  }
}
