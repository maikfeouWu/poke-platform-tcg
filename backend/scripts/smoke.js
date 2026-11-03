// scripts/smoke.js — Prueba de humo de punta a punta de la API REST.
//
// Recorre los flujos principales contra un servidor YA en marcha (local o
// desplegado) y al final deja la base como estaba (borra lo que crea):
//   catálogo + filtros -> registro/login -> permisos por rol -> mantenedor de
//   productos -> checkout con control de stock -> pedidos -> integridad.
//
// Uso (con el servidor corriendo):
//   npm run smoke
//   BASE_URL=https://moka-tcg-backend.onrender.com ADMIN_PASSWORD=<clave> npm run smoke
//
// Requiere Node 18+ (usa fetch nativo). Sale con código 1 si algo falla.

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'etienne.admin@mokatcg.cl';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

let pasaron = 0;
const fallaron = [];

function check(nombre, condicion, detalle = '') {
  if (condicion) {
    pasaron += 1;
    console.log(`  ✓ ${nombre}`);
  } else {
    fallaron.push(nombre);
    console.log(`  ✗ ${nombre}${detalle ? `  -> ${detalle}` : ''}`);
  }
}

async function api(metodo, ruta, { token, body, raw } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${ruta}`, { method: metodo, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const texto = await res.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { json = null; }
  return { status: res.status, json, headers: res.headers, texto, raw };
}

function seccion(titulo) { console.log(`\n${titulo}`); }

async function main() {
  console.log(`Prueba de humo contra ${BASE}`);
  const sufijo = Date.now().toString(36);
  const creados = { productos: [], usuarios: [], ordenes: [] };

  // ---------------------------------------------------------------- salud
  seccion('1. Salud del servicio');
  let r = await api('GET', '/api/health');
  check('GET /api/health responde 200 y base conectada', r.status === 200 && r.json && r.json.status === 'ok', JSON.stringify(r.json));

  // ------------------------------------------------------------- catálogo
  seccion('2. Catálogo público y filtros');
  r = await api('GET', '/api/productos');
  check('Sin tipo_producto -> 400', r.status === 400);
  r = await api('GET', '/api/productos?tipo_producto=single');
  check('Singles: 200 y lista no vacía', r.status === 200 && Array.isArray(r.json) && r.json.length > 0);
  check('Cabecera X-Total-Count presente', Number(r.headers.get('x-total-count')) >= r.json.length);
  check('Cada single trae expansión, rareza y condición', r.json.every((p) => p.nombre_set && p.rareza && p.condicion && p.id_producto));
  check('Orden ascendente por precio', r.json.every((p, i, a) => i === 0 || a[i - 1].precio_actual <= p.precio_actual));
  r = await api('GET', '/api/productos?tipo_producto=single&rareza=Alt%20Art&idioma=JP');
  check('Filtro rareza + idioma', r.status === 200 && r.json.every((p) => p.rareza === 'Alt Art' && p.idioma === 'JP'));
  r = await api('GET', '/api/productos?tipo_producto=single&condicion=DMG');
  check('Filtro condición DMG (Damaged)', r.status === 200 && r.json.every((p) => p.condicion === 'DMG'));
  r = await api('GET', '/api/productos?tipo_producto=single&precio_min=10000&precio_max=50000');
  check('Filtro rango de precio', r.status === 200 && r.json.every((p) => p.precio_actual >= 10000 && p.precio_actual <= 50000));
  r = await api('GET', '/api/productos?tipo_producto=sellado');
  check('Sellados traen tipo_caja', r.status === 200 && r.json.length > 0 && r.json.every((p) => p.tipo_caja));
  r = await api('GET', '/api/productos?tipo_producto=accesorio');
  check('Accesorios traen tipo_accesorio', r.status === 200 && r.json.length > 0 && r.json.every((p) => p.tipo_accesorio));
  r = await api('GET', '/api/productos?tipo_producto=single&limite=2&pagina=2');
  check('Paginación (limite=2&pagina=2)', r.status === 200 && r.json.length <= 2);
  r = await api('GET', '/api/productos/expansiones/todas');
  check('Lista de expansiones', r.status === 200 && r.json.length >= 1 && r.json[0].nombre_set);
  const primerSingle = (await api('GET', '/api/productos?tipo_producto=single')).json[0];
  r = await api('GET', `/api/productos/${primerSingle.id_producto}`);
  check('Ficha de producto por id', r.status === 200 && r.json.id_producto === primerSingle.id_producto);
  r = await api('GET', '/api/productos/99999999');
  check('Producto inexistente -> 404', r.status === 404);
  r = await api('GET', '/api/productos/abc');
  check('Id no numérico -> 400', r.status === 400);

  // ------------------------------------------------- inyección NoSQL
  seccion('3. Defensa contra inyección NoSQL');
  r = await api('GET', '/api/productos?tipo_producto=single&rareza[$ne]=zzz');
  check('Operador $ne en la URL -> 400', r.status === 400, `status ${r.status}`);
  r = await api('POST', '/api/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } });
  check('Operadores en el cuerpo del login -> 400', r.status === 400, `status ${r.status}`);
  r = await api('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: { $gt: '' } } });
  check('Operador en password -> 400', r.status === 400, `status ${r.status}`);

  // -------------------------------------------------- rutas protegidas
  seccion('4. Autenticación y roles');
  r = await api('POST', '/api/productos', { body: { nombre: 'x' } });
  check('Crear producto sin token -> 401', r.status === 401);
  r = await api('GET', '/api/usuarios');
  check('Listar usuarios sin token -> 401', r.status === 401);
  r = await api('GET', '/api/ordenes');
  check('Listar órdenes sin token -> 401', r.status === 401);
  r = await api('GET', '/api/ordenes', { token: 'token.invalido.firma' });
  check('Token inválido -> 401', r.status === 401);

  r = await api('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: `${ADMIN_PASSWORD}-incorrecta` } });
  check('Login con clave incorrecta -> 401', r.status === 401);
  r = await api('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  check('Login administrador -> 200 + token', r.status === 200 && r.json && r.json.token && r.json.usuario.rol === 'administrador', `status ${r.status} ${r.texto.slice(0, 120)}`);
  if (r.status !== 200) {
    console.log('\nNo se pudo iniciar sesión como administrador: revisa ADMIN_EMAIL / ADMIN_PASSWORD. Se detiene la prueba.');
    process.exit(1);
  }
  const admin = r.json.token;
  check('La respuesta del login no incluye password_hash', !/password/i.test(r.texto));

  const emailA = `smoke.a.${sufijo}@prueba.cl`;
  const emailB = `smoke.b.${sufijo}@prueba.cl`;
  const clave = 'ClaveSegura123';
  r = await api('POST', '/api/auth/registro', { body: { nombre: 'Cliente Smoke A', email: emailA, password: clave, direccion_envio: 'Calle Falsa 123, Valparaíso', rol: 'administrador' } });
  check('Registro cliente A -> 201', r.status === 201 && r.json.token, `status ${r.status} ${r.texto.slice(0, 120)}`);
  check('El rol enviado en el registro se ignora (queda "cliente")', r.json && r.json.usuario.rol === 'cliente');
  const clienteA = r.json.token;
  creados.usuarios.push(r.json.usuario.id_usuario);
  r = await api('POST', '/api/auth/registro', { body: { nombre: 'Cliente Smoke B', email: emailB, password: clave } });
  check('Registro cliente B -> 201', r.status === 201);
  const clienteB = r.json.token;
  creados.usuarios.push(r.json.usuario.id_usuario);
  r = await api('POST', '/api/auth/registro', { body: { nombre: 'Duplicado', email: emailA, password: clave } });
  check('Email duplicado -> 409', r.status === 409);
  r = await api('POST', '/api/auth/registro', { body: { nombre: 'Débil', email: `d.${sufijo}@prueba.cl`, password: '123' } });
  check('Contraseña débil -> 400', r.status === 400);
  r = await api('POST', '/api/auth/registro', { body: { nombre: 'Mal email', email: 'no-es-email', password: clave } });
  check('Email inválido -> 400', r.status === 400);

  r = await api('GET', '/api/auth/me', { token: clienteA });
  check('GET /api/auth/me devuelve al usuario', r.status === 200 && r.json.email === emailA);
  r = await api('GET', '/api/usuarios', { token: clienteA });
  check('Cliente en ruta de admin (usuarios) -> 403', r.status === 403);
  r = await api('POST', '/api/productos', { token: clienteA, body: { nombre: 'Intruso', precio_actual: 1000, tipo_producto: 'accesorio' } });
  check('Cliente creando producto -> 403', r.status === 403);
  r = await api('GET', '/api/ordenes', { token: clienteA });
  check('Cliente listando todas las órdenes -> 403', r.status === 403);

  // --------------------------------------------- mantenedor de productos
  seccion('5. Mantenedor de Productos (administrador)');
  const exp = (await api('GET', '/api/productos/expansiones/todas')).json[0];
  r = await api('POST', '/api/productos', { token: admin, body: { nombre: `Smoke Single ${sufijo}`, precio_actual: 10000, cantidad_disponible: 3, tipo_producto: 'single', condicion: 'NM', rareza: 'EX', acabado: 'Foil', idioma: 'ES', id_expansion: exp.id_expansion, imagen_url: 'https://placehold.co/400x560', descripcion: 'Producto de prueba' } });
  check('Crear single -> 201', r.status === 201 && r.json.id_producto, `status ${r.status} ${r.texto.slice(0, 160)}`);
  const idSingle = r.json.id_producto;
  creados.productos.push(idSingle);
  r = await api('GET', `/api/productos/${idSingle}`);
  check('El single quedó con su expansión embebida', r.json.id_expansion === exp.id_expansion && r.json.nombre_set === exp.nombre_set && r.json.idioma === 'ES');

  r = await api('POST', '/api/productos', { token: admin, body: { nombre: `Smoke Sellado ${sufijo}`, precio_actual: 20000, cantidad_disponible: 5, tipo_producto: 'sellado', tipo_caja: 'Bundle', idioma_sellado: 'JP' } });
  check('Crear sellado -> 201', r.status === 201, r.texto.slice(0, 160));
  if (r.status === 201) creados.productos.push(r.json.id_producto);
  r = await api('POST', '/api/productos', { token: admin, body: { nombre: `Smoke Accesorio ${sufijo}`, precio_actual: 3000, cantidad_disponible: 5, tipo_producto: 'accesorio', tipo_accesorio: 'Sleeve', marca: 'Marca X' } });
  check('Crear accesorio -> 201', r.status === 201, r.texto.slice(0, 160));
  if (r.status === 201) creados.productos.push(r.json.id_producto);

  r = await api('POST', '/api/productos', { token: admin, body: { nombre: 'Sin tipo', precio_actual: 100 } });
  check('Crear sin tipo_producto -> 400', r.status === 400);
  r = await api('POST', '/api/productos', { token: admin, body: { nombre: 'Single incompleto', precio_actual: 100, tipo_producto: 'single' } });
  check('Single sin condición/rareza/expansión -> 400', r.status === 400);
  r = await api('POST', '/api/productos', { token: admin, body: { nombre: 'Precio negativo', precio_actual: -5, tipo_producto: 'accesorio' } });
  check('Precio negativo -> 400', r.status === 400);

  r = await api('PUT', `/api/productos/${idSingle}`, { token: admin, body: { precio_actual: '12500', cantidad_disponible: 2, imagen_url: null } });
  check('Editar precio/stock y limpiar imagen -> 200', r.status === 200, r.texto);
  r = await api('GET', `/api/productos/${idSingle}`);
  check('Cambios guardados (precio 12500, stock 2, sin imagen)', r.json.precio_actual === 12500 && r.json.cantidad_disponible === 2 && r.json.imagen_url === null, JSON.stringify(r.json));
  r = await api('PUT', '/api/productos/99999999', { token: admin, body: { precio_actual: 1000 } });
  check('Editar producto inexistente -> 404', r.status === 404);

  // ------------------------------------------------------------ checkout
  seccion('6. Checkout con control de stock');
  r = await api('POST', '/api/ordenes', { body: { items: [{ id_producto: idSingle, cantidad: 1 }] } });
  check('Comprar sin sesión -> 401', r.status === 401);
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'estandar', items: [] } });
  check('Orden sin items -> 400', r.status === 400);
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'estandar', items: [{ id_producto: 99999999, cantidad: 1 }] } });
  check('Producto inexistente en la orden -> 404', r.status === 404);
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'estandar', items: [{ id_producto: idSingle, cantidad: 0 }] } });
  check('Cantidad 0 -> 400', r.status === 400);
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'volando', items: [{ id_producto: idSingle, cantidad: 1 }] } });
  check('Método de envío inválido -> 400', r.status === 400);

  r = await api('POST', '/api/ordenes', { token: clienteA, body: { id_usuario: 1, metodo_envio: 'estandar', items: [{ id_producto: idSingle, cantidad: 1 }, { id_producto: idSingle, cantidad: 1 }] } });
  check('Compra de 2 unidades (líneas repetidas se juntan) -> 201', r.status === 201 && r.json.id_orden, r.texto);
  check('Total = 2 x 12500 + envío 4990 calculado en el servidor', r.json && r.json.subtotal === 25000 && r.json.costo_envio === 4990 && r.json.total === 29990, JSON.stringify(r.json));
  const idOrden = r.json.id_orden;
  creados.ordenes.push(idOrden);
  r = await api('GET', `/api/productos/${idSingle}`);
  check('Stock quedó en 0', r.json.cantidad_disponible === 0, `stock ${r.json.cantidad_disponible}`);
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'retiro', items: [{ id_producto: idSingle, cantidad: 1 }] } });
  check('Sin stock -> 409', r.status === 409 && r.json.codigo === 'SIN_STOCK');

  // Restock y carrera por la última unidad
  await api('PUT', `/api/productos/${idSingle}`, { token: admin, body: { cantidad_disponible: 1 } });
  const [c1, c2] = await Promise.all([
    api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'retiro', items: [{ id_producto: idSingle, cantidad: 1 }] } }),
    api('POST', '/api/ordenes', { token: clienteB, body: { metodo_envio: 'retiro', items: [{ id_producto: idSingle, cantidad: 1 }] } }),
  ]);
  const ok = [c1, c2].filter((x) => x.status === 201);
  const rechazadas = [c1, c2].filter((x) => x.status === 409);
  check('Dos compras simultáneas por la última unidad: solo una gana', ok.length === 1 && rechazadas.length === 1, `${c1.status} / ${c2.status}`);
  ok.forEach((x) => creados.ordenes.push(x.json.id_orden));
  r = await api('GET', `/api/productos/${idSingle}`);
  check('Stock nunca queda negativo', r.json.cantidad_disponible === 0, `stock ${r.json.cantidad_disponible}`);

  // Compensación: una línea sin stock no debe dejar descontadas las otras
  const idSellado = creados.productos[1];
  const stockAntes = (await api('GET', `/api/productos/${idSellado}`)).json.cantidad_disponible;
  r = await api('POST', '/api/ordenes', { token: clienteA, body: { metodo_envio: 'retiro', items: [{ id_producto: idSellado, cantidad: 1 }, { id_producto: idSingle, cantidad: 1 }] } });
  check('Orden con una línea sin stock -> 409', r.status === 409);
  const stockDespues = (await api('GET', `/api/productos/${idSellado}`)).json.cantidad_disponible;
  check('La otra línea NO descontó stock (todo o nada)', stockAntes === stockDespues, `${stockAntes} -> ${stockDespues}`);

  // -------------------------------------------------------------- pedidos
  seccion('7. Pedidos y permisos sobre pedidos');
  r = await api('GET', '/api/ordenes/mias', { token: clienteA });
  check('Cliente A ve sus pedidos', r.status === 200 && r.json.some((o) => o.id_orden === idOrden) && r.json.every((o) => o.items && o.items.length > 0));
  check('Pedido guarda el nombre y precio congelado', r.json.find((o) => o.id_orden === idOrden).items[0].precio_historico === 12500);
  r = await api('GET', `/api/ordenes/${idOrden}`, { token: clienteA });
  check('Dueño ve el detalle de su pedido', r.status === 200 && r.json.id_orden === idOrden && r.json.cliente === 'Cliente Smoke A');
  r = await api('GET', `/api/ordenes/${idOrden}`, { token: clienteB });
  check('Otro cliente NO ve el pedido -> 403', r.status === 403);
  r = await api('GET', `/api/ordenes/${idOrden}`, { token: admin });
  check('Administrador ve cualquier pedido', r.status === 200);
  r = await api('GET', '/api/ordenes', { token: admin });
  check('Administrador lista todos los pedidos', r.status === 200 && r.json.some((o) => o.id_orden === idOrden) && typeof r.json[0].cliente === 'string');
  r = await api('PUT', `/api/ordenes/${idOrden}/estado`, { token: admin, body: { estado: 'enviado' } });
  check('Cambiar estado a "enviado" -> 200', r.status === 200);
  r = await api('PUT', `/api/ordenes/${idOrden}/estado`, { token: admin, body: { estado: 'perdido' } });
  check('Estado inválido -> 400', r.status === 400);
  r = await api('PUT', '/api/ordenes/99999999/estado', { token: admin, body: { estado: 'enviado' } });
  check('Estado de orden inexistente -> 404', r.status === 404);
  r = await api('GET', `/api/ordenes/${idOrden}`, { token: admin });
  check('El nuevo estado quedó guardado', r.json.estado === 'enviado');

  // ------------------------------------------------------- integridad ref.
  seccion('8. Integridad referencial (sin claves foráneas, validada en la app)');
  r = await api('DELETE', `/api/productos/${idSingle}`, { token: admin });
  check('No se puede borrar un producto vendido -> 409 + lista de pedidos', r.status === 409 && Array.isArray(r.json.pedidos) && r.json.pedidos.length >= 1 && r.json.pedidos[0].id_orden, r.texto);
  r = await api('DELETE', `/api/usuarios/${creados.usuarios[0]}`, { token: admin });
  check('No se puede borrar un usuario con órdenes -> 409', r.status === 409);
  r = await api('DELETE', '/api/usuarios/2', { token: admin });
  check('El admin no puede borrarse a sí mismo -> 409', r.status === 409);

  // -------------------------------------------------------------- limpieza
  seccion('9. Limpieza de datos de prueba');
  for (const id of creados.ordenes) {
    r = await api('DELETE', `/api/ordenes/${id}`, { token: admin });
    check(`Eliminar orden #${id}`, r.status === 200);
  }
  r = await api('GET', `/api/ordenes/${idOrden}`, { token: admin });
  check('La orden eliminada ya no existe (404)', r.status === 404);
  for (const id of creados.productos) {
    r = await api('DELETE', `/api/productos/${id}`, { token: admin });
    check(`Eliminar producto #${id}`, r.status === 200);
  }
  for (const id of creados.usuarios) {
    r = await api('DELETE', `/api/usuarios/${id}`, { token: admin });
    check(`Eliminar usuario #${id}`, r.status === 200);
  }
  r = await api('GET', `/api/productos/${idSingle}`);
  check('El producto eliminado ya no existe (404)', r.status === 404);

  console.log(`\nResultado: ${pasaron} pruebas correctas, ${fallaron.length} fallidas.`);
  if (fallaron.length) {
    console.log('Fallaron:');
    fallaron.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError inesperado en la prueba:', err.message);
  console.error(`¿Está el servidor corriendo en ${BASE}?`);
  process.exit(1);
});
