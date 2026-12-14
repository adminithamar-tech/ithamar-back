/*
 * Importa el respaldo del sistema anterior (data/db.json) a PostgreSQL, cifrando los datos.
 *   npm run importar -- ruta/a/db.json [--reemplazar]
 * Si junto al db.json existe la carpeta uploads/, también importa esas fotos y actualiza sus rutas.
 * --reemplazar vacía la base antes de importar (borra todo lo que tenga).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pool, q, tx, migrar, getDoc, setDoc, Servicios, Reservas, Suscriptores, Leads, GiftCards, Actividad, Auditoria, Envios } from '../src/db.js';
import { huella, uid } from '../src/cifrado.js';
import { configInicial, AGENTE_DEFECTO, serviciosIniciales } from '../src/negocio.js';

const args = process.argv.slice(2);
const archivo = args.find(a => !a.startsWith('--'));
const reemplazar = args.includes('--reemplazar');
if (!archivo || !fs.existsSync(archivo)) { console.error('Uso: npm run importar -- ruta/a/db.json [--reemplazar]'); process.exit(1); }

const db = JSON.parse(fs.readFileSync(archivo, 'utf8'));
await migrar();
if (await getDoc('admin')) {
  if (!reemplazar) { console.error('La base de datos ya tiene información. Usa --reemplazar para vaciarla e importar (se borra todo lo actual).'); process.exit(1); }
}

// Fotos subidas en el sistema anterior: img/uploads/<archivo> → /api/img/<id>.<ext>
const dirUploads = path.join(path.dirname(path.resolve(archivo)), 'uploads');
const mapaImg = {};
const rutaImg = v => mapaImg[v] || v;

const resumen = {};
const contar = (k, n = 1) => { resumen[k] = (resumen[k] || 0) + n; };
const iso = v => (v ? new Date(v).toISOString() : new Date().toISOString());

try {
await tx(async c => {
  // Dentro de la transacción: si algo falla, la base queda exactamente como estaba
  if (reemplazar) await q('TRUNCATE config, servicios, reservas, suscriptores, leads, giftcards, stats_diarias, actividad, auditoria, envios, imagenes, sesiones', [], c);
  if (fs.existsSync(dirUploads)) {
    for (const f of fs.readdirSync(dirUploads)) {
      const m = /\.(jpe?g|png|webp)$/i.exec(f); if (!m) continue;
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase(), id = uid();
      await q('INSERT INTO imagenes (id, ext, mime, datos) VALUES ($1, $2, $3, $4)', [id, ext, ext === 'jpg' ? 'image/jpeg' : 'image/' + ext, fs.readFileSync(path.join(dirUploads, f))], c);
      mapaImg['img/uploads/' + f] = `/api/img/${id}.${ext}`; contar('imágenes');
    }
  }

  if (!db.admin?.hash) throw new Error('El respaldo no tiene los datos de acceso del panel (admin).');
  await setDoc('admin', { usuario: db.admin.usuario || 'ithamar', salt: db.admin.salt, hash: db.admin.hash, debeCambiar: !!db.admin.debeCambiar }, c);
  const sitio = { ...configInicial(), ...(db.config || {}) };
  if (sitio.imagenes) for (const k of Object.keys(sitio.imagenes)) sitio.imagenes[k] = rutaImg(sitio.imagenes[k]);
  await setDoc('sitio', sitio, c);
  const ag = { ...structuredClone(AGENTE_DEFECTO), ...(db.agente || {}) };
  ag.smtp = { ...AGENTE_DEFECTO.smtp, ...(db.agente?.smtp || {}) };
  await setDoc('agente', ag, c);
  await setDoc('seguidos', db.seguidos || {}, c);
  await setDoc('meta', { catalogoV: db.catalogoV || 2 }, c);

  const servicios = db.servicios?.length ? db.servicios : serviciosIniciales();
  for (const [i, s] of servicios.entries()) { await Servicios.insertar({ ...s, id: s.id || uid(), orden: Number(s.orden) || i + 1, activo: s.activo !== false, imagen: rutaImg(s.imagen) }, c); contar('servicios'); }

  const choques = [];
  for (const r of db.reservas || []) {
    try { await q('SAVEPOINT r', [], c); await Reservas.insertar({ ...r, creada: iso(r.creada), estado: r.estado || 'pendiente' }, c); await q('RELEASE SAVEPOINT r', [], c); contar('reservas'); }
    catch (e) { if (e.code !== '23505') throw e; await q('ROLLBACK TO SAVEPOINT r', [], c); choques.push(r); }
  }
  if (choques.length) {
    throw new Error('Hay reservas activas en el mismo día y hora (el sistema nuevo no lo permite). Cancela o mueve una de cada par en el sistema anterior y vuelve a importar:\n'
      + choques.map(r => `  · ${r.fecha} ${r.hora} — ${r.nombre} (${r.servicio})`).join('\n'));
  }
  for (const s of db.suscriptores || []) {
    const correo = String(s.correo || '').toLowerCase();
    const h = huella(correo);
    if ((await q('SELECT 1 FROM suscriptores WHERE correo_huella = $1', [h], c)).rows[0]) continue; // correo repetido
    await Suscriptores.insertar({ ...s, id: s.id || uid(), correo, fecha: iso(s.fecha) }, c, { correo_huella: h });
    contar('suscriptores');
  }
  for (const l of db.leads || []) { await Leads.insertar({ ...l, recordatorios: l.recordatorios || [], creado: iso(l.creado), actualizado: iso(l.actualizado || l.creado), estado: l.estado || 'abierto' }, c); contar('contactos (leads)'); }
  for (const g of db.giftcards || []) { await GiftCards.insertar({ ...g, creada: iso(g.creada), estado: g.estado || 'pendiente' }, c); contar('gift cards'); }

  for (const [fecha, claves] of Object.entries(db.stats || {})) for (const [clave, n] of Object.entries(claves)) {
    await q('INSERT INTO stats_diarias (fecha, clave, n) VALUES ($1, $2, $3) ON CONFLICT (fecha, clave) DO UPDATE SET n = EXCLUDED.n', [fecha, clave, Number(n) || 0], c);
  }
  // Los registros se guardan del más antiguo al más nuevo (el original los tenía al revés)
  for (const x of [...(db.actividad || [])].reverse()) await Actividad.agregar(x, c);
  for (const x of [...(db.auditoria || [])].reverse()) await Auditoria.agregar(x, c);
  for (const x of [...(db.envios || [])].reverse()) await Envios.agregar(x, c);
  contar('registros de actividad', (db.actividad || []).length);
});
} catch (e) {
  console.error('\n  ✖ No se importó nada (la base quedó como estaba):\n  ' + e.message + '\n');
  await pool.end(); process.exit(1);
}

console.log('\n  ✓ Importación completa (datos cifrados en PostgreSQL):');
for (const [k, n] of Object.entries(resumen)) console.log(`    ${k}: ${n}`);
console.log('  El usuario y la clave del panel son los mismos del sistema anterior.\n');
await pool.end();
