const POR_PAGINA_PRODUCTOS = 50
const POR_PAGINA_STANDS    = 20

let todosLosProductos = []
let todasLasTiendas   = []
let paginaProductos   = 1
let paginaStands      = 1

// ── Paginación ────────────────────────────────────────────────────────────────

const htmlPaginacion = (actual, total, tipo) => `
  <div class="paginacion">
    <button onclick="cambiarPagina('${tipo}',${actual - 1})" ${actual === 1 ? 'disabled' : ''}>← Anterior</button>
    <span>Página <strong>${actual}</strong> de <strong>${total}</strong></span>
    <button onclick="cambiarPagina('${tipo}',${actual + 1})" ${actual === total ? 'disabled' : ''}>Siguiente →</button>
  </div>
`

const cambiarPagina = (tipo, nueva) => {
  if (tipo === 'productos') {
    paginaProductos = nueva
    renderProductos()
    document.getElementById('lista-productos').scrollIntoView({ behavior: 'smooth', block: 'start' })
  } else {
    paginaStands = nueva
    renderStands()
    document.getElementById('lista-stands').scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

// ── Stands ────────────────────────────────────────────────────────────────────

const renderStands = () => {
  const inicio  = (paginaStands - 1) * POR_PAGINA_STANDS
  const pagina  = todasLasTiendas.slice(inicio, inicio + POR_PAGINA_STANDS)
  const total   = Math.ceil(todasLasTiendas.length / POR_PAGINA_STANDS)

  document.getElementById('lista-stands').innerHTML = pagina.map(tienda => `
    <a href="/stand.html?slug=${tienda.slug}" class="stand-card">
      <div class="stand-banner" style="background:linear-gradient(135deg,${tienda.color_primario},${tienda.color_secundario})"></div>
      <div class="stand-info">
        <div class="stand-nombre">${tienda.nombre}</div>
        <div class="stand-desc">${tienda.descripcion || 'Sin descripción'}</div>
      </div>
    </a>
  `).join('')

  document.getElementById('paginacion-stands').innerHTML =
    total > 1 ? htmlPaginacion(paginaStands, total, 'stands') : ''
}

const cargarStands = async () => {
  try {
    const data = await tiendasAPI.listar()
    if (!data.tiendas || data.tiendas.length === 0) {
      document.getElementById('lista-stands').innerHTML =
        '<p style="color:var(--texto-suave)">No hay stands disponibles aún.</p>'
      return
    }
    todasLasTiendas = data.tiendas
    renderStands()
  } catch (err) {
    document.getElementById('lista-stands').innerHTML = '<p>Error cargando stands</p>'
  }
}

// ── Productos ─────────────────────────────────────────────────────────────────

const renderProductos = () => {
  const inicio = (paginaProductos - 1) * POR_PAGINA_PRODUCTOS
  const pagina = todosLosProductos.slice(inicio, inicio + POR_PAGINA_PRODUCTOS)
  const total  = Math.ceil(todosLosProductos.length / POR_PAGINA_PRODUCTOS)

  document.getElementById('lista-productos').innerHTML = pagina.map(p => `
    <div class="producto-card" onclick="window.location='/stand.html?slug=${p.tienda_slug}'">
      <div class="producto-img">
        ${p.imagen_url
          ? `<img src="${p.imagen_url}" alt="${p.nombre}"
                  style="width:100%;height:100%;object-fit:cover;"
                  onerror="this.style.display='none';this.parentElement.innerHTML='🛍️'">`
          : '🛍️'}
      </div>
      <div class="producto-info">
        <div class="producto-nombre">${p.nombre}</div>
        <div>
          <span class="producto-precio">$${parseFloat(p.precio).toFixed(2)}</span>
          ${p.precio_original && parseFloat(p.precio_original) > parseFloat(p.precio)
            ? `<span class="producto-precio-original">$${parseFloat(p.precio_original).toFixed(2)}</span>`
            : ''}
        </div>
        <div class="estrellas">${'★'.repeat(Math.round(p.rating_promedio || 0))}${'☆'.repeat(5 - Math.round(p.rating_promedio || 0))}</div>
      </div>
    </div>
  `).join('')

  document.getElementById('paginacion-productos').innerHTML =
    total > 1 ? htmlPaginacion(paginaProductos, total, 'productos') : ''
}

const cargarProductos = async () => {
  try {
    const data = await productosAPI.listar()
    if (!data.productos || data.productos.length === 0) {
      document.getElementById('lista-productos').innerHTML =
        '<p style="color:var(--texto-suave)">No hay productos disponibles aún.</p>'
      return
    }
    todosLosProductos = data.productos
    renderProductos()
  } catch (err) {
    document.getElementById('lista-productos').innerHTML = '<p>Error cargando productos</p>'
  }
}

// ── Navbar ────────────────────────────────────────────────────────────────────

const manejarNavbar = () => {
  const token = getToken()
  if (token) {
    document.getElementById('btn-login').style.display = 'none'
    document.getElementById('btn-dashboard').style.display = 'block'
    document.getElementById('btn-logout').style.display = 'block'
    mostrarUsuario()
  }
}

document.addEventListener('DOMContentLoaded', () => {
  manejarNavbar()
  cargarStands()
  cargarProductos()
})
