# Diagramas de secuencia — Moka Tcg (Etapas 2 y 3)

La Etapa 2 pide **un diagrama de secuencia por cada sección de la página**. La aplicación tiene
cuatro páginas y once secciones; las que hacen más de una cosa (el checkout y los tres
mantenedores del panel de administración) se explican en dos diagramas para que cada uno se lea
sin hacer zoom. En total son **15 diagramas** (el 7c se agregó en la Etapa 3), y todos describen el flujo real del código
(`frontend/js/*.js` → `backend/routes/*.js` → MongoDB), no un flujo idealizado. A ellos se suma un
[diagrama de apoyo](#diagrama-de-apoyo--autenticación-y-autorización) sobre el recorrido de un
token, que se usa en la documentación de la API.

- Fuentes editables (Mermaid): [`docs/diagramas/*.mmd`](diagramas/)
- Imágenes (PNG, 2x): [`docs/diagramas/*.png`](diagramas/)
- Para regenerarlas: [Cómo regenerar los diagramas](#cómo-regenerar-los-diagramas)
- Modelo de datos que se ve en los diagramas: [MODELO_NOSQL.md](MODELO_NOSQL.md)
- Cada endpoint con sus parámetros y respuestas: [API.md](API.md)

## Mapa: sección de la página → diagrama

| Página | Sección | Diagrama | Endpoints que usa |
|--------|---------|----------|-------------------|
| `index.html` | Catálogo (filtros y tarjetas) | [1 · Catálogo](#1-catálogo) | `GET /api/productos/expansiones/todas`, `GET /api/productos` |
| `index.html` | Ficha de producto (ventana modal) | [2 · Ficha de producto](#2-ficha-de-producto) | `GET /api/productos/:id` |
| `cuenta.html` | Registro | [3a · Registro](#3a-registro) | `POST /api/auth/registro` |
| `cuenta.html` | Inicio de sesión | [3b · Inicio de sesión](#3b-inicio-de-sesión) | `POST /api/auth/login` |
| `cuenta.html` | Mis pedidos | [4 · Mis pedidos](#4-mis-pedidos) | `GET /api/ordenes/mias` |
| `checkout.html` | Checkout: validación y pago | [5a](#5a-checkout--validación-de-stock-y-pago) | `POST /api/ordenes` |
| `checkout.html` | Checkout: descuento de stock y orden | [5b](#5b-checkout--descuento-de-stock-y-orden) | `POST /api/ordenes` |
| `admin.html` | Acceso al panel (guardia de rol) | [6 · Acceso admin](#6-acceso-al-panel-de-administración) | `GET /api/auth/me` |
| `admin.html` | Productos: listar y crear | [7a](#7a-productos--listar-y-crear) | `GET`, `POST /api/productos` |
| `admin.html` | Productos: modificar y eliminar | [7b](#7b-productos--modificar-y-eliminar) | `PUT`, `DELETE /api/productos/:id` |
| `admin.html` | Productos: fotos (Etapa 3) | [7c](#7c-productos--fotos) | `PUT`, `DELETE /api/productos/:id/imagenes/:lado` |
| `admin.html` | Usuarios: listar y crear | [8a](#8a-usuarios--listar-y-crear) | `GET`, `POST /api/usuarios` |
| `admin.html` | Usuarios: rol y eliminar | [8b](#8b-usuarios--cambiar-rol-y-eliminar) | `PUT`, `DELETE /api/usuarios/:id` |
| `admin.html` | Pedidos: listar y ver detalle | [9a](#9a-pedidos--listar-y-ver-detalle) | `GET /api/ordenes`, `GET /api/ordenes/:id` |
| `admin.html` | Pedidos: cambiar estado y eliminar | [9b](#9b-pedidos--cambiar-estado-y-eliminar) | `PUT /api/ordenes/:id/estado`, `DELETE /api/ordenes/:id` |

Las letras de los pasos A), B), C), D) que aparecen en los diagramas del panel de administración
son las operaciones del mantenedor (listar, crear, modificar, eliminar).

## Cómo leerlos

**Participantes** (columnas, de izquierda a derecha, en todos los diagramas):

| Participante | Qué es | Dónde está en el código |
|--------------|--------|--------------------------|
| Persona (dibujo de actor) | Visitante, cliente o administrador | — |
| **Frontend** | La página del navegador; el nombre bajo la caja indica el archivo | `frontend/js/catalogo.js`, `cuenta.js`, `checkout.js`, `admin.js` |
| **API REST** | El servidor Express; el nombre bajo la caja indica el archivo de rutas | `backend/routes/productos.js`, `auth.js`, `ordenes.js`, `usuarios.js` |
| **MongoDB** | La base de datos; bajo la caja van las colecciones involucradas | `usuarios`, `expansiones`, `productos`, `ordenes`, `counters` |
| **Pasarela de pago** | Solo en el diagrama 5a. Hoy es simulada (siempre aprueba) | `backend/routes/ordenes.js` → `autorizarPago()` |
| **Almacenamiento** y **Bucket de fotos** | Solo en el diagrama 7c. El módulo es la pieza del backend que habla con el bucket; el bucket es el servicio externo (Cloudflare R2) | `backend/servicios/almacenamiento.js` |

**Símbolos**

| Símbolo | Significado |
|---------|-------------|
| Flecha continua `→` | Petición o llamada |
| Flecha punteada `⇢` | Respuesta |
| Círculo con número | Orden en que ocurren los pasos |
| `break` | Camino de error: ahí termina el flujo y se responde con el código indicado |
| `opt` | Paso opcional (solo ocurre en ciertos casos) |
| `alt` / `else` | Dos caminos posibles |
| `loop` | Se repite (por ejemplo, cada vez que cambia un filtro) |
| `par` | Dos consultas que se ejecutan en paralelo |
| Recuadro amarillo | Aclaración: una validación, una regla de seguridad o una decisión del modelo |

Cada error se muestra con su código HTTP y su `codigo` de la API (por ejemplo
`409 SIN_STOCK`); la tabla completa está en [API.md](API.md#4-errores).

---

## 1. Catálogo

![Diagrama de secuencia: catálogo](diagramas/01_catalogo.png)

**Sección:** `index.html`, listado de productos con chips de expansión, categorías y filtros.
**Código:** `frontend/js/catalogo.js` → `backend/routes/productos.js`.

Al abrir la página, el frontend pide las expansiones (para dibujar los chips) y luego los
productos de la categoría activa. Cada cambio de categoría o de filtro repite la consulta, por
eso está dentro de un `loop`. La API valida que cada parámetro sea texto o número: un parámetro
como `?rareza[$ne]=x` llega como objeto y se rechaza con `400`, que es la defensa contra
inyección NoSQL. Después ejecuta **en paralelo** la búsqueda y el conteo total (el total viaja
en la cabecera `X-Total-Count`). Todo texto que viene de la base se escapa con `esc()` antes de
dibujarlo en pantalla.

## 2. Ficha de producto

![Diagrama de secuencia: ficha de producto](diagramas/02_ficha_producto.png)

**Sección:** ventana modal que se abre al hacer clic en una tarjeta del catálogo.
**Código:** `frontend/js/catalogo.js` (`openProductModal`) → `backend/routes/productos.js`.

Muestra "Cargando ficha…" y pide el detalle del producto. La API revisa que el id sea un entero
positivo (`400`) y que exista (`404`). Como `productos` es una colección polimórfica, la función
`productoDTO()` devuelve los campos comunes más los propios del subtipo (single, sellado o
accesorio). Si el usuario cierra el modal antes de que llegue la respuesta, el frontend la
descarta. Si hay stock, el botón "Añadir al carrito" guarda el producto en `localStorage` y
actualiza el contador.

## 3a. Registro

![Diagrama de secuencia: registro](diagramas/03a_registro.png)

**Sección:** `cuenta.html`, formulario "Crear cuenta".
**Código:** `frontend/js/cuenta.js` → `backend/routes/auth.js`.

La API limita los registros (10 por IP cada 15 minutos), valida nombre, email y contraseña
(mínimo 8 caracteres y máximo 72 bytes, el tope que admite bcrypt) y comprueba que el email no exista (`409
EMAIL_DUPLICADO`). Pide un id nuevo a la colección `counters`, guarda la contraseña con
**bcrypt (10 rondas)** y crea el usuario siempre con rol `cliente`: nadie puede registrarse como
administrador. Responde `201` con un **JWT** (HS256, vence en 2 horas) y los datos del usuario; el
frontend los guarda y vuelve a la página desde la que se llegó.

## 3b. Inicio de sesión

![Diagrama de secuencia: inicio de sesión](diagramas/03b_login.png)

**Sección:** `cuenta.html`, formulario "Iniciar sesión".
**Código:** `frontend/js/cuenta.js` → `backend/routes/auth.js`.

Busca al usuario por email y compara la contraseña con bcrypt. Si el email no existe, la API
compara igual contra un hash falso, de modo que **tarda lo mismo** y no se puede averiguar qué
emails están registrados midiendo tiempos; además, el mensaje de error es el mismo
(`401 CREDENCIALES_INVALIDAS`) en ambos casos. El límite (10 intentos por IP cada 15 minutos)
cuenta solo los intentos fallidos. Cerrar sesión es una operación del frontend: borra el token del
navegador, porque el servidor no guarda sesiones (el JWT es *stateless*).

## 4. Mis pedidos

![Diagrama de secuencia: mis pedidos](diagramas/04_mis_pedidos.png)

**Sección:** `cuenta.html`, lista desplegable de compras del usuario.
**Código:** `frontend/js/cuenta.js` → `backend/routes/ordenes.js` + `middleware/auth.js`.

Sin sesión guardada, la página muestra registro e inicio de sesión. Con sesión, pide
`GET /api/ordenes/mias` con el token en la cabecera `Authorization: Bearer`. El middleware
`requireAuth` verifica la firma y la vigencia (`401 TOKEN_EXPIRADO` / `TOKEN_INVALIDO`; el
frontend borra la sesión y avisa "Tu sesión expiró") y **relee el usuario desde MongoDB** para
usar su rol actual. La consulta filtra por el id que viene **del token**, no de un parámetro, así
que nadie puede pedir los pedidos de otra persona; la resuelve el índice
`ix_ordenes_cliente_fecha`. Como cada orden trae sus ítems embebidos, no hace falta un segundo
`find`.

## 5a. Checkout — validación de stock y pago

![Diagrama de secuencia: checkout, validación y pago](diagramas/05a_checkout_validacion_pago.png)

**Sección:** `checkout.html`, botón "Confirmar y pagar".
**Código:** `frontend/js/checkout.js` → `backend/routes/ordenes.js`.

El flujo conserva los pasos del diagrama de la Etapa 1 (`ValidarStock → AutorizarPago →
DescontarStock → OrdenConfirmada`), ahora sobre MongoDB. Sin sesión, el frontend lleva a iniciar
sesión y **conserva el carrito**. El comprador sale del token, no del cuerpo de la petición.
La API valida el pedido (de 1 a 50 líneas, cantidades de 1 a 99, dirección obligatoria en envío
estándar) y lee de la base los **precios y el stock actuales**: el navegador solo manda ids y
cantidades, nunca precios. Calcula `total = subtotal + envío` ($4.990 el envío estándar, $0 el
retiro en tienda) y llama a la pasarela de pago, que hoy es simulada: siempre aprueba y devuelve
una referencia `SIM-…`. La rama `402 PAGO_RECHAZADO` existe para cuando se conecte una pasarela
real.

## 5b. Checkout — descuento de stock y orden

![Diagrama de secuencia: checkout, descuento de stock y orden](diagramas/05b_checkout_stock_orden.png)

**Sección:** continuación de la anterior (mismo botón).
**Código:** `backend/routes/ordenes.js` (pasos 3 y 4 de `POST /api/ordenes` y la función `restaurarStock`).

Este es el paso más delicado: una instalación simple de MongoDB (sin réplicas) no ofrece
transacciones multi-documento, así que no puede hacer "todo o nada" entre varios productos.
En su lugar, cada descuento es **una operación atómica con condición**: `updateOne({ _id, cantidad_disponible:
{ $gte: n } }, { $inc: { cantidad_disponible: -n } })`. Si dos compradores se pelean el último
ejemplar, uno de los dos recibe `modifiedCount = 0` y la API responde `409 SIN_STOCK`
**devolviendo antes el stock que ya había descontado de las otras líneas** (compensación). Lo
mismo si falla el `insertOne` de la orden (`500 ERROR_INTERNO`). Con todo en orden, la orden se
guarda como **un solo documento** con el cliente, las líneas con precio congelado, el desglose y
la referencia de pago, y la API responde `201`; el frontend vacía el carrito y enlaza a "Mis
pedidos".

## 6. Acceso al panel de administración

![Diagrama de secuencia: acceso al panel de administración](diagramas/06_admin_acceso.png)

**Sección:** `admin.html`, pantalla previa al panel.
**Código:** `frontend/js/admin.js` → `backend/routes/auth.js` (`/me`).

Hay tres respuestas posibles antes de ver el panel: "Acceso restringido" (sin sesión), "Sesión no
válida" (token vencido o manipulado) y "Sin permisos" (la sesión es de un cliente). Solo cuando
`GET /api/auth/me` confirma el rol `administrador` se muestra el panel con sus tres pestañas. La
nota final es lo más importante del diagrama: **ocultar el panel es solo comodidad**. Cada
llamada de administración (`/api/productos`, `/api/usuarios`, `/api/ordenes`) pasa por
`requireAuth` y `requireRol("administrador")` en el servidor, y responde `401` o `403` aunque
alguien abra la consola del navegador y lance la petición a mano.

## 7a. Productos — listar y crear

![Diagrama de secuencia: productos, listar y crear](diagramas/07a_admin_productos_listar_crear.png)

**Sección:** `admin.html`, pestaña Productos (mantenedor).
**Código:** `frontend/js/admin.js` → `backend/routes/productos.js`.

*Listar:* el panel usa el mismo `GET /api/productos` público del catálogo, una vez por categoría
(single, sellado y accesorio) y hasta 500 filas por página, y arma una tabla editable.
*Crear:* `POST /api/productos` exige token y rol de administrador (`401` / `403`), valida los
campos según el `tipo_producto` y, si es un single, copia `{ id_expansion, nombre_set }` dentro
del documento (la *referencia extendida* del modelo; `400` si la expansión no existe). El
documento se inserta con un id nuevo de `counters`, y el validador `$jsonSchema` de la colección
es una segunda barrera que exige los campos de cada subtipo.

## 7b. Productos — modificar y eliminar

![Diagrama de secuencia: productos, modificar y eliminar](diagramas/07b_admin_productos_modificar_eliminar.png)

**Sección:** `admin.html`, pestaña Productos (mantenedor).
**Código:** `frontend/js/admin.js` → `backend/routes/productos.js`.

*Modificar:* `PUT /api/productos/:id` es parcial: solo valida y actualiza los campos enviados,
con `$set` y `$unset` (por ejemplo, vaciar la descripción la elimina del documento). *Eliminar:*
antes de borrar, la API busca el producto en `ordenes.items.id_producto` (índice
`ix_ordenes_producto`). Si aparece en algún pedido responde `409 PRODUCTO_CON_VENTAS` con la lista
de pedidos que lo bloquean: es el `ON DELETE RESTRICT` de la Etapa 1, que MongoDB no tiene y por
eso lo aplica la aplicación. Si no tiene ventas, se borra.

## 7c. Productos — fotos

![Diagrama de secuencia: productos, fotos](diagramas/07c_admin_productos_fotos.png)

**Sección:** `admin.html`, pestaña Productos (columna "Fotos" y formulario de alta). *Etapa 3.*
**Código:** `frontend/js/admin.js` → `backend/routes/productos.js` → `backend/servicios/imagenes.js`
→ `backend/servicios/almacenamiento.js` → bucket (Cloudflare R2).

*Subir:* el navegador valida tipo y peso antes de enviar nada. `PUT /api/productos/:id/imagenes/:lado`
lleva el archivo como cuerpo; el servidor comprueba token, rol y límite de subidas, verifica los
primeros bytes del archivo (`415` si no es JPEG, PNG o WebP) y que el producto exista (`404`). Si es
el anverso crea una miniatura WebP de 300 px, guarda ambos archivos con el módulo de
almacenamiento (que firma la petición al bucket) y recién entonces actualiza el producto; si el
bucket no responde, devuelve `502` y el producto queda como estaba. Las fotos anteriores propias se
borran. *Ver:* el catálogo usa las URL públicas guardadas en el producto, así que el navegador baja
las imágenes directamente del bucket, sin pasar por la API ni por el servidor de Render.

## 8a. Usuarios — listar y crear

![Diagrama de secuencia: usuarios, listar y crear](diagramas/08a_admin_usuarios_listar_crear.png)

**Sección:** `admin.html`, pestaña Usuarios.
**Código:** `frontend/js/admin.js` → `backend/routes/usuarios.js`.

Todas las rutas de `/api/usuarios` exigen `requireAuth` y `requireRol("administrador")`. El
listado se ordena del más nuevo al más antiguo y **nunca incluye `password_hash`**. Al crear un
usuario, el administrador sí elige el rol; fuera de eso se aplican las mismas reglas del
registro (validación, email único con `409 EMAIL_DUPLICADO`, bcrypt de 10 rondas, id desde
`counters`).

## 8b. Usuarios — cambiar rol y eliminar

![Diagrama de secuencia: usuarios, rol y eliminar](diagramas/08b_admin_usuarios_rol_eliminar.png)

**Sección:** `admin.html`, pestaña Usuarios.
**Código:** `frontend/js/admin.js` → `backend/routes/usuarios.js`.

*Cambiar rol:* un administrador no puede quitarse a sí mismo el rol (`400`), para no dejar el
sistema sin administradores por accidente. Como `requireAuth` relee el rol desde MongoDB en cada
petición, el cambio rige **de inmediato**, incluso con un token emitido antes. *Eliminar:* no se
puede borrar la propia cuenta (`409 AUTOELIMINACION`) ni la de un usuario que tenga órdenes (`409
USUARIO_CON_ORDENES`); es el `RESTRICT` de la consulta 11, hecho por la aplicación.

## 9a. Pedidos — listar y ver detalle

![Diagrama de secuencia: pedidos, listar y detalle](diagramas/09a_admin_pedidos_listar_detalle.png)

**Sección:** `admin.html`, pestaña Pedidos.
**Código:** `frontend/js/admin.js` → `backend/routes/ordenes.js`.

El listado (`GET /api/ordenes`) es solo para administradores y devuelve los pedidos **sin sus
ítems** (proyección `items: 0`) para que la tabla sea liviana. El detalle (`GET /api/ordenes/:id`)
trae la orden completa con ítems, desglose y pago, y lo puede ver el administrador **o el dueño de
la orden** (`403 SIN_PERMISO` para cualquier otro). Un id inexistente responde `404`.

## 9b. Pedidos — cambiar estado y eliminar

![Diagrama de secuencia: pedidos, estado y eliminar](diagramas/09b_admin_pedidos_estado_eliminar.png)

**Sección:** `admin.html`, pestaña Pedidos.
**Código:** `frontend/js/admin.js` → `backend/routes/ordenes.js`.

*Cambiar estado:* acepta `pendiente`, `pagado`, `enviado` o `cancelado` (otro valor, `400`) y
responde `404` si la orden no existe. **Al cancelar, el servidor devuelve el stock de todas las
líneas del pedido** (una sola vez); al reactivar un pedido cancelado lo vuelve a descontar y, si ya
no alcanza, responde `409` y lo deja cancelado. *Eliminar:* borra un único documento (y devuelve el
stock si el pedido estaba `pendiente` o `pagado`). Como las líneas del
pedido viajan **embebidas**, desaparecen con él: es el equivalente del `ON DELETE CASCADE` de
`DETALLE_ORDEN` sin escribir nada extra. Efecto colateral buscado: los productos que ese pedido
bloqueaba quedan libres para borrarse (ver 7b).

---

## Diagrama de apoyo · Autenticación y autorización

![Diagrama de secuencia: autenticación y autorización](diagramas/api_flujo_autenticacion.png)

**Código:** `backend/routes/auth.js` y `backend/middleware/auth.js`. **Se usa en:**
[API.md, sección 3](API.md#3-autenticación-y-autorización).

Resume lo que tienen en común todos los diagramas anteriores que llevan token: primero se obtiene
el JWT (con `POST /api/auth/login`), y en cada llamada protegida el servidor (1) verifica la firma
y la vigencia, (2) vuelve a leer al usuario en MongoDB para conocer su rol actual y (3) comprueba el
rol y las reglas propias del recurso. Los `401` significan "no sé quién eres" y el `403`, "sé
quién eres, pero no tienes permiso".

---

## Lo que muestran los diagramas en conjunto

1. **El token viaja en cada llamada protegida** y el servidor lo verifica siempre; el frontend
   solo decide qué mostrar.
2. **Las validaciones ocurren antes de tocar la base de datos**, y el validador `$jsonSchema` de
   MongoDB es una segunda barrera.
3. **Los permisos se leen de la base, no del token**: cambiar un rol o borrar un usuario tiene
   efecto inmediato.
4. **Dónde MongoDB reemplaza a SQL:** los `JOIN` desaparecen (datos embebidos), el `CASCADE`
   se obtiene embebiendo y el `RESTRICT` lo hace la aplicación (7b y 8b).
5. **La consistencia del checkout** no depende de transacciones, sino de descuentos atómicos
   con condición más una compensación explícita (5b).

## Cómo regenerar los diagramas

Cada `.mmd` es texto Mermaid; el PNG se obtiene con
[mermaid-cli](https://github.com/mermaid-js/mermaid-cli):

```bash
cd docs/diagramas
./renderizar.sh                                   # todos
./renderizar.sh 05a_checkout_validacion_pago.mmd  # solo uno
```

Requiere Node.js. La primera vez `npx` descarga mermaid-cli y un Chromium; en Docker o CI puede
hacer falta un archivo `puppeteer.json` con `{ "args": ["--no-sandbox"] }` y la variable
`PUPPETEER_CONFIG=puppeteer.json`. La fuente de los textos (`Liberation Sans`) se fija en
`mermaid-config.json`; si no la tienes instalada, el navegador usa Arial y el resultado es
equivalente. También se puede pegar el contenido de cualquier `.mmd` en
<https://mermaid.live> para verlo o editarlo en línea.

## Arquitectura de despliegue (Etapa 3)

![Arquitectura de despliegue](diagramas/arquitectura_despliegue.png)

Dónde corre cada parte: el frontend y el backend en un único servicio web de Render, la base NoSQL
en MongoDB Atlas, las fotos en un bucket de Cloudflare R2 y la base relacional de la Etapa 1 solo
como scripts del repositorio (se usa en `npm run verify:nosql`). La justificación de cada hosting
está en [ALMACENAMIENTO_FOTOS.md](ALMACENAMIENTO_FOTOS.md).
