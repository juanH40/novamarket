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

// POST /api/ordenes — crear orden
router.post('/', verificarToken, async (req, res) => {
  const { items, direccion_envio } = req.body
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const total = items.reduce((sum, item) => sum + item.precio_unitario * item.cantidad, 0)
    const orden = await client.query(
      `INSERT INTO ordenes (usuario_id, total, direccion_envio)
       VALUES ($1,$2,$3) RETURNING *`,
      [req.usuario.id, total, direccion_envio]
    )
    for (const item of items) {
      await client.query(
        `INSERT INTO orden_items (orden_id, producto_id, cantidad, precio_unitario)
         VALUES ($1,$2,$3,$4)`,
        [orden.rows[0].id, item.producto_id, item.cantidad, item.precio_unitario]
      )
    }
    await client.query('COMMIT')
    res.status(201).json({ orden: orden.rows[0] })
  } catch (err) {
    await client.query('ROLLBACK')
    res.status(500).json({ error: err.message })
  } finally {
    client.release()
  }
})

// GET /api/ordenes — historial de ordenes del usuario
router.get('/', verificarToken, async (req, res) => {
  try {
    const ordenes = await pool.query(
      `SELECT o.*, json_agg(oi.*) as items
       FROM ordenes o
       LEFT JOIN orden_items oi ON o.id = oi.orden_id
       WHERE o.usuario_id = $1
       GROUP BY o.id
       ORDER BY o.created_at DESC`,
      [req.usuario.id]
    )
    res.json({ ordenes: ordenes.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/ordenes/:id — ver una orden específica
router.get('/:id', verificarToken, async (req, res) => {
  try {
    const orden = await pool.query(
      `SELECT o.*, json_agg(oi.*) as items
       FROM ordenes o
       LEFT JOIN orden_items oi ON o.id = oi.orden_id
       WHERE o.id = $1 AND o.usuario_id = $2
       GROUP BY o.id`,
      [req.params.id, req.usuario.id]
    )
    if (orden.rows.length === 0) {
      return res.status(404).json({ error: 'Orden no encontrada' })
    }
    res.json({ orden: orden.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router