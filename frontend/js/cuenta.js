// cuenta.js — Registro, inicio de sesión (JWT) y "Mis pedidos"
//
// El backend devuelve { token, usuario }; api.js guarda ambos en localStorage y
// agrega el token (Authorization: Bearer ...) a cada llamada siguiente.

const params = new URLSearchParams(location.search);
const volverA = DESTINOS_VOLVER.includes(params.get('volver')) ? params.get('volver') : null;

function mostrarMensaje(id, texto) {
  const el = document.getElementById(id);
  el.style.display = texto ? 'block' : 'none';
  el.classList.toggle('is-error', Boolean(texto));
  el.textContent = texto || ''; // textContent: nunca interpreta HTML
}

function renderSessionState() {
  const session = getSession();
  document.getElementById('loggedOutView').style.display = session ? 'none' : 'block';
  document.getElementById('loggedInView').style.display = session ? 'block' : 'none';
  if (session) {
    document.getElementById('sessionNombre').textContent = session.nombre;
    document.getElementById('sessionEmail').textContent = session.email;
    document.getElementById('sessionRol').textContent = session.rol === 'administrador' ? 'Administrador' : 'Cliente';
    document.getElementById('linkAdmin').style.display = session.rol === 'administrador' ? 'inline-flex' : 'none';
    cargarMisPedidos();
  }
}

// Tras autenticarse: si venía de otra página (checkout, admin) vuelve a ella.
function sesionIniciada(respuesta) {
  setSession(respuesta);
  if (volverA) {
    location.href = volverA;
    return;
  }
  renderSessionState();
}

// --- Mis pedidos ------------------------------------------------------------
function pedidoHTML(o) {
  const filas = o.items.map((i) => `
      <tr>
        <td>${esc(i.nombre)}</td>
        <td>${esc(i.cantidad)}</td>
        <td>${formatCLP(i.precio_historico)}</td>
        <td>${formatCLP(i.precio_historico * i.cantidad)}</td>
      </tr>`).join('');
  const unidades = o.items.reduce((s, i) => s + i.cantidad, 0);
  return `
    <details class="order-card">
      <summary>
        <span class="order-id">Pedido #${esc(o.id_orden)}</span>
        <span class="order-date">${esc(formatFecha(o.fecha))}</span>
        <span class="status-pill ${esc(o.estado)}">${esc(o.estado)}</span>
        <span class="order-total">${formatCLP(o.total)}</span>
      </summary>
      <div class="order-body">
        <table class="data-table">
          <thead><tr><th>Producto</th><th>Cant.</th><th>Precio al comprar</th><th>Subtotal</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
        <div class="totals-row"><span>Subtotal (${esc(unidades)} u.)</span><span>${formatCLP(o.subtotal)}</span></div>
        <div class="totals-row"><span>Envío (${o.metodo_envio === 'retiro' ? 'retiro en tienda' : 'estándar'})</span><span>${o.costo_envio ? formatCLP(o.costo_envio) : 'Sin costo'}</span></div>
        <div class="totals-row grand"><span>Total</span><span>${formatCLP(o.total)}</span></div>
        ${o.direccion_envio ? `<p class="order-meta">Despacho a: ${esc(o.direccion_envio)}</p>` : ''}
        ${o.pago ? `<p class="order-meta">Pago ${esc(o.pago.metodo)} · ref. ${esc(o.pago.referencia)}</p>` : ''}
      </div>
    </details>`;
}

async function cargarMisPedidos() {
  const cont = document.getElementById('misPedidos');
  cont.innerHTML = '<div class="empty-state">Cargando tus pedidos…</div>';
  try {
    const pedidos = await apiGet('/ordenes/mias');
    if (!pedidos.length) {
      cont.innerHTML = '<div class="empty-state">Aún no tienes pedidos. Explora el <a href="index.html" style="color:var(--teal);">catálogo</a> y agrega productos al carrito.</div>';
      return;
    }
    cont.innerHTML = pedidos.map(pedidoHTML).join('');
  } catch (err) {
    if (err.sesionExpirada) {
      renderSessionState();
      const aviso = document.getElementById('avisoSesion');
      aviso.style.display = 'block';
      aviso.textContent = 'Tu sesión expiró. Inicia sesión nuevamente.';
      return;
    }
    cont.innerHTML = `<div class="empty-state">${esc(err.error || 'No se pudieron cargar tus pedidos.')}</div>`;
  }
}

// --- Formularios -------------------------------------------------------------
document.getElementById('formRegistro').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarMensaje('registroMsg', '');
  limpiarCamposConError(e.target);
  const form = new FormData(e.target);
  const boton = e.target.querySelector('button[type="submit"]');
  boton.disabled = true;
  try {
    const resp = await apiSend('POST', '/auth/registro', {
      nombre: form.get('nombre'),
      email: form.get('email'),
      password: form.get('password'),
      direccion_envio: form.get('direccion_envio') || undefined,
    });
    e.target.reset();
    sesionIniciada(resp);
  } catch (err) {
    marcarCamposConError(e.target, err);
    mostrarMensaje('registroMsg', err.error || 'No se pudo crear la cuenta.');
  } finally {
    boton.disabled = false;
  }
});

document.getElementById('formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarMensaje('loginMsg', '');
  limpiarCamposConError(e.target);
  const form = new FormData(e.target);
  const boton = e.target.querySelector('button[type="submit"]');
  boton.disabled = true;
  try {
    const resp = await apiSend('POST', '/auth/login', {
      email: form.get('email'),
      password: form.get('password'),
    });
    e.target.reset();
    sesionIniciada(resp);
  } catch (err) {
    marcarCamposConError(e.target, err);
    mostrarMensaje('loginMsg', err.error || 'No se pudo iniciar sesión.');
  } finally {
    boton.disabled = false;
  }
});

document.getElementById('btnLogout').addEventListener('click', () => {
  clearSession();
  renderSessionState();
});

renderSessionState();
