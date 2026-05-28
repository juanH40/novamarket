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
  cargarAnalytics()
}

// ── Analytics / Gráficas PySpark ──────────────────────────────────────────────

const COLORES_TOP = [
  '#6366F1','#818CF8','#A5B4FC','#C7D2FE','#DDD6FE',
  '#7C3AED','#8B5CF6','#A78BFA','#C4B5FD','#EDE9FE'
]
const COLORES_CAT = [
  '#6366F1','#EC4899','#10B981','#F59E0B','#3B82F6',
  '#EF4444','#8B5CF6','#06B6D4'
]

const truncar = (texto, max = 28) =>
  texto && texto.length > max ? texto.slice(0, max) + '…' : (texto || '')

const mostrarErrorAnalytics = (msg) => {
  ['top','bottom','cat'].forEach(id => {
    const el = document.getElementById(`loading-${id}`)
    if (el) el.textContent = msg
  })
}

const cargarAnalytics = async () => {
  // 1. Verificar que Chart.js cargó
  if (typeof Chart === 'undefined') {
    mostrarErrorAnalytics('Error: Chart.js no cargó. Revisa la consola del navegador.')
    return
  }

  // 2. Verificar token
  const token = getToken()
  if (!token) {
    mostrarErrorAnalytics('Sin sesión activa.')
    return
  }

  try {
    // 3. Llamar al endpoint
    const resp = await fetch(`${window.location.origin}/api/productos/analytics/ranking`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })

    if (!resp.ok) {
      mostrarErrorAnalytics(`Error HTTP ${resp.status} al cargar analytics.`)
      return
    }

    const data = await resp.json()

    if (data.error) {
      mostrarErrorAnalytics(`Error del servidor: ${data.error}`)
      return
    }

    if (data.mensaje || !data.top_productos || data.top_productos.length === 0) {
      mostrarErrorAnalytics('Analytics no disponible aún. Ejecuta el ETL primero.')
      return
    }

    renderChartTop(data.top_productos)
    renderChartBottom(data.bottom_productos)
    renderChartCategorias(data.por_categoria)

  } catch (err) {
    mostrarErrorAnalytics(`Error de conexión: ${err.message}`)
  }
}

const mostrarCanvas = (loadingId, canvasId) => {
  document.getElementById(loadingId).style.display = 'none'
  const canvas = document.getElementById(canvasId)
  canvas.style.display = 'block'
  return canvas
}

const renderChartTop = (productos) => {
  const canvas = mostrarCanvas('loading-top', 'chart-top')
  new Chart(canvas, {
    type: 'bar',
    data: {
      labels: productos.map(p => truncar(p.nombre)),
      datasets: [{
        label: 'Score de demanda',
        data:  productos.map(p => parseFloat(p.score_demanda).toFixed(3)),
        backgroundColor: COLORES_TOP,
        borderRadius: 6,
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            afterLabel: (ctx) => {
              const p = productos[ctx.dataIndex]
              return [`Categoría: ${p.categoria}`, `Ventas est.: ${p.ventas_estimadas}/mes`, `Rating: ${p.rating_promedio}`]
            }
          }
        }
      },
      scales: {
        x: { min: 0, max: 1, ticks: { callback: v => (v * 100).toFixed(0) + '%' } }
      }
    }
  })
}

const renderChartBottom = (productos) => {
  const canvas = mostrarCanvas('loading-bottom', 'chart-bottom')
  const coloresRojo = productos.map((_, i) => `hsl(${0 + i * 6}, 70%, ${55 + i * 2}%)`)
  new Chart(canvas, {
    type: 'bar',
    data: {
      labels: productos.map(p => truncar(p.nombre)),
      datasets: [{
        label: 'Score de demanda',
        data:  productos.map(p => parseFloat(p.score_demanda).toFixed(3)),
        backgroundColor: coloresRojo,
        borderRadius: 6,
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            afterLabel: (ctx) => {
              const p = productos[ctx.dataIndex]
              return [`Categoría: ${p.categoria}`, `Ventas est.: ${p.ventas_estimadas}/mes`, `Rating: ${p.rating_promedio}`]
            }
          }
        }
      },
      scales: {
        x: { min: 0, max: 1, ticks: { callback: v => (v * 100).toFixed(0) + '%' } }
      }
    }
  })
}

const renderChartCategorias = (categorias) => {
  const canvas = mostrarCanvas('loading-cat', 'chart-categorias')
  new Chart(canvas, {
    type: 'bar',
    data: {
      labels: categorias.map(c => c.categoria),
      datasets: [
        {
          label: 'Ventas estimadas / mes',
          data:  categorias.map(c => c.ventas_totales),
          backgroundColor: COLORES_CAT,
          borderRadius: 6,
          yAxisID: 'y',
        },
        {
          label: 'Score promedio',
          data:  categorias.map(c => parseFloat(c.score_promedio)),
          type:  'line',
          borderColor: '#F59E0B',
          backgroundColor: 'transparent',
          pointBackgroundColor: '#F59E0B',
          tension: 0.4,
          yAxisID: 'y2',
        }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { position: 'top' } },
      scales: {
        y:  { position: 'left',  title: { display: true, text: 'Ventas estimadas' } },
        y2: { position: 'right', min: 0, max: 1, grid: { drawOnChartArea: false },
               title: { display: true, text: 'Score (0–1)' },
               ticks: { callback: v => (v * 100).toFixed(0) + '%' } }
      }
    }
  })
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