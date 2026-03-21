let miTienda = null
let usuario = null

const init = async () => {
  if (!verificarAuth()) return
  if (!verificarRol('vendedor')) return

  usuario = getUsuario()
  mostrarUsuario()
  document.getElementById('nombre-dash').textContent = usuario.nombre

  await cargarTienda()
  await cargarProductos()
}

const cargarTienda = async () => {
  try {
    const data = await tiendasAPI.listar()
    if (data.tiendas) {
      miTienda = data.tiendas.find(t => t.usuario_id === usuario.id)
      if (miTienda) {
        document.getElementById('tienda-nombre').value = miTienda.nombre
        document.getElementById('tienda-desc').value = miTienda.descripcion || ''
        document.getElementById('tienda-color1').value = miTienda.color_primario
        document.getElementById('tienda-color2').value = miTienda.color_secundario
      }
    }
  } catch (err) {
    console.error('Error cargando tienda:', err)
  }
}

const cargarProductos = async () => {
  if (!miTienda) return
  try {
    const data = await productosAPI.listar({ tienda: miTienda.id })
    const contenedor = document.getElementById('lista-productos-dash')
    document.getElementById('total-productos').textContent = data.productos.length

    let ratingTotal = 0
    data.productos.forEach(p => ratingTotal += parseFloat(p.rating_promedio || 0))
    const ratingProm = data.productos.length > 0 ? (ratingTotal / data.productos.length).toFixed(1) : 0
    document.getElementById('rating-promedio').textContent = ratingProm

    if (data.productos.length === 0) {
      contenedor.innerHTML = '<p style="padding:1rem;color:var(--texto-suave)">No tienes productos aún. ¡Agrega el primero!</p>'
      return
    }

    contenedor.innerHTML = data.productos.map(p => `
      <div class="producto-row">
        <div class="producto-row-info">
          <div class="producto-row-nombre">${p.nombre}</div>
          <div class="producto-row-cat">${p.categoria_nombre || 'Sin categoría'} · Stock: ${p.stock}</div>
        </div>
        <div style="font-weight:700;color:var(--primario)">$${parseFloat(p.precio).toFixed(2)}</div>
        <div class="estrellas" style="font-size:0.9rem">${'★'.repeat(Math.round(p.rating_promedio || 0))}</div>
        <span class="badge badge-exito">Activo</span>
      </div>
    `).join('')
  } catch (err) {
    console.error('Error cargando productos:', err)
  }
}

const mostrarSeccion = (seccion) => {
  document.getElementById('seccion-dashboard').style.display = seccion === 'dashboard' ? 'block' : 'none'
  document.getElementById('seccion-tienda').style.display = seccion === 'tienda' ? 'block' : 'none'
}

const guardarTienda = async () => {
  const datos = {
    nombre:           document.getElementById('tienda-nombre').value,
    descripcion:      document.getElementById('tienda-desc').value,
    color_primario:   document.getElementById('tienda-color1').value,
    color_secundario: document.getElementById('tienda-color2').value
  }
  const errorEl = document.getElementById('error-tienda')
  const exitoEl = document.getElementById('exito-tienda')
  errorEl.style.display = 'none'
  exitoEl.style.display = 'none'
  try {
    let data
    if (miTienda) {
      data = await tiendasAPI.actualizar(miTienda.id, datos)
    } else {
      data = await tiendasAPI.crear(datos)
    }
    if (data.error) {
      errorEl.textContent = data.error
      errorEl.style.display = 'block'
      return
    }
    miTienda = data.tienda
    exitoEl.textContent = '¡Tienda actualizada correctamente!'
    exitoEl.style.display = 'block'
  } catch (err) {
    errorEl.textContent = 'Error de conexión'
    errorEl.style.display = 'block'
  }
}

const abrirModalProducto = () => {
  document.getElementById('modal-producto').classList.add('activo')
}

const cerrarModalProducto = () => {
  document.getElementById('modal-producto').classList.remove('activo')
}

const crearProducto = async () => {
  if (!miTienda) {
    alert('Primero crea tu tienda')
    return
  }
  const datos = {
    tienda_id:       miTienda.id,
    nombre:          document.getElementById('prod-nombre').value,
    descripcion:     document.getElementById('prod-desc').value,
    precio:          document.getElementById('prod-precio').value,
    precio_original: document.getElementById('prod-precio-original').value || null,
    stock:           document.getElementById('prod-stock').value,
    imagen_url:      document.getElementById('prod-imagen').value || null,
    categoria_id:    1
  }
  const errorEl = document.getElementById('error-producto')
  errorEl.style.display = 'none'
  try {
    const data = await productosAPI.crear(datos)
    if (data.error) {
      errorEl.textContent = data.error
      errorEl.style.display = 'block'
      return
    }
    cerrarModalProducto()
    await cargarProductos()
  } catch (err) {
    errorEl.textContent = 'Error de conexión'
    errorEl.style.display = 'block'
  }
}

document.addEventListener('DOMContentLoaded', init)