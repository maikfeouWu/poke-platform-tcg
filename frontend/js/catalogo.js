// catalogo.js — Caso de Uso "Consultar Catálogo y Singles"
//
// Todo texto que viene de la API se pasa por esc() antes de usar innerHTML
// (los nombres y descripciones los edita un administrador: sin escapar serían
// un vector de XSS almacenado).

let currentTipo = 'single';
let chipState = { rareza: '', idioma: '', expansion: '', condicion: '', acabado: '' };
let numeroBusqueda = 0; // descarta respuestas atrasadas si el usuario filtra rápido

// El catálogo se carga de a 24 productos ("Cargar más"): con fotos de cientos de KB, bajar todo de
// una vez no escala (ver el informe del Control 3, sección "Estimación de carga").
const POR_PAGINA = 24;
let paginaActual = 1;
let productosVisibles = [];

const grid = document.getElementById('cardGrid');
const resultsCount = document.getElementById('resultsCount');
const loadMore = document.getElementById('loadMore');
const filterRail = document.getElementById('filterRail');
const groupExpansion = document.getElementById('groupExpansion');
const groupRareza = document.getElementById('groupRareza');
const groupIdioma = document.getElementById('groupIdioma');
const groupCondicion = document.getElementById('groupCondicion');
const groupAcabado = document.getElementById('groupAcabado');

// Barra de precio (0 a 500 mil pesos). El extremo derecho es «sin límite»: los productos más caros también se muestran.
const PRECIO_TOPE = 500000;
const selectorPrecio = document.getElementById('filterPrecio');
const burbujaPrecio = document.getElementById('priceBubble');
const resumenPrecio = document.getElementById('precioResumen');

async function loadExpansiones() {
  const container = document.getElementById('chipsExpansion');
  try {
    const expansiones = await apiGet('/productos/expansiones/todas');
    expansiones.forEach((e) => {
      const chip = document.createElement('button');
      chip.className = 'chip';
      chip.dataset.value = e.id_expansion;
      chip.textContent = e.nombre_set; // textContent: no interpreta HTML
      container.appendChild(chip);
    });
  } catch (err) {
    console.error('No se pudieron cargar las expansiones', err);
  }
}

// Cada filtro es un apartado desplegable: al elegir una opción se anota en `chipState`, el título muestra
// lo elegido y el apartado se cierra solo. Un único escuchador por apartado (delegación de eventos), así
// también funcionan las opciones que se agregan después, como las expansiones que vienen de la API.
function setupChips(containerId, key) {
  const container = document.getElementById(containerId);
  const acc = container.closest('[data-acc]');
  container.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip || !container.contains(chip)) return;
    container.querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    chipState[key] = chip.dataset.value;
    acc.querySelector('[data-acc-value]').textContent = chip.textContent;
    alternarAcordeon(acc, false);
    loadProductos();
  });
}

// En el listado se usa la miniatura (decenas de KB); la foto completa se baja solo al abrir la ficha.
const fotoListado = (p) => p.imagen_miniatura_url || p.imagen_url;

function cardTemplate(p) {
  const RAREZAS_PREMIUM = ['EX', 'Full Art', 'Alt Art', 'Hyper Rare', 'Promo Card'];
  const isRare = RAREZAS_PREMIUM.includes(p.rareza);
  const sinStock = p.cantidad_disponible <= 0;
  const metaBits = [];
  if (p.nombre_set) metaBits.push(p.nombre_set);
  if (p.tipo_caja) metaBits.push(p.tipo_caja);
  if (p.tipo_accesorio) metaBits.push(`${p.tipo_accesorio}${p.marca ? ' · ' + p.marca : ''}`);

  return `
    <article class="tcg-card ${isRare ? 'is-rare' : ''} ${p.tipo_producto === 'single' || currentTipo === 'single' ? 'is-single' : ''}" data-open="${esc(p.id_producto)}">
      <div class="tcg-card-art">
        ${p.rareza ? `<span class="rarity-badge">${esc(p.rareza)}</span>` : ''}
        ${p.condicion ? `<span class="condition-badge">${esc(p.condicion)}</span>` : ''}
        ${fotoListado(p) ? `<img class="art-main" src="${esc(fotoListado(p))}" alt="${esc(p.nombre)}" width="300" height="420" loading="lazy" decoding="async" data-fallback>` : ''}
        ${p.imagen_reverso_url ? `<img class="art-alt" src="${esc(p.imagen_reverso_url)}" alt="" aria-hidden="true" width="300" height="420" loading="lazy" decoding="async">` : ''}
        <span class="placeholder-glyph" style="${fotoListado(p) ? 'display:none;' : ''}">⬡</span>
      </div>
      <div class="tcg-card-body">
        <span class="card-set">${esc(metaBits.join(' · ') || 'Moka Tcg')}</span>
        <span class="card-name">${esc(p.nombre)}</span>
        <span class="card-meta">${p.acabado ? esc(p.acabado) + ' · ' : ''}${esc(p.idioma || '')}</span>
        ${sinStock ? '<span class="stock-flag">Sin stock disponible</span>' : ''}
        <div class="card-footer-row">
          <span class="card-price">${formatCLP(p.precio_actual)}</span>
          <button class="add-btn" data-add="${esc(p.id_producto)}" ${sinStock ? 'disabled' : ''} title="Añadir al carrito">+</button>
        </div>
      </div>
    </article>
  `;
}

async function loadProductos({ siguiente = false } = {}) {
  const params = new URLSearchParams();
  params.set('tipo_producto', currentTipo);

  if (currentTipo === 'single') {
    if (chipState.expansion) params.set('id_expansion', chipState.expansion);
    if (chipState.rareza) params.set('rareza', chipState.rareza);
    if (chipState.idioma) params.set('idioma', chipState.idioma);
    if (chipState.condicion) params.set('condicion', chipState.condicion);
    if (chipState.acabado) params.set('acabado', chipState.acabado);
  }

  // Barra de precio: en el extremo derecho (500.000) no se limita el precio, así que se ven también los productos más caros.
  const precioMax = Number(selectorPrecio.value);
  if (precioMax < PRECIO_TOPE) params.set('precio_max', precioMax);

  // Nueva búsqueda: vuelve a la página 1. "Cargar más": pide la siguiente y la agrega al final.
  paginaActual = siguiente ? paginaActual + 1 : 1;
  params.set('pagina', paginaActual);
  params.set('limite', POR_PAGINA);

  const miBusqueda = ++numeroBusqueda;
  if (!siguiente) resultsCount.textContent = 'Buscando…';
  loadMore.disabled = true;
  try {
    const { datos, total } = await apiGetPagina(`/productos?${params.toString()}`);
    if (miBusqueda !== numeroBusqueda) return; // llegó una respuesta más nueva
    if (!siguiente) revelados.clear();
    productosVisibles = siguiente ? productosVisibles.concat(datos) : datos;
    renderGrid(productosVisibles, total);
  } catch (err) {
    if (miBusqueda !== numeroBusqueda) return;
    if (siguiente) {
      paginaActual -= 1; // la página no se cargó: "Cargar más" vuelve a intentarla
      loadMore.disabled = false;
      resultsCount.textContent = `No se pudo cargar más productos. ${err.error || 'Error de conexión.'}`;
      return;
    }
    grid.innerHTML = `<div class="empty-state">No fue posible cargar el catálogo. ${esc(err.error || 'Error de conexión.')}</div>`;
    resultsCount.textContent = '';
    loadMore.style.display = 'none';
  }
}

function renderGrid(productos, total) {
  if (!productos.length) {
    grid.innerHTML = '<div class="empty-state">Sin resultados para estos filtros. Prueba otra combinación.</div>';
    resultsCount.textContent = '0 resultados';
    loadMore.style.display = 'none';
    return;
  }
  resultsCount.textContent = productos.length < total
    ? `Mostrando ${productos.length} de ${total} resultados`
    : `${total} resultado${total === 1 ? '' : 's'}`;
  loadMore.style.display = productos.length < total ? 'inline-flex' : 'none';
  loadMore.disabled = false;
  grid.innerHTML = productos.map(cardTemplate).join('');
  enlazarFallbackImagenes(grid);
  prepararAparicion(productos);

  grid.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const producto = productos.find((p) => String(p.id_producto) === btn.dataset.add);
      addToCart({ ...producto, tipo_producto: currentTipo });
      btn.textContent = '✓';
      setTimeout(() => (btn.textContent = '+'), 700);
    });
  });

  grid.querySelectorAll('[data-open]').forEach((card) => {
    card.addEventListener('click', () => openProductModal(card.dataset.open));
  });
}

loadMore.addEventListener('click', () => loadProductos({ siguiente: true }));

// --- Animación al bajar: cada tarjeta aparece suave cuando entra en pantalla --------------
// Las tarjetas que ya se habían mostrado (por ejemplo al pulsar «Cargar más», que vuelve a dibujar la
// lista) no se animan de nuevo. Con «reducir movimiento» activado en el sistema no se anima nada.
const revelados = new Set();
let observadorAparicion = null;

function prepararAparicion(productos) {
  if (observadorAparicion) observadorAparicion.disconnect();
  if (reducirMovimiento.matches || !('IntersectionObserver' in window)) return;
  observadorAparicion = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      observadorAparicion.unobserve(e.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });

  let nuevas = 0;
  grid.querySelectorAll('.tcg-card').forEach((card, i) => {
    const id = card.dataset.open;
    if (revelados.has(id)) return;
    revelados.add(id);
    card.classList.add('reveal');
    card.style.setProperty('--d', `${Math.min(nuevas % 4, 3) * 70}ms`); // escalonado por fila de 4
    nuevas += 1;
    observadorAparicion.observe(card);
  });
}

// --- Zoom al pasar el mouse: la foto se acerca hacia donde está el cursor; en las cartas sueltas la
// tarjeta además se ladea un poco (efecto «ver la carta desde otro ángulo»). Solo con mouse.
let cuadroZoom = 0;
grid.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const card = e.target.closest('.tcg-card');
  if (!card) return;
  const r = card.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  cancelAnimationFrame(cuadroZoom);
  cuadroZoom = requestAnimationFrame(() => {
    card.style.setProperty('--zx', `${(x * 100).toFixed(0)}%`);
    card.style.setProperty('--zy', `${Math.min(100, y * 140).toFixed(0)}%`);
    if (card.classList.contains('is-single') && !reducirMovimiento.matches) {
      card.style.setProperty('--ty', `${((x - 0.5) * 10).toFixed(1)}deg`);
      card.style.setProperty('--tx', `${((0.5 - y) * 8).toFixed(1)}deg`);
    }
  });
});
grid.addEventListener('pointerout', (e) => {
  const card = e.target.closest('.tcg-card');
  if (!card || card.contains(e.relatedTarget)) return;
  card.style.removeProperty('--tx');
  card.style.removeProperty('--ty');
});

function setCategory(tipo) {
  currentTipo = tipo;
  document.querySelectorAll('#categoryTabs .tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tipo === tipo));

  const isSingle = tipo === 'single';
  [groupExpansion, groupRareza, groupIdioma, groupCondicion, groupAcabado].forEach((g) => {
    g.style.display = isSingle ? 'block' : 'none';
  });
  filterRail.querySelector('h3').textContent = isSingle ? 'Filtrar singles' : `Filtrar ${tipo === 'sellado' ? 'sellados' : 'accesorios'}`;

  loadProductos();
}

// --- Modal de especificaciones (con la carta en 3D) -------------------------------
const modalOverlay = document.getElementById('productModal');
const modalContent = document.getElementById('modalContent');
const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
let numeroFicha = 0;
const REVERSO_POR_DEFECTO = 'img/reverso-pokemon.webp';

// La descripción es texto libre: las líneas que empiezan con "-", "*" o "•" salen como viñetas
// y el resto como párrafos. Todo se escapa con esc() antes de usar innerHTML.
function descripcionHTML(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lineas.length) return '<p>Sin descripción adicional.</p>';
  let html = '';
  let abierta = false;
  lineas.forEach((l) => {
    const m = l.match(/^[-*•]\s+(.*)$/);
    if (m) {
      if (!abierta) { html += '<ul>'; abierta = true; }
      html += `<li>${esc(m[1])}</li>`;
    } else {
      if (abierta) { html += '</ul>'; abierta = false; }
      html += `<p>${esc(l)}</p>`;
    }
  });
  if (abierta) html += '</ul>';
  return html;
}

// La carta aparece girando desde el costado, se inclina siguiendo el cursor (o el dedo) con un brillo
// que la acompaña, y si tiene foto del reverso se puede girar para verla por detrás.
function escenaCartaHTML(nombre, foto, es3D) {
  if (!es3D) {
    // Sellados y accesorios: la foto tal cual, sin movimiento ni reverso.
    return `
    <div class="card-flat" id="cardScene">
      ${foto ? `<img id="modalImg" src="${esc(foto)}" alt="${esc(nombre)}" data-fallback>` : '<span class="placeholder-glyph">⬡</span>'}
    </div>`;
  }
  return `
    <div class="card3d-scene" id="cardScene" tabindex="0" role="img" aria-label="Carta en 3D: arrastra para girarla, o usa las flechas del teclado">
      <div class="card3d-tilt is-resting" id="cardTilt">
        <div class="card3d-flip" id="cardFlip">
          <div class="card3d-face front">
            ${foto ? `<img id="modalImg" src="${esc(foto)}" alt="${esc(nombre)} (anverso)" data-fallback>` : '<span class="placeholder-glyph">⬡</span>'}
          </div>
        </div>
        <span class="card3d-glare"></span>
      </div>
    </div>`;
}

// Interacción con la carta:
//  - Con el mouse sobre la carta se inclina un poco siguiendo el cursor (con un brillo).
//  - Si se arrastra (mouse o dedo) la carta gira libremente para ver el frente y el reverso; al soltar,
//    se acomoda sola en la cara más cercana. Un clic sin arrastrar le da la vuelta.
//  - Con teclado: flechas izquierda/derecha, Enter o espacio la giran.
function activarInclinacion(escena) {
  const tilt = escena.querySelector('.card3d-tilt');
  const flip = escena.querySelector('.card3d-flip');
  let cuadro = 0;
  let giro = 0;          // ángulo actual del giro (grados; 0 = frente, 180 = reverso, 360 = frente...)
  let arrastrando = false;
  let movido = false;
  let inicio = { x: 0, y: 0, giro: 0 };
  let ultimo = { x: 0, t: 0, v: 0 };

  const poner = (valor) => { giro = valor; flip.style.setProperty('--flip', `${valor}deg`); };
  const acomodar = (extra = 0) => {
    // cara más cercana (con un empujón según la velocidad del arrastre)
    poner(Math.round((giro + extra) / 180) * 180);
    tilt.style.setProperty('--rx', '0deg');
  };
  const darVuelta = (sentido = 1) => {
    flip.classList.remove('is-dragging');
    poner(Math.round(giro / 180) * 180 + 180 * sentido);
  };

  escena.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    arrastrando = true;
    movido = false;
    inicio = { x: e.clientX, y: e.clientY, giro };
    ultimo = { x: e.clientX, t: performance.now(), v: 0 };
    escena.setPointerCapture(e.pointerId);
    escena.classList.add('is-grabbing');
  });

  escena.addEventListener('pointermove', (e) => {
    const r = escena.getBoundingClientRect();
    if (arrastrando) {
      const dx = e.clientX - inicio.x;
      const dy = e.clientY - inicio.y;
      if (!movido && Math.hypot(dx, dy) > 6) { movido = true; flip.classList.add('is-dragging'); tilt.classList.remove('is-resting'); }
      if (!movido) return;
      const ahora = performance.now();
      if (ahora > ultimo.t) ultimo.v = (e.clientX - ultimo.x) / (ahora - ultimo.t); // px por ms
      ultimo.x = e.clientX; ultimo.t = ahora;
      poner(inicio.giro + dx * 0.8);
      tilt.style.setProperty('--ry', '0deg');
      tilt.style.setProperty('--rx', `${Math.max(-28, Math.min(28, -dy * 0.3)).toFixed(1)}deg`);
      return;
    }
    if (reducirMovimiento.matches || e.pointerType !== 'mouse') return;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    cancelAnimationFrame(cuadro);
    cuadro = requestAnimationFrame(() => {
      tilt.classList.remove('is-resting');
      tilt.style.setProperty('--ry', `${((x - 0.5) * 24).toFixed(1)}deg`);
      tilt.style.setProperty('--rx', `${((0.5 - y) * 18).toFixed(1)}deg`);
      tilt.style.setProperty('--gx', `${(x * 100).toFixed(0)}%`);
      tilt.style.setProperty('--gy', `${(y * 100).toFixed(0)}%`);
    });
  });

  const soltar = () => {
    if (!arrastrando) return;
    arrastrando = false;
    escena.classList.remove('is-grabbing');
    flip.classList.remove('is-dragging');
    tilt.classList.add('is-resting');
    if (movido) acomodar(Math.max(-1, Math.min(1, ultimo.v)) * 50);
    else darVuelta();
  };
  escena.addEventListener('pointerup', soltar);
  escena.addEventListener('pointercancel', soltar);

  escena.addEventListener('pointerleave', () => {
    if (arrastrando) return;
    cancelAnimationFrame(cuadro);
    tilt.classList.add('is-resting');
    tilt.style.setProperty('--rx', '0deg');
    tilt.style.setProperty('--ry', '0deg');
  });

  escena.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); darVuelta(-1); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); darVuelta(1); }
  });
}

async function openProductModal(id) {
  const miFicha = ++numeroFicha;
  // La carta se muestra ya, con la miniatura del listado; el resto de la ficha llega después.
  const previo = productosVisibles.find((p) => String(p.id_producto) === String(id));
  // El giro en 3D y el reverso son solo para las cartas sueltas (singles); sellados y accesorios van como foto fija.
  const es3D = currentTipo === 'single';
  modalContent.innerHTML = `
    <div class="modal-grid">
      <div class="modal-left">
        ${escenaCartaHTML(previo ? previo.nombre : '', previo ? fotoListado(previo) : null, es3D)}
        <div id="cardControls"></div>
      </div>
      <div id="modalInfo"><p>Cargando ficha del producto…</p></div>
    </div>`;
  modalOverlay.style.display = 'flex';
  enlazarFallbackImagenes(modalContent);
  if (es3D) activarInclinacion(document.getElementById('cardScene'));

  try {
    const p = await apiGet(`/productos/${encodeURIComponent(id)}`);
    if (miFicha !== numeroFicha) return;
    const specs = [];
    if (p.nombre_set) specs.push(['Expansión', p.nombre_set]);
    if (p.rareza) specs.push(['Rareza', p.rareza]);
    if (p.condicion) specs.push(['Condición', p.condicion]);
    if (p.acabado) specs.push(['Acabado', p.acabado]);
    if (p.idioma) specs.push(['Idioma', p.idioma]);
    if (p.tipo_caja) specs.push(['Tipo de caja', p.tipo_caja]);
    if (p.tipo_accesorio) specs.push(['Tipo', p.tipo_accesorio]);
    if (p.marca) specs.push(['Marca', p.marca]);
    specs.push(['Stock disponible', p.cantidad_disponible]);
    if (p.precio_sugerido) specs.push(['Precio sugerido (mercado)', formatCLP(p.precio_sugerido)]);

    const sinStock = p.cantidad_disponible <= 0;
    const maxCant = Math.max(1, Math.min(99, p.cantidad_disponible));
    // Precio tachado: solo si el precio de mercado sugerido es mayor que el de la tienda.
    const hayOferta = Number(p.precio_sugerido) > Number(p.precio_actual);

    document.getElementById('modalInfo').innerHTML = `
      <h2 class="pdp-title">${esc(p.nombre)}</h2>
      <div class="pdp-price-row">
        ${hayOferta ? `<span class="pdp-old">${formatCLP(p.precio_sugerido)}</span>` : ''}
        <span class="pdp-price">${formatCLP(p.precio_actual)}</span>
        ${hayOferta ? '<span class="pdp-badge">Oferta</span>' : ''}
      </div>
      <p class="pdp-tax">Impuesto incluido.</p>
      ${sinStock ? '<p class="pdp-stock is-low">Sin stock disponible por ahora.</p>' : `
      <span class="pdp-qty-label" id="qtyLabel">Cantidad</span>
      <div class="qty-stepper" role="group" aria-labelledby="qtyLabel">
        <button type="button" id="qtyMenos" aria-label="Disminuir cantidad" disabled>−</button>
        <output id="qtyValor" aria-live="polite">1</output>
        <button type="button" id="qtyMas" aria-label="Aumentar cantidad" ${maxCant <= 1 ? 'disabled' : ''}>+</button>
      </div>
      <p class="pdp-stock ${p.cantidad_disponible <= 3 ? 'is-low' : ''}">${p.cantidad_disponible === 1 ? 'Queda 1 disponible.' : `${p.cantidad_disponible} disponibles.`}</p>`}
      <div class="pdp-actions">
        <button class="btn btn-primary" id="modalAddToCart" ${sinStock ? 'disabled' : ''}>Agregar al carrito</button>
        <button class="btn btn-ghost on-dark" id="modalBuyNow" ${sinStock ? 'disabled' : ''}>Comprar ahora</button>
      </div>
      <div class="acc acc-pdp is-open" data-acc>
        <button type="button" class="acc-head" aria-expanded="true">
          <span class="acc-title">Detalles del producto</span><span class="acc-chev" aria-hidden="true"></span>
        </button>
        <div class="acc-panel"><div class="acc-inner"><div class="acc-pad">
          <table class="spec-table">
            ${specs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
          </table>
          ${p.descripcion ? `<div class="pdp-desc">${descripcionHTML(p.descripcion)}</div>` : ''}
        </div></div></div>
      </div>`;
    iniciarAcordeones(document.getElementById('modalInfo'));

    // Foto completa del anverso: se descarga aparte y reemplaza a la miniatura cuando ya está lista.
    const frente = es3D ? modalContent.querySelector('.card3d-face.front') : document.getElementById('cardScene');
    if (p.imagen_url) {
      const completa = new Image();
      completa.onload = () => {
        if (miFicha !== numeroFicha) return;
        let img = document.getElementById('modalImg');
        if (!img) {
          frente.querySelector('.placeholder-glyph')?.remove();
          img = document.createElement('img');
          img.id = 'modalImg';
          frente.appendChild(img);
        }
        img.src = p.imagen_url;
        img.alt = `${p.nombre} (anverso)`;
      };
      completa.src = p.imagen_url;
    }

    // Reverso: todas las cartas sueltas muestran el mismo reverso (img/reverso-pokemon.webp). Ya no se sube uno por producto.
    if (es3D) {
      const dorso = document.createElement('div');
      dorso.className = 'card3d-face back';
      dorso.innerHTML = `<img src="${REVERSO_POR_DEFECTO}" alt="${esc(p.nombre)} (reverso)" data-fallback>`;
      document.getElementById('cardFlip').appendChild(dorso);
      enlazarFallbackImagenes(dorso);

      document.getElementById('cardControls').innerHTML =
        '<p class="card3d-hint">Arrastra la carta para girarla y ver el reverso.</p>';
    }

    // Cantidad
    let cantidad = 1;
    const valor = document.getElementById('qtyValor');
    const menos = document.getElementById('qtyMenos');
    const mas = document.getElementById('qtyMas');
    const pintarCantidad = () => {
      valor.textContent = cantidad;
      menos.disabled = cantidad <= 1;
      mas.disabled = cantidad >= maxCant;
    };
    if (valor) {
      menos.addEventListener('click', () => { cantidad = Math.max(1, cantidad - 1); pintarCantidad(); });
      mas.addEventListener('click', () => { cantidad = Math.min(maxCant, cantidad + 1); pintarCantidad(); });
    }

    document.getElementById('modalAddToCart')?.addEventListener('click', () => {
      addToCart({ ...p, tipo_producto: p.tipo_producto }, cantidad);
      closeModal();
    });
    document.getElementById('modalBuyNow')?.addEventListener('click', () => {
      addToCart({ ...p, tipo_producto: p.tipo_producto }, cantidad);
      window.location.href = 'checkout.html';
    });
  } catch (err) {
    if (miFicha !== numeroFicha) return;
    const info = document.getElementById('modalInfo');
    if (info) info.innerHTML = `<p>No se pudo cargar la ficha del producto. ${esc(err.error || '')}</p>`;
  }
}

function closeModal() {
  numeroFicha++; // invalida cualquier ficha que aún esté cargando
  modalOverlay.style.display = 'none';
}

document.getElementById('modalClose').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalOverlay.style.display !== 'none') closeModal();
});

document.getElementById('categoryTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (btn) setCategory(btn.dataset.tipo);
});

// En pantallas angostas el panel de filtros empezaría ocupando todo el alto de la
// pantalla y empujaría los productos fuera de la vista: por eso aparece plegado y
// se abre con un botón. En pantallas anchas el botón no se muestra (CSS).
const filterToggle = document.getElementById('filterToggle');
const pantallaAngosta = window.matchMedia('(max-width: 880px)');
function plegarFiltros(plegar) {
  filterRail.classList.toggle('is-open', !plegar);
  filterToggle.setAttribute('aria-expanded', String(!plegar));
  filterToggle.textContent = plegar ? 'Mostrar filtros' : 'Ocultar filtros';
}
filterToggle.addEventListener('click', () => plegarFiltros(filterRail.classList.contains('is-open')));

// «Ver resultados» (solo en pantallas angostas): cierra el panel y lleva a los productos.
document.getElementById('applyFilters').addEventListener('click', () => {
  plegarFiltros(true);
  document.querySelector('.results-meta').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// --- Barra de precio: 0 a 500.000, con una pelota que se arrastra -------------------
const TAMANO_PELOTA = 26; // px, igual que en el CSS
let esperaPrecio = 0;

function textoPrecio(valor) {
  return valor >= PRECIO_TOPE ? 'Sin límite' : `Hasta ${formatCLP(valor)}`;
}

function dibujarPrecio() {
  const valor = Number(selectorPrecio.value);
  const pct = (valor / PRECIO_TOPE) * 100;
  selectorPrecio.style.setProperty('--pct', `${pct}%`);
  // El globito sigue el centro de la pelota (la pelota no sale del borde de la barra).
  burbujaPrecio.textContent = valor >= PRECIO_TOPE ? 'Sin límite' : formatCLP(valor);
  // El globito sigue a la pelota, pero sin salirse de la barra (en los extremos se corría y se cortaba).
  const ancho = burbujaPrecio.parentElement.clientWidth;
  if (ancho > 0) {
    const centro = (pct / 100) * (ancho - TAMANO_PELOTA) + TAMANO_PELOTA / 2;
    const mitad = burbujaPrecio.offsetWidth / 2;
    const izq = Math.min(Math.max(centro, mitad - 4), ancho + 4 - mitad);
    burbujaPrecio.style.left = `${izq}px`;
    burbujaPrecio.style.setProperty('--flecha', `${centro - izq}px`);
  } else {
    burbujaPrecio.style.left = `calc(${pct}% + ${(0.5 - pct / 100) * TAMANO_PELOTA}px)`;
  }
  selectorPrecio.setAttribute('aria-valuetext', textoPrecio(valor));
  resumenPrecio.textContent = textoPrecio(valor);
}

// Mientras se arrastra solo se actualiza el globito; la búsqueda se hace al soltar (o tras una pausa).
selectorPrecio.addEventListener('input', () => {
  dibujarPrecio();
  clearTimeout(esperaPrecio);
  esperaPrecio = setTimeout(loadProductos, 350);
});
selectorPrecio.addEventListener('change', () => {
  clearTimeout(esperaPrecio);
  loadProductos();
});

// --- Limpiar filtros ----------------------------------------------------------------------
document.getElementById('clearFilters').addEventListener('click', () => {
  chipState = { rareza: '', idioma: '', expansion: '', condicion: '', acabado: '' };
  document.querySelectorAll('#filterBody .chip-row').forEach((fila) => {
    const chips = fila.querySelectorAll('.chip');
    chips.forEach((c, i) => c.classList.toggle('is-active', i === 0));
    fila.closest('[data-acc]').querySelector('[data-acc-value]').textContent = chips[0].textContent;
  });
  selectorPrecio.value = String(PRECIO_TOPE);
  dibujarPrecio();
  document.querySelectorAll('#filterBody [data-acc]').forEach((a) => alternarAcordeon(a, false));
  loadProductos();
});

setupChips('chipsExpansion', 'expansion');
setupChips('chipsRareza', 'rareza');
setupChips('chipsIdioma', 'idioma');
setupChips('chipsCondicion', 'condicion');
setupChips('chipsAcabado', 'acabado');
dibujarPrecio();
window.addEventListener('resize', dibujarPrecio);
// Con los filtros ocultos (móvil) la barra mide 0 px: se vuelve a dibujar el globito al mostrarlos.
['filterToggle'].forEach((id) => { const el = document.getElementById(id); if (el) el.addEventListener('click', () => requestAnimationFrame(dibujarPrecio)); });
document.querySelector('#groupPrecio > .acc-head').addEventListener('click', () => requestAnimationFrame(dibujarPrecio));

loadExpansiones();
setCategory('single');
