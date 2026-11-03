// =====================================================================
// Moka Tcg — Las 13 consultas de la Etapa 1 (SQL) convertidas a MongoDB
// GENERADO por `npm run docs:mongosh` (backend/scripts/export-mongosh.js). No editar a mano.
//
// 2 ALTER, 3 SELECT, 2 UPDATE, 3 INSERT, 2 DELETE y 1 DROP, como en
// database/relacional/03_consultas_crud.sql. Cada consulta va entre llaves para
// que sus constantes de ejemplo (const id_usuario = 1;) no choquen entre sí.
//
// Se ejecutan de a una (pegándolas en mongosh o en MongoDB Compass). Las de
// escritura (ALTER, UPDATE, INSERT, DELETE, DROP) MODIFICAN datos: úsalas en una base
// de pruebas. El texto de cada consulta es el mismo que comprueba
// `npm run verify:nosql` contra el SQL original.
// =====================================================================

db = db.getSiblingDB("moka_tcg");

// ---------------------------------------------------------------------
// 1) ALTER — Agregar la columna descuento_coleccionista a PRODUCTO
// ---------------------------------------------------------------------
// MongoDB no necesita ALTER TABLE: un documento puede traer campos nuevos
// sin migrar la colección. Para que los productos que ya existían queden
// con el valor por defecto (DEFAULT 0) se recorre la colección con
// updateMany; el validador $jsonSchema ya declara el campo como opcional
// (ver 01_esquema_e_indices.mongodb.js).
{
  db.productos.updateMany(
    { descuento_coleccionista: { $exists: false } },
    { $set: { descuento_coleccionista: 0 } }
  );
}

// ---------------------------------------------------------------------
// 2) ALTER — Agregar la columna metodo_envio a ORDEN_COMPRA
// ---------------------------------------------------------------------
// Mismo caso que la consulta 1: updateMany rellena el valor por defecto
// 'estandar' solo en las órdenes que no tienen el campo.
{
  db.ordenes.updateMany(
    { metodo_envio: { $exists: false } },
    { $set: { metodo_envio: "estandar" } }
  );
}

// ---------------------------------------------------------------------
// 3) SELECT — Catálogo de singles con filtros (usada en GET /api/productos)
// ---------------------------------------------------------------------
// Se eliminan los dos JOIN (PRODUCTO-CARTA_SINGLE-EXPANSION): los atributos
// del single viven en el mismo documento y el nombre del set va copiado en
// `expansion` (referencia extendida). Los filtros opcionales ya no
// necesitan COALESCE: solo se incluyen en el filtro los que el usuario
// eligió. El índice ix_productos_tipo_precio sirve el filtro por tipo y el
// orden por precio.
{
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
}

// ---------------------------------------------------------------------
// 4) SELECT — Historial de compras de un usuario (JOIN triple en SQL)
// ---------------------------------------------------------------------
// Las líneas de la orden están embebidas, así que el JOIN
// USUARIO-ORDEN_COMPRA-DETALLE_ORDEN-PRODUCTO desaparece: un simple find
// por cliente.id_usuario ya devuelve cada orden con sus líneas (es lo que
// usa GET /api/ordenes/mias). Para obtener filas planas como en SQL se usa
// $unwind. El nombre del producto es el que tenía al comprar (se congela
// igual que el precio). El índice ix_ordenes_cliente_fecha cubre el filtro
// y el orden.
{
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
}

// ---------------------------------------------------------------------
// 5) SELECT — Stock crítico por tipo de producto
// ---------------------------------------------------------------------
// Equivalente directo (sin JOIN). El índice ix_productos_stock resuelve el
// filtro y el orden.
{
  db.productos.find(
    { cantidad_disponible: { $lte: 3 } },
    { _id: 0, nombre: 1, tipo_producto: 1, cantidad_disponible: 1 }
  ).sort({ cantidad_disponible: 1 });
}

// ---------------------------------------------------------------------
// 6) UPDATE — Descontar stock tras confirmar el pago (paso DescontarStock del checkout)
// ---------------------------------------------------------------------
// La guarda `cantidad_disponible >= :cantidad` del WHERE pasa al filtro del
// updateOne y $inc hace el descuento. MongoDB aplica la operación de forma
// atómica sobre un documento: si dos compradores llegan a la vez, solo uno
// cumple la guarda (modifiedCount 0 = sin stock).
{
  const id_producto = 9;
  const cantidad = 3;

  db.productos.updateOne(
    { _id: id_producto, cantidad_disponible: { $gte: cantidad } },
    { $inc: { cantidad_disponible: -cantidad } }
  );
}

// ---------------------------------------------------------------------
// 7) UPDATE — Actualizar el estado de un pedido (mantenedor Administrador)
// ---------------------------------------------------------------------
// Equivalente directo con $set.
{
  const id_orden = 1;
  const nuevo_estado = "enviado";

  db.ordenes.updateOne({ _id: id_orden }, { $set: { estado: nuevo_estado } });
}

// ---------------------------------------------------------------------
// 8) INSERT — Crear la orden de compra (cabecera + líneas del checkout)
// ---------------------------------------------------------------------
// En SQL la cabecera (ORDEN_COMPRA) y las líneas (DETALLE_ORDEN) eran dos
// INSERT en dos tablas. En MongoDB la orden es UN documento con `items`
// embebidos: una sola operación, que además es atómica. Cada línea guarda
// nombre y precio_historico (precio congelado) y el cliente se copia en
// `cliente` para no consultar USUARIO al listar pedidos. El _id numérico lo
// entrega la colección counters (equivale a AUTOINCREMENT).
{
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
}

// ---------------------------------------------------------------------
// 9) INSERT — Agregar una línea de detalle a una orden (congela el precio)
// ---------------------------------------------------------------------
// Agregar una línea equivale a un $push sobre el arreglo `items` de la
// orden. Como el subtotal y el total viven en el mismo documento, se
// actualizan en la misma operación con $inc (en SQL eran una fila nueva y,
// aparte, un UPDATE del total).
{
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
}

// ---------------------------------------------------------------------
// 10) INSERT — Alta de un nuevo producto (mantenedor Productos)
// ---------------------------------------------------------------------
// PRODUCTO y su tabla hija (CARTA_SINGLE / PRODUCTO_SELLADO / ACCESORIO)
// eran dos INSERT; con el patrón polimórfico es un solo documento con el
// campo discriminador `tipo_producto` y los atributos de su subtipo. El
// validador $jsonSchema (oneOf) exige los campos propios de cada subtipo.
{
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
}

// ---------------------------------------------------------------------
// 11) DELETE — Eliminar un usuario sin órdenes asociadas
// ---------------------------------------------------------------------
// MongoDB no tiene claves foráneas, así que el ON DELETE RESTRICT de SQL se
// aplica en la aplicación: primero se cuentan las órdenes del usuario y
// solo si son 0 se ejecuta deleteOne (así lo hace routes/usuarios.js, que
// responde 409 si hay órdenes).
{
  const id_usuario = 2;

  // Debe dar 0; si no, la aplicación se niega a eliminar (equivale a RESTRICT).
  db.ordenes.countDocuments({ "cliente.id_usuario": id_usuario });
  db.usuarios.deleteOne({ _id: id_usuario });
}

// ---------------------------------------------------------------------
// 12) DELETE — Eliminar una orden de compra errónea (CASCADE a sus detalles)
// ---------------------------------------------------------------------
// El ON DELETE CASCADE de DETALLE_ORDEN ya no hace falta: las líneas están
// dentro del documento de la orden, así que desaparecen con ella en una
// sola operación.
{
  const id_orden = 1;

  db.ordenes.deleteOne({ _id: id_orden });
}

// ---------------------------------------------------------------------
// 13) DROP — Eliminar la tabla de staging de precios de mercado
// ---------------------------------------------------------------------
// drop() elimina la colección con sus índices. Si no existe devuelve false
// (equivale al IF EXISTS de SQL).
{
  db.staging_precios_mercado.drop();
}
