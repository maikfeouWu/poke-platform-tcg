// checkout.js — Caso de Uso "Procesar Compra y Checkout"
//
// Requiere sesión iniciada: el servidor identifica al comprador por el token JWT
// (no por un campo del formulario) y recalcula los precios desde la base de datos.

const SHIPPING_COST = { estandar: 4990, retiro: 0 }; // solo para mostrar; el servidor recalcula
let metodoEnvio = 'estandar';

const categoryLabel = { single: 'Singles', sellado: 'Sellados', accesorio: 'Accesorios' };
const banner = document.getElementById('resultBanner');
const botonPagar = document.getElementById('confirmarCompra');

// --- Comprador (desde la sesión) ---------------------------------------------
function renderComprador() {
  const session = getSession();
  const box = document.getElementById('compradorBox');
  const direccion = document.getElementById('direccion');

  if (!session) {
    box.innerHTML = `<p class="notice" style="margin:0 0 14px;">Para pagar necesitas una cuenta. <a href="cuenta.html?volver=checkout.html" style="color:var(--teal);">Inicia sesión o regístrate</a>: tu carrito se conserva.</p>`;
    botonPagar.textContent = 'Inicia sesión para pagar';
    return;
  }
  box.innerHTML = `
    <div class="buyer-card">
      <small>Comprando como</small>
      <strong>${esc(session.nombre)}</strong>
      <span>${esc(session.email)}</span>
      <a href="cuenta.html" style="color:var(--teal); font-size:0.78rem;">¿No eres tú? Cambia de cuenta</a>
    </div>`;
  if (!direccion.value && session.direccion_envio) direccion.value = session.direccion_envio;
  botonPagar.textContent = 'Confirmar y pagar';
}

// --- Carrito -------------------------------------------------------------------
function renderCart() {
  const cart = getCart();
  const container = document.getElementById('cartItems');

  if (!cart.length) {
    container.innerHTML = '<p style="color:var(--cream-dim); font-size:0.88rem;">Tu carrito está vacío. Vuelve al <a href="index.html" style="color:var(--teal);">catálogo</a>.</p>';
    updateTotals(0);
    return;
  }

  const groups = {};
  cart.forEach((item) => {
    const key = item.tipo_producto || 'single';
    groups[key] = groups[key] || [];
    groups[key].push(item);
  });

  let html = '';
  let subtotal = 0;
  Object.entries(groups).forEach(([tipo, items]) => {
    html += `<div class="order-group-label">${esc(categoryLabel[tipo] || tipo)}</div>`;
    items.forEach((item) => {
      const lineTotal = item.precio_actual * item.cantidad;
      subtotal += lineTotal;
      html += `
        <div class="order-line">
          <div class="order-line-thumb">
            ${item.imagen_url
              ? `<img src="${esc(item.imagen_url)}" alt="${esc(item.nombre)}" data-fallback>`
              : '<span class="placeholder-glyph" style="font-size:1.1rem;">⬡</span>'}
          </div>
          <div style="flex:1;">
            <div>${esc(item.nombre)}</div>
            <small>Cant. <input type="number" min="1" max="99" value="${esc(item.cantidad)}" data-qty="${esc(item.id_producto)}" style="width:56px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:4px;"> · <a href="#" data-remove="${esc(item.id_producto)}" style="color:var(--danger-text);">quitar</a></small>
          </div>
          <span>${formatCLP(lineTotal)}</span>
        </div>`;
    });
  });

  container.innerHTML = html;
  enlazarFallbackImagenes(container);
  updateTotals(subtotal);

  container.querySelectorAll('[data-qty]').forEach((input) => {
    input.addEventListener('change', () => {
      updateCartQty(Number(input.dataset.qty), Math.trunc(Number(input.value)));
      renderCart();
    });
  });
  container.querySelectorAll('[data-remove]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      removeFromCart(Number(link.dataset.remove));
      renderCart();
    });
  });
}

function updateTotals(subtotal) {
  const shipping = getCart().length ? SHIPPING_COST[metodoEnvio] : 0;
  document.getElementById('subtotalValue').textContent = formatCLP(subtotal);
  document.getElementById('shippingValue').textContent = shipping ? formatCLP(shipping) : 'Sin costo';
  document.getElementById('totalValue').textContent = formatCLP(subtotal + shipping);
}

document.getElementById('shipOptions').addEventListener('click', (e) => {
  const opt = e.target.closest('.ship-option');
  if (!opt) return;
  document.querySelectorAll('.ship-option').forEach((o) => o.classList.remove('is-selected'));
  opt.classList.add('is-selected');
  metodoEnvio = opt.dataset.metodo;
  renderCart();
});

// El aviso queda arriba de la página y el botón de pago abajo: en un celular el
// resultado quedaría fuera de la vista, así que se lleva el aviso a la pantalla.
function anunciar(html) {
  banner.innerHTML = html;
  banner.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function mostrarError(titulo, mensaje, extraHTML = '') {
  anunciar(`<div class="result-banner error"><h3>${esc(titulo)}</h3><p>${esc(mensaje)}</p>${extraHTML}</div>`);
}

// --- Confirmar compra ------------------------------------------------------------
botonPagar.addEventListener('click', async () => {
  const cart = getCart();
  const session = getSession();

  if (!session) {
    location.href = 'cuenta.html?volver=checkout.html';
    return;
  }
  if (!cart.length) {
    mostrarError('Tu carrito está vacío', 'Agrega productos desde el catálogo para continuar.');
    return;
  }

  const direccion = document.getElementById('direccion').value.trim();
  const telefono = document.getElementById('telefono').value.trim();

  botonPagar.disabled = true;
  botonPagar.textContent = 'Procesando pago…';
  banner.innerHTML = '';

  try {
    const resp = await apiSend('POST', '/ordenes', {
      metodo_envio: metodoEnvio,
      direccion_envio: direccion || undefined,
      telefono: telefono || undefined,
      items: cart.map((i) => ({ id_producto: i.id_producto, cantidad: i.cantidad })),
    });
    anunciar(`
      <div class="result-banner success">
        <h3>Pedido confirmado #${esc(resp.id_orden)}</h3>
        <p>Pago aprobado, stock actualizado y orden registrada. Total: ${formatCLP(resp.total)}.</p>
        <p style="margin-top:8px;"><a href="cuenta.html" style="color:var(--teal);">Ver mis pedidos →</a></p>
      </div>`);
    clearCart();
    renderCart();
  } catch (err) {
    if (err.sesionExpirada) {
      renderComprador();
      mostrarError('Tu sesión expiró', 'Inicia sesión nuevamente para terminar la compra. Tu carrito se conserva.',
        '<p style="margin-top:8px;"><a href="cuenta.html?volver=checkout.html" style="color:var(--teal);">Iniciar sesión →</a></p>');
    } else {
      mostrarError('No pudimos procesar la compra', err.error || 'Error desconocido.');
    }
  } finally {
    botonPagar.disabled = false;
    botonPagar.textContent = getSession() ? 'Confirmar y pagar' : 'Inicia sesión para pagar';
  }
});

renderComprador();
renderCart();
