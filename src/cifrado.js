/*
 * Cifrado de la información guardada en PostgreSQL: AES-256-GCM.
 * Formato del bytea: versión (1 byte) | iv (12) | etiqueta GCM (16) | texto cifrado.
 * La etiqueta GCM detecta cualquier alteración del dato guardado.
 */
import crypto from 'node:crypto';
import { CONFIG } from './config.js';

const VERSION = 1;
const CLAVE = CONFIG.encryptionKey;
// Clave independiente para huellas (HMAC), derivada de la principal con HKDF
const CLAVE_HMAC = Buffer.from(crypto.hkdfSync('sha256', CLAVE, Buffer.alloc(0), 'ithamar:hmac:v1', 32));

export function cifrar(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', CLAVE, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj ?? null), 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), ct]);
}

export function descifrar(buf) {
  if (!buf) return null;
  if (buf[0] !== VERSION) throw new Error('Versión de cifrado desconocida');
  const d = crypto.createDecipheriv('aes-256-gcm', CLAVE, buf.subarray(1, 13));
  d.setAuthTag(buf.subarray(13, 29));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(29)), d.final()]).toString('utf8'));
}

/** Huella estable (no reversible) para buscar sin descifrar, p. ej. correos repetidos */
export const huella = v => crypto.createHmac('sha256', CLAVE_HMAC).update(String(v)).digest('hex');
export const sha256 = v => crypto.createHash('sha256').update(String(v)).digest('hex');
export const uid = () => crypto.randomBytes(6).toString('hex');

export function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
export function checkPassword(pw, { salt, hash } = {}) {
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(pw, salt, 64), ref = Buffer.from(hash, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}
