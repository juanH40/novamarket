// Verificar si el usuario está logueado
const verificarAuth = () => {
  const token = getToken()
  if (!token) {
    window.location.href = '/login.html'
    return false
  }
  return true
}

// Verificar rol
const verificarRol = (rolRequerido) => {
  const usuario = getUsuario()
  if (usuario.rol !== rolRequerido) {
    window.location.href = '/index.html'
    return false
  }
  return true
}

// Logout
const logout = () => {
  removeToken()
  localStorage.removeItem('usuario')
  window.location.href = '/login.html'
}

// Mostrar nombre del usuario en la navbar
const mostrarUsuario = () => {
  const usuario = getUsuario()
  const el = document.getElementById('nombre-usuario')
  if (el) el.textContent = usuario.nombre || 'Usuario'
}