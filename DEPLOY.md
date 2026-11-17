# Despliegue — Moka Tcg (Etapas 2 y 3)

Moka Tcg se despliega en **dos servicios gratuitos**:

| Pieza | Servicio | Para qué |
|-------|----------|----------|
| Base de datos | **MongoDB Atlas** (plan gratuito M0) | Guarda usuarios, productos y pedidos de forma **persistente** |
| Backend + frontend | **Render** (plan gratuito) | Un solo servidor Express que expone la API REST (`/api/...`) **y** sirve el frontend estático (`index.html`, `checkout.html`, `cuenta.html`, `admin.html`) |

En la Etapa 1 la base era SQLite en el disco del servicio, que en el plan gratuito se borraba en
cada reinicio. Con Atlas los datos **sobreviven** a los reinicios y a los redespliegues.

Tiempo estimado: entre 15 y 20 minutos. Se necesita una cuenta de GitHub (con este repositorio
subido), una de MongoDB Atlas y una de Render.

---

## Paso 1 — Crear la base de datos en MongoDB Atlas

1. Entra a [mongodb.com/atlas](https://www.mongodb.com/atlas) y crea una cuenta (puedes usar tu
   cuenta de Google).
2. Crea un clúster gratuito: **Create → Deploy a database → M0 (Free)**. Elige un proveedor
   (AWS) y la región más cercana a ti (por ejemplo, São Paulo).
3. **Database Access → Add New Database User.** Elige autenticación por contraseña, un nombre
   (por ejemplo `moka_app`) y una contraseña (usa *Autogenerate Secure Password* y **cópiala**).
   Como rol, elige *Read and write to any database*.
4. **Network Access → Add IP Address → Allow access from anywhere (`0.0.0.0/0`).** Es necesario
   porque el plan gratuito de Render no tiene una IP fija de salida. La base sigue protegida por
   usuario, contraseña y TLS.
5. **Database → Connect → Drivers → Node.js** y copia la cadena de conexión. Tiene esta forma:

   ```
   mongodb+srv://moka_app:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```

   Reemplaza `<password>` por la contraseña del paso 3. Si la contraseña tiene caracteres
   especiales (`@`, `:`, `/`, `#`…), escríbelos codificados (por ejemplo, `@` es `%40`).

> **Esa cadena contiene la contraseña de tu base de datos: nunca la subas a GitHub.** Va solo en
> variables de entorno (el archivo `.env` está en `.gitignore`).

No hace falta crear colecciones ni cargar datos a mano: al arrancar, el servidor crea las
colecciones con sus validadores e índices y, si la base está vacía, carga los datos de ejemplo
(`AUTO_SEED=true`).

### Probar la conexión desde tu computador (opcional, recomendado)

```bash
cd backend
npm install
cp .env.example .env            # y pega tu cadena en MONGODB_URI
npm start                       # debe decir: [db] Conectado a MongoDB (base "moka_tcg")
```

Abre `http://localhost:3000`. Si funciona, el despliegue en Render va a funcionar igual.

---

## Paso 2 — Desplegar el backend en Render (incluye `render.yaml`)

1. Sube este repositorio a GitHub (el archivo `render.yaml` debe quedar en la raíz).
2. Entra a [render.com](https://render.com) y crea una cuenta (puedes entrar con GitHub).
3. **New + → Blueprint** y conecta tu repositorio.
4. Render lee `render.yaml`, muestra el servicio `moka-tcg-backend` y **te pide el valor de las
   variables secretas**:

   | Variable | Qué poner |
   |----------|-----------|
   | `MONGODB_URI` | La cadena de conexión de Atlas del paso 1 (con la contraseña ya puesta) |
   | `ADMIN_EMAIL` | El correo con el que entrará el administrador (por ejemplo `admin@mitienda.cl`) |
   | `ADMIN_PASSWORD` | La contraseña de esa cuenta. Elige una propia (mínimo 8 caracteres); no uses la de ejemplo |

   (`JWT_SECRET` lo genera Render solo, y `NODE_ENV=production` ya viene en el archivo.)
5. Pulsa **Apply**. Render instala las dependencias (`npm install`) y arranca el servidor.
6. Cuando el estado sea **Live**, Render entrega una URL pública del tipo
   `https://moka-tcg-backend.onrender.com`.

**Sin usar el Blueprint:** también puedes crear el servicio a mano con **New + → Web Service**,
apuntando al repositorio, con *Root Directory* `backend`, *Build Command* `npm install`, *Start
Command* `npm start`, *Health Check Path* `/api/health`, y cargando a mano las variables de la
tabla de abajo.

### Variables de entorno

| Variable | Obligatoria | Valor |
|----------|:-----------:|-------|
| `NODE_ENV` | Sí | `production` (activa las exigencias de seguridad y `trust proxy`) |
| `MONGODB_URI` | Sí | Cadena de conexión de Atlas |
| `JWT_SECRET` | Sí | Texto largo y aleatorio (mínimo 16 caracteres). Si falta, el servidor **no arranca** |
| `ADMIN_EMAIL` | Recomendada | Correo de la cuenta administradora (si no, queda `admin@gmail.com`) |
| `ADMIN_PASSWORD` | Recomendada | Contraseña de la cuenta administradora (si no, queda `1234`, que es pública y muy débil: cámbiala después de la presentación) |
| `ADMIN_SYNC` | Opcional | `true` hace que, en ese arranque, la cuenta administradora quede con `ADMIN_EMAIL` y `ADMIN_PASSWORD` aunque la base ya tenga datos. Úsala una vez y luego bórrala |
| `DEMO_PASSWORD` | Opcional | Contraseña de la cuenta cliente de ejemplo `valentina.rojas@mail.com` (por defecto `Cliente123!`) |
| `MONGODB_DB` | Opcional | Nombre de la base (por defecto `moka_tcg`) |
| `AUTO_SEED` | Opcional | `true` (por defecto): si la base está vacía al arrancar, carga los datos de ejemplo. Un redespliegue **nunca** pisa datos existentes |
| `CORS_ORIGIN` | Opcional | Orígenes permitidos separados por coma. Vacío = cualquiera (no hace falta tocarlo si el frontend lo sirve el mismo servidor) |
| `JWT_EXPIRES_IN` | Opcional | Vigencia del token (por defecto `2h`) |
| `NODE_VERSION` | Opcional | Versión de Node en Render (en `render.yaml` está `20.11.0`; sirve cualquier 18 o superior) |
| `STORAGE_PROVIDER` | Opcional | `local` (por defecto): las fotos van al disco de Render, que **se borra en cada despliegue**; sirve para probar. `s3`: Cloudflare R2, S3, B2 o MinIO (ver la sección siguiente) |
| `STORAGE_S3_ENDPOINT`, `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`, `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`, `STORAGE_PUBLIC_URL` | Solo con `s3` | Datos del bucket. `STORAGE_S3_REGION` es `auto` en R2. La clave secreta nunca va en el repositorio |

Detalle de todas las variables: [docs/API.md, sección 8.5](docs/API.md#85-variables-de-entorno).

### Fotos con Cloudflare R2 (Etapa 3, opcional)

Sin esto la aplicación funciona igual, pero las fotos subidas desde el panel se pierden en cada
despliegue. Para que persistan:

1. En Cloudflare → **R2** → crea el bucket `moka-fotos`.
2. En el bucket → **Settings** → activa el acceso público (dominio `r2.dev`) o conecta un dominio propio. Copia la URL pública.
3. **R2** → **Manage API tokens** → crea un token de *Object Read & Write* solo para ese bucket. Copia el *Access Key ID*, el *Secret Access Key* y la URL de la cuenta (`https://<ID-DE-CUENTA>.r2.cloudflarestorage.com`).
4. En Render → **Environment**: `STORAGE_PROVIDER=s3`, `STORAGE_S3_ENDPOINT`, `STORAGE_S3_BUCKET=moka-fotos`, `STORAGE_S3_REGION=auto`, `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` y `STORAGE_PUBLIC_URL` (la URL pública del paso 2, sin `/` final).
5. Redespliega, entra a **Administración → Productos**, sube una foto del anverso y comprueba que aparece en el catálogo y que su dirección empieza con `STORAGE_PUBLIC_URL`.

La decisión, los costos y cómo cambiar a otro proveedor están en
[docs/ALMACENAMIENTO_FOTOS.md](docs/ALMACENAMIENTO_FOTOS.md) y en el informe del Control 3
([`docs/control3/`](docs/control3/)).

### Verificar que funciona

1. Abre `https://<tu-servicio>.onrender.com/api/health`. Debe responder:

   ```json
   {"status":"ok","servicio":"moka-tcg-backend","version":"2.0.0","base_de_datos":"conectada"}
   ```

   Si dice `"base_de_datos":"sin conexión"` (y el código es `503`), revisa `MONGODB_URI` y el
   *Network Access* de Atlas (ver "Problemas frecuentes").
2. Abre la raíz `https://<tu-servicio>.onrender.com/`: debe cargar el catálogo con productos.
3. Inicia sesión en `/cuenta.html` con el `ADMIN_EMAIL` y la `ADMIN_PASSWORD` que elegiste,
   y entra a `/admin.html`.
4. (Opcional) Corre la prueba de humo completa contra el sitio en línea desde tu computador:

   ```bash
   cd backend
   BASE_URL=https://<tu-servicio>.onrender.com ADMIN_PASSWORD=<tu-clave> npm run smoke
   ```

   Recorre catálogo, registro, login, permisos, mantenedor de productos, checkout con stock y
   pedidos, y deja la base como estaba.

> **Plan gratuito de Render:** el servicio se suspende tras un rato sin tráfico, y la primera
> petición posterior tarda más (arranque en frío). Antes de una demostración, abre `/api/health`
> unos minutos antes para "despertarlo".

---

## Alternativa — Railway

1. Entra a [railway.app](https://railway.app) y crea una cuenta.
2. **New Project → Deploy from GitHub repo** y selecciona el repositorio.
3. En **Settings** del servicio: *Root Directory* `backend` y *Start Command* `npm start`.
4. En **Variables** agrega `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` y `ADMIN_PASSWORD`
   (las mismas de la tabla de arriba). Railway asigna `PORT` solo; el código ya lo lee.
5. En **Settings → Networking**, **Generate Domain** para obtener la URL pública.

---

## Cambiar el correo o la contraseña del administrador

La cuenta administradora se crea **una sola vez**, en el primer arranque con la base vacía, con el
`ADMIN_EMAIL` y la `ADMIN_PASSWORD` de ese momento. Cambiar esas variables en Render después **no**
modifica la cuenta que ya existe. Hay dos formas de cambiarla:

**A. Con un comando, desde tu computador y contra la base de Atlas:**

```bash
cd backend
npm install        # solo la primera vez
MONGODB_URI='mongodb+srv://...' ADMIN_EMAIL=admin@mitienda.cl ADMIN_PASSWORD='una-clave-larga' npm run admin:set
```

En PowerShell: `$env:MONGODB_URI='...'; $env:ADMIN_EMAIL='admin@mitienda.cl'; $env:ADMIN_PASSWORD='una-clave-larga'; npm run admin:set`.
Si defines solo `ADMIN_EMAIL` cambia solo el correo, y si defines solo `ADMIN_PASSWORD` cambia solo la
contraseña. La contraseña necesita al menos 8 caracteres y no puede ser la de ejemplo. Después,
actualiza también `ADMIN_EMAIL` y `ADMIN_PASSWORD` en Render para que coincidan con la cuenta real.

**B. Sin comandos, con una variable en Render:** en el servicio, *Environment*, define `ADMIN_EMAIL`
y `ADMIN_PASSWORD` con los datos nuevos y agrega `ADMIN_SYNC` = `true`; Render reinicia el servicio y en
el log aparece «Cuenta administradora sincronizada». Después **borra `ADMIN_SYNC`**: mientras exista,
cada arranque vuelve a dejar la cuenta con esos valores. (Esta vía acepta cualquier contraseña, también
una corta; por el comando se exige un mínimo de 8 caracteres, salvo que agregues `--permitir-clave-corta`.)

**C. Sin comandos, desde el panel:** entra a `/admin.html` como administrador, en *Mantener Usuarios*
crea un usuario con rol *administrador* y el correo y la contraseña que quieras, cierra sesión, entra con
la cuenta nueva y elimina la antigua (un administrador no puede eliminar su propia cuenta, ni una cuenta
que tenga pedidos).

---

## Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---------|----------------|----------|
| El servicio no arranca y el log dice `Falta la variable de entorno JWT_SECRET` o `MONGODB_URI` | Falta una variable obligatoria en producción | Agrégala en *Environment* de Render y redespliega |
| Log: `MongoServerSelectionError` o `No se pudo conectar a MongoDB` | Atlas no deja entrar a Render | En Atlas, **Network Access** debe tener `0.0.0.0/0`; espera un minuto tras agregarlo |
| Log: `bad auth` o `Authentication failed` | Usuario o contraseña incorrectos en `MONGODB_URI` | Revisa el usuario de **Database Access** y que la contraseña esté bien puesta (y codificada si tiene símbolos) |
| Log: `[db] No se pudo aplicar el validador…` | El usuario de la base no tiene permiso `collMod` (solo ocurre si las colecciones ya existían) | No es grave: la API valida igualmente cada dato antes de escribir. Para evitarlo, crea el usuario con el rol *Atlas admin* |
| Entro al sitio pero el catálogo sale vacío | La base ya tenía datos, o `AUTO_SEED=false` | Los datos de ejemplo solo se cargan en una base **vacía**. Carga los de ejemplo con `npm run seed` (o `npm run seed:reset` para borrar y recargar) apuntando a Atlas |
| Login del administrador responde `401` | El correo o la clave no son los de `ADMIN_EMAIL` / `ADMIN_PASSWORD` (la cuenta se creó con los valores vigentes en el **primer** arranque) | Usa esos datos, o cámbialos con `npm run admin:set` (ver «Cambiar el correo o la contraseña del administrador») |
| `429 Demasiados intentos` al probar | Límite de 10 intentos de login fallidos por IP cada 15 minutos | Espera 15 minutos |
| El navegador dice que la API "no responde" justo después de dejar la página abierta un rato | Render había suspendido el servicio | Espera unos segundos y recarga |

---

## Después de desplegar

Copia la URL pública que te entregue Render (por ejemplo `https://moka-tcg-backend.onrender.com`) y
reemplaza el texto **[COMPLETAR: dirección pública del servicio]** en la sección **"Enlaces del
proyecto"** del informe (`.tex`, búscalo en Overleaf con Ctrl+F). Esa misma URL va en la presentación
(PPT) y en la tabla de URL base de `docs/API.md` (`https://<tu-servicio>.onrender.com/api`).

```latex
\item \textbf{Servicio desplegado (Render):}\\ \url{https://moka-tcg-backend.onrender.com}
```

El despliegue requiere cuentas personales de GitHub, Render y MongoDB Atlas del integrante que
entrega el proyecto, por eso no puede hacerse desde un entorno automatizado.
