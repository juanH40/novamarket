const router = require('express').Router()
const pool   = require('../db')
const jwt    = require('jsonwebtoken')
require('dotenv').config()

// Middleware para verificar token JWT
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

// POST /api/tiendas — crear tienda
router.post('/', verificarToken, async (req, res) => {
  const { nombre, descripcion, color_primario, color_secundario } = req.body
  const slug = nombre.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
  try {
    const result = await pool.query(
      `INSERT INTO tiendas (usuario_id, nombre, descripcion, color_primario, color_secundario, slug)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING *`,
      [req.usuario.id, nombre, descripcion, color_primario, color_secundario, slug]
    )
    res.status(201).json({ tienda: result.rows[0] })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Ya existe una tienda con ese nombre' })
    }
    res.status(500).json({ error: err.message })
  }
})

// GET /api/tiendas — listar todas las tiendas
router.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM tiendas WHERE activa = TRUE ORDER BY created_at DESC')
    res.json({ tiendas: result.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/tiendas/:slug — ver una tienda por su slug
router.get('/:slug', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM tiendas WHERE slug = $1 AND activa = TRUE',
      [req.params.slug]
    )
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tienda no encontrada' })
    }
    res.json({ tienda: result.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /api/tiendas/:id — actualizar tienda
router.put('/:id', verificarToken, async (req, res) => {
  const { nombre, descripcion, color_primario, color_secundario } = req.body
  try {
    const result = await pool.query(
      `UPDATE tiendas SET nombre=$1, descripcion=$2, color_primario=$3, color_secundario=$4
       WHERE id=$5 AND usuario_id=$6 RETURNING *`,
      [nombre, descripcion, color_primario, color_secundario, req.params.id, req.usuario.id]
    )
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tienda no encontrada o sin permisos' })
    }
    res.json({ tienda: result.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router