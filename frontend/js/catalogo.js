// catalogo.js — Caso de Uso "Consultar Catálogo y Singles"
//
// Todo texto que viene de la API se pasa por esc() antes de usar innerHTML
// (los nombres y descripciones los edita un administrador: sin escapar serían
// un vector de XSS almacenado).

let currentTipo = 'single';
let chipState = { rareza: '', idioma: '', expansion: '' };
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
    setupChips('chipsExpansion', 'expansion');
  } catch (err) {
    console.error('No se pudieron cargar las expansiones', err);
  }
}

function setupChips(containerId, key) {
  const container = document.getElementById(containerId);
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      container.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
      chip.classList.add('is-active');
      chipState[key] = chip.dataset.value;
      loadProductos();
    });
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
    <article class="tcg-card ${isRare ? 'is-rare' : ''}" data-open="${esc(p.id_producto)}">
      <div class="tcg-card-art">
        ${p.rareza ? `<span class="rarity-badge">${esc(p.rareza)}</span>` : ''}
        ${p.condicion ? `<span class="condition-badge">${esc(p.condicion)}</span>` : ''}
        ${fotoListado(p) ? `<img src="${esc(fotoListado(p))}" alt="${esc(p.nombre)}" width="300" height="420" loading="lazy" decoding="async" data-fallback>` : ''}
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
    const condicion = document.getElementById('filterCondicion').value;
    const acabado = document.getElementById('filterAcabado').value;
    if (condicion) params.set('condicion', condicion);
    if (acabado) params.set('acabado', acabado);
  }

  const min = document.getElementById('filterPrecioMin')?.value;
  const max = document.getElementById('filterPrecioMax')?.value;
  if (min) params.set('precio_min', min);
  if (max) params.set('precio_max', max);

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

// --- Modal de especificaciones -------------------------------------------
const modalOverlay = document.getElementById('productModal');
const modalContent = document.getElementById('modalContent');
let numeroFicha = 0;

async function openProductModal(id) {
  const miFicha = ++numeroFicha;
  modalContent.innerHTML = '<p>Cargando ficha del producto…</p>';
  modalOverlay.style.display = 'flex';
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

    modalContent.innerHTML = `
      <div class="modal-grid">
        <div>
          <div class="modal-art">
            ${p.imagen_url ? `<img id="modalImg" src="${esc(p.imagen_url)}" alt="${esc(p.nombre)} (anverso)" data-fallback>` : '<span class="placeholder-glyph">⬡</span>'}
          </div>
          ${p.imagen_url && p.imagen_reverso_url ? `
          <div class="art-toggle" role="group" aria-label="Lado de la carta">
            <button type="button" class="btn btn-ghost on-dark btn-sm is-active" data-lado="anverso" data-src="${esc(p.imagen_url)}">Anverso</button>
            <button type="button" class="btn btn-ghost on-dark btn-sm" data-lado="reverso" data-src="${esc(p.imagen_reverso_url)}">Reverso</button>
          </div>` : ''}
        </div>
        <div>
          <h2>${esc(p.nombre)}</h2>
          <p class="card-price" style="font-size:1.4rem; margin-bottom:14px;">${formatCLP(p.precio_actual)}</p>
          <table class="spec-table">
            ${specs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
          </table>
          ${p.descripcion ? `<p style="margin-top:16px;">${esc(p.descripcion)}</p>` : ''}
          <button class="btn btn-primary btn-block" id="modalAddToCart" ${p.cantidad_disponible <= 0 ? 'disabled' : ''}>
            ${p.cantidad_disponible <= 0 ? 'Sin stock disponible' : 'Añadir al carrito'}
          </button>
        </div>
      </div>
    `;
    enlazarFallbackImagenes(modalContent);
    modalContent.querySelectorAll('.art-toggle [data-lado]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const img = document.getElementById('modalImg');
        if (!img) return;
        img.src = btn.dataset.src;
        img.alt = `${p.nombre} (${btn.dataset.lado})`;
        modalContent.querySelectorAll('.art-toggle [data-lado]').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
    document.getElementById('modalAddToCart')?.addEventListener('click', () => {
      addToCart({ ...p, tipo_producto: p.tipo_producto });
      closeModal();
    });
  } catch (err) {
    if (miFicha !== numeroFicha) return;
    modalContent.innerHTML = `<p>No se pudo cargar la ficha del producto. ${esc(err.error || '')}</p>`;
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

document.getElementById('applyFilters').addEventListener('click', loadProductos);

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
document.getElementById('applyFilters').addEventListener('click', () => {
  if (pantallaAngosta.matches) {
    plegarFiltros(true);
    document.querySelector('.results-meta').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});
document.getElementById('filterCondicion').addEventListener('change', loadProductos);
document.getElementById('filterAcabado').addEventListener('change', loadProductos);

setupChips('chipsRareza', 'rareza');
setupChips('chipsIdioma', 'idioma');

loadExpansiones();
setCategory('single');
