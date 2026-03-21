const express = require('express')
const cors    = require('cors')
require('dotenv').config()

const app = express()
app.use(cors())
app.use(express.json())

app.use('/api/ordenes', require('./routes/ordenes'))

app.get('/health', (req, res) => {
  res.json({ status: 'Ordenes Service corriendo', port: process.env.PORT })
})

app.listen(process.env.PORT, () => {
  console.log(`Ordenes Service corriendo en puerto ${process.env.PORT}`)
})