// Cargar stands
const cargarStands = async () => {
  try {
    const data = await tiendasAPI.listar()
    const contenedor = document.getElementById('lista-stands')

    if (!data.tiendas || data.tiendas.length === 0) {
      contenedor.innerHTML = '<p style="color:var(--texto-suave)">No hay stands disponibles aún.</p>'
      return
    }

    contenedor.innerHTML = data.tiendas.map(tienda => `
      <a href="/stand.html?slug=${tienda.slug}" class="stand-card">
        <div class="stand-banner" style="background: linear-gradient(135deg, ${tienda.color_primario}, ${tienda.color_secundario})"></div>
        <div class="stand-info">
          <div class="stand-nombre">${tienda.nombre}</div>
          <div class="stand-desc">${tienda.descripcion || 'Sin descripción'}</div>
        </div>
      </a>
    `).join('')
  } catch (err) {
    document.getElementById('lista-stands').innerHTML = '<p>Error cargando stands</p>'
  }
}

// Cargar productos destacados
const cargarProductos = async () => {
  try {
    const data = await productosAPI.listar()
    const contenedor = document.getElementById('lista-productos')

    if (!data.productos || data.productos.length === 0) {
      contenedor.innerHTML = '<p style="color:var(--texto-suave)">No hay productos disponibles aún.</p>'
      return
    }

    contenedor.innerHTML = data.productos.slice(0, 8).map(p => `
      <div class="producto-card" onclick="window.location='/stand.html?slug=tienda-${p.tienda_id}'">
        <div class="producto-img">🛍️</div>
        <div class="producto-info">
          <div class="producto-nombre">${p.nombre}</div>
          <div>
            <span class="producto-precio">$${parseFloat(p.precio).toFixed(2)}</span>
            ${p.precio_original ? `<span class="producto-precio-original">$${parseFloat(p.precio_original).toFixed(2)}</span>` : ''}
          </div>
          <div class="estrellas">${'★'.repeat(Math.round(p.rating_promedio || 0))}${'☆'.repeat(5 - Math.round(p.rating_promedio || 0))}</div>
        </div>
      </div>
    `).join('')
  } catch (err) {
    document.getElementById('lista-productos').innerHTML = '<p>Error cargando productos</p>'
  }
}

// Manejar navbar según sesión
const manejarNavbar = () => {
  const token = getToken()
  if (token) {
    document.getElementById('btn-login').style.display = 'none'
    document.getElementById('btn-dashboard').style.display = 'block'
    document.getElementById('btn-logout').style.display = 'block'
    mostrarUsuario()
  }
}

// Iniciar
document.addEventListener('DOMContentLoaded', () => {
  manejarNavbar()
  cargarStands()
  cargarProductos()
})