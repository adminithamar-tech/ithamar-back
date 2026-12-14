# ITHAMAR · Backend (API)

API del sitio y del panel de administración de ITHAMAR, más el agente de seguimiento (recordatorios por correo).

**Stack:** Node.js 20+ · Express 4 · PostgreSQL (`pg`) · Zod 4 · Helmet · express-rate-limit · Nodemailer · dotenv.
Toda la información de negocio y los datos personales se guardan **cifrados con AES-256-GCM** en PostgreSQL.

## Puesta en marcha local

```bash
npm install
cp .env.example .env      # completa DATABASE_URL y ENCRYPTION_KEY
npm run dev               # reinicia solo al guardar cambios (o: npm start)
```

La API queda en `http://localhost:3000/api`. Al arrancar por primera vez crea las tablas, carga el catálogo
y muestra en consola el usuario del panel. Para la clave inicial define `ADMIN_CLAVE_INICIAL`; si la dejas vacía,
se genera una al azar y se muestra **una sola vez**. El panel obliga a cambiarla al entrar.

Para trabajar con el frontend, levanta este backend y luego `npm run dev` en el frontend (Vite redirige `/api` al puerto 3000).

## Variables de entorno

Están documentadas en [.env.example](.env.example). Las obligatorias son `DATABASE_URL` y `ENCRYPTION_KEY`.

> ⚠️ **Respalda la `ENCRYPTION_KEY`** en un gestor de contraseñas. Sin ella, los datos guardados no se pueden leer.
> No la cambies en una base que ya tiene datos.

## Cómo se guardan los datos

| Tabla | En claro (para buscar y ordenar) | Cifrado (`datos`) |
|---|---|---|
| `reservas` | id, fecha, hora, estado, creada | servicio, cliente, contacto, antecedentes de salud, valores, notas |
| `suscriptores` | id, fecha, huella HMAC del correo | nombre, correo, teléfono, código, consentimientos |
| `leads`, `giftcards` | id, estado, fechas | todo lo demás |
| `servicios` | id, orden, visible | nombre, precios, textos |
| `config` | clave | configuración del sitio, acceso al panel, agente y SMTP |
| `actividad`, `auditoria`, `envios` | fecha | detalle |
| `stats_diarias` | contadores anónimos de visitas y clics | — |
| `imagenes` | fotos subidas desde el panel (son públicas) | — |

El índice único de `reservas (fecha, hora)` impide que dos personas tomen el mismo horario al mismo tiempo.

## Migrar desde la versión anterior (db.json)

```bash
npm run importar -- ruta/a/data/db.json            # en una base vacía
npm run importar -- ruta/a/data/db.json --reemplazar   # vacía la base y luego importa
```

Importa reservas, suscriptores, gift cards, contactos, estadísticas, el acceso al panel (mismo usuario y clave)
y las fotos de `data/uploads/`. Si algo falla, no se importa nada.

## Despliegue en Railway

1. Crea un proyecto y agrega **PostgreSQL**.
2. Crea un servicio desde el repositorio `ithamar-back` y define:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `ENCRYPTION_KEY` (generada una vez; ver `.env.example`)
   - `TRUST_PROXY=1`
   - `ADMIN_CLAVE_INICIAL` (o revisa los registros del primer arranque)
3. Elige cómo publicar el frontend:
   - **Un solo servicio:** compila el frontend y apunta `FRONT_DIST` a su carpeta `dist`. El backend sirve sitio, panel y API desde el mismo dominio.
   - **Servicios separados:** publica el frontend con `VITE_API_URL=https://api.ithamar.cl` y aquí define `ALLOWED_ORIGINS=https://ithamar.cl,https://www.ithamar.cl`.
     Usa un **subdominio del mismo sitio** (por ejemplo `api.ithamar.cl`): la cookie de sesión del panel es `SameSite=Lax` y no viaja entre dominios distintos.

## Seguridad incluida

- Cabeceras de seguridad con Helmet (CSP, anti-iframe, HSTS detrás de HTTPS).
- Límite de intentos: 5 fallos de login cada 15 minutos por IP; formularios públicos 20/min; eventos 60/min.
- Validación con Zod de todo lo que entra, con mensajes en español.
- Sesiones del panel en PostgreSQL (solo se guarda el hash del token), cookie `HttpOnly`; cambiar la clave cierra las demás sesiones.
- CSV exportados protegidos contra inyección de fórmulas.

Sitio creado por [RiDs](https://www.rids.cl).
