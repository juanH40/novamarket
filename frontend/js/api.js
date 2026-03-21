const API = 'http://api.novamarket.local'

// Token JWT
const getToken = () => localStorage.getItem('token')
const setToken = (token) => localStorage.setItem('token', token)
const removeToken = () => localStorage.removeItem('token')
const getUsuario = () => JSON.parse(localStorage.getItem('usuario') || '{}')
const setUsuario = (usuario) => localStorage.setItem('usuario', JSON.stringify(usuario))

// Headers con token
const authHeaders = () => ({
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${getToken()}`
})

// AUTH
const authAPI = {
  login: (email, password) =>
    fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    }).then(r => r.json()),

  register: (nombre, email, password, rol) =>
    fetch(`${API}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, email, password, rol })
    }).then(r => r.json())
}

// TIENDAS
const tiendasAPI = {
  listar: () =>
    fetch(`${API}/api/tiendas/`).then(r => r.json()),

  obtener: (slug) =>
    fetch(`${API}/api/tiendas/${slug}`).then(r => r.json()),

  crear: (datos) =>
    fetch(`${API}/api/tiendas/`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(datos)
    }).then(r => r.json()),

  actualizar: (id, datos) =>
    fetch(`${API}/api/tiendas/${id}`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(datos)
    }).then(r => r.json())
}

// PRODUCTOS
const productosAPI = {
  listar: (params = {}) => {
    const query = new URLSearchParams(params).toString()
    return fetch(`${API}/api/productos/${query ? '?' + query : ''}`).then(r => r.json())
  },

  obtener: (id) =>
    fetch(`${API}/api/productos/${id}`).then(r => r.json()),

  crear: (datos) =>
    fetch(`${API}/api/productos/`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(datos)
    }).then(r => r.json()),

  agregarReview: (id, calificacion, comentario) =>
    fetch(`${API}/api/productos/${id}/reviews`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ calificacion, comentario })
    }).then(r => r.json())
}

// ORDENES
const ordenesAPI = {
  crear: (items, direccion_envio) =>
    fetch(`${API}/api/ordenes/`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ items, direccion_envio })
    }).then(r => r.json()),

  historial: () =>
    fetch(`${API}/api/ordenes/`, {
      headers: authHeaders()
    }).then(r => r.json())
}