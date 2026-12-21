/*
 * PostgreSQL: conexión, esquema y repositorios.
 * Regla: los datos personales y de negocio van en la columna `datos` (JSON cifrado con AES-256-GCM).
 * En claro solo quedan metadatos operativos: ids, fechas, horas, estados, orden y contadores anónimos.
 */
import pg from 'pg';
import { CONFIG } from './config.js';
import { cifrar, descifrar } from './cifrado.js';

export const pool = new pg.Pool({
  connectionString: CONFIG.databaseUrl,
  ssl: CONFIG.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  // Si el pool se agota, fallar con error en 10 s en vez de esperar para siempre,
  // y cortar transacciones abandonadas a los 30 s para que no retengan conexiones.
  connectionTimeoutMillis: 10_000,
  idle_in_transaction_session_timeout: 30_000,
});
pool.on('error', e => console.error('PostgreSQL:', e.message));

export const q = (text, params, c = pool) => c.query(text, params);
export async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

export async function migrar() {
  await q(`
    CREATE TABLE IF NOT EXISTS config (clave text PRIMARY KEY, datos bytea NOT NULL, actualizado timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS servicios (id text PRIMARY KEY, orden integer NOT NULL DEFAULT 0, activo boolean NOT NULL DEFAULT true, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS reservas (id text PRIMARY KEY, fecha text NOT NULL, hora text NOT NULL, estado text NOT NULL, creada text NOT NULL, datos bytea NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS reservas_horario_unico ON reservas (fecha, hora) WHERE estado <> 'cancelada';
    CREATE INDEX IF NOT EXISTS reservas_fecha ON reservas (fecha);
    CREATE TABLE IF NOT EXISTS suscriptores (id text PRIMARY KEY, correo_huella text NOT NULL UNIQUE, fecha text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS leads (id text PRIMARY KEY, estado text NOT NULL, creado text NOT NULL, actualizado text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS giftcards (id text PRIMARY KEY, estado text NOT NULL, creada text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS stats_diarias (fecha text NOT NULL, clave text NOT NULL, n integer NOT NULL DEFAULT 0, PRIMARY KEY (fecha, clave));
    CREATE TABLE IF NOT EXISTS actividad (id bigserial PRIMARY KEY, fecha text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS auditoria (id bigserial PRIMARY KEY, fecha text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS envios (id bigserial PRIMARY KEY, fecha text NOT NULL, datos bytea NOT NULL);
    CREATE TABLE IF NOT EXISTS imagenes (id text PRIMARY KEY, ext text NOT NULL, mime text NOT NULL, datos bytea NOT NULL, creada timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS sesiones (token_hash text PRIMARY KEY, expira timestamptz NOT NULL);
  `);
}

/* ---------- Documentos de configuración (cifrados) ---------- */
export async function getDoc(clave, c) {
  const r = await q('SELECT datos FROM config WHERE clave = $1', [clave], c);
  return r.rows[0] ? descifrar(r.rows[0].datos) : null;
}
export async function setDoc(clave, obj, c) {
  await q(`INSERT INTO config (clave, datos) VALUES ($1, $2)
           ON CONFLICT (clave) DO UPDATE SET datos = EXCLUDED.datos, actualizado = now()`, [clave, cifrar(obj)], c);
  return obj;
}

/* ---------- Colecciones: columnas en claro + resto cifrado ---------- */
function coleccion(tabla, columnas, orden) {
  const cols = ['id', ...columnas];
  const aObj = row => ({ ...descifrar(row.datos), ...Object.fromEntries(cols.map(k => [k, row[k]])) });
  const separar = obj => {
    const datos = { ...obj };
    cols.forEach(k => delete datos[k]);
    return [cols.map(k => obj[k]), cifrar(datos)];
  };
  return {
    async todos(where = '', params = [], c) {
      const r = await q(`SELECT * FROM ${tabla} ${where} ORDER BY ${orden}`, params, c);
      return r.rows.map(aObj);
    },
    async uno(id, c) {
      const r = await q(`SELECT * FROM ${tabla} WHERE id = $1`, [id], c);
      return r.rows[0] ? aObj(r.rows[0]) : null;
    },
    async insertar(obj, c, extra = {}) {
      const [vals, datos] = separar(obj);
      const ks = [...cols, ...Object.keys(extra), 'datos'];
      const vs = [...vals, ...Object.values(extra), datos];
      await q(`INSERT INTO ${tabla} (${ks.join(',')}) VALUES (${vs.map((_, i) => '$' + (i + 1)).join(',')})`, vs, c);
      return obj;
    },
    async guardar(obj, c, extra = {}) {
      const [vals, datos] = separar(obj);
      const ks = [...columnas, ...Object.keys(extra), 'datos'];
      const vs = [...vals.slice(1), ...Object.values(extra), datos];
      await q(`UPDATE ${tabla} SET ${ks.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [obj.id, ...vs], c);
      return obj;
    },
    async borrar(id, c) { await q(`DELETE FROM ${tabla} WHERE id = $1`, [id], c); },
    async contar(c) { return Number((await q(`SELECT count(*) FROM ${tabla}`, [], c)).rows[0].count); },
  };
}

export const Servicios = coleccion('servicios', ['orden', 'activo'], 'orden, id');
export const Reservas = coleccion('reservas', ['fecha', 'hora', 'estado', 'creada'], 'fecha, hora');
export const Suscriptores = coleccion('suscriptores', ['fecha'], 'fecha');
export const Leads = coleccion('leads', ['estado', 'creado', 'actualizado'], 'creado DESC');
export const GiftCards = coleccion('giftcards', ['estado', 'creada'], 'creada DESC');

/* ---------- Registros con retención (actividad, auditoría, envíos) ---------- */
function registro(tabla, max) {
  return {
    async agregar(obj, c) {
      await q(`INSERT INTO ${tabla} (fecha, datos) VALUES ($1, $2)`, [obj.fecha, cifrar(obj)], c);
      await q(`DELETE FROM ${tabla} WHERE id <= (SELECT id FROM ${tabla} ORDER BY id DESC OFFSET $1 LIMIT 1)`, [max], c);
    },
    async ultimos(n = max, c) {
      const r = await q(`SELECT datos FROM ${tabla} ORDER BY id DESC LIMIT $1`, [n], c);
      return r.rows.map(x => descifrar(x.datos));
    },
  };
}
export const Actividad = registro('actividad', 600);
export const Auditoria = registro('auditoria', 600);
export const Envios = registro('envios', 500);
