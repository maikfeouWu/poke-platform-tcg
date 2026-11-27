// api.js — helper de fetch al backend (con token JWT), carrito y sesión compartidos.

const API_BASE = '/api';

// Escapa texto antes de insertarlo con innerHTML. Los nombres, descripciones y
// URLs vienen de la base de datos (y los puede editar un administrador), así que
// NUNCA se interpolan sin escapar: evita XSS almacenado.
function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// --- Sesión (JWT) -----------------------------------------------------------
// Se guarda { token, id_usuario, nombre, email, rol, direccion_envio } en
// localStorage. El token expira a las 2 h; si el servidor responde 401 se
// cierra la sesión automáticamente.
const SESSION_KEY = 'mokatcg_session_v2';
try { localStorage.removeItem('pokevault_session_v1'); } catch { /* sesión antigua sin contraseña */ }

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

// Recibe la respuesta de /auth/login o /auth/registro: { token, usuario }
function setSession({ token, usuario }) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, ...usuario }));
  reflectSessionInTopbar();
  verificarAdminEnCabecera();
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  reflectSessionInTopbar();
}

const isAdmin = () => {
  const s = getSession();
  return Boolean(s && s.rol === 'administrador');
};

// Cabecera: el icono de sesión muestra «Hola, <nombre>» con una pokébola cuando hay sesión iniciada,
// y el icono de administración NO se muestra hasta que el servidor confirme que la cuenta es de
// administrador (ver verificarAdminEnCabecera). El nombre se escribe con textContent: nunca como HTML.
function reflectSessionInTopbar() {
  const enlace = document.getElementById('sessionLink');
  if (!enlace) return;
  const session = getSession();
  const saludo = document.getElementById('sessionHello');
  const nombre = session && session.nombre ? String(session.nombre).trim().split(/\s+/)[0] : '';
  const conSesion = Boolean(session && nombre);

  enlace.classList.toggle('is-logged', conSesion);
  // Los <svg> no tienen la propiedad .hidden (solo los elementos HTML): se usa el atributo.
  document.getElementById('sessionIcon').toggleAttribute('hidden', conSesion);
  document.getElementById('sessionBall').toggleAttribute('hidden', !conSesion);
  saludo.hidden = !conSesion;
  saludo.textContent = conSesion ? `Hola, ${nombre}` : '';
  enlace.title = conSesion ? 'Mi cuenta' : 'Iniciar sesión';
  enlace.setAttribute('aria-label', conSesion ? `Hola, ${nombre}. Ir a mi cuenta` : 'Iniciar sesión');

  // Sin sesión, o con una sesión que no es de administrador, el icono de administración se oculta ya.
  const admin = document.getElementById('adminLink');
  if (admin && !isAdmin()) admin.hidden = true;
}

// Pregunta al servidor quién es la persona con sesión y muestra el icono de administración solo si
// su rol es «administrador». No se confía en lo guardado en el navegador (se puede editar a mano).
async function verificarAdminEnCabecera() {
  const admin = document.getElementById('adminLink');
  if (!admin) return;
  const session = getSession();
  if (!session || !session.token) { admin.hidden = true; return; }
  try {
    const yo = await apiGet('/auth/me');
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token: session.token, ...yo }));
    reflectSessionInTopbar();
    admin.hidden = yo.rol !== 'administrador';
  } catch {
    admin.hidden = true; // sin conexión o sesión vencida: ante la duda, no se muestra
  }
}

// --- Llamadas a la API ------------------------------------------------------
// `body` puede ser un objeto (se envía como JSON) o un archivo (File/Blob: se envía tal cual, con su
// propio Content-Type; es lo que usa la subida de fotos). Con { conTotal: true } la respuesta es
// { datos, total } y `total` sale de la cabecera X-Total-Count (paginación del catálogo).
async function apiRequest(method, path, body, opciones = {}) {
  const session = getSession();
  const headers = {};
  const esArchivo = typeof Blob !== 'undefined' && body instanceof Blob;
  if (body !== undefined) headers['Content-Type'] = esArchivo ? body.type : 'application/json';
  if (session && session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : (esArchivo ? body : JSON.stringify(body)),
    });
  } catch {
    throw { error: 'No se pudo conectar con el servidor. ¿Está corriendo el backend?', codigo: 'RED' };
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    data.status = res.status;
    // Token vencido o cuenta eliminada: se cierra la sesión local
    const esCredencial = path.startsWith('/auth/login') || path.startsWith('/auth/registro');
    if (res.status === 401 && session && !esCredencial) {
      clearSession();
      data.sesionExpirada = true;
    }
    throw data;
  }
  if (opciones.conTotal) return { datos: data, total: Number(res.headers.get('X-Total-Count')) || 0 };
  return data;
}

const apiGet = (path) => apiRequest('GET', path);
const apiGetPagina = (path) => apiRequest('GET', path, undefined, { conTotal: true });
const apiSend = (method, path, body) => apiRequest(method, path, body);
const apiSubirFoto = (idProducto, lado, archivo) => apiRequest('PUT', `/productos/${encodeURIComponent(idProducto)}/imagenes/${lado}`, archivo);

// Valida en el navegador lo mismo que valida el servidor (así el error sale antes de subir el archivo).
const FOTO_MAX_BYTES = 1000000;
function validarFoto(archivo) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) return 'La foto debe ser JPEG, PNG o WebP.';
  if (archivo.size > FOTO_MAX_BYTES) return `La foto pesa ${(archivo.size / 1000).toFixed(0)} KB y el máximo es ${FOTO_MAX_BYTES / 1000} KB.`;
  return null;
}

// --- Carrito ---------------------------------------------------------------
const CART_KEY = 'pokevault_cart_v1';

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
}

function addToCart(producto, cantidad = 1) {
  const n = Math.min(99, Math.max(1, Math.floor(Number(cantidad)) || 1));
  const cart = getCart();
  const existing = cart.find((i) => i.id_producto === producto.id_producto);
  if (existing) {
    existing.cantidad = Math.min(99, existing.cantidad + n);
  } else {
    cart.push({
      id_producto: producto.id_producto,
      nombre: producto.nombre,
      precio_actual: producto.precio_actual,
      tipo_producto: producto.tipo_producto || producto.tipo,
      imagen_url: producto.imagen_url || null,
      cantidad: n,
    });
  }
  saveCart(cart);
}

function removeFromCart(idProducto) {
  saveCart(getCart().filter((i) => i.id_producto !== idProducto));
}

function updateCartQty(idProducto, cantidad) {
  const cart = getCart();
  const item = cart.find((i) => i.id_producto === idProducto);
  if (item) {
    item.cantidad = Math.min(99, Math.max(1, cantidad || 1));
    saveCart(cart);
  }
}

function clearCart() {
  saveCart([]);
}

function cartCount() {
  return getCart().reduce((sum, i) => sum + i.cantidad, 0);
}

function updateCartCount() {
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    el.textContent = cartCount();
  });
}

function formatCLP(value) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value);
}

function formatFecha(iso) {
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
}

// --- Errores por campo -------------------------------------------------------
// La API devuelve las validaciones fallidas como "campo: motivo" en `detalles`. Estas funciones
// marcan en rojo cada campo del formulario que tenga ese `name` y escriben el motivo debajo.
function limpiarCamposConError(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
}

// Devuelve cuántos campos marcó (0 si el error no es de validación o no coincide con ningún campo).
function marcarCamposConError(form, err) {
  limpiarCamposConError(form);
  const detalles = Array.isArray(err && err.detalles) ? err.detalles : [];
  let marcados = 0;
  detalles.forEach((detalle, i) => {
    const texto = String(detalle);
    const corte = texto.indexOf(':');
    if (corte < 1) return;
    const campo = form.elements.namedItem(texto.slice(0, corte).trim());
    if (!(campo instanceof Element) || campo.getAttribute('aria-invalid') === 'true') return;
    const aviso = document.createElement('small');
    aviso.className = 'field-error';
    aviso.id = `err-${campo.name}-${i}`;
    aviso.textContent = texto.slice(corte + 1).trim();
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', aviso.id);
    (campo.closest('.field') || campo.parentElement).appendChild(aviso);
    if (!marcados) campo.focus();
    marcados += 1;
  });
  return marcados;
}

// Si una imagen externa no carga, se reemplaza por el símbolo de la tarjeta.
// Se hace con addEventListener (no con onerror="..." en el HTML) porque la
// Content-Security-Policy del servidor bloquea los manejadores en línea.
function enlazarFallbackImagenes(raiz) {
  raiz.querySelectorAll('img[data-fallback]').forEach((img) => {
    img.addEventListener('error', () => {
      const padre = img.parentElement;
      let glifo = padre.querySelector('.placeholder-glyph');
      if (!glifo) {
        glifo = document.createElement('span');
        glifo.className = 'placeholder-glyph';
        glifo.textContent = '⬡';
        padre.appendChild(glifo);
      }
      glifo.style.display = 'block';
      img.remove();
    }, { once: true });
  });
}

// --- Apartados desplegables ------------------------------------------------------
// Marcado: <div class="acc" data-acc> <button class="acc-head">…</button> <div class="acc-panel">…</div> </div>
function alternarAcordeon(acc, abrir) {
  const abierto = abrir === undefined ? !acc.classList.contains('is-open') : abrir;
  acc.classList.toggle('is-open', abierto);
  const cabecera = acc.querySelector(':scope > .acc-head');
  if (cabecera) cabecera.setAttribute('aria-expanded', String(abierto));
}

function iniciarAcordeones(raiz = document) {
  raiz.querySelectorAll('[data-acc]').forEach((acc) => {
    const cabecera = acc.querySelector(':scope > .acc-head');
    if (!cabecera || cabecera.dataset.accListo) return;
    cabecera.dataset.accListo = '1';
    cabecera.addEventListener('click', () => alternarAcordeon(acc));
  });
}

// Páginas a las que se puede volver después de iniciar sesión (lista cerrada:
// evita usar el parámetro ?volver= como redirección abierta).
const DESTINOS_VOLVER = ['index.html', 'checkout.html', 'admin.html'];

document.addEventListener('DOMContentLoaded', () => {
  updateCartCount();
  reflectSessionInTopbar();
  verificarAdminEnCabecera();
  iniciarAcordeones();
});
