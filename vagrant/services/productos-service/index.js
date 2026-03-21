const express = require('express')
const cors    = require('cors')
require('dotenv').config()

const app = express()
app.use(cors())
app.use(express.json())

app.use('/api/productos', require('./routes/productos'))

app.get('/health', (req, res) => {
  res.json({ status: 'Productos Service corriendo', port: process.env.PORT })
})

app.listen(process.env.PORT, () => {
  console.log(`Productos Service corriendo en puerto ${process.env.PORT}`)
})