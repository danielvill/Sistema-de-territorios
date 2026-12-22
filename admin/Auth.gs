/**
 * Auth.gs
 * Inicio de sesión y manejo de sesiones (CacheService).
 */

/* ============================================================
   Inicio de sesión
   ============================================================ */

/**
 * Revisa el usuario y la contraseña contra la hoja CLAVE.
 * Devuelve { ok: true, usuario: "..." } o { ok: false, mensaje: "..." }.
 */
function verificarCredenciales(usuario, clave) {
  var usuarioLimpio = String(usuario || '').trim();
  var claveEscrita = String(clave || '');

  if (!usuarioLimpio || !claveEscrita) {
    return { ok: false, mensaje: 'Escribe tu usuario y tu contraseña.' };
  }

  var encontrado;
  try {
    encontrado = existeEnHojaClave(usuarioLimpio, claveEscrita);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  if (!encontrado) {
    // El mismo mensaje para usuario y contraseña: no se dice cuál falló.
    return { ok: false, mensaje: 'Usuario o contraseña incorrectos.' };
  }

  return { ok: true, usuario: usuarioLimpio, token: crearSesion(usuarioLimpio) };
}

/**
 * Crea una sesión temporal para el usuario que acaba de entrar.
 * El cliente recibe un token (texto aleatorio) y lo manda al guardar.
 * La sesión dura 6 horas.
 */
function crearSesion(usuario) {
  var token = Utilities.getUuid();
  try {
    CacheService.getScriptCache().put(
      NOMBRE_CACHE_SESION + token,
      String(usuario),
      DURACION_SESION_SEGUNDOS
    );
  } catch (error) {
    // Sin caché no se puede guardar la sesión.
  }
  return token;
}

/**
 * Revisa que el token exista y no haya vencido.
 */
function sesionValida(token) {
  var limpio = String(token == null ? '' : token).trim();
  if (!limpio) {
    return false;
  }
  try {
    return CacheService.getScriptCache().get(NOMBRE_CACHE_SESION + limpio) != null;
  } catch (error) {
    return false;
  }
}

/**
 * Busca una fila con ese usuario y esa contraseña.
 * Compara el usuario sin importar mayúsculas ni acentos.
 * La contraseña se compara tal cual, distinguiendo mayúsculas.
 */
function existeEnHojaClave(usuario, clave) {
  var hoja = obtenerHoja(NOMBRE_HOJA_CLAVE);
  var ultimaFila = hoja.getLastRow();

  if (ultimaFila < 2) {
    return false; // Solo hay encabezados, o ni eso.
  }

  var datos = hoja.getRange(1, 1, ultimaFila, hoja.getLastColumn()).getValues();
  var encabezados = datos[0].map(function (texto) {
    return normalizar(texto);
  });

  var colUsuario = encabezados.indexOf('usuario');
  var colClave = encabezados.indexOf('contrasena');

  if (colClave === -1) {
    colClave = encabezados.indexOf('clave');
  }
  if (colClave === -1) {
    colClave = encabezados.indexOf('password');
  }

  if (colUsuario === -1 || colClave === -1) {
    throw new Error(
      'La hoja ' + NOMBRE_HOJA_CLAVE + ' necesita una columna "usuario" y una columna "contraseña".'
    );
  }

  var usuarioBuscado = normalizar(usuario);

  for (var i = 1; i < datos.length; i++) {
    var fila = datos[i];
    var usuarioFila = normalizar(fila[colUsuario]);

    if (usuarioFila !== usuarioBuscado) {
      continue;
    }
    if (String(fila[colClave]) === clave) {
      return true;
    }
  }

  return false;
}

