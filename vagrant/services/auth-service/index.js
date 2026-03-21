const express = require('express')
const cors    = require('cors')
require('dotenv').config()

const app = express()
app.use(cors())
app.use(express.json())

app.use('/api/auth', require('./routes/auth'))

app.get('/health', (req, res) => {
  res.json({ status: 'Auth Service corriendo', port: process.env.PORT })
})

app.listen(process.env.PORT, () => {
  console.log(`Auth Service corriendo en puerto ${process.env.PORT}`)
})
