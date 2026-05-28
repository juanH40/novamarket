const router = require('express').Router()
const pool   = require('../db')
const jwt    = require('jsonwebtoken')
require('dotenv').config()

const verificarToken = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Token requerido' })
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET)
    next()
  } catch {
    res.status(401).json({ error: 'Token inválido' })
  }
}

// GET /api/productos/analytics/ranking — top/bottom productos + por categoría (PySpark)
router.get('/analytics/ranking', verificarToken, async (req, res) => {
  try {
    const [top, bottom, porCategoria] = await Promise.all([
      pool.query(`
        SELECT producto_id as id, nombre, categoria, precio, rating_promedio,
               score_demanda, ventas_estimadas, tendencia, ranking
        FROM analytics_productos ORDER BY ranking ASC LIMIT 10
      `),
      pool.query(`
        SELECT producto_id as id, nombre, categoria, precio, rating_promedio,
               score_demanda, ventas_estimadas, tendencia, ranking
        FROM analytics_productos ORDER BY ranking DESC LIMIT 10
      `),
      pool.query(`
        SELECT categoria,
               COUNT(*)                              AS total_productos,
               ROUND(AVG(score_demanda)::numeric, 3) AS score_promedio,
               SUM(ventas_estimadas)                 AS ventas_totales,
               ROUND(AVG(rating_promedio)::numeric,2) AS rating_promedio
        FROM analytics_productos
        GROUP BY categoria
        ORDER BY ventas_totales DESC
      `),
    ])
    res.json({
      top_productos:    top.rows,
      bottom_productos: bottom.rows,
      por_categoria:    porCategoria.rows,
    })
  } catch (err) {
    if (err.message.includes('analytics_productos')) {
      return res.json({ top_productos: [], bottom_productos: [], por_categoria: [],
                        mensaje: 'Analytics aún no generado. Ejecuta el ETL primero.' })
    }
    res.status(500).json({ error: err.message })
  }
})

// GET /api/productos/categorias/lista — listar categorias
router.get('/categorias/lista', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM categorias ORDER BY nombre')
    res.json({ categorias: result.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/productos/dashboard/metricas — métricas para el dashboard
router.get('/dashboard/metricas', verificarToken, async (req, res) => {
  try {
    const porCategoria = await pool.query(`
      SELECT c.nombre as categoria, COUNT(p.id) as total
      FROM productos p
      LEFT JOIN categorias c ON p.categoria_id = c.id
      WHERE p.tienda_id = (
        SELECT id FROM tiendas WHERE usuario_id = $1 LIMIT 1
      )
      GROUP BY c.nombre
      ORDER BY total DESC
    `, [req.usuario.id])

    // Total de ingresos por mes (basado en órdenes)
    const ingresosPorMes = await pool.query(`
      SELECT 
        TO_CHAR(created_at, 'Mon') as mes,
        COUNT(*) as total_ordenes,
        SUM(precio * stock) as valor_inventario
      FROM productos
      WHERE tienda_id = (
        SELECT id FROM tiendas WHERE usuario_id = $1 LIMIT 1
      )
      GROUP BY TO_CHAR(created_at, 'Mon'), 
               DATE_TRUNC('month', created_at)
      ORDER BY DATE_TRUNC('month', created_at)
    `, [req.usuario.id])

    // Total general
    const totales = await pool.query(`
      SELECT 
        COUNT(*) as total_productos,
        SUM(precio) as suma_precios,
        AVG(rating_promedio) as rating_promedio,
        SUM(stock * precio) as valor_inventario
      FROM productos
      WHERE tienda_id = (
        SELECT id FROM tiendas WHERE usuario_id = $1 LIMIT 1
      )
    `, [req.usuario.id])

    res.json({
      porCategoria: porCategoria.rows,
      ingresosPorMes: ingresosPorMes.rows,
      totales: totales.rows[0]
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/productos — listar todos los productos
router.get('/', async (req, res) => {
  try {
    const { categoria, tienda } = req.query
    let query = `SELECT
                   p.*,
                   c.nombre as categoria_nombre,
                   t.nombre as tienda_nombre,
                   t.slug as tienda_slug
                 FROM productos p
                 LEFT JOIN categorias c ON p.categoria_id = c.id
                 LEFT JOIN tiendas t ON p.tienda_id = t.id
                 WHERE 1=1`
    const params = []
    if (categoria) {
      params.push(categoria)
      query += ` AND p.categoria_id = $${params.length}`
    }
    if (tienda) {
      params.push(tienda)
      query += ` AND p.tienda_id = $${params.length}`
    }
    query += ' ORDER BY p.created_at DESC'
    const result = await pool.query(query, params)
    res.json({ productos: result.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/productos/:id — ver un producto
router.get('/:id', async (req, res) => {
  try {
    const producto = await pool.query(
      `SELECT
         p.*,
         c.nombre as categoria_nombre,
         t.nombre as tienda_nombre,
         t.slug as tienda_slug
       FROM productos p
       LEFT JOIN categorias c ON p.categoria_id = c.id
       LEFT JOIN tiendas t ON p.tienda_id = t.id
       WHERE p.id = $1`,
      [req.params.id]
    )
    if (producto.rows.length === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' })
    }
    const reviews = await pool.query(
      'SELECT * FROM reviews WHERE producto_id = $1 ORDER BY created_at DESC',
      [req.params.id]
    )
    res.json({ producto: producto.rows[0], reviews: reviews.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/productos — crear producto
router.post('/', verificarToken, async (req, res) => {
  const { tienda_id, nombre, descripcion, precio, precio_original, stock, imagen_url, categoria_id } = req.body
  try {
    const result = await pool.query(
      `INSERT INTO productos (tienda_id, nombre, descripcion, precio, precio_original, stock, imagen_url, categoria_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [tienda_id, nombre, descripcion, precio, precio_original, stock, imagen_url, categoria_id]
    )
    res.status(201).json({ producto: result.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/productos/:id/reviews — agregar review
router.post('/:id/reviews', verificarToken, async (req, res) => {
  const { calificacion, comentario } = req.body
  try {
    const review = await pool.query(
      `INSERT INTO reviews (producto_id, usuario_id, calificacion, comentario)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.params.id, req.usuario.id, calificacion, comentario]
    )
    await pool.query(
      `UPDATE productos SET rating_promedio = (
        SELECT AVG(calificacion) FROM reviews WHERE producto_id = $1
       ) WHERE id = $1`,
      [req.params.id]
    )
    res.status(201).json({ review: review.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
