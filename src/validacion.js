/*
 * Validación con Zod de todo lo que llega a la API.
 * Los esquemas validan tipos y largos; las reglas de negocio (campos obligatorios,
 * consentimientos, etc.) se revisan en cada ruta con sus mensajes propios.
 */
import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const ETIQUETAS = {
  nombre: 'nombre', telefono: 'teléfono', correo: 'correo', direccion: 'dirección', antecedentes: 'antecedentes', servicio: 'servicio',
  notaInterna: 'nota interna', dedicatoria: 'dedicatoria', para: 'para', de: 'de', descripcion: 'descripción', incluye: 'incluye',
  zonas: 'zonas', idealPara: 'ideal para', nota: 'nota', destacado: 'etiqueta destacada', clave: 'clave', usuario: 'usuario',
  texto: 'texto', imagen: 'imagen', dataUrl: 'imagen',
};

/** Valida `datos` con `esquema`; si falla lanza 400 con un mensaje claro en español */
export function validar(esquema, datos) {
  const r = esquema.safeParse(datos ?? {});
  if (r.success) return r.data;
  const is = r.error.issues[0];
  const campo = is.path.filter(p => typeof p === 'string').at(-1);
  const nombre = ETIQUETAS[campo] || campo || 'dato';
  let msg = `El campo «${nombre}» no es válido`;
  if (is.code === 'too_big' && is.origin === 'string') msg = `El campo «${nombre}» es demasiado largo (máximo ${is.maximum} caracteres)`;
  else if (is.code === 'too_big') msg = `Demasiados elementos en «${nombre}»`;
  throw new HttpError(400, msg);
}

/* ---------- Tipos base ---------- */
// Texto: acepta null/undefined como vacío, recorta espacios y limita el largo
export const txt = max => z.preprocess(v => (v == null ? '' : typeof v === 'object' ? v : String(v).trim()), z.string().max(max));
// Número que llega como número o texto (los formularios mandan strings)
export const num = z.union([z.number(), z.string().max(20), z.null()]);
// Valor de verdad como en el original (!!valor)
export const bool = z.unknown().optional().transform(Boolean);
// Solo `true` literal cuenta como consentimiento
export const siExplicito = z.unknown().optional().transform(v => v === true);
export const idHex = z.string().regex(/^[a-f0-9]{12}$/);

/** parseInt como el original: devuelve `def` si no es un número */
export const entero = (v, def = null) => { const n = parseInt(v, 10); return Number.isNaN(n) ? def : n; };
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isTime = v => /^\d{2}:\d{2}$/.test(v);

/* ---------- Esquemas públicos ---------- */
export const sEvento = z.object({ tipo: txt(40), detalle: txt(60) });

export const sGiftcard = z.object({ servicio: txt(80), para: txt(80), de: txt(80), dedicatoria: txt(300) });

export const sLead = z.object({
  id: z.unknown().optional(), nombre: txt(100), telefono: txt(30), correo: txt(120), servicio: txt(200), paso: txt(40),
  valor: num.optional(), modalidad: txt(20), origen: txt(20),
  consentimientoContacto: siExplicito, aceptaSeguimiento: siExplicito,
});

export const sReserva = z.object({
  servicio: txt(200), modalidad: txt(20), fecha: txt(10), hora: txt(5), nombre: txt(100), telefono: txt(30), correo: txt(120),
  direccion: txt(200), antecedentes: txt(1000), consentimiento: siExplicito, valor: num.optional(), abono: num.optional(),
  codigo: txt(30), aceptaSeguimiento: siExplicito, leadId: z.unknown().optional(),
});

export const sSuscriptor = z.object({
  nombre: txt(100), correo: txt(120), telefono: txt(30), aceptaPrivacidad: siExplicito, aceptaComunicaciones: siExplicito,
});

/* ---------- Esquemas del panel ---------- */
export const sLogin = z.object({ usuario: txt(60), clave: txt(200) });
export const sPassword = z.object({ actual: txt(200), nueva: txt(200), nuevoUsuario: txt(60) });

const horas = z.array(txt(5)).max(48);
export const sConfig = z.object({
  whatsapp: txt(20).optional(), whatsappTexto: txt(200).optional(), instagram: txt(200).optional(), correo: txt(200).optional(),
  direccion: txt(200).optional(), comuna: txt(200).optional(), razonSocial: txt(200).optional(), rut: txt(200).optional(),
  descuento: num.optional(), promoActiva: bool.optional(), horarios: horas.optional(), horariosSabado: horas.optional(),
  abonoPct: num.optional(), recargoDomicilio: num.optional(), diasAtencion: z.array(num).max(7).optional(), diasAnticipacion: num.optional(),
  imagenes: z.record(z.string(), z.unknown()).optional(),
  testimonios: z.array(z.object({ nombre: txt(60), servicio: txt(80), texto: txt(500) })).max(30).optional(),
  bloqueos: z.array(z.object({ fecha: txt(10), hora: txt(5) })).max(2000).optional(),
});

const sOpcion = z.object({ nombre: txt(80), duracion: txt(40), precio: num.optional(), pack3: num.optional(), pack6: num.optional() });
export const sServicio = z.object({
  nombre: txt(100).optional(), categoria: txt(40).optional(), imagen: txt(200).optional(), descripcion: txt(900).optional(),
  duracion: txt(40).optional(), incluye: txt(200).optional(), zonas: txt(400).optional(), idealPara: txt(500).optional(),
  nota: txt(900).optional(), destacado: txt(40).optional(), precio: num.optional(), activo: bool.optional(), desde: bool.optional(),
  soloCasaMora: bool.optional(), tipo: txt(20).optional(), orden: num.optional(),
  necesidades: z.array(txt(40)).max(20).optional(), opciones: z.array(sOpcion).max(50).optional(),
});

export const sReservaAdmin = z.object({
  servicio: txt(200), modalidad: txt(20), fecha: txt(10), hora: txt(5), nombre: txt(100), telefono: txt(30), correo: txt(120),
  direccion: txt(200), antecedentes: txt(1000), notaInterna: txt(1000),
});
export const sReservaEdit = z.object({ estado: txt(20).optional(), notaInterna: txt(1000).optional(), fecha: txt(10).optional(), hora: txt(5).optional() });
export const sSuscriptorEdit = z.object({ usado: bool.optional() });
export const sGiftEdit = z.object({ estado: txt(20).optional(), notaInterna: txt(500).optional() });

export const sAgente = z.object({
  activo: bool.optional(), horasAbandono: num.optional(), maxRecordatorios: num.optional(), horasEntreRecordatorios: num.optional(), diasSeguimiento: num.optional(),
  plantillaAbandono: txt(1000).optional(), plantillaSeguimiento: txt(1000).optional(), asuntoAbandono: txt(1000).optional(),
  asuntoSeguimiento: txt(1000).optional(), urlSitio: txt(1000).optional(),
  smtp: z.object({ host: txt(120), port: num.optional(), usuario: txt(120), clave: txt(200), remitente: txt(160) }).optional(),
});
export const sMarcar = z.object({ tipo: txt(20), id: txt(60), accion: txt(20) });
export const sPrueba = z.object({ para: txt(120) });
export const sUpload = z.object({ dataUrl: z.string().max(7.4e6) });
