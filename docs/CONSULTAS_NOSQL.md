# De SQL a MongoDB: las 13 consultas

> Documento GENERADO por `npm run docs:mongosh` desde `backend/consultas/nosql.js` y
> `database/relacional/03_consultas_crud.sql`. No editar a mano.

La Etapa 2 pide convertir el modelo relacional a un modelo NoSQL **y convertir también las
consultas SQL**. Aquí están las 13 consultas de la Etapa 1 junto a su versión en MongoDB. El
modelo de documentos y las razones de cada decisión están en [MODELO_NOSQL.md](MODELO_NOSQL.md).

## Cómo se comprobó que son equivalentes

El comando `npm run verify:nosql` (script `backend/scripts/verificar-consultas.js`):

1. Crea una base SQLite en memoria con el esquema y los datos de `database/relacional/`.
2. Carga en MongoDB los mismos datos, ya convertidos a documentos.
3. Ejecuta cada consulta SQL (el texto exacto de `03_consultas_crud.sql`) y su versión MongoDB.
4. Compara las filas devueltas, la cantidad de filas modificadas y el estado final de los datos,
   incluyendo casos borde: filtros combinados, `BETWEEN` inclusivo, descuento de stock exacto,
   `RESTRICT` al borrar un usuario con compras y `CASCADE` al borrar una orden.

Requiere Node 22.5 o superior y un MongoDB accesible; usa una base de pruebas
(`moka_tcg_verificacion`) y nunca toca los datos reales.

## Resumen

| N° | Tipo | Consulta | Operación en MongoDB |
|---:|------|----------|----------------------|
| 1 | ALTER | Agregar la columna descuento_coleccionista a PRODUCTO | `updateMany` |
| 2 | ALTER | Agregar la columna metodo_envio a ORDEN_COMPRA | `updateMany` |
| 3 | SELECT | Catálogo de singles con filtros (usada en GET /api/productos) | `find + sort` |
| 4 | SELECT | Historial de compras de un usuario (JOIN triple en SQL) | `aggregate` |
| 5 | SELECT | Stock crítico por tipo de producto | `find + sort` |
| 6 | UPDATE | Descontar stock tras confirmar el pago (paso DescontarStock del checkout) | `updateOne` |
| 7 | UPDATE | Actualizar el estado de un pedido (mantenedor Administrador) | `updateOne` |
| 8 | INSERT | Crear la orden de compra (cabecera + líneas del checkout) | `insertOne` |
| 9 | INSERT | Agregar una línea de detalle a una orden (congela el precio) | `updateOne` |
| 10 | INSERT | Alta de un nuevo producto (mantenedor Productos) | `insertOne` |
| 11 | DELETE | Eliminar un usuario sin órdenes asociadas | `countDocuments + deleteOne` |
| 12 | DELETE | Eliminar una orden de compra errónea (CASCADE a sus detalles) | `deleteOne` |
| 13 | DROP | Eliminar la tabla de staging de precios de mercado | `drop` |

Qué se simplifica en general: los **JOIN desaparecen** (2 en la consulta 3, 3 en la consulta 4)
porque los datos que se consultan juntos se guardan juntos (embebidos o copiados), y el
`ON DELETE CASCADE` también (consulta 12). A cambio, MongoDB no tiene claves foráneas: el
`RESTRICT` de la consulta 11 (y el del borrado de productos con ventas) lo aplica el backend.

## 1) ALTER — Agregar la columna descuento_coleccionista a PRODUCTO

**SQL (Etapa 1)**

```sql
ALTER TABLE PRODUCTO ADD COLUMN descuento_coleccionista DECIMAL(5,2) NOT NULL DEFAULT 0;
```

**MongoDB (Etapa 2)**

```js
db.productos.updateMany(
  { descuento_coleccionista: { $exists: false } },
  { $set: { descuento_coleccionista: 0 } }
);
```

**Qué cambia:** MongoDB no necesita ALTER TABLE: un documento puede traer campos nuevos sin migrar la colección. Para que los productos que ya existían queden con el valor por defecto (DEFAULT 0) se recorre la colección con updateMany; el validador $jsonSchema ya declara el campo como opcional (ver 01_esquema_e_indices.mongodb.js).

## 2) ALTER — Agregar la columna metodo_envio a ORDEN_COMPRA

**SQL (Etapa 1)**

```sql
ALTER TABLE ORDEN_COMPRA ADD COLUMN metodo_envio VARCHAR(20) NOT NULL DEFAULT 'estandar';
```

**MongoDB (Etapa 2)**

```js
db.ordenes.updateMany(
  { metodo_envio: { $exists: false } },
  { $set: { metodo_envio: "estandar" } }
);
```

**Qué cambia:** Mismo caso que la consulta 1: updateMany rellena el valor por defecto 'estandar' solo en las órdenes que no tienen el campo.

## 3) SELECT — Catálogo de singles con filtros (usada en GET /api/productos)

**SQL (Etapa 1)**

```sql
SELECT
    p.id_producto,
    p.nombre,
    p.precio_actual,
    p.cantidad_disponible,
    cs.condicion,
    cs.rareza,
    cs.acabado,
    cs.idioma,
    e.nombre_set
FROM PRODUCTO p
JOIN CARTA_SINGLE cs ON cs.id_producto = p.id_producto
JOIN EXPANSION e     ON e.id_expansion = cs.id_expansion
WHERE p.tipo_producto = 'single'
  AND e.id_expansion   = COALESCE(:id_expansion, e.id_expansion)
  AND cs.rareza        = COALESCE(:rareza, cs.rareza)
  AND cs.idioma        = COALESCE(:idioma, cs.idioma)
  AND cs.condicion     = COALESCE(:condicion, cs.condicion)
  AND cs.acabado       = COALESCE(:acabado, cs.acabado)
  AND p.precio_actual  BETWEEN COALESCE(:precio_min, 0) AND COALESCE(:precio_max, 999999999)
ORDER BY p.precio_actual ASC;
```

**MongoDB (Etapa 2)**

```js
db.productos.find(
  {
    tipo_producto: "single",
    "expansion.id_expansion": 2,
    rareza: "EX",
    idioma: "EN",
    precio_actual: { $lte: 90000 }
  },
  {
    nombre: 1,
    precio_actual: 1,
    cantidad_disponible: 1,
    condicion: 1,
    rareza: 1,
    acabado: 1,
    idioma: 1,
    "expansion.nombre_set": 1
  }
).sort({ precio_actual: 1 });
```

**Qué cambia:** Se eliminan los dos JOIN (PRODUCTO-CARTA_SINGLE-EXPANSION): los atributos del single viven en el mismo documento y el nombre del set va copiado en `expansion` (referencia extendida). Los filtros opcionales ya no necesitan COALESCE: solo se incluyen en el filtro los que el usuario eligió. El índice ix_productos_tipo_precio sirve el filtro por tipo y el orden por precio.

## 4) SELECT — Historial de compras de un usuario (JOIN triple en SQL)

**SQL (Etapa 1)**

```sql
SELECT
    u.nombre        AS cliente,
    oc.id_orden,
    oc.fecha,
    oc.estado,
    pr.nombre       AS producto,
    d.cantidad,
    d.precio_historico
FROM USUARIO u
JOIN ORDEN_COMPRA oc  ON oc.id_usuario = u.id_usuario
JOIN DETALLE_ORDEN d  ON d.id_orden    = oc.id_orden
JOIN PRODUCTO pr      ON pr.id_producto = d.id_producto
WHERE u.id_usuario = :id_usuario
ORDER BY oc.fecha DESC;
```

**MongoDB (Etapa 2)**

```js
const id_usuario = 1;

db.ordenes.aggregate([
  { $match: { "cliente.id_usuario": id_usuario } },
  { $unwind: "$items" },
  {
    $project: {
      _id: 0,
      cliente: "$cliente.nombre",
      id_orden: "$_id",
      fecha: 1,
      estado: 1,
      producto: "$items.nombre",
      cantidad: "$items.cantidad",
      precio_historico: "$items.precio_historico"
    }
  },
  { $sort: { fecha: -1 } }
]);
```

**Qué cambia:** Las líneas de la orden están embebidas, así que el JOIN USUARIO-ORDEN_COMPRA-DETALLE_ORDEN-PRODUCTO desaparece: un simple find por cliente.id_usuario ya devuelve cada orden con sus líneas (es lo que usa GET /api/ordenes/mias). Para obtener filas planas como en SQL se usa $unwind. El nombre del producto es el que tenía al comprar (se congela igual que el precio). El índice ix_ordenes_cliente_fecha cubre el filtro y el orden.

## 5) SELECT — Stock crítico por tipo de producto

**SQL (Etapa 1)**

```sql
SELECT nombre, tipo_producto, cantidad_disponible
FROM PRODUCTO
WHERE cantidad_disponible <= 3
ORDER BY cantidad_disponible ASC;
```

**MongoDB (Etapa 2)**

```js
db.productos.find(
  { cantidad_disponible: { $lte: 3 } },
  { _id: 0, nombre: 1, tipo_producto: 1, cantidad_disponible: 1 }
).sort({ cantidad_disponible: 1 });
```

**Qué cambia:** Equivalente directo (sin JOIN). El índice ix_productos_stock resuelve el filtro y el orden.

## 6) UPDATE — Descontar stock tras confirmar el pago (paso DescontarStock del checkout)

**SQL (Etapa 1)**

```sql
UPDATE PRODUCTO
SET cantidad_disponible = cantidad_disponible - :cantidad
WHERE id_producto = :id_producto
  AND cantidad_disponible >= :cantidad;
```

**MongoDB (Etapa 2)**

```js
const id_producto = 9;
const cantidad = 3;

db.productos.updateOne(
  { _id: id_producto, cantidad_disponible: { $gte: cantidad } },
  { $inc: { cantidad_disponible: -cantidad } }
);
```

**Qué cambia:** La guarda `cantidad_disponible >= :cantidad` del WHERE pasa al filtro del updateOne y $inc hace el descuento. MongoDB aplica la operación de forma atómica sobre un documento: si dos compradores llegan a la vez, solo uno cumple la guarda (modifiedCount 0 = sin stock).

## 7) UPDATE — Actualizar el estado de un pedido (mantenedor Administrador)

**SQL (Etapa 1)**

```sql
UPDATE ORDEN_COMPRA
SET estado = :nuevo_estado
WHERE id_orden = :id_orden;
```

**MongoDB (Etapa 2)**

```js
const id_orden = 1;
const nuevo_estado = "enviado";

db.ordenes.updateOne({ _id: id_orden }, { $set: { estado: nuevo_estado } });
```

**Qué cambia:** Equivalente directo con $set.

## 8) INSERT — Crear la orden de compra (cabecera + líneas del checkout)

**SQL (Etapa 1)**

```sql
INSERT INTO ORDEN_COMPRA (id_usuario, total, estado, metodo_envio)
VALUES (:id_usuario, :total, 'pendiente', :metodo_envio);
```

**MongoDB (Etapa 2)**

```js
const id_orden = 2;
const id_usuario = 1;
const nombre_cliente = "Valentina Rojas Muñoz";
const email_cliente = "valentina.rojas@mail.com";
const fecha = ISODate("2025-07-01T10:00:00.000Z");
const metodo_envio = "estandar";
const direccion_envio = "Av. Providencia 1650, depto. 402, Providencia";
const subtotal = 58800;
const costo_envio = 4990;
const total = 63790;

db.ordenes.insertOne({
  _id: id_orden,
  cliente: { id_usuario, nombre: nombre_cliente, email: email_cliente },
  fecha,
  estado: "pendiente",
  metodo_envio,
  direccion_envio,
  items: [
    {
      id_producto: 4,
      nombre: "Pikachu VMAX #044",
      tipo_producto: "single",
      cantidad: 2,
      precio_historico: 29400
    }
  ],
  subtotal,
  costo_envio,
  total
});
```

**Qué cambia:** En SQL la cabecera (ORDEN_COMPRA) y las líneas (DETALLE_ORDEN) eran dos INSERT en dos tablas. En MongoDB la orden es UN documento con `items` embebidos: una sola operación, que además es atómica. Cada línea guarda nombre y precio_historico (precio congelado) y el cliente se copia en `cliente` para no consultar USUARIO al listar pedidos. El _id numérico lo entrega la colección counters (equivale a AUTOINCREMENT).

## 9) INSERT — Agregar una línea de detalle a una orden (congela el precio)

**SQL (Etapa 1)**

```sql
INSERT INTO DETALLE_ORDEN (id_orden, id_producto, cantidad, precio_historico)
VALUES (:id_orden, :id_producto, :cantidad, :precio_historico);
```

**MongoDB (Etapa 2)**

```js
const id_orden = 2;
const id_producto = 9;
const nombre = "Pidgey #016/091";
const tipo_producto = "single";
const cantidad = 3;
const precio_historico = 490;
const monto = 1470;

db.ordenes.updateOne(
  { _id: id_orden },
  {
    $push: { items: { id_producto, nombre, tipo_producto, cantidad, precio_historico } },
    $inc: { subtotal: monto, total: monto }
  }
);
```

**Qué cambia:** Agregar una línea equivale a un $push sobre el arreglo `items` de la orden. Como el subtotal y el total viven en el mismo documento, se actualizan en la misma operación con $inc (en SQL eran una fila nueva y, aparte, un UPDATE del total).

## 10) INSERT — Alta de un nuevo producto (mantenedor Productos)

**SQL (Etapa 1)**

```sql
INSERT INTO PRODUCTO (nombre, precio_actual, cantidad_disponible, tipo_producto, imagen_url, descripcion, precio_sugerido)
VALUES (:nombre, :precio_actual, :cantidad_disponible, :tipo_producto, :imagen_url, :descripcion, :precio_sugerido);
```

**MongoDB (Etapa 2)**

```js
const id_producto = 18;
const nombre = "Dragon Shield Matte (100 fundas)";
const precio_actual = 14900;
const cantidad_disponible = 25;
const tipo_producto = "accesorio";
const imagen_url = "https://placehold.co/400x560/1b1b23/cf9d40?text=Fundas";
const descripcion = "Fundas mate de 100 unidades, tamaño estándar.";
const precio_sugerido = 15500;
const tipo_accesorio = "Fundas";
const marca = "Dragon Shield";

db.productos.insertOne({
  _id: id_producto,
  nombre,
  precio_actual,
  cantidad_disponible,
  tipo_producto,
  imagen_url,
  descripcion,
  precio_sugerido,
  tipo_accesorio,
  marca
});
```

**Qué cambia:** PRODUCTO y su tabla hija (CARTA_SINGLE / PRODUCTO_SELLADO / ACCESORIO) eran dos INSERT; con el patrón polimórfico es un solo documento con el campo discriminador `tipo_producto` y los atributos de su subtipo. El validador $jsonSchema (oneOf) exige los campos propios de cada subtipo.

## 11) DELETE — Eliminar un usuario sin órdenes asociadas

**SQL (Etapa 1)**

```sql
DELETE FROM USUARIO
WHERE id_usuario = :id_usuario;
```

**MongoDB (Etapa 2)**

```js
const id_usuario = 2;

// Debe dar 0; si no, la aplicación se niega a eliminar (equivale a RESTRICT).
db.ordenes.countDocuments({ "cliente.id_usuario": id_usuario });
db.usuarios.deleteOne({ _id: id_usuario });
```

**Qué cambia:** MongoDB no tiene claves foráneas, así que el ON DELETE RESTRICT de SQL se aplica en la aplicación: primero se cuentan las órdenes del usuario y solo si son 0 se ejecuta deleteOne (así lo hace routes/usuarios.js, que responde 409 si hay órdenes).

## 12) DELETE — Eliminar una orden de compra errónea (CASCADE a sus detalles)

**SQL (Etapa 1)**

```sql
DELETE FROM ORDEN_COMPRA
WHERE id_orden = :id_orden;
```

**MongoDB (Etapa 2)**

```js
const id_orden = 1;

db.ordenes.deleteOne({ _id: id_orden });
```

**Qué cambia:** El ON DELETE CASCADE de DETALLE_ORDEN ya no hace falta: las líneas están dentro del documento de la orden, así que desaparecen con ella en una sola operación.

## 13) DROP — Eliminar la tabla de staging de precios de mercado

**SQL (Etapa 1)**

```sql
DROP TABLE IF EXISTS STAGING_PRECIOS_MERCADO;
```

**MongoDB (Etapa 2)**

```js
db.staging_precios_mercado.drop();
```

**Qué cambia:** drop() elimina la colección con sus índices. Si no existe devuelve false (equivale al IF EXISTS de SQL).
