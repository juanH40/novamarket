const express = require('express')
const cors    = require('cors')
require('dotenv').config()

const app = express()
app.use(cors())
app.use(express.json())

app.use('/api/tiendas', require('./routes/tiendas'))

app.get('/health', (req, res) => {
  res.json({ status: 'Tiendas Service corriendo', port: process.env.PORT })
})

app.listen(process.env.PORT, () => {
  console.log(`Tiendas Service corriendo en puerto ${process.env.PORT}`)
})