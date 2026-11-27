# Moka Tcg (proyecto Poke-Platform TCG)

Tienda en línea de cartas Pokémon TCG (cartas sueltas, productos sellados y accesorios) con la
marca **Moka Tcg** y un tema oscuro en tonos violeta. Es el proyecto del curso **ICI 324 Bases de
Datos y Programación Web**, construido a partir del documento *"Poke-Platform TCG — Documento de
Diseño de Software"* (Etienne Araya Cisternas).

**Stack:** Node.js · Express · MongoDB (driver oficial) · JWT + bcrypt · frontend en HTML, CSS y
JavaScript sin frameworks.

| | Etapa 1 (entregada) | Etapa 2 | Etapa 3 (esta versión) |
|---|---|---|---|
| Base de datos | SQLite, modelo relacional | **MongoDB**, modelo de documentos | Igual; las fotos van fuera de la base |
| Backend | Express, sin sesión | Express con **JWT**, roles, límites de uso y cabeceras de seguridad | Suma el servicio de **almacenamiento de fotos** (23 endpoints, versión 3.0.0) |
| Frontend | Catálogo, checkout, cuenta y administración | Las mismas páginas, ahora con registro e inicio de sesión reales, "Mis pedidos" y panel protegido por rol | Subida de fotos (anverso y reverso) en el panel, miniaturas y «Cargar más» en el catálogo, botones con estilo uniforme |
| Documentación | Informe y diagramas | Además: modelo NoSQL, consultas convertidas, diagramas de secuencia y API REST | Además: informe del Control 3, diagrama de arquitectura y guía de almacenamiento de fotos |

El modelo relacional de la Etapa 1 se conserva en [`database/relacional/`](database/relacional/).

## Etapa 2: qué se pidió y dónde está

| Requisito de la Etapa 2 | Dónde está |
|--------------------------|------------|
| Frontend según los requerimientos trabajados | [`frontend/`](frontend/): 4 páginas y 10 secciones (catálogo, ficha de producto, registro, inicio de sesión, mis pedidos, checkout y los 3 mantenedores del panel de administración) |
| Al menos 3 pantallas del frontend completamente funcionales | `index.html`, `checkout.html`, `cuenta.html` y `admin.html`, conectadas a la API real (no hay datos fijos en el frontend) |
| Uso obligatorio de Git | Historial de commits pequeños y descriptivos en español (ver [Git](#git-cómo-se-trabajó)) |
| Convertir el modelo relacional a NoSQL | [docs/MODELO_NOSQL.md](docs/MODELO_NOSQL.md) (destino de cada tabla, análisis relación por relación y un documento JSON por colección, validados con `npm run docs:validar`), [`backend/schema.js`](backend/schema.js) y [`database/mongodb/`](database/mongodb/) |
| Convertir las consultas SQL a NoSQL | Las 13 consultas en [docs/CONSULTAS_NOSQL.md](docs/CONSULTAS_NOSQL.md), con un verificador de equivalencia (`npm run verify:nosql`) |
| Un diagrama de secuencia por cada sección de la página | [docs/DIAGRAMAS_SECUENCIA.md](docs/DIAGRAMAS_SECUENCIA.md) (15 diagramas + 1 de apoyo; fuentes en [`docs/diagramas/`](docs/diagramas/)) |
| Documentación de la API REST | [docs/API.md](docs/API.md): introducción, 23 endpoints, autenticación, errores, ejemplos, límites, seguridad y otros aspectos |

La presentación (PPT) y el informe actualizado se entregan aparte, junto con el enlace a este
repositorio.

## Etapa 3: Control 3 (servicio en la nube) y dónde está

| Requisito | Dónde está |
|-----------|------------|
| Informe del Control 3 (arquitectura, necesidad, estimación de carga, matriz de decisión, decisión y sensibilidad) | [`docs/control3/`](docs/control3/): `informe_control3.pdf` y su fuente LaTeX (`main.tex`) |
| Cifras verificables | `cd backend && npm run control3:calcular` (recalcula carga, costos y matriz; escribe `docs/control3/calculos.json` y `tablas.tex`) |
| Servicio adicional: almacenamiento de fotos | [`backend/servicios/`](backend/servicios/) (`almacenamiento.js`, `imagenes.js`, `sigv4.js`) y [docs/ALMACENAMIENTO_FOTOS.md](docs/ALMACENAMIENTO_FOTOS.md) (puesta en marcha con Cloudflare R2, umbrales y cómo cambiar de proveedor) |
| Endpoints nuevos | `PUT` y `DELETE /api/productos/:id/imagenes/:lado` ([docs/API.md](docs/API.md), ahora 23 endpoints) |
| Diagrama de arquitectura de despliegue y diagrama de secuencia de la subida de fotos | [docs/DIAGRAMAS_SECUENCIA.md](docs/DIAGRAMAS_SECUENCIA.md) (diagrama 7c y sección «Arquitectura de despliegue») |

## Cómo correrlo

Requisitos: **Node.js 18 o superior** y una base **MongoDB** (local o en Atlas). El backend ya no
usa módulos nativos (en la Etapa 1, `better-sqlite3` se compilaba al instalar), así que
`npm install` funciona con cualquier Node 18+.

```bash
git clone https://github.com/<tu-usuario>/poke-platform-tcg.git
cd poke-platform-tcg/backend
npm install
cp .env.example .env        # en Windows (cmd): copy .env.example .env
# edita .env y revisa MONGODB_URI (ver más abajo)
npm start
```

Abre `http://localhost:3000`. Al arrancar, el servidor crea las colecciones con sus validadores e
índices y, **si la base está vacía**, carga los datos de ejemplo (10 singles, 3 sellados, 4
accesorios, 4 expansiones, 2 usuarios y 1 pedido).

**¿Qué `MONGODB_URI` uso?**

- **MongoDB Atlas (gratis, sin instalar nada):** crea un clúster M0 y pega su cadena de conexión.
  Los pasos están en [DEPLOY.md](DEPLOY.md#paso-1--crear-la-base-de-datos-en-mongodb-atlas).
- **MongoDB local:** `mongodb://127.0.0.1:27017` (es el valor por defecto). Si usas Docker:
  `docker run -d --name moka-mongo -p 27017:27017 mongo:7`.

### Cuentas de ejemplo

| Rol | Email | Contraseña |
|-----|-------|------------|
| Administrador | `admin@gmail.com` | `1234` |
| Cliente | `valentina.rojas@mail.com` | `Cliente123!` |

Son solo para desarrollo. Se pueden cambiar con `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `DEMO_PASSWORD` en el
`.env` (valen para la próxima vez que se carguen los datos de ejemplo; en una base que ya tiene datos, el
correo y la clave del administrador se cambian con `npm run admin:set`, ver `DEPLOY.md`). Cualquiera puede crear su propia
cuenta de cliente en `cuenta.html`; el rol de administrador solo lo asigna otro administrador.

## Comandos (en `backend/`)

| Comando | Qué hace |
|---------|----------|
| `npm start` | Arranca el servidor (API y frontend) |
| `npm run dev` | Igual, y reinicia al guardar cambios |
| `npm run seed` | Carga los datos de ejemplo (solo si la base está vacía) |
| `npm run seed:reset` | Vacía las colecciones y vuelve a cargar los datos de ejemplo |
| `npm run smoke` | Prueba de humo de punta a punta contra un servidor en marcha (`BASE_URL=... npm run smoke` para uno desplegado) |
| `npm test` | Pruebas de integración de la API (usan una base aparte, `moka_tcg_test`, que se vacía antes de empezar) |
| `npm run verify:nosql` | Ejecuta las 13 consultas en SQL y en MongoDB sobre los mismos datos y comprueba que dan lo mismo (necesita Node 22.5 o superior y usa una base de pruebas) |
| `npm run docs:mongosh` | Regenera los scripts de `database/mongodb/` y `docs/CONSULTAS_NOSQL.md` desde el código |
| `npm run docs:validar` | Comprueba que los documentos JSON de `docs/MODELO_NOSQL.md` son válidos, cumplen el esquema y son los mismos que carga `npm run seed` (no necesita MongoDB) |

## Estructura del repositorio

```
poke-platform-tcg/
├── backend/
│   ├── server.js            # Punto de entrada: conecta a MongoDB, siembra si está vacía, levanta Express
│   ├── app.js               # Express: helmet + CSP, CORS, límites de uso, rutas y frontend estático
│   ├── config.js            # Variables de entorno, límites y exigencias de producción
│   ├── db.js                # Conexión, colecciones con validador e índices, generador de ids
│   ├── schema.js            # EL modelo de documentos: validadores $jsonSchema e índices
│   ├── routes/              # auth.js · productos.js · usuarios.js · ordenes.js
│   ├── middleware/          # auth.js (JWT y roles) · errores.js
│   ├── utils/               # validar.js (validación y anti inyección NoSQL) · modelos.js
│   ├── seed/                # datos de ejemplo y su carga (datos.js, documentos.js, sembrar.js, cli.js)
│   ├── consultas/           # las 13 consultas: sql.js y nosql.js
│   ├── servicios/           # Etapa 3: almacenamiento.js (R2/S3/local) · imagenes.js · sigv4.js
│   ├── scripts/             # smoke.js · verificar-consultas.js · export-mongosh.js · control3-calcular.js
│   ├── test/                # api.test.js (integración) · almacenamiento.test.js (fotos, sin internet)
│   └── .env.example         # plantilla de configuración
├── frontend/
│   ├── index.html           # Catálogo y ficha de producto
│   ├── checkout.html        # Carrito y checkout (se entra por el icono del carrito)
│   ├── cuenta.html          # Registro, inicio de sesión y "Mis pedidos"
│   ├── admin.html           # Panel de administración: productos, usuarios y pedidos
│   ├── css/style.css        # Tema oscuro violeta (colores como variables en :root)
│   ├── img/                 # reverso-pokemon.webp: reverso común de las cartas (ver «Créditos de imágenes»)
│   └── js/                  # api.js (sesión JWT) · catalogo.js · checkout.js · cuenta.js · admin.js
├── database/
│   ├── relacional/          # Etapa 1: esquema, datos y las 13 consultas en SQL
│   └── mongodb/             # Etapa 2: esquema e índices, datos y las 13 consultas (scripts de mongosh)
├── docs/                    # API.md · MODELO_NOSQL.md · CONSULTAS_NOSQL.md · DIAGRAMAS_SECUENCIA.md · ALMACENAMIENTO_FOTOS.md · diagramas/ · control3/
├── DEPLOY.md                # Despliegue con MongoDB Atlas + Render
└── render.yaml              # Blueprint de Render
```

Los scripts de `database/mongodb/` y `docs/CONSULTAS_NOSQL.md` **se generan desde el código**
(`npm run docs:mongosh`), así que no se editan a mano.

## Documentación

| Documento | Contenido |
|-----------|-----------|
| [docs/API.md](docs/API.md) | API REST: endpoints, autenticación, errores, ejemplos de peticiones y respuestas, límites y seguridad |
| [docs/MODELO_NOSQL.md](docs/MODELO_NOSQL.md) | Del modelo relacional al de documentos: decisiones, índices, validación e integridad |
| [docs/CONSULTAS_NOSQL.md](docs/CONSULTAS_NOSQL.md) | Las 13 consultas, SQL y MongoDB lado a lado |
| [docs/DIAGRAMAS_SECUENCIA.md](docs/DIAGRAMAS_SECUENCIA.md) | Un diagrama de secuencia por sección de la página |
| [docs/ALMACENAMIENTO_FOTOS.md](docs/ALMACENAMIENTO_FOTOS.md) | Servicio de fotos (Cloudflare R2): decisión, puesta en marcha, umbrales y cambio de proveedor |
| [docs/control3/](docs/control3/) | Informe del Control 3 (PDF y fuente LaTeX) y sus cálculos |
| [DEPLOY.md](DEPLOY.md) | Puesta en línea con MongoDB Atlas, Render y (opcional) Cloudflare R2 |

## Git: cómo se trabajó

El historial de `main` cuenta la Etapa 2 paso a paso: primero el modelo de documentos, luego el
backend (autenticación, catálogo, usuarios, checkout), la seguridad, las pruebas, el frontend, la
conversión de las consultas y por último la documentación. Cada commit es un cambio pequeño con un
mensaje que explica **qué** cambió y **por qué**, con estos prefijos:

| Prefijo | Para qué |
|---------|----------|
| `feat` | Una funcionalidad nueva |
| `fix` | La corrección de un error |
| `refactor` | Reordenar código sin cambiar lo que hace |
| `test` | Pruebas |
| `docs` | Documentación |
| `chore` | Mantenimiento (configuración, estructura del repositorio) |

Para ver la historia: `git log --oneline` (o `git log --stat` para ver los archivos de cada
commit). Para entregar o actualizar el repositorio:

```bash
git add .
git commit -m "feat: descripción corta del cambio"
git push
```

## Despliegue

Un solo servicio de Render sirve la API y el frontend, y MongoDB Atlas guarda los datos de forma
persistente. Guía completa, con variables de entorno y problemas frecuentes, en
[DEPLOY.md](DEPLOY.md).

> **GitHub Pages** solo sirve archivos estáticos y no puede ejecutar el backend ni la base de
> datos: la aplicación completa se despliega en Render (o Railway), no en Pages.

## Modelo de datos (resumen)

Las 8 tablas de la Etapa 1 pasan a 4 colecciones más una auxiliar:

| Colección | Origen en el modelo relacional | Idea clave |
|-----------|--------------------------------|------------|
| `usuarios` | `USUARIO` | Ahora con `password_hash` (bcrypt) |
| `expansiones` | `EXPANSION` | Sin cambios |
| `productos` | `PRODUCTO` + `CARTA_SINGLE` + `PRODUCTO_SELLADO` + `ACCESORIO` | Colección polimórfica con `tipo_producto`; cada single copia el nombre de su expansión |
| `ordenes` | `ORDEN_COMPRA` + `DETALLE_ORDEN` | Las líneas van embebidas, con nombre y precio congelados |
| `counters` | `AUTOINCREMENT` | Ids numéricos secuenciales |

Las claves foráneas desaparecen: unas se resuelven al embeber los datos y las demás las comprueba
el backend (`409 PRODUCTO_CON_VENTAS`, `409 USUARIO_CON_ORDENES`). El detalle, con las razones de
cada decisión y sus costos, está en [docs/MODELO_NOSQL.md](docs/MODELO_NOSQL.md).

## Cambiar las imágenes del catálogo

Cada producto guarda un link (`imagen_url`) a una foto en internet; la tarjeta la muestra si el
link es válido, y si no, vuelve al rombo de relleno.

**Opción A — desde el panel de administración (sin tocar código):**

1. Inicia sesión como administrador y entra a `/admin.html`.
2. En la pestaña **Productos**, pega el link directo a la foto en la columna **URL de imagen** de
   la fila (debe terminar en `.jpg`, `.png` o `.webp`) y pulsa **Guardar**. En los productos
   nuevos hay un campo equivalente en el formulario de creación.
3. Recarga el catálogo: ya se ve la foto nueva.

Como ahora los datos viven en MongoDB (Atlas, en el sitio desplegado), **el cambio queda guardado
de forma permanente**: no hace falta exportar nada antes de hacer `git push` (en la Etapa 1, con
SQLite local, sí hacía falta).

**Opción B — para una base nueva:** edita los links en [`backend/seed/datos.js`](backend/seed/datos.js)
y corre `npm run seed:reset` (¡borra los datos actuales!).

**¿Cómo consigo el "link directo" de una imagen?** Clic derecho sobre la imagen → "Copiar dirección
de imagen". Si al pegarlo en una pestaña nueva se abre *solo la foto*, sirve. Muchas páginas no
permiten usar sus imágenes desde otro sitio (*hotlinking*): en ese caso sube la foto a un servicio
como [imgur.com](https://imgur.com) o usa bancos libres como [Unsplash](https://unsplash.com) o
[Pexels](https://pexels.com).

## Integración con Collectr (precios sugeridos)

Collectr tiene una API oficial (`https://getcollectr.com/api`), pero exige crear una cuenta,
suscribirse y aceptar sus términos para obtener una API key, así que no se pudo conectar sin esas
credenciales. Lo que sí quedó listo:

- El campo `precio_sugerido` de cada producto (pensado para este propósito), editable en el panel
  de administración junto al precio de venta; hoy se completa **a mano** como referencia de mercado.
- El punto de integración, marcado en `backend/routes/productos.js` (creación y edición de productos).

**Para conectarlo:** consigue la API key, guárdala como variable de entorno en `backend/.env` (que
está en `.gitignore`) y, en la creación de productos, consulta la API de Collectr con `fetch`
buscando el producto por nombre y set para completar `precio_sugerido` automáticamente.

## Supuestos y decisiones de diseño

1. **Herencia `PRODUCTO` → {`CARTA_SINGLE`, `PRODUCTO_SELLADO`, `ACCESORIO`}:** en la Etapa 1 se
   mantuvo en 3FN para evitar columnas vacías; en la Etapa 2 se convierte en una colección
   polimórfica (decisión 1 de [MODELO_NOSQL.md](docs/MODELO_NOSQL.md)).
2. **Columna `idioma` en singles y sellados:** el requisito RF1 exige filtrar por idioma (EN/ES/JP)
   y el modelo original no lo contemplaba; los sellados también se venden en varios idiomas.
3. **`precio_historico` en cada línea de pedido:** el mercado TCG es volátil, así que el precio de
   venta queda "congelado" al comprar (y, en la Etapa 2, también el nombre del producto).
4. **Integridad referencial:** en SQL, `PRODUCTO → DETALLE_ORDEN` era `RESTRICT` y `ORDEN_COMPRA →
   DETALLE_ORDEN` era `CASCADE`. En MongoDB el `CASCADE` se obtiene al embeber las líneas y el
   `RESTRICT` lo aplica el backend.
5. **Pasarela de pago simulada:** siempre aprueba, para poder demostrar el checkout completo sin
   credenciales reales de Webpay o Mercado Pago; el punto de integración está en
   `backend/routes/ordenes.js` (función `autorizarPago`).
6. **Condición `DMG` (Damaged):** cuarto valor de `condicion`, junto a NM, LP y MP.
7. **Filtro de expansión opcional:** el único filtro obligatorio del catálogo es la categoría
   (`tipo_producto`); la expansión es un chip opcional para poder navegar sin elegir un set antes.
8. **Lista estándar de rarezas:** `rareza` es texto libre en la base, pero el filtro del catálogo y
   el formulario del mantenedor usan siempre los mismos 6 valores: **Comunes, EX, Full Art, Alt
   Art, Hyper Rare, Promo Card**.
9. **Sesión con JWT (Etapa 2):** el token dura 2 horas, el servidor revisa el rol en cada
   petición y las contraseñas se guardan con bcrypt. En la Etapa 1 el "inicio de sesión" era solo
   una búsqueda por email.

## Limitaciones conocidas y próximos pasos

- Al cancelar un pedido (o eliminar uno pendiente/pagado) el stock **sí se devuelve**; esa devolución no es una transacción de base de datos (ver `docs/API.md`, 8.4).
- El pago es simulado y no hay verificación de email ni recuperación de contraseña.
- No hay *refresh tokens*: cerrar sesión solo borra el token del navegador.
- Los límites de uso se guardan en la memoria del servidor (se reinician con él).
- Las expansiones se cargan con el `seed`; la API no permite editarlas.

La lista completa, con su justificación, está en
[docs/API.md](docs/API.md#73-riesgos-conocidos-y-mejoras-pendientes) y en la sección
[Limitaciones conocidas](docs/API.md#84-limitaciones-conocidas).

## Créditos de imágenes

- `frontend/img/reverso-pokemon.webp`: reverso de carta usado como imagen por defecto en la ficha de producto. Es una recreación de la artista AtomicmonkeyTCG (DeviantArt); se retiró la marca de agua del archivo por pedido del equipo, y el crédito queda aquí. Pokémon y su diseño de reverso son marca de The Pokémon Company; se usa solo con fines académicos.
