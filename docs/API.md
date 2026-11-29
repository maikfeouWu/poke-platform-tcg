# API REST de Moka Tcg

**Versión 3.0.0 (Etapa 3)** · Formato JSON (UTF-8) · Autenticación con JWT (`Authorization: Bearer`) · Base de datos MongoDB

Documentación de los **23 endpoints** del backend (Express + MongoDB) de la tienda de cartas
Pokémon TCG. Los ejemplos de peticiones y respuestas se generaron **ejecutando el código de la
API** (las rutas reales de Express) con los datos de ejemplo (`npm run seed`). Como en el entorno
donde se redactó no había un servidor MongoDB, la base fue una simulación en memoria: con MongoDB
los valores deberían coincidir, salvo las fechas y los tokens, que cambian en cada ejecución.

## Contenido

1. [Introducción](#1-introducción)
2. [Endpoints](#2-endpoints)
   — [Salud](#21-salud) · [Autenticación](#22-autenticación) · [Productos](#23-productos) ·
   [Usuarios](#24-usuarios) · [Órdenes](#25-órdenes)
3. [Autenticación y Autorización](#3-autenticación-y-autorización)
4. [Errores](#4-errores)
5. [Ejemplos](#5-ejemplos)
6. [Límites y Cuotas](#6-límites-y-cuotas)
7. [Consideraciones de Seguridad](#7-consideraciones-de-seguridad)
8. [Otros aspectos](#8-otros-aspectos)

---

## 1. Introducción

### 1.1 Qué es esta API

La API REST de Moka Tcg es el backend de una tienda en línea de cartas Pokémon TCG. Permite:

- **Consultar el catálogo** (singles, productos sellados y accesorios) con filtros, sin iniciar sesión.
- **Crear una cuenta e iniciar sesión** para comprar.
- **Comprar** (checkout con control de stock y pago simulado) y **ver el historial de pedidos propios**.
- **Administrar** productos, usuarios y pedidos (solo cuentas con rol de administrador).

El mismo servidor Express entrega también el frontend (HTML, CSS y JavaScript estáticos), de modo
que un solo servicio despliega toda la aplicación. Cada pantalla y su relación con los endpoints
están en los [diagramas de secuencia](DIAGRAMAS_SECUENCIA.md); el modelo de datos, en
[MODELO_NOSQL.md](MODELO_NOSQL.md).

### 1.2 URL base

| Entorno | URL base de la API |
|---------|--------------------|
| Local | `http://localhost:3000/api` |
| Producción (Render) | `https://<tu-servicio>.onrender.com/api` |

En los ejemplos se usa la variable `BASE` (por ejemplo, `BASE=http://localhost:3000`) para que se
puedan copiar y pegar contra cualquiera de los dos entornos.

### 1.3 Convenciones

| Tema | Convención |
|------|------------|
| Formato | Las peticiones con cuerpo (`POST`, `PUT`) envían JSON con la cabecera `Content-Type: application/json`. La única excepción es la subida de fotos (`PUT /api/productos/:id/imagenes/:lado`), cuyo cuerpo es el archivo (`image/jpeg`, `image/png` o `image/webp`). Todas las respuestas de `/api` son JSON. |
| Nombres de campo | En español y `snake_case`; son los mismos de la Etapa 1 (`id_producto`, `precio_actual`, `nombre_set`…). |
| Identificadores | Enteros positivos (`id_producto: 17`). En la ruta (`/api/productos/17`) se aceptan hasta 9 dígitos. |
| Fechas | ISO 8601 en UTC (`2025-06-20T15:45:35.000Z`). Solo `fecha_lanzamiento` de una expansión va como fecha simple (`2023-08-11`). |
| Dinero | Pesos chilenos (CLP) como número entero, sin símbolo ni decimales: `78500` equivale a $78.500. |
| Versión | Las rutas no llevan prefijo de versión (`/api/...`); la versión vigente la informa `GET /api/health` (`"version": "3.0.0"`). |
| Errores | Siempre tienen la misma forma: `{ "error": "mensaje", "codigo": "CODIGO_MAQUINA" }` (ver [sección 4](#4-errores)). |
| Caché | Todas las respuestas de `/api` llevan `Cache-Control: no-store` (pueden contener datos personales). |
| Campos desconocidos | Los campos del cuerpo que la API no reconoce se **ignoran** (por ejemplo, un `rol` enviado al registrarse no tiene efecto). |

### 1.4 Resumen de endpoints

El acceso puede ser **Público** (sin token), **Token** (cualquier usuario con sesión) o
**Admin** (solo rol `administrador`).

| Método | Ruta | Acceso | Qué hace | Diagrama |
|--------|------|--------|----------|----------|
| GET | `/api/health` | Público | Estado del servicio y de la base de datos | — |
| POST | `/api/auth/registro` | Público | Crea una cuenta de cliente y devuelve un token | [3a](DIAGRAMAS_SECUENCIA.md#3a-registro) |
| POST | `/api/auth/login` | Público | Inicia sesión y devuelve un token | [3b](DIAGRAMAS_SECUENCIA.md#3b-inicio-de-sesión) |
| GET | `/api/auth/me` | Token | Devuelve el usuario del token | [6](DIAGRAMAS_SECUENCIA.md#6-acceso-al-panel-de-administración) |
| GET | `/api/productos` | Público | Lista productos de una categoría con filtros | [1](DIAGRAMAS_SECUENCIA.md#1-catálogo) |
| GET | `/api/productos/expansiones/todas` | Público | Lista las expansiones (sets) | [1](DIAGRAMAS_SECUENCIA.md#1-catálogo) |
| GET | `/api/productos/:id` | Público | Ficha completa de un producto | [2](DIAGRAMAS_SECUENCIA.md#2-ficha-de-producto) |
| POST | `/api/productos` | Admin | Crea un producto | [7a](DIAGRAMAS_SECUENCIA.md#7a-productos--listar-y-crear) |
| PUT | `/api/productos/:id` | Admin | Modifica un producto (parcial) | [7b](DIAGRAMAS_SECUENCIA.md#7b-productos--modificar-y-eliminar) |
| DELETE | `/api/productos/:id` | Admin | Elimina un producto sin ventas | [7b](DIAGRAMAS_SECUENCIA.md#7b-productos--modificar-y-eliminar) |
| PUT | `/api/productos/:id/imagenes/:lado` | Admin | Sube la foto del anverso o del reverso (crea la miniatura del anverso) | [7c](DIAGRAMAS_SECUENCIA.md#7c-productos--fotos) |
| DELETE | `/api/productos/:id/imagenes/:lado` | Admin | Quita la foto del anverso o del reverso | [7c](DIAGRAMAS_SECUENCIA.md#7c-productos--fotos) |
| GET | `/api/usuarios` | Admin | Lista los usuarios | [8a](DIAGRAMAS_SECUENCIA.md#8a-usuarios--listar-y-crear) |
| GET | `/api/usuarios/:id` | Admin | Detalle de un usuario | [8a](DIAGRAMAS_SECUENCIA.md#8a-usuarios--listar-y-crear) |
| POST | `/api/usuarios` | Admin | Crea un usuario (con rol a elección) | [8a](DIAGRAMAS_SECUENCIA.md#8a-usuarios--listar-y-crear) |
| PUT | `/api/usuarios/:id` | Admin | Modifica nombre, dirección, rol o contraseña | [8b](DIAGRAMAS_SECUENCIA.md#8b-usuarios--cambiar-rol-y-eliminar) |
| DELETE | `/api/usuarios/:id` | Admin | Elimina un usuario sin órdenes | [8b](DIAGRAMAS_SECUENCIA.md#8b-usuarios--cambiar-rol-y-eliminar) |
| POST | `/api/ordenes` | Token | Checkout: valida stock, cobra, descuenta y crea la orden | [5a](DIAGRAMAS_SECUENCIA.md#5a-checkout--validación-de-stock-y-pago), [5b](DIAGRAMAS_SECUENCIA.md#5b-checkout--descuento-de-stock-y-orden) |
| GET | `/api/ordenes/mias` | Token | Historial de pedidos del usuario | [4](DIAGRAMAS_SECUENCIA.md#4-mis-pedidos) |
| GET | `/api/ordenes` | Admin | Lista todos los pedidos (sin ítems) | [9a](DIAGRAMAS_SECUENCIA.md#9a-pedidos--listar-y-ver-detalle) |
| GET | `/api/ordenes/:id` | Token | Detalle de un pedido (su dueño o un administrador) | [9a](DIAGRAMAS_SECUENCIA.md#9a-pedidos--listar-y-ver-detalle) |
| PUT | `/api/ordenes/:id/estado` | Admin | Cambia el estado de un pedido | [9b](DIAGRAMAS_SECUENCIA.md#9b-pedidos--cambiar-estado-y-eliminar) |
| DELETE | `/api/ordenes/:id` | Admin | Elimina un pedido | [9b](DIAGRAMAS_SECUENCIA.md#9b-pedidos--cambiar-estado-y-eliminar) |

Cualquier otra ruta bajo `/api` responde `404 RUTA_NO_ENCONTRADA`.

### 1.5 Probarla en un minuto

```bash
BASE=http://localhost:3000                       # o la URL de tu despliegue
curl "$BASE/api/health"                          # ¿está viva?
curl "$BASE/api/productos?tipo_producto=accesorio&limite=2"     # catálogo (público)

# Iniciar sesión y guardar el token (requiere jq; si no lo tienes, copia el token a mano)
TOKEN=$(curl -s -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"valentina.rojas@mail.com","password":"Cliente123!"}' | jq -r .token)

curl "$BASE/api/auth/me" -H "Authorization: Bearer $TOKEN"
```

> En Windows PowerShell usa `curl.exe` (en PowerShell `curl` es otro comando) y comillas dobles
> escapadas para el JSON, o importa las peticiones en Postman o Thunder Client.

Las cuentas de ejemplo (`npm run seed`) son `valentina.rojas@mail.com` / `Cliente123!` (cliente) y
`admin@gmail.com` / `1234` (administrador). **Son solo para desarrollo:** en un
despliegue real se cambian con las variables `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `DEMO_PASSWORD`.

---

## 2. Endpoints

**Cómo se evalúa una petición** (el primer paso que falla corta el flujo y define la respuesta):

1. Límites de peticiones (`429`).
2. Token (`401`) y rol (`403`), en las rutas protegidas.
3. Formato de los datos (`400`).
4. Reglas del negocio y existencia de los recursos (`404`, `409`, `402`).

(Excepción: en `PUT /api/productos/:id` se comprueba primero que el producto exista y después los
datos del cuerpo.)

**Respuestas que pueden aparecer en cualquier endpoint:** `413` (cuerpo mayor a 100 KB), `400
JSON_INVALIDO` (cuerpo que no es JSON), `429 LIMITE_EXCEDIDO` (más de 1000 peticiones por IP en 15
minutos) y `500 ERROR_INTERNO`. En las tablas de abajo solo se listan las respuestas propias de
cada endpoint.

### 2.1 Salud

#### `GET /api/health`

Indica si el servicio está vivo y si la base de datos responde. Lo consulta Render como *health
check*. **Acceso:** público, y no cuenta para el límite de peticiones.

| Código | Cuándo | Cuerpo |
|:------:|--------|--------|
| 200 | La base de datos responde | `{ "status": "ok", "servicio": "moka-tcg-backend", "version": "3.0.0", "base_de_datos": "conectada" }` |
| 503 | No hay conexión con la base de datos | `{ "status": "error", "servicio": "moka-tcg-backend", "base_de_datos": "sin conexión" }` |

### 2.2 Autenticación

#### `POST /api/auth/registro`

Crea una cuenta con rol `cliente` y devuelve un token, de modo que quien se registra ya queda con
la sesión iniciada. **Acceso:** público. **Límite:** 10 cuentas creadas por IP cada 15 minutos
(las peticiones rechazadas no cuentan).

**Cuerpo (JSON)**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `nombre` | texto | Sí | De 2 a 120 caracteres |
| `email` | texto | Sí | Formato de email válido, hasta 160 caracteres; se guarda en minúsculas y es único |
| `password` | texto | Sí | Mínimo 8 caracteres y máximo 72 bytes (UTF-8) |
| `direccion_envio` | texto | No | Hasta 220 caracteres |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 201 | — | Cuenta creada. Cuerpo: `{ "token": "...", "usuario": { ... } }` |
| 400 | `DATOS_INVALIDOS` | Falta un campo o no cumple las reglas (la lista completa va en `detalles`) |
| 409 | `EMAIL_DUPLICADO` | Ya existe una cuenta con ese email |
| 429 | `DEMASIADOS_INTENTOS` | Más de 10 cuentas desde la misma IP en 15 minutos |

#### `POST /api/auth/login`

Valida email y contraseña y devuelve un token. **Acceso:** público. **Límite:** 10 intentos
**fallidos** (respuestas `401`) por IP cada 15 minutos; un inicio de sesión correcto no consume
cupo.

**Cuerpo (JSON)**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `email` | texto | Sí | Formato de email válido (no distingue mayúsculas) |
| `password` | texto | Sí | Entre 1 y 200 caracteres |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "token": "...", "usuario": { ... } }` |
| 400 | `DATOS_INVALIDOS` | Falta un campo o el email no tiene formato válido |
| 401 | `CREDENCIALES_INVALIDAS` | El email no existe **o** la contraseña no coincide (mismo mensaje en ambos casos) |
| 429 | `DEMASIADOS_INTENTOS` | Más de 10 intentos fallidos desde la misma IP en 15 minutos |

#### `GET /api/auth/me`

Devuelve el usuario al que pertenece el token, con su rol **actual** (se lee de la base de
datos). **Acceso:** token (cualquier rol). Sin parámetros.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | El usuario (ver [representación](#representación-de-un-usuario)) |
| 401 | `NO_AUTENTICADO` | Falta la cabecera `Authorization: Bearer <token>` |
| 401 | `TOKEN_EXPIRADO` | El token venció (duran 2 horas) |
| 401 | `TOKEN_INVALIDO` | El token está alterado, firmado con otra clave o su cuenta ya no existe |

### 2.3 Productos

Todos los productos comparten un conjunto de campos y, según su `tipo_producto`, tienen campos
propios.

#### Representación de un producto

| Campo | Tipo | Aplica a | Descripción |
|-------|------|----------|-------------|
| `id_producto` | entero | todos | Identificador |
| `nombre` | texto | todos | Hasta 160 caracteres |
| `tipo_producto` | texto | todos | `single`, `sellado` o `accesorio` |
| `precio_actual` | entero | todos | Precio de venta en CLP |
| `cantidad_disponible` | entero | todos | Stock |
| `imagen_url` | texto o `null` | todos | Foto del anverso: URL `http(s)` o, si se subió con la API, una ruta `/media/...` (modo `local`) o la URL pública del bucket (modo `s3`) |
| `imagen_reverso_url` | texto o `null` | todos | Foto del reverso (solo si se subió) |
| `imagen_miniatura_url` | texto o `null` | todos | Anverso reducido (WebP de 300 px) que usa el listado del catálogo; lo crea el servidor al subir el anverso |
| `descripcion` | texto o `null` | todos | Hasta 2000 caracteres |
| `precio_sugerido` | entero o `null` | todos | Precio de mercado de referencia |
| `condicion` | texto | single | `NM`, `LP`, `MP` o `DMG` |
| `rareza` | texto | single | Por ejemplo `EX` |
| `acabado` | texto | single | `Foil`, `Non-Foil` o `Reverse` |
| `idioma` | texto | single, sellado | `EN`, `ES` o `JP` |
| `id_expansion` | entero | single | Expansión (set) de la carta |
| `nombre_set` | texto | single | Nombre de la expansión |
| `tipo_caja` | texto | sellado | Por ejemplo `Booster Box` o `Bundle` |
| `tipo_accesorio` | texto | accesorio | Por ejemplo `Deck Box` |
| `marca` | texto o `null` | accesorio | Fabricante |

#### `GET /api/productos`

Lista los productos de **una** categoría, con filtros opcionales, ordenados por precio ascendente
(a igual precio, por `id_producto`). **Acceso:** público.

**Parámetros de consulta (query)**

| Parámetro | Tipo | Obligatorio | Aplica a | Reglas |
|-----------|------|:-----------:|----------|--------|
| `tipo_producto` | texto | **Sí** | — | `single`, `sellado` o `accesorio` |
| `id_expansion` | entero | No | single | Mayor o igual a 1 |
| `rareza` | texto | No | single | Hasta 30 caracteres; coincidencia exacta |
| `condicion` | texto | No | single | `NM`, `LP`, `MP` o `DMG` |
| `acabado` | texto | No | single | `Foil`, `Non-Foil` o `Reverse` |
| `idioma` | texto | No | single, sellado | `EN`, `ES` o `JP` |
| `precio_min` | número | No | todos | Mayor o igual a 0; límite inclusivo |
| `precio_max` | número | No | todos | Mayor o igual a 0; límite inclusivo |
| `pagina` | entero | No | todos | De 1 a 100000. Por defecto 1 |
| `limite` | entero | No | todos | De 1 a 500. Por defecto 200 |

Los filtros que no aplican a la categoría pedida se validan pero no se usan (por ejemplo,
`rareza` con `tipo_producto=accesorio`). Cada parámetro admite **un solo valor de texto**:
`?rareza=EX&rareza=UR` o `?rareza[$ne]=x` se rechazan con `400` (defensa contra inyección NoSQL).

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Arreglo de productos (puede estar vacío). La cabecera `X-Total-Count` trae cuántos productos cumplen el filtro, sin paginar |
| 400 | `DATOS_INVALIDOS` | Falta `tipo_producto`, un valor no está permitido o un parámetro viene repetido o como objeto |

#### `GET /api/productos/expansiones/todas`

Lista las expansiones (sets), de la más reciente a la más antigua. **Acceso:** público. Sin
parámetros.

| Código | Cuándo | Cuerpo |
|:------:|--------|--------|
| 200 | Siempre | Arreglo de `{ "id_expansion": 3, "nombre_set": "…", "fecha_lanzamiento": "2025-01-17" }` |

#### `GET /api/productos/:id`

Ficha completa de un producto. **Acceso:** público.

| Parámetro de ruta | Tipo | Reglas |
|-------------------|------|--------|
| `id` | entero | Entero positivo |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | El producto |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 404 | `NO_ENCONTRADO` | No existe un producto con ese id |

#### `POST /api/productos`

Crea un producto. **Acceso:** administrador.

**Cuerpo (JSON), campos comunes**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `nombre` | texto | Sí | Hasta 160 caracteres |
| `precio_actual` | número | Sí | Entre 1 y 100.000.000 |
| `tipo_producto` | texto | Sí | `single`, `sellado` o `accesorio` |
| `cantidad_disponible` | entero | No | Entre 0 y 100000. Por defecto 0 |
| `imagen_url` | texto | No | URL que comience con `http://` o `https://`, hasta 255 caracteres |
| `descripcion` | texto | No | Hasta 2000 caracteres |
| `precio_sugerido` | número | No | Entre 1 y 100.000.000 |

**Campos según `tipo_producto`**

| Tipo | Campo | Obligatorio | Reglas |
|------|-------|:-----------:|--------|
| single | `condicion` | Sí | `NM`, `LP`, `MP` o `DMG` |
| single | `rareza` | Sí | Hasta 30 caracteres |
| single | `acabado` | Sí | `Foil`, `Non-Foil` o `Reverse` |
| single | `id_expansion` | Sí | Debe existir una expansión con ese id |
| single | `idioma` | No | `EN`, `ES` o `JP`. Por defecto `EN` |
| sellado | `tipo_caja` | Sí | Hasta 40 caracteres |
| sellado | `idioma` | No | `EN`, `ES` o `JP`. Por defecto `EN` (también se acepta con el nombre `idioma_sellado`) |
| accesorio | `tipo_accesorio` | No | Hasta 40 caracteres. Por defecto `General` |
| accesorio | `marca` | No | Hasta 60 caracteres |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 201 | — | Producto creado. Cuerpo: `{ "id_producto": 18 }` |
| 400 | `DATOS_INVALIDOS` | Faltan campos o no cumplen las reglas, o la expansión no existe |
| 401 | `NO_AUTENTICADO`, `TOKEN_EXPIRADO`, `TOKEN_INVALIDO` | Sin token válido |
| 403 | `SIN_PERMISO` | El usuario no es administrador |

#### `PUT /api/productos/:id`

Modificación **parcial**: solo se actualizan los campos presentes en el cuerpo. **Acceso:**
administrador. El `tipo_producto` no se puede cambiar, y los campos que pertenecen a otro tipo se
ignoran.

**Cuerpo (JSON)** — mismos campos y reglas que en la creación, todos opcionales, con esta
semántica:

| Campos | Efecto |
|--------|--------|
| `nombre`, `precio_actual`, `cantidad_disponible` y los propios del tipo que son obligatorios al crear (`condicion`, `rareza`, `acabado`, `id_expansion`, `tipo_caja`, `tipo_accesorio`) | Se actualizan si traen valor; `null` o `""` significa **no cambiar** |
| `imagen_url`, `descripcion`, `precio_sugerido`, `marca` | Se actualizan si traen valor; `null` o `""` **borra** el valor del producto |
| `idioma` (single y sellado) | Se actualiza si trae valor |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true }` |
| 400 | `DATOS_INVALIDOS` | `id` inválido, o algún campo enviado no cumple las reglas |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el producto (se comprueba antes de validar el cuerpo) |

#### `DELETE /api/productos/:id`

Elimina un producto **que no haya sido vendido**. **Acceso:** administrador. MongoDB no tiene
claves foráneas, así que el backend busca el producto en `ordenes.items`: es el `ON DELETE
RESTRICT` de la Etapa 1.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true }` |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el producto |
| 409 | `PRODUCTO_CON_VENTAS` | Aparece en algún pedido. El cuerpo trae `pedidos`: lista de `{ id_orden, estado, fecha }` |

#### `PUT /api/productos/:id/imagenes/:lado`

Sube la foto de un producto (**Entrega 3**). **Acceso:** administrador. `:lado` es `anverso` o
`reverso`. El backend valida el archivo, lo guarda con el servicio de almacenamiento
(`backend/servicios/almacenamiento.js`: carpeta del servidor o un bucket compatible con S3, según
`STORAGE_PROVIDER`) y actualiza el producto. Si ya había una foto de ese lado, la reemplaza y
borra el archivo anterior (solo si era propio: las URL externas no se tocan).

**Cuerpo:** el archivo tal cual (no JSON), con `Content-Type: image/jpeg`, `image/png` o
`image/webp`, de hasta **1 MB**. El formato se comprueba por los primeros bytes del archivo, no
solo por la cabecera. Al subir el **anverso** el servidor crea además una **miniatura** (WebP,
300 px de ancho) para el catálogo; si no puede crearla, el producto se guarda igual y el catálogo
usa la foto original.

Respuesta `200`: `{ "ok": true, "lado", "url", "miniatura_url", "bytes", "tipo" }` (`miniatura_url`
es `null` para el reverso).

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Foto guardada |
| 400 | `DATOS_INVALIDOS` | `id` inválido o `:lado` distinto de `anverso` / `reverso` |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el producto |
| 413 | `PAYLOAD_DEMASIADO_GRANDE` | El archivo supera 1 MB |
| 415 | `IMAGEN_NO_SOPORTADA` | No es JPEG, PNG ni WebP, o el cuerpo no es un archivo |
| 429 | `LIMITE_EXCEDIDO` | Más de 60 subidas por IP en una hora |
| 502 | `ALMACENAMIENTO_NO_DISPONIBLE` | El servicio de almacenamiento no respondió; el producto queda como estaba |

#### `DELETE /api/productos/:id/imagenes/:lado`

Quita la foto de un lado (si es el anverso, también su miniatura) y borra los archivos propios del
almacenamiento. **Acceso:** administrador.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true }` (también si el producto no tenía esa foto) |
| 400 | `DATOS_INVALIDOS` | `id` inválido o `:lado` no válido |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el producto |

Al **eliminar un producto** (`DELETE /api/productos/:id`) también se borran sus fotos propias, y al
**cambiar `imagen_url` a mano** con `PUT /api/productos/:id` se descarta la miniatura anterior.

### 2.4 Usuarios

Todas las rutas de `/api/usuarios` son **solo para administradores**. Los clientes se registran por
`POST /api/auth/registro`.

#### Representación de un usuario

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `id_usuario` | entero | Identificador |
| `nombre` | texto | Nombre completo |
| `email` | texto | Email (único, en minúsculas) |
| `direccion_envio` | texto o `null` | Dirección de despacho predeterminada |
| `rol` | texto | `cliente` o `administrador` |
| `creado_en` | fecha ISO | Cuándo se creó la cuenta |

La contraseña (`password_hash`) **nunca** sale en una respuesta.

#### `GET /api/usuarios`

Lista todos los usuarios, del más nuevo al más antiguo.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Arreglo de usuarios |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |

#### `GET /api/usuarios/:id`

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | El usuario |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el usuario |

#### `POST /api/usuarios`

Crea un usuario; a diferencia del registro público, el administrador puede elegir el rol.

**Cuerpo (JSON)**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `nombre` | texto | Sí | De 2 a 120 caracteres |
| `email` | texto | Sí | Email válido, único |
| `password` | texto | Sí | Mínimo 8 caracteres y máximo 72 bytes |
| `rol` | texto | No | `cliente` o `administrador`. Por defecto `cliente` |
| `direccion_envio` | texto | No | Hasta 220 caracteres |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 201 | — | Cuerpo: `{ "id_usuario": 4 }` |
| 400 | `DATOS_INVALIDOS` | Datos que no cumplen las reglas |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 409 | `EMAIL_DUPLICADO` | Ya existe una cuenta con ese email |

#### `PUT /api/usuarios/:id`

Modificación parcial. El email no se puede cambiar.

**Cuerpo (JSON), todos opcionales**

| Campo | Efecto |
|-------|--------|
| `nombre` | De 2 a 120 caracteres; vacío = no cambiar |
| `direccion_envio` | Hasta 220 caracteres; si se envía vacío o `null`, **borra** la dirección |
| `rol` | `cliente` o `administrador`. Un administrador **no puede quitarse su propio rol** |
| `password` | Nueva contraseña (mínimo 8 caracteres, máximo 72 bytes); se guarda con bcrypt |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true }` |
| 400 | `DATOS_INVALIDOS` | Datos inválidos, o el administrador intenta quitarse su propio rol |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el usuario |

#### `DELETE /api/usuarios/:id`

Elimina un usuario que no tenga compras (el `RESTRICT` de la consulta 11, hecho por el backend).

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true }` |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe el usuario |
| 409 | `AUTOELIMINACION` | El administrador intenta borrar su propia cuenta |
| 409 | `USUARIO_CON_ORDENES` | El usuario tiene órdenes de compra |

### 2.5 Órdenes

#### Representación de una orden

`GET /api/ordenes/:id` y `GET /api/ordenes/mias` devuelven la orden completa;
`GET /api/ordenes` (administrador) devuelve solo los campos del bloque "resumen".

| Campo | Tipo | Resumen | Descripción |
|-------|------|:-------:|-------------|
| `id_orden` | entero | ✓ | Identificador |
| `fecha` | fecha ISO | ✓ | Cuándo se creó |
| `estado` | texto | ✓ | `pendiente`, `pagado`, `enviado` o `cancelado` |
| `metodo_envio` | texto | ✓ | `estandar` o `retiro` |
| `total` | entero | ✓ | `subtotal` + `costo_envio` (CLP) |
| `cliente` | texto | ✓ | Nombre del comprador al momento de comprar |
| `id_usuario` | entero | ✓ | Id del comprador |
| `cliente_email` | texto | ✓ | Email del comprador al momento de comprar |
| `direccion_envio` | texto o `null` | | Dirección de despacho de esta compra |
| `telefono` | texto o `null` | | Teléfono de contacto |
| `subtotal` | entero | | Suma de las líneas |
| `costo_envio` | entero | | 4990 (estándar) o 0 (retiro) |
| `items` | arreglo | | Líneas: `{ id_producto, nombre, tipo_producto, cantidad, precio_historico }` |
| `pago` | objeto o `null` | | `{ metodo, referencia, aprobado_en }` |

El `nombre` y el `precio_historico` de cada línea son los del momento de la compra: no cambian
aunque después se modifique el producto.

#### `POST /api/ordenes`

**Checkout.** Valida el stock, autoriza el pago (simulado), descuenta el stock y crea la orden en
estado `pagado`. **Acceso:** token. **Límite:** 30 peticiones por IP por hora.

El comprador se toma **del token**, no del cuerpo, y los precios se leen siempre de la base de
datos: el navegador no puede alterar el monto.

**Cuerpo (JSON)**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `items` | arreglo | Sí | De 1 a 50 líneas. Las líneas repetidas del mismo producto se suman |
| `items[].id_producto` | entero | Sí | Debe existir |
| `items[].cantidad` | entero | Sí | Entre 1 y 99, y no mayor al stock |
| `metodo_envio` | texto | No | `estandar` (por defecto, $4.990) o `retiro` (sin costo) |
| `direccion_envio` | texto | Según el caso | Hasta 220 caracteres. Obligatoria con envío `estandar`, salvo que la cuenta ya tenga una dirección guardada |
| `telefono` | texto | No | Hasta 30 caracteres |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 201 | — | Cuerpo: `{ "ok": true, "id_orden", "subtotal", "costo_envio", "total", "estado": "pagado" }` |
| 400 | `DATOS_INVALIDOS` | `items` vacío o con más de 50 líneas, cantidades fuera de rango, envío inválido o sin dirección |
| 401 | `NO_AUTENTICADO`, `TOKEN_EXPIRADO`, `TOKEN_INVALIDO` | Sin token válido |
| 402 | `PAGO_RECHAZADO` | La pasarela rechazó el pago (la pasarela simulada siempre aprueba; la rama existe para una pasarela real) |
| 404 | `NO_ENCONTRADO` | Algún producto no existe |
| 409 | `SIN_STOCK` | No alcanza el stock de algún producto. El cuerpo trae `productos`: ids afectados. Si el stock se agota en medio del descuento, se devuelve el que ya se había descontado |
| 429 | `DEMASIADAS_COMPRAS` | Más de 30 intentos de compra por hora desde la misma IP |

#### `GET /api/ordenes/mias`

Historial de pedidos **del usuario del token**, del más reciente al más antiguo, con sus ítems.
**Acceso:** token. Sin parámetros: el filtro sale del token, así que nadie puede pedir los
pedidos de otra persona.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Arreglo de órdenes completas (puede estar vacío) |
| 401 | ver autenticación | Sin token válido |

#### `GET /api/ordenes`

Lista **todos** los pedidos, del más reciente al más antiguo, **sin sus ítems**. **Acceso:**
administrador.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Arreglo de resúmenes de orden |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |

#### `GET /api/ordenes/:id`

Detalle de una orden. **Acceso:** token; la ve su dueño o un administrador.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | La orden completa |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 401 | ver autenticación | Sin token válido |
| 403 | `SIN_PERMISO` | La orden es de otro usuario y quien consulta no es administrador |
| 404 | `NO_ENCONTRADO` | No existe la orden |

#### `PUT /api/ordenes/:id/estado`

Cambia el estado de un pedido. **Acceso:** administrador.

**Cuerpo (JSON)**

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|:-----------:|--------|
| `estado` | texto | Sí | `pendiente`, `pagado`, `enviado` o `cancelado` |

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true, "stock": "devuelto" \| "descontado" \| "sin_cambios" }` |
| 400 | `DATOS_INVALIDOS` | `id` inválido o estado fuera de la lista |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe la orden |
| 409 | `SIN_STOCK` | Se intentó reactivar un pedido cancelado y ya no hay stock suficiente de alguna línea (el pedido sigue cancelado) |
| 409 | `ORDEN_MODIFICADA` | Otro administrador cambió el pedido a la vez; hay que actualizar la lista y reintentar |

**Efecto sobre el stock** (`stock` en la respuesta):

- Pasar un pedido a `cancelado` **devuelve** el stock de todas sus líneas (si se compraron 40
  unidades, vuelven las 40): `"stock": "devuelto"`. Cancelarlo otra vez no suma de nuevo.
- Pasar un pedido de `cancelado` a otro estado lo **vuelve a descontar** con la misma guarda atómica
  del checkout: `"stock": "descontado"`. Si ya no alcanza, responde `409 SIN_STOCK` y el pedido
  queda cancelado, sin descontar nada.
- Cualquier otro cambio (por ejemplo `pagado` → `enviado`) no mueve stock: `"stock": "sin_cambios"`.

#### `DELETE /api/ordenes/:id`

Elimina un pedido. Como sus líneas van embebidas en el mismo documento, se eliminan junto con él
(es el `ON DELETE CASCADE` de `DETALLE_ORDEN`). **Acceso:** administrador.

| Código | `codigo` | Cuándo |
|:------:|----------|--------|
| 200 | — | Cuerpo: `{ "ok": true, "stock": "devuelto" \| "sin_cambios" }` |
| 400 | `DATOS_INVALIDOS` | `id` no es un entero positivo |
| 401 / 403 | ver autenticación | Sin token válido / no es administrador |
| 404 | `NO_ENCONTRADO` | No existe la orden |

Si el pedido estaba `pendiente` o `pagado` (la mercadería no ha salido de la tienda), su stock se
**devuelve** (`"stock": "devuelto"`). Si estaba `enviado` ya salió, y si estaba `cancelado` ya se
devolvió al cancelarlo: en ambos casos `"stock": "sin_cambios"`.

---

## 3. Autenticación y Autorización

La API distingue dos preguntas: **¿quién eres?** (autenticación, con un token JWT) y **¿qué puedes
hacer?** (autorización, según tu rol y el recurso).

![Flujo de autenticación y autorización](diagramas/api_flujo_autenticacion.png)

### 3.1 Cómo se obtiene y se usa el token

1. El cliente llama a `POST /api/auth/registro` (cuenta nueva) o `POST /api/auth/login`. Ambos
   responden con `{ "token": "...", "usuario": { ... } }`.
2. En cada llamada a un endpoint protegido envía la cabecera
   `Authorization: Bearer <token>`.
3. Si el token vence (`401 TOKEN_EXPIRADO`) hay que iniciar sesión de nuevo: la API **no** usa
   *refresh tokens*.

El frontend guarda `{ token, ...usuario }` en `localStorage` (clave `mokatcg_session_v2`), agrega
la cabecera a cada petición y, si recibe un `401` con una sesión guardada, la borra y avisa "Tu
sesión expiró". "Cerrar sesión" solo borra ese dato del navegador: el servidor no guarda sesiones.

### 3.2 El token (JWT)

| Propiedad | Valor |
|-----------|-------|
| Algoritmo | HS256 (firma con una clave secreta del servidor, `JWT_SECRET`). El servidor **solo acepta HS256**, lo que descarta ataques con `alg: none` |
| Vigencia | 2 horas (configurable con `JWT_EXPIRES_IN`) |
| Contenido | `sub` (id del usuario, como texto), `rol`, `iat` (emitido) y `exp` (vence) |
| Contraseñas | Se guardan con **bcrypt** (10 rondas) y no se pueden recuperar; nunca salen en una respuesta |

Token de ejemplo (firmado con una clave de documentación; el de tu servidor será distinto):

```text
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwicm9sIjoiY2xpZW50ZSIsImlhdCI6MTc1MDQzNDA1MCwiZXhwIjoxNzUwNDQxMjUwfQ.wPEYFF8EyMyt98e2ZxNHmSgDQeAbrBNR_foXKhe2UtE
```

Su contenido decodificado (se puede ver en <https://jwt.io>; el token está firmado, **no cifrado**,
así que nunca debe llevar datos secretos):

```jsonc
// Cabecera
{
  "alg": "HS256",
  "typ": "JWT"
}

// Carga (payload)
{
  "sub": "1",
  "rol": "cliente",
  "iat": 1750434050,
  "exp": 1750441250
}
```

### 3.3 Qué hace el servidor en cada petición protegida

1. **`requireAuth`** — extrae el token de la cabecera, verifica la firma (solo HS256) y la
   vigencia, y **vuelve a leer al usuario desde MongoDB**. Si la cuenta ya no existe, responde `401`.
   Por eso el rol que cuenta es el **actual** de la base de datos, no el que traía el token: si a un
   administrador se le quita el rol, el cambio rige de inmediato aunque tenga un token antiguo.
2. **`requireRol("administrador")`** — en las rutas de administración. Si el rol no alcanza,
   responde `403`.
3. **Reglas del recurso** — por ejemplo, `GET /api/ordenes/:id` solo deja ver la orden a su dueño o a
   un administrador, y `GET /api/ordenes/mias` filtra por el id **del token**.

**`401` o `403`:** `401` significa "no sé quién eres" (falta el token o no es válido: hay que
autenticarse); `403` significa "sé quién eres, pero no tienes permiso".

### 3.4 Roles

| Rol | Cómo se obtiene | Qué puede hacer |
|-----|-----------------|-----------------|
| Visitante (sin token) | — | Ver el catálogo, registrarse e iniciar sesión |
| `cliente` | Registro público (siempre se crea con este rol) | Lo anterior, más comprar y ver sus propios pedidos |
| `administrador` | Solo lo asigna otro administrador (`POST` o `PUT /api/usuarios`) | Todo lo anterior, más los mantenedores de productos, usuarios y pedidos |

### 3.5 Quién puede llamar a cada endpoint

| Endpoint | Visitante | Cliente | Administrador |
|----------|:---------:|:-------:|:-------------:|
| `GET /api/health` | ✓ | ✓ | ✓ |
| `POST /api/auth/registro`, `POST /api/auth/login` | ✓ | ✓ | ✓ |
| `GET /api/auth/me` | 401 | ✓ | ✓ |
| `GET /api/productos`, `…/expansiones/todas`, `…/:id` | ✓ | ✓ | ✓ |
| `POST`, `PUT`, `DELETE /api/productos` | 401 | 403 | ✓ |
| Todas las rutas de `/api/usuarios` | 401 | 403 | ✓ |
| `POST /api/ordenes` | 401 | ✓ | ✓ |
| `GET /api/ordenes/mias` | 401 | ✓ (propias) | ✓ (propias) |
| `GET /api/ordenes` | 401 | 403 | ✓ |
| `GET /api/ordenes/:id` | 401 | Solo las suyas (si no, 403) | ✓ cualquiera |
| `PUT /api/ordenes/:id/estado`, `DELETE /api/ordenes/:id` | 401 | 403 | ✓ |

> La ocultación de botones o pantallas en el frontend (por ejemplo, el panel de administración) es
> solo comodidad: **el servidor revisa el token y el rol en cada llamada**.

---

## 4. Errores

### 4.1 Formato

Todos los errores de `/api` tienen la misma forma:

```json
{ "error": "Mensaje legible para una persona", "codigo": "CODIGO_PARA_PROGRAMAS" }
```

- `error` está en español y se puede mostrar al usuario.
- `codigo` es estable y es el que debe usar un programa para decidir qué hacer.
- Algunos errores agregan campos: `detalles` (lista de validaciones fallidas), `productos` (ids sin
  stock) o `pedidos` (pedidos que impiden un borrado).

El servidor **no** revela detalles internos: un error inesperado responde un `500` genérico y
el detalle queda solo en el registro del servidor.

### 4.2 Códigos de estado HTTP usados

| Código | Significado en esta API |
|:------:|--------------------------|
| 200 | Éxito |
| 201 | Recurso creado (registro, producto, usuario, orden) |
| 400 | Datos inválidos |
| 401 | Falta autenticación o el token no sirve |
| 402 | Pago rechazado |
| 403 | Autenticado, pero sin permiso |
| 404 | El recurso o la ruta no existen |
| 409 | Conflicto con el estado actual (duplicado, sin stock, restricción de borrado) |
| 413 | Cuerpo de la petición demasiado grande |
| 415 | El archivo subido no es una imagen JPEG, PNG o WebP |
| 429 | Se superó un límite de peticiones |
| 500 | Error interno del servidor |
| 502 | El servicio de almacenamiento de fotos no respondió |
| 503 | Solo en `/api/health`: sin conexión a la base de datos |

### 4.3 Catálogo de códigos de error (`codigo`)

| HTTP | `codigo` | Cuándo ocurre | Campos extra |
|:----:|----------|---------------|--------------|
| 400 | `DATOS_INVALIDOS` | Un dato falta, tiene un tipo o rango incorrecto, o no está en la lista permitida | `detalles` (en validaciones de cuerpo o filtros) |
| 400 | `JSON_INVALIDO` | El cuerpo no es un JSON válido | — |
| 400 | `VALIDACION_ESQUEMA` | MongoDB rechazó un documento por el validador `$jsonSchema` (segunda barrera; normalmente no se ve) | — |
| 401 | `NO_AUTENTICADO` | Falta la cabecera `Authorization: Bearer <token>` | — |
| 401 | `TOKEN_EXPIRADO` | El token venció | — |
| 401 | `TOKEN_INVALIDO` | El token está alterado o su cuenta ya no existe | — |
| 401 | `CREDENCIALES_INVALIDAS` | Email o contraseña incorrectos en el login | — |
| 402 | `PAGO_RECHAZADO` | La pasarela de pago rechazó el cobro | — |
| 403 | `SIN_PERMISO` | El rol no alcanza o la orden es de otra persona | — |
| 404 | `NO_ENCONTRADO` | No existe el producto, usuario u orden pedido | — |
| 404 | `RUTA_NO_ENCONTRADA` | La ruta o el método no existen bajo `/api` | — |
| 409 | `EMAIL_DUPLICADO` | Ya existe una cuenta con ese email | — |
| 409 | `DUPLICADO` | Violación de un índice único no prevista (por ejemplo, dos registros simultáneos con el mismo email) | — |
| 409 | `SIN_STOCK` | No alcanza el stock de algún producto | `productos` |
| 409 | `PRODUCTO_CON_VENTAS` | No se puede eliminar un producto que aparece en pedidos | `pedidos` |
| 409 | `USUARIO_CON_ORDENES` | No se puede eliminar un usuario con órdenes | — |
| 409 | `AUTOELIMINACION` | Un administrador intentó eliminar su propia cuenta | — |
| 413 | `PAYLOAD_DEMASIADO_GRANDE` | El cuerpo supera el límite: 100 KB en JSON, 1 MB en la subida de fotos | — |
| 415 | `IMAGEN_NO_SOPORTADA` | El archivo de una foto no es JPEG, PNG ni WebP, o falta el archivo | — |
| 429 | `LIMITE_EXCEDIDO` | Más de 1000 peticiones por IP en 15 minutos | — |
| 429 | `DEMASIADOS_INTENTOS` | Demasiados intentos de login fallidos o registros desde la misma IP | — |
| 429 | `DEMASIADAS_COMPRAS` | Más de 30 intentos de compra por IP en una hora | — |
| 500 | `ERROR_INTERNO` | Error inesperado del servidor | — |
| 502 | `ALMACENAMIENTO_NO_DISPONIBLE` | El servicio de almacenamiento de fotos no respondió (la foto no se guardó) | — |

### 4.4 Ejemplos de respuestas de error

**Validación (`400`)** — `detalles` lista **todos** los problemas; `error` muestra el primero:

**Respuesta** — `400 Bad Request`

```jsonc
{
  "error": "Datos inválidos: nombre: debe tener al menos 2 caracteres.",
  "codigo": "DATOS_INVALIDOS",
  "detalles": [
    "nombre: debe tener al menos 2 caracteres.",
    "email: no tiene un formato de email válido."
    // … y 1 más
  ]
}
```

**Sin token (`401`):**

**Respuesta** — `401 Unauthorized`

```json
{
  "error": "Falta el token de autenticación (cabecera \"Authorization: Bearer <token>\").",
  "codigo": "NO_AUTENTICADO"
}
```

**Sin permiso (`403`)** — un cliente intenta listar todos los pedidos:

**Respuesta** — `403 Forbidden`

```json
{
  "error": "No tienes permisos para realizar esta acción.",
  "codigo": "SIN_PERMISO"
}
```

**Sin stock (`409`)** — `productos` trae los ids afectados:

**Respuesta** — `409 Conflict`

```json
{
  "error": "Sin stock disponible para: Rayquaza VMAX (Alt Art) #111",
  "codigo": "SIN_STOCK",
  "productos": [
    7
  ]
}
```

**Restricción de borrado (`409`)** — `pedidos` lista los pedidos que impiden eliminar el producto:

**Respuesta** — `409 Conflict`

```json
{
  "error": "No es posible eliminar: el producto tiene ventas asociadas.",
  "codigo": "PRODUCTO_CON_VENTAS",
  "pedidos": [
    {
      "id_orden": 1,
      "estado": "pagado",
      "fecha": "2025-06-15T14:30:00.000Z"
    }
  ]
}
```

**Ruta inexistente (`404`):**

**Respuesta** — `404 Not Found`

```json
{
  "error": "Ruta no encontrada: GET /api/no-existe",
  "codigo": "RUTA_NO_ENCONTRADA"
}
```

---

## 5. Ejemplos

Cada ejemplo muestra la petición (`curl`) y la respuesta que devuelve el código de la API con los
datos de ejemplo (ver la nota al inicio de este documento). Los arreglos largos se abrevian con un comentario `// … y N más`, y los tokens
se acortan con `…`. Los ejemplos forman un recorrido continuo (el producto 18 que se crea en 5.3
se modifica más abajo, etc.).

### 5.0 Preparación

```bash
BASE=http://localhost:3000
# Token de un cliente y de un administrador (requiere jq; si no, copia el token del login a mano)
TOKEN=$(curl -s -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" \
  -d '{"email":"valentina.rojas@mail.com","password":"Cliente123!"}' | jq -r .token)
TOKEN_ADMIN=$(curl -s -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" \
  -d '{"email":"admin@gmail.com","password":"1234"}' | jq -r .token)
```

### 5.1 Salud

`GET /api/health`

**Petición**

```bash
curl "$BASE/api/health"
```

**Respuesta** — `200 OK`

```json
{
  "status": "ok",
  "servicio": "moka-tcg-backend",
  "version": "3.0.0",
  "base_de_datos": "conectada"
}
```

### 5.2 Autenticación

`POST /api/auth/registro` — crea la cuenta de una cliente nueva:

**Petición**

```bash
curl -X POST "$BASE/api/auth/registro" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "Camila Soto Vargas",
    "email": "camila.soto@mail.com",
    "password": "MiClave2025!",
    "direccion_envio": "Los Leones 1234, Providencia"
  }'
```

**Respuesta** — `201 Created`

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ…",
  "usuario": {
    "id_usuario": 3,
    "nombre": "Camila Soto Vargas",
    "email": "camila.soto@mail.com",
    "direccion_envio": "Los Leones 1234, Providencia",
    "rol": "cliente",
    "creado_en": "2025-06-20T15:40:20.000Z"
  }
}
```

`POST /api/auth/login`:

**Petición**

```bash
curl -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "valentina.rojas@mail.com",
    "password": "Cliente123!"
  }'
```

**Respuesta** — `200 OK`

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwicm9sIjoiY2xpZW50ZSIsImlhdCI6MTc1MDQzNDA1MCwiZXhwIjoxNzUwNDQxMjUwfQ.wPEYFF8EyMyt98e2ZxNHmSgDQeAbrBNR_foXKhe2UtE",
  "usuario": {
    "id_usuario": 1,
    "nombre": "Valentina Rojas Muñoz",
    "email": "valentina.rojas@mail.com",
    "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
    "rol": "cliente",
    "creado_en": "2025-06-01T12:00:00.000Z"
  }
}
```

`POST /api/auth/login` con una contraseña equivocada:

**Petición**

```bash
curl -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "valentina.rojas@mail.com",
    "password": "clave-equivocada"
  }'
```

**Respuesta** — `401 Unauthorized`

```json
{
  "error": "Credenciales inválidas.",
  "codigo": "CREDENCIALES_INVALIDAS"
}
```

`GET /api/auth/me`:

**Petición**

```bash
curl "$BASE/api/auth/me" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta** — `200 OK`

```json
{
  "id_usuario": 1,
  "nombre": "Valentina Rojas Muñoz",
  "email": "valentina.rojas@mail.com",
  "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
  "rol": "cliente",
  "creado_en": "2025-06-01T12:00:00.000Z"
}
```

### 5.3 Productos

`GET /api/productos` — singles de la expansión 1, rareza `EX`, hasta $100.000:

**Petición**

```bash
curl "$BASE/api/productos?tipo_producto=single&id_expansion=1&rareza=EX&precio_max=100000"
```

**Respuesta** — `200 OK` · cabecera `X-Total-Count: 1`

```json
[
  {
    "id_producto": 1,
    "nombre": "Charizard ex #199/165",
    "tipo_producto": "single",
    "precio_actual": 78500,
    "cantidad_disponible": 6,
    "imagen_url": "https://placehold.co/400x560/c1443b/f1ead9?text=Charizard+ex",
    "imagen_reverso_url": null,
    "imagen_miniatura_url": null,
    "descripcion": "Carta especial de la expansión Obsidiana Llameante. Ilustración a página completa, muy buscada por coleccionistas.",
    "precio_sugerido": 81200,
    "condicion": "NM",
    "rareza": "EX",
    "acabado": "Foil",
    "idioma": "EN",
    "id_expansion": 1,
    "nombre_set": "Obsidiana Llameante"
  }
]
```

`GET /api/productos` — productos sellados en inglés:

**Petición**

```bash
curl "$BASE/api/productos?tipo_producto=sellado&idioma=EN"
```

**Respuesta** — `200 OK` · cabecera `X-Total-Count: 1`

```json
[
  {
    "id_producto": 11,
    "nombre": "Booster Box · Evoluciones Prismáticas",
    "tipo_producto": "sellado",
    "precio_actual": 189900,
    "cantidad_disponible": 8,
    "imagen_url": "https://placehold.co/400x560/cf9d40/14141a?text=Booster+Box",
    "imagen_reverso_url": null,
    "imagen_miniatura_url": null,
    "descripcion": "36 sobres sellados de fábrica, edición en inglés.",
    "precio_sugerido": 199900,
    "tipo_caja": "Booster Box",
    "idioma": "EN"
  }
]
```

`GET /api/productos` — accesorios, con paginación (`limite=2` devuelve 2 de los 4; el total va en
`X-Total-Count`):

**Petición**

```bash
curl "$BASE/api/productos?tipo_producto=accesorio&limite=2&pagina=1"
```

**Respuesta** — `200 OK` · cabecera `X-Total-Count: 4`

```json
[
  {
    "id_producto": 17,
    "nombre": "Dados Competitivos (set x6)",
    "tipo_producto": "accesorio",
    "precio_actual": 5900,
    "cantidad_disponible": 50,
    "imagen_url": "https://placehold.co/400x560/23232e/cf9d40?text=Dados",
    "imagen_reverso_url": null,
    "imagen_miniatura_url": null,
    "descripcion": "Set de 6 dados acrílicos para contar daño y efectos.",
    "precio_sugerido": null,
    "tipo_accesorio": "Dados",
    "marca": "Moka Tcg"
  },
  {
    "id_producto": 14,
    "nombre": "Deck Box Ultra Pro",
    "tipo_producto": "accesorio",
    "precio_actual": 8900,
    "cantidad_disponible": 35,
    "imagen_url": "https://placehold.co/400x560/1b1b23/cf9d40?text=Deck+Box",
    "imagen_reverso_url": null,
    "imagen_miniatura_url": null,
    "descripcion": "Caja rígida para 100 cartas en fundas, cierre magnético.",
    "precio_sugerido": null,
    "tipo_accesorio": "Deck Box",
    "marca": "Ultra Pro"
  }
]
```

Falta el filtro obligatorio:

**Petición**

```bash
curl "$BASE/api/productos"
```

**Respuesta** — `400 Bad Request`

```json
{
  "error": "El filtro \"tipo_producto\" es obligatorio.",
  "codigo": "DATOS_INVALIDOS"
}
```

Intento de inyección NoSQL (`rareza[$ne]=x`), rechazado:

**Petición**

```bash
curl -g "$BASE/api/productos?tipo_producto=single&rareza[\$ne]=x"
```

**Respuesta** — `400 Bad Request`

```json
{
  "error": "El parámetro \"rareza\" debe ser un único valor de texto.",
  "codigo": "DATOS_INVALIDOS"
}
```

`GET /api/productos/expansiones/todas`:

**Petición**

```bash
curl "$BASE/api/productos/expansiones/todas"
```

**Respuesta** — `200 OK`

```json
[
  {
    "id_expansion": 3,
    "nombre_set": "Evoluciones Prismáticas",
    "fecha_lanzamiento": "2025-01-17"
  },
  {
    "id_expansion": 2,
    "nombre_set": "Fuerzas Paradójicas",
    "fecha_lanzamiento": "2024-03-22"
  },
  {
    "id_expansion": 1,
    "nombre_set": "Obsidiana Llameante",
    "fecha_lanzamiento": "2023-08-11"
  },
  {
    "id_expansion": 4,
    "nombre_set": "Escarlata y Púrpura Base",
    "fecha_lanzamiento": "2023-03-31"
  }
]
```

`GET /api/productos/:id` — ficha de un single y de un producto inexistente:

**Petición**

```bash
curl "$BASE/api/productos/1"
```

**Respuesta** — `200 OK`

```json
{
  "id_producto": 1,
  "nombre": "Charizard ex #199/165",
  "tipo_producto": "single",
  "precio_actual": 78500,
  "cantidad_disponible": 6,
  "imagen_url": "https://placehold.co/400x560/c1443b/f1ead9?text=Charizard+ex",
  "imagen_reverso_url": null,
  "imagen_miniatura_url": null,
  "descripcion": "Carta especial de la expansión Obsidiana Llameante. Ilustración a página completa, muy buscada por coleccionistas.",
  "precio_sugerido": 81200,
  "condicion": "NM",
  "rareza": "EX",
  "acabado": "Foil",
  "idioma": "EN",
  "id_expansion": 1,
  "nombre_set": "Obsidiana Llameante"
}
```

**Petición**

```bash
curl "$BASE/api/productos/9999"
```

**Respuesta** — `404 Not Found`

```json
{
  "error": "Producto no encontrado.",
  "codigo": "NO_ENCONTRADO"
}
```

`POST /api/productos` (administrador) — crea un single (la expansión se valida y su nombre se copia
al producto):

**Petición**

```bash
curl -X POST "$BASE/api/productos" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "Mewtwo ex #058/091",
    "precio_actual": 64900,
    "cantidad_disponible": 3,
    "tipo_producto": "single",
    "imagen_url": "https://placehold.co/400x560/6b4fa0/f1ead9?text=Mewtwo+ex",
    "descripcion": "Carta Foil en perfecto estado.",
    "precio_sugerido": 67000,
    "condicion": "NM",
    "rareza": "EX",
    "acabado": "Foil",
    "idioma": "EN",
    "id_expansion": 2
  }'
```

**Respuesta** — `201 Created`

```json
{
  "id_producto": 18
}
```

`POST /api/productos` — crea un producto sellado (los campos dependen del tipo):

**Petición**

```bash
curl -X POST "$BASE/api/productos" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "Booster Box · Fuerzas Paradójicas",
    "precio_actual": 179900,
    "cantidad_disponible": 5,
    "tipo_producto": "sellado",
    "tipo_caja": "Booster Box",
    "idioma": "ES"
  }'
```

**Respuesta** — `201 Created`

```json
{
  "id_producto": 19
}
```

`POST /api/productos` con una cuenta de cliente:

**Petición**

```bash
curl -X POST "$BASE/api/productos" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "X",
    "precio_actual": 1000,
    "tipo_producto": "accesorio"
  }'
```

**Respuesta** — `403 Forbidden`

```json
{
  "error": "No tienes permisos para realizar esta acción.",
  "codigo": "SIN_PERMISO"
}
```

`POST /api/productos` con datos inválidos (la respuesta lista todos los errores):

**Petición**

```bash
curl -X POST "$BASE/api/productos" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "",
    "precio_actual": -5,
    "tipo_producto": "single",
    "condicion": "XX"
  }'
```

**Respuesta** — `400 Bad Request`

```jsonc
{
  "error": "Datos inválidos: nombre: es obligatorio.",
  "codigo": "DATOS_INVALIDOS",
  "detalles": [
    "nombre: es obligatorio.",
    "precio_actual: debe estar entre 1 y 100000000."
    // … y 4 más
  ]
}
```

`PUT /api/productos/:id` — baja el precio, sube el stock y borra la descripción (`""`):

**Petición**

```bash
curl -X PUT "$BASE/api/productos/18" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "precio_actual": 59900,
    "cantidad_disponible": 4,
    "descripcion": ""
  }'
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

El producto después del cambio (`descripcion` ahora es `null`):

**Petición**

```bash
curl "$BASE/api/productos/18"
```

**Respuesta** — `200 OK`

```json
{
  "id_producto": 18,
  "nombre": "Mewtwo ex #058/091",
  "tipo_producto": "single",
  "precio_actual": 59900,
  "cantidad_disponible": 4,
  "imagen_url": "https://placehold.co/400x560/6b4fa0/f1ead9?text=Mewtwo+ex",
  "imagen_reverso_url": null,
  "imagen_miniatura_url": null,
  "descripcion": null,
  "precio_sugerido": 67000,
  "condicion": "NM",
  "rareza": "EX",
  "acabado": "Foil",
  "idioma": "EN",
  "id_expansion": 2,
  "nombre_set": "Fuerzas Paradójicas"
}
```

`DELETE /api/productos/:id` — el producto 1 está en un pedido, así que no se puede borrar:

**Petición**

```bash
curl -X DELETE "$BASE/api/productos/1" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `409 Conflict`

```json
{
  "error": "No es posible eliminar: el producto tiene ventas asociadas.",
  "codigo": "PRODUCTO_CON_VENTAS",
  "pedidos": [
    {
      "id_orden": 1,
      "estado": "pagado",
      "fecha": "2025-06-15T14:30:00.000Z"
    }
  ]
}
```

`DELETE /api/productos/:id` — el producto sellado que se creó recién no tiene ventas:

**Petición**

```bash
curl -X DELETE "$BASE/api/productos/19" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

#### Subir las fotos de un producto (Entrega 3)

`PUT /api/productos/:id/imagenes/:lado` (administrador) — el cuerpo es el archivo, no JSON. Los
resultados siguientes salen de ejecutar `servicios/imagenes.js` con una carta de 744 × 1039 px
(JPEG de 223.121 bytes) y el proveedor `local`; con `s3` solo cambian las URL.

**Petición** — foto del anverso

```bash
curl -X PUT "$BASE/api/productos/4/imagenes/anverso" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: image/jpeg" \
  --data-binary @dragonite-anverso.jpg
```

**Respuesta** — `200 OK`

```json
{
  "ok": true,
  "lado": "anverso",
  "url": "/media/productos/4/anverso-d2fff6f3d8.jpg",
  "miniatura_url": "/media/productos/4/miniatura-d2fff6f3d8.webp",
  "bytes": 223121,
  "tipo": "image/jpeg"
}
```

**Petición** — foto del reverso (no genera miniatura)

```bash
curl -X PUT "$BASE/api/productos/4/imagenes/reverso" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: image/jpeg" \
  --data-binary @dragonite-reverso.jpg
```

**Respuesta** — `200 OK`

```json
{
  "ok": true,
  "lado": "reverso",
  "url": "/media/productos/4/reverso-d2fff6f3d8.jpg",
  "miniatura_url": null,
  "bytes": 223121,
  "tipo": "image/jpeg"
}
```

Después de la subida, `GET /api/productos/4` trae los tres campos nuevos:

```json
{
  "imagen_url": "/media/productos/4/anverso-d2fff6f3d8.jpg",
  "imagen_reverso_url": "/media/productos/4/reverso-d2fff6f3d8.jpg",
  "imagen_miniatura_url": "/media/productos/4/miniatura-d2fff6f3d8.webp"
}
```

**Errores de la subida**

```json
// 415 — el archivo no es una imagen (por ejemplo, un script con extensión .jpg)
{ "error": "El archivo no es una imagen JPEG, PNG o WebP válida.", "codigo": "IMAGEN_NO_SOPORTADA" }

// 415 — se envió JSON en vez del archivo
{ "error": "El Content-Type debe ser image/jpeg, image/png o image/webp y el cuerpo, el archivo.", "codigo": "IMAGEN_NO_SOPORTADA" }

// 413 — más de 1 MB
{ "error": "El cuerpo de la solicitud supera el límite permitido (1000 KB).", "codigo": "PAYLOAD_DEMASIADO_GRANDE" }

// 400 — lado desconocido
{ "error": "El lado de la foto debe ser \"anverso\" o \"reverso\".", "codigo": "DATOS_INVALIDOS" }

// 502 — el bucket no respondió; el producto queda como estaba
{ "error": "El servicio de almacenamiento de fotos no está disponible. Intenta nuevamente en unos minutos.", "codigo": "ALMACENAMIENTO_NO_DISPONIBLE" }
```

`DELETE /api/productos/4/imagenes/reverso` responde `200` con `{ "ok": true }`.

### 5.4 Usuarios (administrador)

`GET /api/usuarios`:

**Petición**

```bash
curl "$BASE/api/usuarios" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
[
  {
    "id_usuario": 3,
    "nombre": "Camila Soto Vargas",
    "email": "camila.soto@mail.com",
    "direccion_envio": "Los Leones 1234, Providencia",
    "rol": "cliente",
    "creado_en": "2025-06-20T15:40:20.000Z"
  },
  {
    "id_usuario": 2,
    "nombre": "Etienne Araya",
    "email": "etienne.admin@mokatcg.cl",
    "direccion_envio": "Bodega Central, Viña del Mar",
    "rol": "administrador",
    "creado_en": "2025-06-01T12:00:00.000Z"
  },
  {
    "id_usuario": 1,
    "nombre": "Valentina Rojas Muñoz",
    "email": "valentina.rojas@mail.com",
    "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
    "rol": "cliente",
    "creado_en": "2025-06-01T12:00:00.000Z"
  }
]
```

`GET /api/usuarios/:id`:

**Petición**

```bash
curl "$BASE/api/usuarios/1" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
{
  "id_usuario": 1,
  "nombre": "Valentina Rojas Muñoz",
  "email": "valentina.rojas@mail.com",
  "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
  "rol": "cliente",
  "creado_en": "2025-06-01T12:00:00.000Z"
}
```

`POST /api/usuarios`:

**Petición**

```bash
curl -X POST "$BASE/api/usuarios" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "Matías Fuentes Díaz",
    "email": "matias.fuentes@mail.com",
    "password": "Temporal2025!",
    "direccion_envio": "Av. Apoquindo 4500, Las Condes",
    "rol": "cliente"
  }'
```

**Respuesta** — `201 Created`

```json
{
  "id_usuario": 4
}
```

`PUT /api/usuarios/:id` — asciende al usuario a administrador y cambia su dirección:

**Petición**

```bash
curl -X PUT "$BASE/api/usuarios/4" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "rol": "administrador",
    "direccion_envio": "Av. Apoquindo 4501, Las Condes"
  }'
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

`PUT /api/usuarios/:id` — un administrador no puede quitarse su propio rol:

**Petición**

```bash
curl -X PUT "$BASE/api/usuarios/2" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "rol": "cliente"
  }'
```

**Respuesta** — `400 Bad Request`

```json
{
  "error": "No puedes quitarte tu propio rol de administrador.",
  "codigo": "DATOS_INVALIDOS"
}
```

`DELETE /api/usuarios/:id` — un usuario con órdenes no se puede eliminar:

**Petición**

```bash
curl -X DELETE "$BASE/api/usuarios/1" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `409 Conflict`

```json
{
  "error": "No es posible eliminar: el usuario tiene órdenes de compra asociadas.",
  "codigo": "USUARIO_CON_ORDENES"
}
```

`DELETE /api/usuarios/:id` — el usuario recién creado no tiene órdenes:

**Petición**

```bash
curl -X DELETE "$BASE/api/usuarios/4" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

### 5.5 Órdenes

`POST /api/ordenes` — checkout de una cliente: 1 Booster Box y 2 Deck Box con envío estándar. El
total es $207.700 de productos más $4.990 de envío:

**Petición**

```bash
curl -X POST "$BASE/api/ordenes" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "metodo_envio": "estandar",
    "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
    "telefono": "+56 9 8765 4321",
    "items": [
      {
        "id_producto": 11,
        "cantidad": 1
      },
      {
        "id_producto": 14,
        "cantidad": 2
      }
    ]
  }'
```

**Respuesta** — `201 Created`

```json
{
  "ok": true,
  "id_orden": 2,
  "subtotal": 207700,
  "costo_envio": 4990,
  "total": 212690,
  "estado": "pagado"
}
```

`POST /api/ordenes` — pide 2 unidades de un producto con 1 en stock (no se descuenta nada):

**Petición**

```bash
curl -X POST "$BASE/api/ordenes" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "metodo_envio": "retiro",
    "items": [
      {
        "id_producto": 7,
        "cantidad": 2
      }
    ]
  }'
```

**Respuesta** — `409 Conflict`

```json
{
  "error": "Sin stock disponible para: Rayquaza VMAX (Alt Art) #111",
  "codigo": "SIN_STOCK",
  "productos": [
    7
  ]
}
```

`GET /api/ordenes/mias` — los pedidos de la cliente, con sus ítems (el más reciente primero):

**Petición**

```bash
curl "$BASE/api/ordenes/mias" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta** — `200 OK`

```jsonc
[
  {
    "id_orden": 2,
    "fecha": "2025-06-20T15:45:35.000Z",
    "estado": "pagado",
    "metodo_envio": "estandar",
    "total": 212690,
    "cliente": "Valentina Rojas Muñoz",
    "id_usuario": 1,
    "cliente_email": "valentina.rojas@mail.com",
    "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
    "telefono": "+56 9 8765 4321",
    "subtotal": 207700,
    "costo_envio": 4990,
    "items": [
      {
        "id_producto": 11,
        "nombre": "Booster Box · Evoluciones Prismáticas",
        "tipo_producto": "sellado",
        "cantidad": 1,
        "precio_historico": 189900
      },
      {
        "id_producto": 14,
        "nombre": "Deck Box Ultra Pro",
        "tipo_producto": "accesorio",
        "cantidad": 2,
        "precio_historico": 8900
      }
    ],
    "pago": {
      "metodo": "simulado",
      "referencia": "SIM-CC5AFC88CE",
      "aprobado_en": "2025-06-20T15:45:35.000Z"
    }
  },
  {
    "id_orden": 1,
    "fecha": "2025-06-15T14:30:00.000Z",
    "estado": "pagado",
    "metodo_envio": "estandar",
    "total": 480990,
    "cliente": "Valentina Rojas Muñoz",
    "id_usuario": 1,
    "cliente_email": "valentina.rojas@mail.com",
    "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
    "telefono": null,
    "subtotal": 476000,
    "costo_envio": 4990,
    "items": [
      {
        "id_producto": 1,
        "nombre": "Charizard ex #199/165",
        "tipo_producto": "single",
        "cantidad": 1,
        "precio_historico": 78500
      },
      {
        "id_producto": 5,
        "nombre": "Lugia VSTAR (Alt Art) #188",
        "tipo_producto": "single",
        "cantidad": 1,
        "precio_historico": 187300
      }
      // … y 3 más
    ],
    "pago": {
      "metodo": "simulado",
      "referencia": "SIM-000001",
      "aprobado_en": "2025-06-15T14:30:00.000Z"
    }
  }
]
```

`GET /api/ordenes` (administrador) — todos los pedidos, sin ítems:

**Petición**

```bash
curl "$BASE/api/ordenes" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
[
  {
    "id_orden": 2,
    "fecha": "2025-06-20T15:45:35.000Z",
    "estado": "pagado",
    "metodo_envio": "estandar",
    "total": 212690,
    "cliente": "Valentina Rojas Muñoz",
    "id_usuario": 1,
    "cliente_email": "valentina.rojas@mail.com"
  },
  {
    "id_orden": 1,
    "fecha": "2025-06-15T14:30:00.000Z",
    "estado": "pagado",
    "metodo_envio": "estandar",
    "total": 480990,
    "cliente": "Valentina Rojas Muñoz",
    "id_usuario": 1,
    "cliente_email": "valentina.rojas@mail.com"
  }
]
```

`GET /api/ordenes/:id`:

**Petición**

```bash
curl "$BASE/api/ordenes/2" \
  -H "Authorization: Bearer $TOKEN"
```

**Respuesta** — `200 OK`

```json
{
  "id_orden": 2,
  "fecha": "2025-06-20T15:45:35.000Z",
  "estado": "pagado",
  "metodo_envio": "estandar",
  "total": 212690,
  "cliente": "Valentina Rojas Muñoz",
  "id_usuario": 1,
  "cliente_email": "valentina.rojas@mail.com",
  "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
  "telefono": "+56 9 8765 4321",
  "subtotal": 207700,
  "costo_envio": 4990,
  "items": [
    {
      "id_producto": 11,
      "nombre": "Booster Box · Evoluciones Prismáticas",
      "tipo_producto": "sellado",
      "cantidad": 1,
      "precio_historico": 189900
    },
    {
      "id_producto": 14,
      "nombre": "Deck Box Ultra Pro",
      "tipo_producto": "accesorio",
      "cantidad": 2,
      "precio_historico": 8900
    }
  ],
  "pago": {
    "metodo": "simulado",
    "referencia": "SIM-CC5AFC88CE",
    "aprobado_en": "2025-06-20T15:45:35.000Z"
  }
}
```

`GET /api/ordenes/:id` con la cuenta de otra persona:

**Petición**

```bash
curl "$BASE/api/ordenes/2" \
  -H "Authorization: Bearer $TOKEN_OTRO"
```

**Respuesta** — `403 Forbidden`

```json
{
  "error": "No tienes permiso para ver esta orden.",
  "codigo": "SIN_PERMISO"
}
```

`PUT /api/ordenes/:id/estado` (administrador):

**Petición**

```bash
curl -X PUT "$BASE/api/ordenes/2/estado" \
  -H "Authorization: Bearer $TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "estado": "enviado"
  }'
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

`DELETE /api/ordenes/:id` (administrador) — elimina el pedido junto con sus ítems:

**Petición**

```bash
curl -X DELETE "$BASE/api/ordenes/2" \
  -H "Authorization: Bearer $TOKEN_ADMIN"
```

**Respuesta** — `200 OK`

```json
{
  "ok": true
}
```

---

## 6. Límites y Cuotas

Los límites protegen la disponibilidad del servicio y la tienda (stock). Se aplican por **dirección
IP** (detrás del proxy de Render se usa la IP real del visitante, `trust proxy`), y los valores están
en [`backend/config.js`](../backend/config.js).

### 6.1 Límites de peticiones

| Límite | Valor | Se aplica a | Al excederlo |
|--------|-------|-------------|--------------|
| Peticiones a la API | 1000 por IP cada 15 min | Todo `/api`, salvo `/api/health` | `429 LIMITE_EXCEDIDO` |
| Inicios de sesión fallidos | 10 por IP cada 15 min | `POST /api/auth/login` (solo cuentan las respuestas `401`; un login correcto no gasta cupo) | `429 DEMASIADOS_INTENTOS` |
| Cuentas nuevas | 10 por IP cada 15 min | `POST /api/auth/registro` (solo cuentan los registros exitosos) | `429 DEMASIADOS_INTENTOS` |
| Intentos de compra | 30 por IP por hora | `POST /api/ordenes` | `429 DEMASIADAS_COMPRAS` |
| Subidas de fotos | 60 por IP por hora | `PUT /api/productos/:id/imagenes/:lado` | `429 LIMITE_EXCEDIDO` |

Cuando se supera un límite, la respuesta es un `429` con las cabeceras estándar del borrador 7
de IETF para límites (`RateLimit-Policy`, `RateLimit` y `Retry-After`, que indica en segundos
cuánto esperar):

```http
HTTP/1.1 429 Too Many Requests
RateLimit-Policy: 10;w=900
RateLimit: limit=10, remaining=0, reset=842
Retry-After: 842
Content-Type: application/json; charset=utf-8

{ "error": "Demasiados intentos. Espera unos minutos antes de volver a intentarlo.", "codigo": "DEMASIADOS_INTENTOS" }
```

Las cabeceras `RateLimit`, `RateLimit-Policy` y `Retry-After` están expuestas por CORS, de modo que
el frontend también puede leerlas.

### 6.2 Límites de tamaño y cantidad

| Concepto | Límite |
|----------|--------|
| Cuerpo de una petición JSON | 100 KB (`413 PAYLOAD_DEMASIADO_GRANDE`) |
| Archivo de una foto | 1 MB; JPEG, PNG o WebP (`413`, `415`) |
| Líneas por orden | 50 |
| Unidades por línea de la orden | 99 |
| Productos por página (`limite`) | Hasta 500 (200 por defecto); `pagina` hasta 100000 |
| Nombre de usuario | 2 a 120 caracteres |
| Email | Hasta 160 caracteres |
| Contraseña | Mínimo 8 caracteres y máximo 72 bytes |
| Dirección de envío / teléfono | Hasta 220 / 30 caracteres |
| Nombre de producto / descripción / URL de imagen | Hasta 160 / 2000 / 255 caracteres |
| Precio de un producto | Entre 1 y 100.000.000 (CLP) |
| Stock de un producto | Entre 0 y 100000 |
| Vigencia del token | 2 horas |

### 6.3 Cuotas de la infraestructura

La API se despliega en Render (servicio web) con MongoDB Atlas (base de datos). Ambos tienen
planes gratuitos con restricciones propias que **dependen del proveedor y pueden cambiar**
(revisar su documentación vigente):

- **Render, plan gratuito:** el servicio se suspende tras un período sin tráfico y la primera
  petición posterior tarda más (arranque en frío). Conviene "despertar" el servicio antes de una
  demostración con `GET /api/health`.
- **Almacenamiento de fotos (Entrega 3):** con `STORAGE_PROVIDER=local` las fotos se guardan en el disco de Render y se pierden en cada despliegue; con `s3` (Cloudflare R2 en la decisión del Control 3) van a un bucket con 10 GB gratis al mes. La comparación completa está en [ALMACENAMIENTO_FOTOS.md](ALMACENAMIENTO_FOTOS.md).
- **MongoDB Atlas, plan gratuito (M0):** almacenamiento y capacidad acotados; suficiente para el
  volumen de este proyecto.

### 6.4 Cómo se pueden cambiar

Los límites son constantes en `backend/config.js`; el límite de intentos de login y registro también
se puede ajustar con la variable de entorno `AUTH_RATE_LIMIT_MAX` (útil para pruebas repetidas). Los
contadores se guardan en la memoria del servidor: se reinician al reiniciar y no se comparten entre
varias instancias (ver [limitaciones](#84-limitaciones-conocidas)).

---

## 7. Consideraciones de Seguridad

### 7.1 Medidas implementadas

| Área | Qué se hace | Dónde |
|------|-------------|-------|
| **Contraseñas** | Hash con bcrypt (10 rondas) y sal; mínimo 8 caracteres y máximo 72 bytes (límite de bcrypt); nunca se devuelven | `routes/auth.js`, `utils/modelos.js` |
| **Sesión** | JWT con firma HS256, algoritmo fijado al verificar, vigencia de 2 h y clave secreta obligatoria en producción (mínimo 16 caracteres y distinta de la de ejemplo; si falta o es insegura, el servidor no arranca) | `middleware/auth.js`, `config.js` |
| **Autorización** | Rol verificado en el servidor en cada petición y leído de la base de datos (no del token); control de propiedad en los pedidos; el rol nunca se toma del cuerpo del registro | `middleware/auth.js`, `routes/*` |
| **Enumeración de cuentas** | El login responde el mismo mensaje y tarda lo mismo si el email no existe (compara contra un hash falso) | `routes/auth.js` |
| **Inyección NoSQL** | Los datos de entrada solo pueden ser texto o número, nunca objetos: `{ "email": { "$ne": null } }` o `?rareza[$ne]=x` se rechazan antes de llegar a una consulta | `utils/validar.js` |
| **Validación de datos** | Tipos, rangos, listas permitidas y longitudes en cada ruta, más el validador `$jsonSchema` de MongoDB como segunda barrera | `utils/validar.js`, `schema.js` |
| **Integridad de la compra** | El comprador sale del token; los precios y el stock se leen de la base de datos; el descuento es atómico con condición y se compensa si algo falla | `routes/ordenes.js` |
| **XSS** | El frontend escapa todo texto que dibuja (`esc()`), y la Content-Security-Policy solo permite scripts propios (`script-src 'self'`) | `frontend/js/api.js`, `app.js` |
| **Cabeceras HTTP** | `helmet` con CSP propia (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), sin `X-Powered-By`, `Cache-Control: no-store` en la API | `app.js` |
| **CORS** | Orígenes permitidos configurables con `CORS_ORIGIN` (por defecto, cualquiera: la API usa cabecera `Authorization` y no cookies, así que no hay riesgo de CSRF) | `app.js` |
| **Abuso** | Límites por IP (global, login, registro y compras), tamaño máximo de cuerpo (100 KB), tope de líneas por orden y de tamaño de página | `app.js`, `routes/*`, `config.js` |
| **Subida de fotos** | Solo administradores; el formato se verifica por los primeros bytes del archivo (JPEG, PNG o WebP), tope de 1 MB, 60 subidas por IP y hora, y el nombre del archivo lo genera el servidor (`productos/<id>/<lado>-<hash>.<ext>`), nunca el cliente: no hay rutas controladas por el usuario. Las claves del bucket viven solo en variables de entorno | `servicios/imagenes.js`, `servicios/almacenamiento.js`, `routes/productos.js` |
| **Errores** | Mensajes genéricos al cliente (`500` sin detalles internos); el detalle queda solo en el registro del servidor | `middleware/errores.js` |
| **Secretos** | Se leen de variables de entorno (`.env` está en `.gitignore`; en Render se cargan en el panel); `MONGODB_URI` y `JWT_SECRET` son obligatorios en producción | `config.js`, `render.yaml` |
| **Transporte** | HTTPS lo entrega Render, y la conexión a Atlas va cifrada con TLS | plataforma |

### 7.2 Mapeo con OWASP API Security Top 10 (2023)

| Riesgo | Cómo se aborda |
|--------|----------------|
| API1 · Autorización a nivel de objeto | `GET /api/ordenes/:id` valida que la orden sea del usuario (o administrador); `/api/ordenes/mias` filtra por el id del token |
| API2 · Autenticación rota | bcrypt, JWT con algoritmo fijo y expiración, mensaje genérico y tiempo parejo en el login, límite de intentos por IP |
| API3 · Autorización a nivel de propiedad | Respuestas armadas con funciones de conversión (nunca sale `password_hash`); campos permitidos explícitos en cada ruta, de modo que un cuerpo con `rol` o `_id` ajenos se ignora |
| API4 · Consumo de recursos sin límite | Tamaño de cuerpo, límites de peticiones, páginas de máximo 500 y 50 líneas por orden |
| API5 · Autorización a nivel de función | `requireRol("administrador")` en todas las rutas de administración, aplicado en el servidor |
| API6 · Flujos de negocio sensibles | Límite de compras por hora, descuento de stock atómico, precios tomados de la base de datos |
| API7 · SSRF | No aplica: el servidor nunca descarga URLs; `imagen_url` solo se guarda y la carga el navegador (restringida por la CSP a `https:`) |
| API8 · Configuración de seguridad incorrecta | `helmet` y CSP, CORS configurable, secretos obligatorios en producción, sin trazas de error hacia el cliente |
| API9 · Gestión de inventario inadecuada | Un solo servicio y una sola versión, documentados aquí; `/api/health` informa la versión |
| API10 · Consumo inseguro de otras APIs | La pasarela de pago es simulada; al integrar una real habrá que validar su respuesta y el monto en el servidor |

### 7.3 Riesgos conocidos y mejoras pendientes

Estas son limitaciones **conscientes** del alcance académico de la Etapa 2:

1. **Token en `localStorage`.** Si hubiera una vulnerabilidad XSS, un script podría leerlo. Se
   mitiga con la CSP y el escape de texto; la alternativa sería una cookie `httpOnly` con
   protección CSRF.
2. **Sin revocación de tokens.** Cerrar sesión solo borra el token del navegador; un token robado
   sirve hasta que venza (2 h). Sí se revoca de inmediato al borrar la cuenta o cambiar el rol (se
   relee de la base de datos), pero **cambiar la contraseña no invalida los tokens ya emitidos**.
3. **Límites en memoria.** Se reinician con el servidor y no se comparten entre instancias; con
   varias instancias habría que usar un almacén compartido (por ejemplo, Redis).
4. **Bloqueo solo por IP**, no por cuenta: varias IPs podrían probar contraseñas contra una misma
   cuenta (aunque cada IP está limitada).
5. **Sin verificación de email ni recuperación de contraseña.**
6. **Sin registro de auditoría** de las acciones de administración.
7. **CORS abierto por defecto** (se restringe con `CORS_ORIGIN`); es seguro mientras no se usen
   cookies de sesión.
8. **Pasarela de pago simulada.** No se manejan datos de tarjetas en ninguna parte del sistema.
9. **Credenciales de ejemplo.** Las cuentas del `seed` son públicas en este repositorio: hay que
   cambiarlas con `ADMIN_PASSWORD` y `DEMO_PASSWORD` en cualquier despliegue real.

---

## 8. Otros aspectos

### 8.1 Versionado y compatibilidad

La API no usa prefijo de versión en la ruta. La versión actual es la **3.0.0** (informada en
`/api/health`). Se conservaron los nombres de campo de la Etapa 1 aunque en MongoDB el
identificador se guarde en `_id` (la capa `utils/modelos.js` hace la traducción), de modo que el
frontend no tuvo que cambiar de vocabulario.

### 8.2 Idempotencia y reintentos

- `GET`, `PUT` y `DELETE` se pueden repetir sin efectos extra (un segundo `DELETE` responde `404`).
- `POST /api/ordenes` **no es idempotente**: enviarlo dos veces crea dos pedidos y descuenta el
  stock dos veces. El frontend desactiva el botón mientras la petición está en curso. Una mejora
  futura sería aceptar una cabecera `Idempotency-Key`.

### 8.3 Concurrencia

Dos compradores pueden querer la última unidad a la vez. Cada descuento de stock es una operación
atómica con condición (`cantidad_disponible >= n`): uno de los dos lo consigue y el otro recibe
`409 SIN_STOCK`, devolviéndose antes el stock que ya se hubiera descontado de otras líneas. El
detalle está en el diagrama [5b](DIAGRAMAS_SECUENCIA.md#5b-checkout--descuento-de-stock-y-orden)
y en [MODELO_NOSQL.md](MODELO_NOSQL.md#9-consistencia-del-checkout-sin-transacciones).

### 8.4 Limitaciones conocidas

Para no sorprender a quien use o evalúe la API:

- **Devolver el stock al cancelar no es una transacción:** el cambio de estado y la devolución son
  dos operaciones seguidas. Si el servidor se detuviera justo entre ambas, el pedido quedaría
  cancelado sin que el stock se haya repuesto (se corrige editando el producto).
- **El estado de un pedido puede cambiar a cualquier valor** de la lista (no hay una máquina de
  estados que impida, por ejemplo, pasar de `enviado` a `pendiente`).
- **El pago es simulado:** siempre se aprueba y la referencia es del tipo `SIM-XXXXXXXXXX`. La rama
  `402 PAGO_RECHAZADO` existe pero hoy no se alcanza.
- **No hay refresh tokens ni cierre de sesión en el servidor** (ver 7.3).
- **Un fallo del servidor en medio del checkout** (por ejemplo, que el proceso se detenga justo
  después de descontar el stock y antes de crear la orden) podría dejar stock descontado sin orden;
  las transacciones multi-documento de MongoDB lo evitarían y no se usan para no exigir un *replica
  set* en desarrollo.
- **Las expansiones no se pueden crear, editar ni borrar por la API** (se cargan con el `seed`).
- **Los listados de usuarios y pedidos no tienen paginación**: devuelven todos los registros.

### 8.5 Variables de entorno

| Variable | Obligatoria | Valor por defecto | Para qué sirve |
|----------|:-----------:|-------------------|----------------|
| `MONGODB_URI` | En producción | `mongodb://127.0.0.1:27017` (solo en desarrollo) | Cadena de conexión de MongoDB (Atlas: `mongodb+srv://…`) |
| `MONGODB_DB` | No | `moka_tcg` | Nombre de la base de datos |
| `JWT_SECRET` | En producción | secreto fijo solo para desarrollo | Clave con la que se firman los tokens (en producción: mínimo 16 caracteres y distinta del valor de ejemplo, o el servidor no arranca) |
| `JWT_EXPIRES_IN` | No | `2h` | Vigencia del token |
| `BCRYPT_ROUNDS` | No | `10` | Costo del hash de contraseñas |
| `ADMIN_EMAIL` | No | `admin@gmail.com` | Correo de la cuenta administradora de ejemplo |
| `ADMIN_PASSWORD` | No | `1234` | Contraseña de la cuenta administradora de ejemplo |
| `DEMO_PASSWORD` | No | `Cliente123!` | Contraseña de la cuenta cliente de ejemplo |
| `AUTO_SEED` | No | `true` | Si la base está vacía al arrancar, carga los datos de ejemplo |
| `CORS_ORIGIN` | No | vacío (cualquier origen) | Orígenes permitidos, separados por coma |
| `VALIDATION_ACTION` | No | `error` | `warn` solo registra los documentos que no cumplen el esquema, en vez de rechazarlos |
| `AUTH_RATE_LIMIT_MAX` | No | `10` | Intentos de login fallidos y registros por IP cada 15 min |
| `PORT` | No | `3000` | Puerto del servidor (Render lo define solo) |
| `NODE_ENV` | No | — | `production` activa las exigencias de seguridad y `trust proxy` |

### 8.6 Pruebas

| Comando (en `backend/`) | Qué comprueba |
|-------------------------|---------------|
| `npm run smoke` | Recorre los flujos principales contra un servidor en marcha (local o desplegado): catálogo y filtros, registro y login, permisos por rol, mantenedor de productos, checkout con control de stock, pedidos e integridad. Deja la base como estaba |
| `npm test` | Pruebas de integración (`node:test`) de la API contra una base de pruebas (`moka_tcg_test`, que se vacía antes de empezar) |
| `npm run verify:nosql` | Ejecuta las 13 consultas SQL de la Etapa 1 y sus versiones en MongoDB sobre los mismos datos y comprueba que dan lo mismo |

### 8.7 Cambios de la API respecto a la Etapa 1

| Tema | Etapa 1 | Etapa 2 |
|------|---------|---------|
| Base de datos | SQLite | MongoDB (ver [MODELO_NOSQL.md](MODELO_NOSQL.md)) |
| Seguridad | Sin autenticación; el "login" buscaba un email | Registro y login con contraseña (bcrypt) y JWT; rutas de administración protegidas por rol |
| Endpoints nuevos | — | `POST /api/auth/registro`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/ordenes/mias` |
| Endpoint eliminado | `GET /api/usuarios/buscar/por-email` | Reemplazado por `POST /api/auth/login` |
| Checkout | El cuerpo incluía `id_usuario` | El comprador sale del token; la respuesta agrega `subtotal` y `costo_envio` |
| Pedidos | Sin dirección ni teléfono por pedido | Cada pedido guarda `direccion_envio`, `telefono`, el desglose y la referencia de pago |
| Errores | `{ "error": "..." }` | `{ "error": "...", "codigo": "..." }` con códigos estables |
| Límites | Ninguno | Límites por IP, tamaño de cuerpo, cabeceras de seguridad y CORS configurable |
| Catálogo | Sin paginación | `pagina` y `limite`, y el total en `X-Total-Count` |

### 8.7b Cambios de la API en la Etapa 3

| Tema | Etapa 2 | Etapa 3 |
|------|---------|---------|
| Fotos | Solo una URL externa escrita a mano (`imagen_url`) | Subida de archivos con `PUT /api/productos/:id/imagenes/:lado`; campos `imagen_reverso_url` e `imagen_miniatura_url`; almacenamiento intercambiable (`STORAGE_PROVIDER`) |
| Catálogo | `GET /api/productos` devolvía hasta 200 productos por defecto y el frontend los pedía todos | El frontend pide 24 por página (`pagina`, `limite`) y muestra "Cargar más"; el listado usa la miniatura |
| Endpoints | 21 | 23 (`PUT` y `DELETE /api/productos/:id/imagenes/:lado`) |
| Errores nuevos | — | `415 IMAGEN_NO_SOPORTADA`, `502 ALMACENAMIENTO_NO_DISPONIBLE`; el `413` también aplica a fotos (1 MB) |
| Versión | 2.0.0 | 3.0.0 |

### 8.8 Próximos pasos posibles

Integrar una pasarela de pago real (Webpay o Mercado Pago) con confirmación asíncrona (el estado
`pendiente` ya existe para eso); *refresh tokens* o cookies `httpOnly`; límites de peticiones en
Redis; transacciones multi-documento sobre un *replica set*; devolver el stock al cancelar un pedido;
paginación en los listados de administración; y una especificación OpenAPI para generar clientes y
pruebas automáticas.

---

## Apéndice — Espejo relacional (SQL) de la API

Además de los endpoints sobre MongoDB, la API expone el CRUD de **productos** sobre el modelo relacional de la
Etapa 1 (`database/relacional/`), ejecutando SQL real. Es una base **SQLite en memoria** creada al primer uso con
`01_schema.sql` y `02_seed.sql`; se reinicia al reiniciar el servidor y **no reemplaza a MongoDB** (la tienda, las
cuentas y los pedidos siguen en MongoDB). Requiere Node 22.13 o superior (`node:sqlite`); con una versión menor
responde `503 SQL_NO_DISPONIBLE` y el resto de la API no se ve afectada. Todas las respuestas incluyen el campo
`motor` para dejar claro de qué base vienen.

| Método | Ruta | Acceso | SQL que ejecuta |
| --- | --- | --- | --- |
| GET | `/api/sql/productos?tipo_producto=` | público | `SELECT … FROM PRODUCTO WHERE tipo_producto = ?` |
| GET | `/api/sql/productos/:id` | público | `SELECT … FROM PRODUCTO WHERE id_producto = ?` |
| POST | `/api/sql/productos` | administrador | `INSERT INTO PRODUCTO …` e `INSERT INTO ACCESORIO …` (solo accesorios) |
| PUT | `/api/sql/productos/:id` | administrador | `UPDATE PRODUCTO SET precio_actual = …, cantidad_disponible = …` |
| DELETE | `/api/sql/productos/:id` | administrador | `DELETE FROM PRODUCTO …`; `409 PRODUCTO_CON_VENTAS` si hay filas en `DETALLE_ORDEN` (ON DELETE RESTRICT) |
| POST | `/api/sql/reiniciar` | administrador | Vuelve a cargar el esquema y los datos de ejemplo |

Ejemplo: `POST /api/sql/productos` con `{ "nombre": "Demo Deck Box", "precio_actual": 7900, "cantidad_disponible": 10, "tipo_producto": "accesorio", "imagen_url": "https://placehold.co/400x560" }`
responde `201 { "motor": "SQLite en memoria (modelo relacional de la Etapa 1)", "id_producto": 18 }`.
