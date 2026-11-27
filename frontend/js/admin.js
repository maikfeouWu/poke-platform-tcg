// admin.js — Mantenedores Productos / Usuarios + gestión de Pedidos
//
// La pantalla oculta el panel a quien no es administrador, pero eso es solo una
// comodidad: la seguridad real está en el servidor, que responde 401/403 a toda
// llamada sin un token de administrador válido (backend/middleware/auth.js).
// Todo dato que viene de la API se pasa por esc() antes de usar innerHTML.

const guard = document.getElementById('adminGuard');
const contenido = document.getElementById('adminContent');
const aviso = document.getElementById('adminMsg');
let avisoTimer;

const ESTILO_INPUT = 'background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:4px 6px;';

// --- Avisos y control de acceso ------------------------------------------------
function avisar(texto, tipo = 'ok', lineas = []) {
  clearTimeout(avisoTimer);
  aviso.className = `notice admin-notice ${tipo === 'error' ? 'is-error' : 'is-ok'}`;
  aviso.replaceChildren(document.createTextNode(texto)); // texto plano: nunca HTML
  if (lineas.length) {
    const ul = document.createElement('ul');
    lineas.forEach((l) => {
      const li = document.createElement('li');
      li.textContent = l;
      ul.appendChild(li);
    });
    aviso.appendChild(ul);
  }
  aviso.style.display = 'block';
  aviso.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  avisoTimer = setTimeout(() => { aviso.style.display = 'none'; }, tipo === 'error' ? 14000 : 4000);
}

function mostrarRestringido(titulo, texto, enlace) {
  contenido.style.display = 'none';
  guard.style.display = 'block';
  document.getElementById('guardTitulo').textContent = titulo;
  document.getElementById('guardTexto').textContent = texto;
  const link = document.getElementById('guardLink');
  link.style.display = enlace ? 'inline-flex' : 'none';
  link.textContent = enlace || '';
}

// Errores de la API: si el token venció se vuelve a la pantalla de acceso.
function manejarError(err, porDefecto) {
  if (err.sesionExpirada) {
    mostrarRestringido('Tu sesión expiró', 'Inicia sesión nuevamente para seguir administrando.', 'Iniciar sesión');
    return;
  }
  avisar(err.error || porDefecto, 'error');
}

async function iniciarAdmin() {
  const session = getSession();
  if (!session) {
    mostrarRestringido('Acceso restringido', 'Inicia sesión con una cuenta de administrador para ver este panel.', 'Iniciar sesión');
    return;
  }
  try {
    // El servidor confirma que el token sigue vigente y cuál es el rol actual.
    const yo = await apiGet('/auth/me');
    if (yo.rol !== 'administrador') {
      mostrarRestringido('Sin permisos', 'Tu cuenta es de cliente: solo los administradores pueden entrar a este panel.', null);
      return;
    }
    setSession({ token: session.token, usuario: yo });
  } catch (err) {
    if (err.codigo === 'RED') mostrarRestringido('Sin conexión', err.error, null);
    else mostrarRestringido('Sesión no válida', err.error || 'Vuelve a iniciar sesión.', 'Iniciar sesión');
    return;
  }
  guard.style.display = 'none';
  contenido.style.display = 'block';
  loadExpansionesAdmin();
  loadProductosAdmin();
  loadUsuariosAdmin();
  loadPedidos();
}

document.getElementById('adminTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  document.querySelectorAll('#adminTabs .tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
  document.querySelectorAll('.admin-panel').forEach((p) => (p.style.display = 'none'));
  document.getElementById(`panel-${btn.dataset.panel}`).style.display = 'block';
  // El aviso pertenece a la pestaña donde ocurrió la acción: al cambiar de pestaña se oculta.
  clearTimeout(avisoTimer);
  aviso.style.display = 'none';
});

// --- Formulario: mostrar/ocultar campos según la categoría elegida ------
const tipoSelect = document.getElementById('tipoProductoSelect');
function toggleCamposPorTipo() {
  const tipo = tipoSelect.value;
  document.querySelectorAll('.campos-single').forEach((el) => (el.style.display = tipo === 'single' ? '' : 'none'));
  document.querySelectorAll('.campos-sellado').forEach((el) => (el.style.display = tipo === 'sellado' ? '' : 'none'));
  document.querySelectorAll('.campos-accesorio').forEach((el) => (el.style.display = tipo === 'accesorio' ? '' : 'none'));
}
tipoSelect.addEventListener('change', toggleCamposPorTipo);
toggleCamposPorTipo();

async function loadExpansionesAdmin() {
  const select = document.getElementById('expansionSelectAdmin');
  try {
    const expansiones = await apiGet('/productos/expansiones/todas');
    select.innerHTML = expansiones.map((e) => `<option value="${esc(e.id_expansion)}">${esc(e.nombre_set)}</option>`).join('');
  } catch (err) {
    console.error(err);
  }
}

// --- Productos ----------------------------------------------------------
async function loadProductosAdmin() {
  const tbody = document.getElementById('productosBody');
  tbody.innerHTML = '<tr><td colspan="9">Cargando…</td></tr>';
  try {
    // La colección "productos" es polimórfica: el filtro tipo_producto es obligatorio,
    // así que se piden las tres categorías en paralelo.
    const [singles, sellados, accesorios] = await Promise.all(
      ['single', 'sellado', 'accesorio'].map((t) => apiGet(`/productos?tipo_producto=${t}&limite=500`))
    );
    const productos = [...singles, ...sellados, ...accesorios];

    if (!productos.length) {
      tbody.innerHTML = '<tr><td colspan="10">Sin productos registrados.</td></tr>';
      return;
    }

    tbody.innerHTML = productos.map((p) => `
      <tr>
        <td>${esc(p.id_producto)}</td>
        <td>${esc(p.nombre)}</td>
        <td>${esc(p.tipo_producto)}</td>
        <td><input type="number" min="1" data-field="precio_actual" value="${esc(p.precio_actual)}" style="width:90px;${ESTILO_INPUT}"></td>
        <td><input type="number" min="1" data-field="precio_sugerido" value="${esc(p.precio_sugerido ?? '')}" placeholder="—" style="width:90px;${ESTILO_INPUT}"></td>
        <td><input type="number" min="0" data-field="cantidad_disponible" value="${esc(p.cantidad_disponible)}" style="width:64px;${ESTILO_INPUT}"></td>
        <td><input type="text" data-field="imagen_url" value="${esc(p.imagen_url ?? '')}" placeholder="https://…" style="width:104px;${ESTILO_INPUT}"></td>
        <td class="fotos-celda">
          ${(() => {
            const url = p.imagen_miniatura_url || p.imagen_url;
            return `<div class="foto-slot">
              ${url ? `<img src="${esc(url)}" alt="Foto de ${esc(p.nombre)}" width="36" height="50" loading="lazy">` : '<span class="foto-vacia" aria-hidden="true">—</span>'}
              <label class="btn btn-ghost on-dark btn-sm">Foto
                <input type="file" hidden accept="image/jpeg,image/png,image/webp" data-foto="anverso" data-id="${esc(p.id_producto)}">
              </label>
              ${url ? `<button class="btn btn-ghost on-dark btn-sm" data-quitar-foto="anverso" data-id="${esc(p.id_producto)}" title="Quitar la foto">✕</button>` : ''}
            </div>`;
          })()}
        </td>
        <td><input type="text" data-field="descripcion" value="${esc(p.descripcion ?? '')}" placeholder="Descripción…" style="width:110px;${ESTILO_INPUT}"></td>
        <td class="row-actions">
          <button class="btn btn-primary btn-sm" data-save="${esc(p.id_producto)}">Guardar</button>
          <button class="btn btn-danger btn-sm" data-del="${esc(p.id_producto)}">Eliminar</button>
        </td>
      </tr>`).join('');

    tbody.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este producto?')) return;
        try {
          await apiSend('DELETE', `/productos/${btn.dataset.del}`);
          avisar('Producto eliminado.');
          loadProductosAdmin();
        } catch (err) {
          if (err.pedidos && err.pedidos.length) {
            // 409: el producto ya se vendió (equivale al ON DELETE RESTRICT de la Etapa 1)
            avisar(
              `No se puede eliminar: este producto ya se vendió en ${err.pedidos.length} pedido(s). Elimina esos pedidos primero (si son de prueba) desde la pestaña "Pedidos".`,
              'error',
              err.pedidos.map((p) => `Pedido #${p.id_orden} — ${p.estado} — ${new Date(p.fecha).toLocaleDateString('es-CL')}`)
            );
          } else {
            manejarError(err, 'No se pudo eliminar.');
          }
        }
      });
    });

    // Subir / quitar fotos (servicio de almacenamiento, Entrega 3)
    tbody.querySelectorAll('input[data-foto]').forEach((input) => {
      input.addEventListener('change', async () => {
        const archivo = input.files[0];
        if (!archivo) return;
        const problema = validarFoto(archivo);
        if (problema) { avisar(problema, 'error'); input.value = ''; return; }
        try {
          await apiSubirFoto(input.dataset.id, input.dataset.foto, archivo);
          avisar(`Foto del ${input.dataset.foto} guardada.`);
          loadProductosAdmin();
        } catch (err) {
          manejarError(err, 'No se pudo subir la foto.');
          input.value = '';
        }
      });
    });
    tbody.querySelectorAll('[data-quitar-foto]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`¿Quitar la foto del ${btn.dataset.quitarFoto}?`)) return;
        try {
          await apiSend('DELETE', `/productos/${btn.dataset.id}/imagenes/${btn.dataset.quitarFoto}`);
          avisar('Foto eliminada.');
          loadProductosAdmin();
        } catch (err) {
          manejarError(err, 'No se pudo quitar la foto.');
        }
      });
    });

    tbody.querySelectorAll('[data-save]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.save;
        const payload = {};
        btn.closest('tr').querySelectorAll('[data-field]').forEach((input) => {
          const campo = input.dataset.field;
          if (input.value === '') payload[campo] = null; // vacío: "no cambiar" (obligatorios) o "borrar" (opcionales)
          else payload[campo] = input.type === 'number' ? Number(input.value) : input.value;
        });
        try {
          await apiSend('PUT', `/productos/${id}`, payload);
          btn.textContent = '✓ Guardado';
          setTimeout(() => (btn.textContent = 'Guardar'), 1200);
        } catch (err) {
          manejarError(err, 'No se pudo actualizar el producto.');
        }
      });
    });
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="10">Error cargando productos.</td></tr>';
    if (err.sesionExpirada) manejarError(err);
  }
}

document.getElementById('formProducto').addEventListener('submit', async (e) => {
  e.preventDefault();
  limpiarCamposConError(e.target);
  const form = new FormData(e.target);
  const tipo = form.get('tipo_producto');
  const numero = (campo) => (form.get(campo) ? Number(form.get(campo)) : undefined);
  const texto = (campo) => form.get(campo) || undefined;

  const payload = {
    nombre: form.get('nombre'),
    precio_actual: numero('precio_actual'),
    precio_sugerido: numero('precio_sugerido'),
    cantidad_disponible: Number(form.get('cantidad_disponible') || 0),
    tipo_producto: tipo,
    imagen_url: texto('imagen_url'),
    descripcion: texto('descripcion'),
  };
  if (tipo === 'single') {
    Object.assign(payload, {
      rareza: form.get('rareza'),
      condicion: form.get('condicion'),
      acabado: form.get('acabado'),
      idioma: form.get('idioma'),
      id_expansion: numero('id_expansion'),
    });
  } else if (tipo === 'sellado') {
    Object.assign(payload, { tipo_caja: texto('tipo_caja'), idioma_sellado: form.get('idioma_sellado') });
  } else {
    Object.assign(payload, { tipo_accesorio: texto('tipo_accesorio'), marca: texto('marca') });
  }

  // Las fotos se validan ANTES de crear el producto, para no dejarlo a medias por un archivo inválido.
  const fotos = [['anverso', document.getElementById('fotoAnverso').files[0]]].filter(([, f]) => f);
  for (const [lado, archivo] of fotos) {
    const problema = validarFoto(archivo);
    if (problema) { avisar(`Foto del ${lado}: ${problema}`, 'error'); return; }
  }

  try {
    const r = await apiSend('POST', '/productos', payload);
    const fallidas = [];
    for (const [lado, archivo] of fotos) {
      try { await apiSubirFoto(r.id_producto, lado, archivo); } catch (err) { fallidas.push(`${lado}: ${err.error || 'error desconocido'}`); }
    }
    e.target.reset();
    toggleCamposPorTipo();
    alternarAcordeon(document.getElementById('accProducto'), false); // el formulario vuelve a plegarse
    if (fallidas.length) avisar(`Producto #${r.id_producto} creado, pero no se pudieron subir todas las fotos. Súbelas desde la tabla.`, 'error', fallidas);
    else avisar(`Producto #${r.id_producto} creado${fotos.length ? ' con su foto' : ''}.`);
    loadProductosAdmin();
  } catch (err) {
    marcarCamposConError(e.target, err);
    manejarError(err, 'No se pudo crear el producto.');
  }
});

// --- Usuarios -------------------------------------------------------------
async function loadUsuariosAdmin() {
  const tbody = document.getElementById('usuariosBody');
  const yo = getSession();
  tbody.innerHTML = '<tr><td colspan="6">Cargando…</td></tr>';
  try {
    const usuarios = await apiGet('/usuarios');
    tbody.innerHTML = usuarios.map((u) => {
      const soyYo = yo && u.id_usuario === yo.id_usuario;
      return `
      <tr>
        <td>${esc(u.id_usuario)}</td>
        <td>${esc(u.nombre)}${soyYo ? ' <small>(tú)</small>' : ''}</td>
        <td>${esc(u.email)}</td>
        <td>
          <select data-rol="${esc(u.id_usuario)}" ${soyYo ? 'disabled title="No puedes cambiar tu propio rol"' : ''} style="${ESTILO_INPUT}">
            ${['cliente', 'administrador'].map((r) => `<option value="${r}" ${r === u.rol ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </td>
        <td>${u.creado_en ? esc(formatFecha(u.creado_en)) : '—'}</td>
        <td class="row-actions">
          <button class="btn btn-primary btn-sm" data-save-rol="${esc(u.id_usuario)}" ${soyYo ? 'disabled' : ''}>Guardar rol</button>
          <button class="btn btn-danger btn-sm" data-del="${esc(u.id_usuario)}" ${soyYo ? 'disabled' : ''}>Eliminar</button>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-save-rol]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rol = tbody.querySelector(`[data-rol="${btn.dataset.saveRol}"]`).value;
        try {
          await apiSend('PUT', `/usuarios/${btn.dataset.saveRol}`, { rol });
          avisar('Rol actualizado.');
        } catch (err) {
          manejarError(err, 'No se pudo actualizar el rol.');
        }
      });
    });

    tbody.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este usuario?')) return;
        try {
          await apiSend('DELETE', `/usuarios/${btn.dataset.del}`);
          avisar('Usuario eliminado.');
          loadUsuariosAdmin();
        } catch (err) {
          manejarError(err, 'No se pudo eliminar.');
        }
      });
    });
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="6">Error cargando usuarios.</td></tr>';
    if (err.sesionExpirada) manejarError(err);
  }
}

document.getElementById('formUsuario').addEventListener('submit', async (e) => {
  e.preventDefault();
  limpiarCamposConError(e.target);
  const form = new FormData(e.target);
  try {
    await apiSend('POST', '/usuarios', {
      nombre: form.get('nombre'),
      email: form.get('email'),
      password: form.get('password'),
      direccion_envio: form.get('direccion_envio') || undefined,
      rol: form.get('rol'),
    });
    e.target.reset();
    alternarAcordeon(document.getElementById('accUsuario'), false);
    avisar('Usuario creado.');
    loadUsuariosAdmin();
  } catch (err) {
    marcarCamposConError(e.target, err);
    manejarError(err, 'No se pudo crear el usuario.');
  }
});

// --- Pedidos ----------------------------------------------------------------
function detallePedidoHTML(o) {
  const filas = o.items.map((i) => `
      <tr>
        <td>${esc(i.nombre)}</td><td>${esc(i.tipo_producto)}</td><td>${esc(i.cantidad)}</td>
        <td>${formatCLP(i.precio_historico)}</td><td>${formatCLP(i.precio_historico * i.cantidad)}</td>
      </tr>`).join('');
  return `
    <div class="order-detail">
      <table class="data-table">
        <thead><tr><th>Producto</th><th>Tipo</th><th>Cant.</th><th>Precio al comprar</th><th>Subtotal</th></tr></thead>
        <tbody>${filas}</tbody>
      </table>
      <p class="order-meta">
        Subtotal ${formatCLP(o.subtotal)} · Envío ${o.costo_envio ? formatCLP(o.costo_envio) : 'sin costo'} (${esc(o.metodo_envio)}) · Total ${formatCLP(o.total)}
      </p>
      <p class="order-meta">
        Cliente: ${esc(o.cliente)} (${esc(o.cliente_email)})${o.telefono ? ' · Tel. ' + esc(o.telefono) : ''}
        ${o.direccion_envio ? '<br>Despacho a: ' + esc(o.direccion_envio) : ''}
        ${o.pago ? '<br>Pago ' + esc(o.pago.metodo) + ' · ref. ' + esc(o.pago.referencia) : ''}
      </p>
    </div>`;
}

async function loadPedidos() {
  const tbody = document.getElementById('pedidosBody');
  tbody.innerHTML = '<tr><td colspan="7">Cargando…</td></tr>';
  try {
    const pedidos = await apiGet('/ordenes');
    if (!pedidos.length) {
      tbody.innerHTML = '<tr><td colspan="7">Aún no hay pedidos. Ve al catálogo, agrega productos al carrito y confirma la compra con el icono del carrito.</td></tr>';
      return;
    }
    tbody.innerHTML = pedidos.map((o) => `
      <tr>
        <td>#${esc(o.id_orden)}</td>
        <td>${esc(o.cliente)}<br><small style="color:var(--cream-dim);">${esc(o.cliente_email)}</small></td>
        <td>${esc(formatFecha(o.fecha))}</td>
        <td>${formatCLP(o.total)}</td>
        <td><span class="status-pill ${esc(o.estado)}">${esc(o.estado)}</span></td>
        <td>
          <select data-estado="${esc(o.id_orden)}" style="${ESTILO_INPUT}">
            ${['pendiente', 'pagado', 'enviado', 'cancelado'].map((s) => `<option value="${s}" ${s === o.estado ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </td>
        <td class="row-actions">
          <button class="btn btn-ghost on-dark btn-sm" data-detalle="${esc(o.id_orden)}">Detalle</button>
          <button class="btn btn-danger btn-sm" data-del-orden="${esc(o.id_orden)}">Eliminar</button>
        </td>
      </tr>`).join('');

    tbody.querySelectorAll('[data-estado]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          const r = await apiSend('PUT', `/ordenes/${sel.dataset.estado}/estado`, { estado: sel.value });
          const nota = r.stock === 'devuelto' ? ' El stock de sus productos se devolvió al inventario.'
            : r.stock === 'descontado' ? ' Se volvió a descontar su stock del inventario.' : '';
          avisar(`Pedido #${sel.dataset.estado} marcado como "${sel.value}".${nota}`);
          loadPedidos();
        } catch (err) {
          manejarError(err, 'No se pudo actualizar el estado.');
        }
      });
    });

    tbody.querySelectorAll('[data-detalle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fila = btn.closest('tr');
        const siguiente = fila.nextElementSibling;
        if (siguiente && siguiente.classList.contains('detalle-fila')) {
          siguiente.remove();
          return;
        }
        try {
          const orden = await apiGet(`/ordenes/${btn.dataset.detalle}`);
          const tr = document.createElement('tr');
          tr.className = 'detalle-fila';
          const td = document.createElement('td');
          td.colSpan = 7;
          td.innerHTML = detallePedidoHTML(orden);
          tr.appendChild(td);
          fila.after(tr);
        } catch (err) {
          manejarError(err, 'No se pudo cargar el detalle del pedido.');
        }
      });
    });

    tbody.querySelectorAll('[data-del-orden]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delOrden;
        if (!confirm(`¿Eliminar el pedido #${id}? Si estaba pendiente o pagado, su stock vuelve al inventario. También libera cualquier producto que estuviera bloqueado por esta venta.`)) return;
        try {
          const r = await apiSend('DELETE', `/ordenes/${id}`);
          avisar(`Pedido #${id} eliminado.${r.stock === 'devuelto' ? ' Su stock se devolvió al inventario.' : ''}`);
          loadPedidos();
        } catch (err) {
          manejarError(err, 'No se pudo eliminar el pedido.');
        }
      });
    });
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7">Error cargando pedidos. Revisa que el backend esté corriendo.</td></tr>';
    if (err.sesionExpirada) manejarError(err);
  }
}

document.getElementById('refreshPedidos').addEventListener('click', loadPedidos);

iniciarAdmin();
