# Modelo NoSQL de Moka Tcg (Etapa 2)

La Etapa 2 pide **convertir el modelo relacional de la Etapa 1 a un modelo NoSQL y convertir
también las consultas SQL**. Este documento explica el modelo de documentos (MongoDB), por qué se
decidió así y cómo se mantienen en la aplicación las garantías que antes daba SQL. Las 13
consultas convertidas están en [CONSULTAS_NOSQL.md](CONSULTAS_NOSQL.md).

**Resumen:** las 8 tablas de la Etapa 1 pasan a **4 colecciones** (más `counters`, una colección
auxiliar para los ids). Las 7 claves foráneas desaparecen: 4 se resuelven por diseño, al
*embeber* los datos, y las otras 3 se comprueban en el backend. Los `JOIN` de las consultas 3
(dos) y 4 (tres) ya no hacen falta.

| Etapa 1 (SQLite, 8 tablas) | Etapa 2 (MongoDB, 4 colecciones + 1 auxiliar) |
|-----------------------------|-----------------------------------------------|
| `USUARIO` | `usuarios` |
| `EXPANSION` | `expansiones` |
| `PRODUCTO` + `CARTA_SINGLE` + `PRODUCTO_SELLADO` + `ACCESORIO` | `productos` (colección polimórfica) |
| `ORDEN_COMPRA` + `DETALLE_ORDEN` | `ordenes` (con las líneas embebidas en `items`) |
| `AUTOINCREMENT` | `counters` |

## 1. Las figuras

**Modelo final** — colecciones, campos, relaciones e índices:

![Modelo NoSQL de Moka Tcg](diagramas/modelo_nosql.png)

**Cómo se convirtió** — de las tablas (izquierda) a las colecciones (derecha):

![Conversión del modelo relacional al modelo NoSQL](diagramas/conversion_relacional_a_nosql.png)

(Ambas figuras también están en PDF vectorial: [modelo_nosql.pdf](diagramas/modelo_nosql.pdf) y
[conversion_relacional_a_nosql.pdf](diagramas/conversion_relacional_a_nosql.pdf).)

## 2. Cómo se decidió: diseñar desde las consultas

En un modelo relacional se normaliza primero y se consulta después (con `JOIN`). En MongoDB se
hace al revés: **se parte de cómo la aplicación lee y escribe los datos**, y se guardan juntos los
datos que se usan juntos. Estos son los accesos principales de Moka Tcg (se citan más abajo como
A1 a A9) y la colección que resuelve cada uno:

| N° | Caso de uso | Acceso a la base de datos | Colección · índice | Frecuencia esperada |
|----|-------------|---------------------------|--------------------|---------------------|
| A1 | Catálogo con filtros | `find({ tipo_producto, expansion.id_expansion, rareza, ... }).sort({ precio_actual: 1 })` | `productos` · `ix_productos_tipo_precio` (y `expansiones` para los chips de filtro) | Muy alta: cada visita |
| A2 | Ficha de producto | `findOne({ _id })` | `productos` · `_id` | Muy alta |
| A3 | Iniciar sesión / registrarse | `findOne({ email })` | `usuarios` · `uq_usuarios_email` | Media |
| A4 | Mis pedidos | `find({ "cliente.id_usuario": id }).sort({ fecha: -1 })` | `ordenes` · `ix_ordenes_cliente_fecha` | Media |
| A5 | Checkout | leer productos por `_id`, descontar stock, `insertOne` de la orden | `productos` · `_id` · `ordenes` | Media (es la venta) |
| A6 | Panel: todos los pedidos | `find({}).sort({ fecha: -1 })` sin los ítems | `ordenes` · `ix_ordenes_fecha` | Baja (solo administración) |
| A7 | Eliminar un producto | ¿aparece en algún pedido? `find({ "items.id_producto": id })` | `ordenes` · `ix_ordenes_producto` | Baja |
| A8 | Eliminar un usuario | ¿tiene pedidos? `countDocuments({ "cliente.id_usuario": id })` | `ordenes` · `ix_ordenes_cliente_fecha` | Baja |
| A9 | Stock crítico (consulta 5) | `find({ cantidad_disponible: { $lte: 3 } })` | `productos` · `ix_productos_stock` | Baja |

La frecuencia es una estimación del equipo para una tienda en línea (no una medición), pero
orienta el diseño: **se optimizan las lecturas de A1 a A5**, que ocurren en cada visita y cada
compra, y se acepta que las operaciones de administración (A6 a A9) sean más caras.

Para cada relación del modelo relacional se hicieron **tres preguntas** sobre esos accesos:

1. **¿Se lee junto?** Si dos datos se muestran siempre en la misma pantalla, conviene guardarlos
   juntos para traerlos en una sola operación.
2. **¿Cuánto crece?** Un arreglo embebido necesita un tope conocido y pequeño. Si el lado «muchos»
   crece sin límite, se separa en su propia colección.
3. **¿Cambia seguido?** Un dato que cambia a menudo no se copia en muchos documentos: cada cambio
   obligaría a actualizar todas las copias. Solo se copia lo que casi no cambia o lo que debe
   quedar **congelado** (un registro histórico).

![Árbol de decisión para embeber, referenciar o copiar](diagramas/decision_embeber_referenciar.png)

Las tres respuestas llevan a una de tres técnicas: **embeber** (lo que se lee siempre junto, tiene
tope y no cambia: las líneas de una orden), **referenciar** por id (lo que se consulta o cambia por
separado: usuarios y productos) o **referencia extendida** (el id más una copia de los pocos campos
que una pantalla muestra siempre junto a él: el nombre del set en cada single).

## 3. De cada tabla a cada colección

**Destino de cada una de las 8 tablas:**

| Tabla (Etapa 1) | Destino (Etapa 2) | Cómo queda |
|-----------------|-------------------|------------|
| `USUARIO` | Colección `usuarios` | Colección propia: una fila pasa a ser un documento |
| `EXPANSION` | Colección `expansiones` | Colección propia (se consulta sola en los chips de filtro); además su nombre se copia en cada single |
| `PRODUCTO` | Colección `productos` | Es la raíz del documento: los campos comunes quedan en el primer nivel |
| `CARTA_SINGLE` | `productos` con `tipo_producto: "single"` | Sus columnas se aplanan en la raíz; su clave foránea a `EXPANSION` pasa a ser el subdocumento `expansion` |
| `PRODUCTO_SELLADO` | `productos` con `tipo_producto: "sellado"` | Sus columnas se aplanan en la raíz |
| `ACCESORIO` | `productos` con `tipo_producto: "accesorio"` | Sus columnas se aplanan en la raíz |
| `ORDEN_COMPRA` | Colección `ordenes` | Colección propia; su clave foránea a `USUARIO` pasa a ser el subdocumento `cliente` |
| `DETALLE_ORDEN` | Arreglo `ordenes.items[]` | **Embebida**: la tabla desaparece y cada fila es un elemento del arreglo |
| `AUTOINCREMENT` (mecanismo de SQLite) | Colección `counters` | Colección auxiliar que entrega los ids |

**Detalle columna por columna:**

| Tabla / columna (Etapa 1) | Colección · campo (Etapa 2) | Qué cambió |
|---------------------------|------------------------------|------------|
| `USUARIO.id_usuario` | `usuarios._id` | Entero secuencial (ver `counters`), no `ObjectId`: la API y el frontend usan ids numéricos |
| `USUARIO.nombre, email, direccion_envio, rol, creado_en` | igual nombre | Sin cambios (`email` con índice único) |
| — | `usuarios.password_hash` | **Nuevo en la Etapa 2:** contraseña con bcrypt (no existía login) |
| `EXPANSION.*` | `expansiones.*` | Sin cambios |
| `PRODUCTO.*` | `productos._id, nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion, precio_sugerido` | Los campos comunes quedan en la raíz del documento |
| `CARTA_SINGLE.condicion, rareza, acabado, idioma` | `productos.condicion, rareza, acabado, idioma` | Solo existen en los documentos con `tipo_producto: "single"` |
| `CARTA_SINGLE.id_expansion` (FK) | `productos.expansion: { id_expansion, nombre_set }` | **Referencia extendida:** se copia el nombre del set junto al id |
| `PRODUCTO_SELLADO.tipo_caja, idioma` | `productos.tipo_caja, idioma` | Solo en `tipo_producto: "sellado"` |
| `ACCESORIO.tipo, marca` | `productos.tipo_accesorio, marca` | Solo en `tipo_producto: "accesorio"`; `tipo` pasa a `tipo_accesorio` |
| `ORDEN_COMPRA.id_orden, fecha, estado, metodo_envio, total` | `ordenes._id, fecha, estado, metodo_envio, total` | El total se guarda calculado y desglosado (`subtotal` + `costo_envio`) |
| `ORDEN_COMPRA.id_usuario` (FK) | `ordenes.cliente: { id_usuario, nombre, email }` | **Referencia extendida:** se guarda quién compró, tal como estaba al comprar |
| `DETALLE_ORDEN.*` (tabla) | `ordenes.items[]` (arreglo embebido) | La tabla hija desaparece: cada línea es un elemento del arreglo |
| `DETALLE_ORDEN.id_producto, cantidad, precio_historico` | `ordenes.items[].id_producto, cantidad, precio_historico` | Además se congelan `nombre` y `tipo_producto` |
| `DETALLE_ORDEN.id_detalle` | — | Ya no existe: la línea se identifica por su posición y su `id_producto` |
| — | `ordenes.direccion_envio, telefono, pago` | **Nuevos en la Etapa 2:** datos que pide el checkout y la referencia del pago simulado |
| `AUTOINCREMENT` | `counters: { _id: "<colección>", seq }` | Ver decisión 6 |

## 4. Decisiones de modelado

Las 7 claves foráneas de la Etapa 1 forman 5 relaciones (más el mecanismo `AUTOINCREMENT`). Esta
tabla resume la respuesta a las tres preguntas para cada una; el razonamiento completo está en las
decisiones 1 a 6.

| Relación (Etapa 1) | ¿Se lee junto? | ¿Cuánto crece? | ¿Cambia seguido? | Decisión |
|--------------------|----------------|----------------|------------------|----------|
| `PRODUCTO` y sus 3 subtipos (3 FK, 1:1) | Sí, siempre (A1, A2) | No crece: 1 subtipo por producto | Precio y stock sí, pero van en el mismo documento | **1.** Aplanar en un documento polimórfico |
| `CARTA_SINGLE` → `EXPANSION` (1:N) | El nombre del set sí (A1, A2); la lista de sets, sola | Un set real tiene cientos de cartas | No: el nombre de un set no se edita | **2.** Colección propia + referencia extendida |
| `DETALLE_ORDEN` → `ORDEN_COMPRA` (1:N) | Sí, siempre (A4, A5, A6) | Poco: tope de 50 líneas | No: son inmutables tras el pago | **3.** Embeber en `items[]` |
| `ORDEN_COMPRA` → `USUARIO` (N:1) | Solo nombre y correo (A4, A6) | El usuario acumula pedidos sin tope | Rara vez; y el historial debe conservarlo | **4.** Referencia extendida `cliente` |
| `DETALLE_ORDEN` → `PRODUCTO` (N:1) | Solo nombre, tipo y precio pagado (A4) | Un producto popular está en miles de pedidos | Sí: precio y stock cambian a cada compra | **5.** Referencia + copia congelada |
| `AUTOINCREMENT` | No aplica | No aplica | No aplica | **6.** Colección `counters` |

### Decisión 1 · Una sola colección polimórfica para los productos

En SQL, la herencia `PRODUCTO → {CARTA_SINGLE, PRODUCTO_SELLADO, ACCESORIO}` necesitaba 4 tablas y
un `JOIN` por cada lectura. En MongoDB se usa el **patrón polimórfico**: todos los productos viven
en `productos`, un campo discriminador (`tipo_producto`) dice de qué clase es, y cada documento
trae solo los atributos de su clase.

- **¿Se lee junto?** Sí, siempre: el catálogo (A1) y la ficha (A2) muestran en la misma tarjeta los
  datos comunes y los propios de cada tipo.
- **¿Cuánto crece?** No crece. Es una relación 1:1 y cada subtipo aporta entre 2 y 6 campos: un
  documento de producto pesa entre 314 y 491 bytes.
- **¿Cambia seguido?** El precio y el stock sí cambian (cada compra descuenta stock), pero están en
  la raíz del mismo documento, así que descontar stock es **una** operación atómica sobre **un**
  documento. Los atributos propios del tipo casi no cambian.
- **A favor:** el catálogo se consulta con un solo `find` y un solo índice; el mantenedor de
  productos hace una operación por producto, no cuatro; borrar un producto borra sus atributos
  (es lo que antes hacía `ON DELETE CASCADE` desde las tablas hijas).
- **Costo de duplicar:** ninguno, no se copia nada. El costo es que los campos no aplicables
  simplemente no existen (un accesorio no tiene `rareza`) y que el `idioma` lo comparten singles y
  sellados. Para que un single no pueda quedar sin `condicion`, el validador exige los campos de
  cada clase con `oneOf` (sección 6).
- **Descartado:** una colección por tipo. Habría obligado a 3 lecturas (o a `$unionWith`) para
  listar el catálogo completo y a triplicar el código del mantenedor. También se descartó guardar
  cada subtipo en un subdocumento (`{ ..., single: { rareza, ... } }`): agrega un nivel que solo
  complica los filtros (`single.rareza`) y no ahorra nada.

### Decisión 2 · La expansión como colección propia y *referencia extendida* en cada single

Las expansiones (4 en los datos de ejemplo) se consultan por sí solas —los chips de filtro del
catálogo— y se asignan a muchas cartas, así que siguen siendo una colección. Pero cada single
guarda además una copia del nombre: `expansion: { id_expansion: 1, nombre_set: "Obsidiana
Llameante" }`.

- **¿Se lee junto?** En parte. La tarjeta y la ficha del single muestran el nombre del set (A1, A2),
  pero los chips de filtro leen la lista de expansiones **sola**, y el filtro cruza sets.
- **¿Cuánto crece?** El lado «muchos» es el peligroso: un set real tiene cientos de cartas y se
  sigue agregando stock. Embeber los singles dentro de la expansión daría un arreglo sin tope y
  obligaría a reescribir el documento entero del set para cambiar el stock de una carta. El lado
  «uno» es mínimo (el nombre del set), así que copiarlo es barato.
- **¿Cambia seguido?** No. El nombre oficial de un set no se edita; la API ni siquiera tiene
  endpoint para modificar expansiones.
- **A favor:** la tarjeta y la ficha muestran el nombre del set sin un segundo acceso (`$lookup`),
  y el filtro por set usa el id (`ix_productos_expansion`).
- **Costo de duplicar:** `nombre_set` ocupa entre 36 y 42 bytes en cada single. Hoy son 10 copias (3 + 3 + 3 + 1
  por set); con un catálogo de 2.000 singles serían unos 80 KB. Lo mantiene el backend: al crear o
  editar un single lee la expansión, copia el nombre y responde `400` si no existe. Si algún día se
  pudiera renombrar un set, bastaría `updateMany({ "expansion.id_expansion": id }, ...)` sobre el
  índice `ix_productos_expansion`.
- **Descartado:** (a) embeber los singles en la expansión, por lo que crece sin tope y porque el
  catálogo filtra por rareza o precio cruzando sets; (b) guardar solo el id, porque cada tarjeta del
  catálogo —la consulta más frecuente— necesitaría un `$lookup`.

### Decisión 3 · La orden es un solo documento, con las líneas **embebidas** y el precio congelado

Una orden y sus líneas nacen juntas, se leen juntas (Mis pedidos, detalle del admin) y, sin la
orden, las líneas no significan nada. Es el caso de manual para embeber:

```js
items: [ { id_producto: 1, nombre: "Charizard ex #199/165", tipo_producto: "single",
           cantidad: 1, precio_historico: 78500 }, ... ]
```

- **¿Se lee junto?** Sí, siempre: Mis pedidos (A4), el detalle del panel (A6) y el checkout (A5),
  que las escribe todas a la vez.
- **¿Cuánto crece?** Poco y con tope: el validador y el backend aceptan como máximo 50 líneas
  (`maxItems: 50`). Cada línea pesa entre 118 y 137 bytes, la orden de ejemplo (5 líneas) pesa 1.009
  bytes y el peor caso (50 líneas) unos 7 KB, frente a los 16 MB que admite un documento de MongoDB
  (unas 120.000 líneas). El tope se alcanzaría mucho antes de acercarse a ese límite.
- **¿Cambia seguido?** No. Después del pago cambia el `estado` de la orden, no sus líneas.
- **A favor:** mostrar un pedido es **una** lectura (antes, un `JOIN` triple); crear la orden es
  **una** escritura atómica (un documento se guarda completo o no se guarda); borrar la orden borra
  sus líneas sin reglas extra (el `ON DELETE CASCADE` de `DETALLE_ORDEN`, consulta 12).
- **Costo de duplicar:** ninguno, porque la línea solo existe dentro de la orden. El costo es otro:
  las preguntas «¿cuántas unidades se vendieron de este producto?» ya no son un `GROUP BY` sobre una
  tabla, sino una agregación con `$unwind` sobre `items`. Para saber si un producto tiene ventas se
  usa el índice multiclave `ix_ordenes_producto`.
- **Descartado:** una colección `detalle_ordenes` aparte. Mostrar un pedido necesitaría dos lecturas
  o un `$lookup`, y crear la orden serían N+1 escrituras sin transacciones, con el riesgo de que
  quede una orden a medias.

### Decisión 4 · El comprador de la orden: referencia extendida (`cliente`)

Cada orden guarda `cliente: { id_usuario, nombre, email }`: el id es la **referencia** al usuario y
el nombre y el correo son una **copia congelada** de cómo estaba el usuario al comprar.

- **¿Se lee junto?** Solo en parte. El panel (A6) muestra de quién es cada pedido y Mis pedidos
  (A4) filtra por usuario, pero ninguna pantalla de pedidos necesita el `password_hash`, el rol ni
  la dirección guardada del perfil.
- **¿Cuánto crece?** Este es el lado peligroso: un usuario puede acumular pedidos sin límite.
  Por eso **no** se embeben los pedidos dentro del usuario. La copia del usuario dentro de la orden,
  en cambio, es pequeña y fija.
- **¿Cambia seguido?** El nombre y el correo cambian rara vez, y además el historial **debe**
  conservar quién compró tal como estaba: es el registro de una venta.
- **Costo de duplicar:** el subdocumento `cliente` ocupa 101 bytes por orden. No requiere
  sincronización: nunca se actualiza, así que no puede quedar inconsistente. Si el usuario cambia su
  correo, sus órdenes antiguas conservan el que usó al comprar (es intencional).
- **Descartado:** (a) un arreglo `ordenes` dentro de `usuarios`, porque crece sin tope, porque el
  panel lista pedidos de todos los usuarios y porque cada compra reescribiría el documento del
  usuario que usa el login; (b) guardar solo `id_usuario`, porque cada fila del panel necesitaría un
  `$lookup`. El usuario tampoco se embebe completo: se duplicaría su hash y se mezclaría
  información de seguridad con el historial de ventas.

### Decisión 5 · El producto de cada línea: referencia + copia congelada

Cada línea de la orden guarda `id_producto` (referencia) y, además, `nombre`, `tipo_producto` y
`precio_historico` copiados **en el momento de la compra y nunca actualizados**.

- **¿Se lee junto?** Para el historial solo hacen falta el nombre, el tipo y el precio pagado. No
  se necesita el stock actual, la descripción ni la imagen.
- **¿Cuánto crece?** Un producto popular puede estar en miles de órdenes, así que **no** se
  embeben las órdenes en el producto. Tampoco se copia el producto entero en cada línea.
- **¿Cambia seguido?** Sí: `precio_actual` y `cantidad_disponible` cambian con cada compra y cada
  reajuste. Justamente por eso **no se copian**: la copia quedaría desactualizada al instante, o
  habría que reescribir miles de órdenes. Se lee siempre desde `productos`.
- **Costo de duplicar:** `nombre`, `tipo_producto` y `precio_historico` suman entre 82 y 101 bytes de los
  118 a 137 de cada línea. El `precio_historico` ya existía en la Etapa 1. Es lo único que se copia
  y cambia en su origen, pero aquí **no es una copia que haya que mantener**: es un dato histórico
  (el nombre y el precio que tenía cuando se vendió) y por eso nunca se actualiza.
- **Descartado:** (a) copiar el producto completo (descripción, imagen, precio sugerido, stock):
  se duplicaría información que cambia; (b) guardar solo `id_producto`: si se reajusta el precio,
  el historial mostraría un precio que el cliente no pagó, y mostrar un pedido necesitaría un
  `$lookup`.
- **Referencia sin clave foránea:** el `id_producto` permite saber si un producto tiene ventas
  (`409 PRODUCTO_CON_VENTAS`, índice `ix_ordenes_producto`). MongoDB no impone esa regla; la aplica el
  backend (sección 8).

### Decisión 6 · `counters`: ids numéricos secuenciales en lugar de `ObjectId`

MongoDB asigna por defecto un `ObjectId` como `_id`. Aquí se mantuvieron los ids enteros de la
Etapa 1 (`/api/productos/17`, `?id_expansion=2`, la numeración "Pedido #1") porque el frontend, el
seed y el verificador de consultas SQL ↔ MongoDB comparan ids de ambos mundos. Para reemplazar a
`AUTOINCREMENT` hay una colección `counters` con un documento por colección (`{ _id: "productos",
seq: 17 }`) y una función, `siguienteId()`, que lo incrementa con una operación atómica
(`findOneAndUpdate` con `$inc` y `upsert`), de modo que dos peticiones simultáneas nunca reciben
el mismo número.

### ¿Qué se duplica y cuánto cuesta?

Duplicar datos tiene tres costos: espacio, trabajo para mantener las copias iguales y el riesgo de
que se desincronicen. Estas son todas las copias del modelo y por qué se aceptan. Los tamaños son
los del documento en formato BSON.

| Dato copiado | Dónde | Tamaño por copia | ¿Cambia en su origen? | Cómo se mantiene |
|--------------|-------|------------------|-----------------------|------------------|
| `nombre_set` | `productos.expansion.nombre_set` | 36 a 42 bytes; 10 copias hoy, unos 80 KB con 2.000 singles | Casi nunca (la API no edita sets) | **Copia de lectura:** el backend la copia al crear o editar el single; si cambiara, un `updateMany` sobre `ix_productos_expansion` |
| nombre y correo del comprador | `ordenes.cliente` | Unos 70 bytes por orden | Rara vez | **Registro histórico:** no se mantiene, se conserva tal como estaba |
| `direccion_envio` | `ordenes.direccion_envio` | 67 bytes por orden | Sí (el usuario puede cambiar su dirección) | **Registro histórico:** la orden conserva la dirección a la que se despachó |
| `nombre`, `tipo_producto`, `precio_historico` | `ordenes.items[]` | 82 a 101 bytes por línea | Sí (reajustes de precio y de nombre) | **Registro histórico:** congelado en el momento de la compra |
| `precio_actual`, `cantidad_disponible`, `descripcion`, `imagen_url` | **No se copian** | — | Sí, en cada compra o reajuste | Se leen siempre desde `productos` |

La diferencia importante es entre dos clases de copia. Una **copia de lectura** (`nombre_set`) existe
para evitar un `$lookup` y **debe** mantenerse igual al original; por eso solo se copia algo que casi
no cambia. Un **registro histórico** (los datos de la orden) existe justamente para **no** cambiar:
si se actualizara, el historial dejaría de ser fiel. Lo que cambia seguido y no es histórico (precio
y stock actuales) no se duplica en ningún lugar.

### ¿Y si la aplicación cambia?

El modelo se diseñó para las consultas de hoy, pero estos son los cambios más probables y cómo se
responde a cada uno.

#### Una consulta nueva: el ranking de productos más vendidos

No hace falta cambiar el modelo: las líneas están en `ordenes.items`, así que se agrupan con
`$unwind` (la fecha acota las órdenes con `ix_ordenes_fecha`):

```js
db.ordenes.aggregate([
  { $match: { fecha: { $gte: ISODate("2025-06-01T00:00:00Z") }, estado: { $ne: "cancelado" } } },
  { $unwind: "$items" },
  { $group: { _id: "$items.id_producto", nombre: { $first: "$items.nombre" },
              unidades: { $sum: "$items.cantidad" } } },
  { $sort: { unidades: -1 } },
  { $limit: 10 }
])
```

Si el ranking pasara a mostrarse en la portada (consulta muy frecuente) y hubiera muchas órdenes, se
precalcularía: una colección `ventas_mensuales` (`{ id_producto, mes, unidades }`) que el checkout
actualiza con `$inc` al confirmar el pago, o un `$merge` nocturno. Es el patrón de **datos
calculados**: se paga un poco al escribir para leer rápido.

#### Una relación que crece: órdenes con cientos de líneas

Hoy 50 líneas pesan unos 7 KB (el 0,04 % del límite de 16 MB), así que el embebido es correcto.
Si hubiera pedidos mayoristas de cientos o miles de líneas, las líneas pasarían a una colección
`lineas_orden` (con índice por `id_orden`) y la orden conservaría solo un resumen (cantidad de
líneas, subtotal) y, si se quiere, las primeras líneas (patrón **subconjunto**). El cambio se
limita a `routes/ordenes.js` y al detalle del panel; productos, usuarios y catálogo no se tocan.

#### Otra relación que crecería sin tope: reseñas de productos

Un producto popular podría tener miles de reseñas, así que **nunca** se guardarían como arreglo
dentro del producto (sería el documento más leído y el más pesado). Irían a una colección `resenas`
(`{ id_producto, id_usuario, estrellas, texto, fecha }`, con índice `{ id_producto: 1, fecha: -1 }`)
y el producto guardaría solo un resumen, `valoracion: { promedio, cantidad }`, que se actualiza al
publicar cada reseña.

#### Un dato copiado empieza a cambiar: renombrar expansiones

Si se agregara un endpoint para editar expansiones, el cambio sería una operación sobre la
colección y otra sobre las copias:

```js
db.expansiones.updateOne({ _id: 3 }, { $set: { nombre_set: "Nuevo nombre" } });
db.productos.updateMany({ "expansion.id_expansion": 3 },
                        { $set: { "expansion.nombre_set": "Nuevo nombre" } });
```

El `updateMany` usa `ix_productos_expansion` y es idempotente: si se interrumpe, se vuelve a
ejecutar. Si los renombres llegaran a ser frecuentes, se eliminaría la copia y se usaría `$lookup`.

#### Un tipo de producto nuevo, por ejemplo cartas graduadas

Se agrega el valor al `enum` de `tipo_producto` y una rama al `oneOf` del validador (por ejemplo,
exigir `empresa_graduadora` y `nota`). Los documentos existentes no se tocan y no hay
`ALTER TABLE` ni tabla nueva; el catálogo y el checkout siguen funcionando porque solo dependen
de los campos comunes.

#### Varias direcciones por usuario o un historial de precios

Son dos casos con respuestas opuestas. Las direcciones se leen siempre con el usuario, tienen un
tope pequeño y cambian rara vez: se **embeben** como arreglo `direcciones` (máximo 5), y cada orden
sigue copiando la dirección elegida. El historial de precios, en cambio, crece con cada reajuste:
**no** se guarda como arreglo dentro del producto, sino en una colección `precios` con un documento
por producto y mes (`{ id_producto, mes, puntos: [ { fecha, precio } ] }`), patrón **cubeta**.

#### Que Mis pedidos muestre el nombre actual del producto

Hoy muestra el nombre con que se vendió, a propósito. Si el negocio prefiriera el nombre vigente,
se haría un `$lookup` a `productos` desde `items.id_producto`. Costaría una lectura extra por pedido
y se perdería la fidelidad del historial, por eso no es el comportamiento actual.

## 5. Documentos de ejemplo

Son los que genera `npm run seed` (los mismos que `database/mongodb/02_datos_ejemplo.mongodb.js`):
2 usuarios, 4 expansiones, 17 productos (10 singles, 3 sellados y 4 accesorios) y 1 orden. Aquí hay
**un documento completo por colección** (tres para `productos`, uno por cada tipo), escritos como
JSON válido: los números son números (`_id` entero, precios en pesos enteros), los textos van entre
comillas, `items` es un arreglo, `expansion`, `cliente` y `pago` son objetos, y las fechas usan la
notación estándar de MongoDB (`{ "$date": ... }`, que en `mongosh` se escribe `ISODate(...)`).

Cada documento corresponde a datos de la Etapa 1 (`database/relacional/02_seed.sql`) y cada
colección resuelve algunos de los accesos A1 a A9 de la sección 2.

### Documento de `usuarios`

**Resuelve:** A3 (iniciar sesión y registrarse buscan por `email`, índice único `uq_usuarios_email`)
y A8 (comprobar si el usuario tiene pedidos antes de borrarlo). El token JWT identifica al usuario
por este `_id`. Viene de la fila 1 de `USUARIO`, más `password_hash`, que es nuevo en la Etapa 2.

```json
{
  "_id": 1,
  "nombre": "Valentina Rojas Muñoz",
  "email": "valentina.rojas@mail.com",
  "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
  "rol": "cliente",
  "password_hash": "$2b$10$vV1Z2LiBIZsYhUD4P9cB7OMPVltUHlg.RLVblTEXmT16jOURr1MBW",
  "creado_en": { "$date": "2025-06-01T12:00:00.000Z" }
}
```

### Documento de `expansiones`

**Resuelve:** A1 (los chips de filtro del catálogo leen esta lista) y la validación de que la
expansión de un single existe (`400` si no). Viene de la fila 1 de `EXPANSION`.

```json
{
  "_id": 1,
  "nombre_set": "Obsidiana Llameante",
  "fecha_lanzamiento": { "$date": "2023-08-11T00:00:00.000Z" }
}
```

### Documento de `productos`: single

**Resuelve:** A1 (catálogo y filtros por set, rareza, condición y precio), A2 (ficha), A5 (lectura
de precio y descuento de stock) y A9 (stock crítico). Une `PRODUCTO` (id 1) y `CARTA_SINGLE` (id 1)
en un solo documento, y la clave foránea `id_expansion = 1` pasa a ser `expansion`, con el nombre
del set copiado (decisión 2).

```json
{
  "_id": 1,
  "nombre": "Charizard ex #199/165",
  "precio_actual": 78500,
  "cantidad_disponible": 6,
  "imagen_url": "https://placehold.co/400x560/c1443b/f1ead9?text=Charizard+ex",
  "descripcion": "Carta especial de la expansión Obsidiana Llameante. Ilustración a página completa, muy buscada por coleccionistas.",
  "precio_sugerido": 81200,
  "condicion": "NM",
  "rareza": "EX",
  "acabado": "Foil",
  "idioma": "EN",
  "tipo_producto": "single",
  "expansion": {
    "id_expansion": 1,
    "nombre_set": "Obsidiana Llameante"
  }
}
```

### Documento de `productos`: sellado

**Resuelve:** las mismas consultas que el single (A1, A2, A5, A9). Une `PRODUCTO` (id 11) y
`PRODUCTO_SELLADO` (id 11). No tiene `expansion`, `condicion`, `rareza` ni `acabado`: no existen en
este tipo.

```json
{
  "_id": 11,
  "nombre": "Booster Box · Evoluciones Prismáticas",
  "precio_actual": 189900,
  "cantidad_disponible": 8,
  "imagen_url": "https://placehold.co/400x560/cf9d40/14141a?text=Booster+Box",
  "descripcion": "36 sobres sellados de fábrica, edición en inglés.",
  "precio_sugerido": 199900,
  "tipo_caja": "Booster Box",
  "idioma": "EN",
  "tipo_producto": "sellado"
}
```

### Documento de `productos`: accesorio

**Resuelve:** las mismas consultas (A1, A2, A5, A9). Une `PRODUCTO` (id 14) y `ACCESORIO` (id 14);
la columna `tipo` pasa a llamarse `tipo_accesorio`.

```json
{
  "_id": 14,
  "nombre": "Deck Box Ultra Pro",
  "precio_actual": 8900,
  "cantidad_disponible": 35,
  "imagen_url": "https://placehold.co/400x560/1b1b23/cf9d40?text=Deck+Box",
  "descripcion": "Caja rígida para 100 cartas en fundas, cierre magnético.",
  "tipo_accesorio": "Deck Box",
  "marca": "Ultra Pro",
  "tipo_producto": "accesorio"
}
```

### Documento de `ordenes`

**Resuelve:** A4 (Mis pedidos, con `ix_ordenes_cliente_fecha`), A5 (el checkout la crea con un
solo `insertOne`), A6 (panel de pedidos, con `ix_ordenes_fecha`), A7 (¿el producto tiene ventas?,
con `ix_ordenes_producto`) y A8 (¿el usuario tiene pedidos?). Es la orden de ejemplo completa: la
fila de `ORDEN_COMPRA` y sus 5 filas de `DETALLE_ORDEN` en un solo documento. `cliente` y
`items[].nombre`/`tipo_producto`/`precio_historico` son las copias congeladas de las decisiones 4
y 5; `subtotal + costo_envio = total` (476.000 + 4.990 = 480.990).

```json
{
  "_id": 1,
  "cliente": {
    "id_usuario": 1,
    "nombre": "Valentina Rojas Muñoz",
    "email": "valentina.rojas@mail.com"
  },
  "fecha": { "$date": "2025-06-15T14:30:00.000Z" },
  "estado": "pagado",
  "metodo_envio": "estandar",
  "direccion_envio": "Av. Providencia 1650, depto. 402, Providencia",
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
    },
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
      "cantidad": 1,
      "precio_historico": 8900
    },
    {
      "id_producto": 15,
      "nombre": "Micas Toploader (x25)",
      "tipo_producto": "accesorio",
      "cantidad": 1,
      "precio_historico": 11400
    }
  ],
  "subtotal": 476000,
  "costo_envio": 4990,
  "total": 480990,
  "pago": {
    "metodo": "simulado",
    "referencia": "SIM-000001",
    "aprobado_en": { "$date": "2025-06-15T14:30:00.000Z" }
  }
}
```

### Documento de `counters`

**Resuelve:** la asignación de ids al crear usuarios, expansiones, productos y órdenes (A3 al
registrarse, A5 al comprar y el mantenedor de productos). Reemplaza a `AUTOINCREMENT`: cada
documento guarda el último id entregado de una colección.

```json
[
  {"_id": "usuarios", "seq": 2},
  {"_id": "expansiones", "seq": 4},
  {"_id": "productos", "seq": 17},
  {"_id": "ordenes", "seq": 1}
]
```

### De las filas SQL a los documentos

| Datos de la Etapa 1 (`02_seed.sql`) | Documentos de la Etapa 2 |
|-------------------------------------|---------------------------|
| 2 filas de `USUARIO` | 2 documentos en `usuarios` (con `password_hash`) |
| 4 filas de `EXPANSION` | 4 documentos en `expansiones` |
| 10 filas de `PRODUCTO` + 10 de `CARTA_SINGLE` | 10 documentos `productos` con `tipo_producto: "single"` (3 + 3 + 3 + 1 por expansión) |
| 3 filas de `PRODUCTO` + 3 de `PRODUCTO_SELLADO` | 3 documentos `productos` con `tipo_producto: "sellado"` |
| 4 filas de `PRODUCTO` + 4 de `ACCESORIO` | 4 documentos `productos` con `tipo_producto: "accesorio"` |
| 1 fila de `ORDEN_COMPRA` + 5 de `DETALLE_ORDEN` | 1 documento en `ordenes` con 5 elementos en `items` |
| — (`AUTOINCREMENT`) | 4 documentos en `counters` |

Las 46 filas de 8 tablas pasan a 24 documentos en 4 colecciones (más los 4 contadores). Los 24 documentos se
comprobaron contra las reglas del validador `$jsonSchema` de la sección 6 (tipos, largos, rangos,
listas de valores y el `oneOf` de `productos`) con `npm run docs:validar`: todos las cumplen.

## 6. Validación del esquema (`$jsonSchema`)

MongoDB no obliga a que los documentos tengan una forma fija. Para recuperar las protecciones de
`NOT NULL`, `CHECK` y los tipos de columna, cada colección tiene un **validador `$jsonSchema`** en
modo `strict` con acción `error` (rechaza el documento que no cumple). Se define una sola vez en
[`backend/schema.js`](../backend/schema.js); el servidor lo aplica al arrancar
([`backend/db.js`](../backend/db.js): `createCollection` o `collMod`) y
`npm run docs:mongosh` lo exporta a
[`database/mongodb/01_esquema_e_indices.mongodb.js`](../database/mongodb/01_esquema_e_indices.mongodb.js).

| Regla en SQL (Etapa 1) | Regla en MongoDB (Etapa 2) |
|------------------------|----------------------------|
| `NOT NULL` | `required: [...]` |
| `CHECK (precio_actual > 0)` | `precio_actual: { bsonType: "number", minimum: 1 }` |
| `CHECK (cantidad_disponible >= 0)` | `cantidad_disponible: { minimum: 0 }` |
| `CHECK (rol IN ('cliente','administrador'))` y los demás `IN (...)` | `enum: [...]` |
| `VARCHAR(160)` | `bsonType: "string", maxLength: 160` |
| Tablas hijas con sus propias columnas `NOT NULL` | `oneOf`: un subesquema por `tipo_producto` |
| `UNIQUE (email)`, `UNIQUE (nombre_set)` | Índices únicos (sección 7) |
| (Regla de negocio, no una restricción SQL) una orden tiene de 1 a 50 líneas | `items: { minItems: 1, maxItems: 50 }` |

El validador de `productos` combina los campos comunes con una regla por clase:

```js
oneOf: [
  { properties: { tipo_producto: { enum: ["single"] } },
    required: ["condicion", "rareza", "acabado", "idioma", "expansion"] },
  { properties: { tipo_producto: { enum: ["sellado"] } },   required: ["tipo_caja", "idioma"] },
  { properties: { tipo_producto: { enum: ["accesorio"] } }, required: ["tipo_accesorio"] }
]
```

Es una **segunda barrera**: antes de escribir, las rutas de la API ya validan cada campo
([`backend/utils/validar.js`](../backend/utils/validar.js)) y responden `400 DATOS_INVALIDOS`; si
algo se escapara, MongoDB rechaza el documento y la API responde `400 VALIDACION_ESQUEMA`.
Variable `VALIDATION_ACTION=warn` cambia el rechazo por un aviso en el log (útil para depurar).

> **MongoDB Atlas gratuito:** un usuario con rol `readWrite` puede no tener permiso para
> `collMod`. Si la aplicación del validador falla, el backend lo avisa en el log
> (`[db] No se pudo aplicar el validador…`) y sigue funcionando, porque las rutas validan igual.

## 7. Índices

Cada índice existe porque lo usa una consulta de la sección 2. Los de la Etapa 1
(`idx_carta_expansion`, `idx_producto_tipo`, `idx_detalle_orden`) se convierten así:

| Colección | Índice | Clave | Para qué sirve |
|-----------|--------|-------|----------------|
| `usuarios` | `uq_usuarios_email` | `{ email: 1 }` · único | Login, registro y `409 EMAIL_DUPLICADO` incluso con dos registros simultáneos (era `UNIQUE`) |
| `expansiones` | `uq_expansiones_nombre` | `{ nombre_set: 1 }` · único | No repetir sets (era `UNIQUE`) |
| `productos` | `ix_productos_tipo_precio` | `{ tipo_producto: 1, precio_actual: 1 }` | Catálogo: acota por categoría y por rango de precio (`precio_min` / `precio_max`) y entrega los productos por precio (reemplaza `idx_producto_tipo`) |
| `productos` | `ix_productos_expansion` | `{ "expansion.id_expansion": 1 }` | Filtro por set (reemplaza `idx_carta_expansion`) |
| `productos` | `ix_productos_stock` | `{ cantidad_disponible: 1 }` | Reporte de stock crítico (consulta 5) |
| `ordenes` | `ix_ordenes_cliente_fecha` | `{ "cliente.id_usuario": 1, fecha: -1 }` | "Mis pedidos" (ya ordenados por fecha) y el conteo previo a borrar un usuario |
| `ordenes` | `ix_ordenes_producto` | `{ "items.id_producto": 1 }` · multiclave | "¿Este producto tiene ventas?" antes de borrarlo (reemplaza al `idx_detalle_orden`, que ya no hace falta) |
| `ordenes` | `ix_ordenes_fecha` | `{ fecha: -1 }` | Listado de todos los pedidos en el panel de administración |

Además, MongoDB crea siempre el índice de `_id`. `counters` no necesita más.

## 8. Integridad referencial: qué hace ahora cada regla

MongoDB no tiene claves foráneas, así que cada regla de la Etapa 1 se resuelve de una de estas
tres formas: **por diseño** (al embeber ya no existe), **por índice** (unicidad) o **en el
backend** (comprobación antes de escribir).

| Regla de la Etapa 1 | Equivalente en la Etapa 2 | Dónde |
|---------------------|----------------------------|-------|
| `CARTA_SINGLE`, `PRODUCTO_SELLADO`, `ACCESORIO` → `PRODUCTO` `ON DELETE CASCADE` | Por diseño: son el mismo documento | `productos` |
| `DETALLE_ORDEN` → `ORDEN_COMPRA` `ON DELETE CASCADE` | Por diseño: las líneas van embebidas en la orden | `ordenes.items` |
| `CARTA_SINGLE` → `EXPANSION` `RESTRICT` (la expansión debe existir) | Backend: `buscarExpansion()` lee la expansión al crear o editar un single y responde `400` si no existe. No hay endpoint para borrar expansiones | `routes/productos.js` |
| `ORDEN_COMPRA` → `USUARIO` `RESTRICT` (no borrar usuarios con compras) | Backend: cuenta las órdenes del usuario y responde `409 USUARIO_CON_ORDENES`. Además `409 AUTOELIMINACION` si intenta borrarse a sí mismo | `routes/usuarios.js` |
| `DETALLE_ORDEN` → `PRODUCTO` `RESTRICT` (no borrar productos vendidos) | Backend: busca el producto en `ordenes.items` y responde `409 PRODUCTO_CON_VENTAS` con la lista de pedidos | `routes/productos.js` |
| `ORDEN_COMPRA.id_usuario` debe existir | El comprador sale del token JWT (que apunta a un usuario existente) | `routes/ordenes.js` |
| `DETALLE_ORDEN.id_producto` debe existir | El checkout lee cada producto antes de vender (`404` si no existe) | `routes/ordenes.js` |
| `UNIQUE` | Índices únicos | `schema.js` |
| `AUTOINCREMENT` | `counters` + `$inc` atómico | `db.js` |

**Lo que se pierde, dicho con claridad:** estas comprobaciones del backend no son atómicas con
el borrado. Si en el mismo instante alguien compra un producto que otro administrador está
borrando, podría quedar una orden que apunta a un producto inexistente. Como la orden guarda el
`nombre` y el `precio_historico`, el historial se sigue mostrando bien; es un riesgo muy bajo para
un negocio de este tamaño, y la forma de eliminarlo del todo sería usar transacciones (ver la
sección siguiente).

## 9. Consistencia del checkout sin transacciones

En la Etapa 1, SQLite hacía el checkout en una transacción: o se descontaba todo el stock y se
creaba la orden, o no pasaba nada. Una instalación simple de MongoDB no ofrece transacciones
entre documentos (necesitan un *replica set*), así que el checkout usa el patrón **guarda +
compensación**, que funciona igual en una instalación local y en Atlas:

1. **Guarda atómica por producto.** Cada descuento es una sola operación sobre un solo documento:
   `updateOne({ _id, cantidad_disponible: { $gte: n } }, { $inc: { cantidad_disponible: -n } })`.
   Si dos compradores llegan a la vez por la última unidad, solo uno cumple la condición
   (`modifiedCount = 1`); el otro recibe `modifiedCount = 0` y la API responde `409 SIN_STOCK`.
2. **Compensación.** Si un producto ya no alcanza a mitad del pedido, o falla el `insertOne` de la
   orden, la función `restaurarStock()` devuelve el stock que ya se había descontado y se
   responde con el error.
3. **El monto no viene del navegador.** El backend lee precios y stock de la base de datos
   (`productos.find({ _id: { $in: ids } })`) y calcula el total.

El flujo completo está en los diagramas [5a y 5b](DIAGRAMAS_SECUENCIA.md#5a-checkout--validación-de-stock-y-pago).
La compensación falla en un caso extremo: si el proceso se cae justo después de descontar y antes
de compensar, el stock queda descontado sin orden. Las transacciones multi-documento resolverían
también ese caso; se dejaron fuera para no exigir un replica set en el entorno de desarrollo.

## 10. Comparación: SQL frente a NoSQL en este proyecto

| Tema | SQLite (Etapa 1) | MongoDB (Etapa 2) |
|------|------------------|-------------------|
| Estructura | 8 tablas normalizadas (3FN) | 4 colecciones + `counters` |
| Mostrar un pedido | `JOIN` de `ORDEN_COMPRA`, `DETALLE_ORDEN` y `PRODUCTO` | 1 lectura de un documento |
| Catálogo de singles | `JOIN` de 3 tablas | `find` sobre una colección |
| Crear una orden | `BEGIN`, varios `INSERT` y `UPDATE`, `COMMIT` | Descuentos atómicos con guarda + 1 `insertOne` + compensación |
| Integridad referencial | 7 claves foráneas, la hace el motor | Embebido o comprobada en el backend |
| Cambiar la estructura | `ALTER TABLE` (consultas 1 y 2) | `updateMany` sobre los documentos que no tengan el campo |
| Esquema | Fijo por tabla | Flexible, con validador `$jsonSchema` |
| Reportes ("ventas por producto") | `GROUP BY` simple | Agregación con `$unwind` y `$group` |
| Datos duplicados | Ninguno (3FN) | Pocos y deliberados (nombre del set, datos de la orden) |

**Cuándo conviene cada uno:** el modelo relacional gana cuando hay muchos reportes cruzados y las
reglas de integridad deben vivir en el motor. El de documentos gana cuando la lectura típica es
"dame este objeto completo" —una ficha de producto, un pedido— y el esquema puede evolucionar:
justo el perfil de una tienda en línea.

## 11. Cómo usarlo

```bash
cd backend
npm install
cp .env.example .env      # y completa MONGODB_URI (MongoDB local o Atlas)
npm run seed              # crea colecciones, validadores e índices y carga los datos de ejemplo
npm start                 # al arrancar, el servidor también asegura colecciones, validadores e índices
```

| Comando | Qué hace |
|---------|----------|
| `npm run seed` | Carga los datos de ejemplo (solo si la base está vacía) |
| `npm run seed:reset` | Vacía las colecciones y vuelve a cargar los datos de ejemplo |
| `npm run docs:mongosh` | Regenera los scripts de `database/mongodb/` y `docs/CONSULTAS_NOSQL.md` desde el código |
| `npm run verify:nosql` | Ejecuta las 13 consultas SQL y MongoDB y comprueba que dan lo mismo (usa una base de pruebas) |
| `npm run docs:validar` | Comprueba que los documentos JSON de la sección 5 son válidos, cumplen el validador y son iguales a los del seed (no necesita MongoDB) |
| `npm run smoke` | Prueba de humo contra un servidor ya en marcha (local o desplegado): recorre los flujos principales y deja la base como estaba |
| `npm test` | Pruebas de integración de la API contra una base de pruebas (`moka_tcg_test`, que se vacía antes de empezar) |

Scripts de `mongosh` (para ejecutarlos sin Node, por ejemplo en MongoDB Compass o en Atlas):

| Archivo | Contenido |
|---------|-----------|
| [`01_esquema_e_indices.mongodb.js`](../database/mongodb/01_esquema_e_indices.mongodb.js) | Colecciones, validadores e índices (idempotente) |
| [`02_datos_ejemplo.mongodb.js`](../database/mongodb/02_datos_ejemplo.mongodb.js) | Los datos de ejemplo (borra las colecciones antes: usar solo en una base de pruebas) |
| [`03_consultas.mongodb.js`](../database/mongodb/03_consultas.mongodb.js) | Las 13 consultas convertidas |

El modelo relacional original sigue disponible en
[`database/relacional/`](../database/relacional/) para comparar.
