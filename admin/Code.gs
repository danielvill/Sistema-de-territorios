/**
 * Sistema de Territorios — Google Apps Script
 *
 * Fase 2: inicio de sesión con la hoja CLAVE.
 * Fase 3: resumen para el dashboard (territorios y hermanos).
 *
 * No usa cuentas de Google ni OAuth.
 * Todavía NO incluye Google Maps ni PDF.
 */

var NOMBRE_APP = 'Sistema de Territorios';
var NOMBRE_HOJA_CLAVE = 'CLAVE';
var NOMBRE_HOJA_TERRITORIOS = 'TERRITORIOS';
var NOMBRE_HOJA_HERMANOS = 'HERMANOS';
var NOMBRE_HOJA_ASIGNACIONES = 'ASIGNACIONES';
var NOMBRE_HOJA_MAPA_GENERAL = 'mapa_general';
var CLAVE_MAPA_GENERAL = 'mapa_general';
var NOMBRE_CACHE_SESION = 'sesion_';
var DURACION_SESION_SEGUNDOS = 21600; // 6 horas

/**
 * Si el script NO está vinculado a la hoja de cálculo, escribe aquí el ID.
 * Lo encuentras en la URL de la hoja:
 * docs.google.com/spreadsheets/d/ESTE_ES_EL_ID/edit
 * Si el script está vinculado (Extensiones > Apps Script), déjalo vacío.
 */
var ID_HOJA_CALCULO = '16WxrF_xqaigZNFANPsTS9VdfI1j4MBaccasgUQpF__0';

/**
 * Punto de entrada del sistema.
 * La vista que se muestra primero es el Login.
 */
function doGet(e) {
  // Index.html ya trae el CSS, el HTML y el JavaScript juntos.
  // Se sirve tal cual, sin plantilla, para que Apps Script no escape el codigo.
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(NOMBRE_APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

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

/* ============================================================
   Dashboard
   ============================================================ */

/**
 * Cuenta los territorios y los hermanos de la hoja de cálculo.
 * Devuelve { ok: true, totalTerritorios, asignados, disponibles, totalHermanos }
 * o { ok: false, mensaje: "..." }.
 */
function obtenerResumen() {
  var territorios;
  var hermanos;

  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var asignados = 0;
  var disponibles = 0;

  territorios.forEach(function (territorio) {
    var estado = normalizar(territorio.estado);
    if (estado === 'asignado') {
      asignados++;
    } else if (estado === 'disponible') {
      disponibles++;
    }
  });

  return {
    ok: true,
    totalTerritorios: territorios.length,
    asignados: asignados,
    disponibles: disponibles,
    totalHermanos: hermanos.length
  };
}

/**
 * Datos completos para el panel del dashboard (solo lectura).
 * Requiere una sesión válida: datos = { token: "..." }.
 * Devuelve territorios, hermanos y asignaciones ya normalizados.
 * Las fechas se devuelven como texto AAAA-MM-DD (hora de Ecuador).
 */
function obtenerDatosDashboard(datos) {
  datos = datos || {};
  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var territorios;
  var hermanos;
  var asignaciones;

  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
    asignaciones = leerTabla(NOMBRE_HOJA_ASIGNACIONES);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var asignados = 0;
  var disponibles = 0;

  var listaTerritorios = territorios.map(function (territorio) {
    var estado = textoLimpio(territorio.estado);
    if (normalizar(estado) === 'asignado') {
      asignados++;
    } else if (normalizar(estado) === 'disponible') {
      disponibles++;
    }
    return {
      id: textoLimpio(territorio.id),
      numero: textoLimpio(territorio.numeroterritorio),
      nombre: textoLimpio(territorio.nombre),
      estado: estado
    };
  });

  var listaHermanos = hermanos.map(function (hermano) {
    return {
      id: textoLimpio(hermano.id),
      nombre: textoLimpio(hermano.nombre),
      activo: esHermanoActivo(hermano.activo)
    };
  });

  var listaAsignaciones = asignaciones.map(function (fila) {
    return {
      id: textoLimpio(fila.id),
      territorioId: textoLimpio(fila.territorioid),
      hermanoId: textoLimpio(fila.hermanoid),
      fechaAsignacion: fechaISODeCelda(fila.fechaasignacion),
      fechaCompletado: fechaISODeCelda(fila.fechacompletado),
      completada: textoLimpio(fila.fechacompletado) !== '',
      anioServicio: anioDeCelda(fila.anoservicio)
    };
  });

  return {
    ok: true,
    hoy: fechaDeHoy(),
    totalTerritorios: listaTerritorios.length,
    asignados: asignados,
    disponibles: disponibles,
    totalHermanos: listaHermanos.length,
    territorios: listaTerritorios,
    hermanos: listaHermanos,
    asignaciones: listaAsignaciones
  };
}

/**
 * Lee una hoja y devuelve una lista de filas con los encabezados como llaves.
 * Los encabezados se pasan a minúsculas y sin acentos: "Estado" queda "estado".
 * Las filas vacías se ignoran.
 */
function leerTabla(nombreHoja) {
  var hoja = obtenerHoja(nombreHoja);
  var ultimaFila = hoja.getLastRow();

  if (ultimaFila < 2) {
    return [];
  }

  var datos = hoja.getRange(1, 1, ultimaFila, hoja.getLastColumn()).getValues();
  var encabezados = datos[0].map(function (texto) {
    return normalizar(texto);
  });
  var filas = [];

  for (var i = 1; i < datos.length; i++) {
    var fila = datos[i];
    var vacia = fila.every(function (valor) {
      return String(valor == null ? '' : valor).trim() === '';
    });

    if (vacia) {
      continue;
    }

    var objeto = {};
    for (var j = 0; j < encabezados.length; j++) {
      if (encabezados[j]) {
        objeto[encabezados[j]] = fila[j];
      }
    }
    filas.push(objeto);
  }

  return filas;
}

/* ============================================================
   Asignaciones
   ============================================================ */

/**
 * Datos para el formulario de asignación:
 * territorios DISPONIBLES y hermanos ACTIVOS.
 */
function obtenerDatosFormulario() {
  var territorios;
  var hermanos;

  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var listaTerritorios = territorios
    .filter(function (territorio) {
      return normalizar(territorio.estado) === 'disponible';
    })
    .map(function (territorio) {
      return {
        id: String(territorio.id),
        numero: String(territorio.numeroterritorio == null ? '' : territorio.numeroterritorio),
        nombre: String(territorio.nombre == null ? '' : territorio.nombre)
      };
    });

  var listaHermanos = hermanos
    .filter(function (hermano) {
      return esHermanoActivo(hermano.activo);
    })
    .map(function (hermano) {
      return {
        id: String(hermano.id == null ? '' : hermano.id).trim(),
        nombre: String(hermano.nombre == null ? '' : hermano.nombre).trim()
      };
    });

  return {
    ok: true,
    territorios: listaTerritorios,
    hermanos: listaHermanos,
    hoy: fechaDeHoy(),
    anioServicio: new Date().getFullYear()
  };
}

/**
 * Guarda una asignación nueva.
 * - Genera el ID automático.
 * - Guarda el año actual en AñoServicio.
 * - Cambia el Estado del territorio a ASIGNADO.
 *
 * datos = { territorioId, hermanoId, fecha }
 */
function guardarAsignacion(datos) {
  datos = datos || {};

  var idTerritorio = String(datos.territorioId == null ? '' : datos.territorioId).trim();
  var idHermano = String(datos.hermanoId == null ? '' : datos.hermanoId).trim();
  var fecha = String(datos.fecha == null ? '' : datos.fecha).trim() || fechaDeHoy();

  if (!idTerritorio || !idHermano) {
    return { ok: false, mensaje: 'Elige un territorio y un hermano.' };
  }
  if (!esFechaValida(fecha)) {
    return { ok: false, mensaje: 'La fecha de asignación no es válida.' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaTerritorios = leerFilasConNumero(NOMBRE_HOJA_TERRITORIOS);
    var hojaHermanos = leerFilasConNumero(NOMBRE_HOJA_HERMANOS);
    var hojaAsignaciones = leerFilasConNumero(NOMBRE_HOJA_ASIGNACIONES);

    var territorio = buscarPorId(hojaTerritorios.filas, idTerritorio);
    if (!territorio) {
      return { ok: false, mensaje: 'No encontré ese territorio.' };
    }
    if (normalizar(territorio.datos.estado) !== 'disponible') {
      return { ok: false, mensaje: 'Ese territorio no está disponible.' };
    }

    var hermano = buscarPorId(hojaHermanos.filas, idHermano);
    if (!hermano) {
      return { ok: false, mensaje: 'No encontré ese hermano.' };
    }
    if (!esHermanoActivo(hermano.datos.activo)) {
      return { ok: false, mensaje: 'Ese hermano está inactivo.' };
    }

    var tieneAsignacionAbierta = hojaAsignaciones.filas.some(function (fila) {
      return (
        normalizar(fila.datos.territorioid) === normalizar(idTerritorio) &&
        String(fila.datos.fechacompletado == null ? '' : fila.datos.fechacompletado).trim() === ''
      );
    });
    if (tieneAsignacionAbierta) {
      return { ok: false, mensaje: 'Ese territorio ya tiene una asignación sin completar.' };
    }

    if (hojaAsignaciones.encabezados.indexOf('id') === -1) {
      throw new Error('La hoja ASIGNACIONES no tiene encabezados. Ejecuta instalarHojas.');
    }

    var nuevoId = siguienteId(hojaAsignaciones.filas);
    var anioServicio = new Date().getFullYear();

    var fila = nuevaFila(hojaAsignaciones.encabezados, {
      id: nuevoId,
      territorioid: idTerritorio,
      hermanoid: idHermano,
      fechaasignacion: fecha,
      fechacompletado: '',
      anoservicio: anioServicio
    });

    hojaAsignaciones.hoja.appendRow(fila);

    var colEstado = hojaTerritorios.encabezados.indexOf('estado');
    if (colEstado === -1) {
      throw new Error('La hoja TERRITORIOS necesita la columna "Estado".');
    }
    hojaTerritorios.hoja.getRange(territorio.numeroFila, colEstado + 1).setValue('ASIGNADO');

    var numero = String(territorio.datos.numeroterritorio == null ? '' : territorio.datos.numeroterritorio).trim();
    var nombre = String(hermano.datos.nombre == null ? '' : hermano.datos.nombre).trim();

    return {
      ok: true,
      id: nuevoId,
      mensaje:
        'Territorio ' +
        (numero || 'sin número') +
        ' asignado a ' +
        (nombre || 'el hermano') +
        '. Año de servicio: ' +
        anioServicio +
        '.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}

/**
 * Asignaciones activas: las que todavía no tienen FechaCompletado.
 * Devuelve { ok: true, asignaciones: [...] } o { ok: false, mensaje }.
 */
function obtenerAsignacionesActivas() {
  var asignaciones;
  var territorios;
  var hermanos;

  try {
    asignaciones = leerTabla(NOMBRE_HOJA_ASIGNACIONES);
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var lista = asignaciones
    .filter(function (fila) {
      return String(fila.fechacompletado == null ? '' : fila.fechacompletado).trim() === '';
    })
    .map(function (fila) {
      var territorio = buscarDatosPorId(territorios, fila.territorioid);
      var hermano = buscarDatosPorId(hermanos, fila.hermanoid);

      return {
        id: String(fila.id == null ? '' : fila.id),
        territorioId: String(fila.territorioid == null ? '' : fila.territorioid),
        numero: territorio
          ? String(territorio.numeroterritorio == null ? '' : territorio.numeroterritorio).trim()
          : '',
        nombreTerritorio: territorio
          ? String(territorio.nombre == null ? '' : territorio.nombre).trim()
          : '',
        hermano: hermano ? String(hermano.nombre == null ? '' : hermano.nombre).trim() : '',
        fechaAsignacion: textoFecha(fila.fechaasignacion),
        anioServicio: String(fila.anoservicio == null ? '' : fila.anoservicio).trim()
      };
    });

  // Primero la más reciente.
  lista.sort(function (a, b) {
    if (a.fechaAsignacion !== b.fechaAsignacion) {
      return a.fechaAsignacion < b.fechaAsignacion ? 1 : -1;
    }
    return Number(b.id) - Number(a.id);
  });

  return { ok: true, asignaciones: lista };
}

/**
 * Completa una asignación.
 * - Escribe la fecha de hoy en FechaCompletado.
 * - Cambia el Estado del territorio a DISPONIBLE.
 * - La fila de ASIGNACIONES se queda: es el historial.
 */
function completarAsignacion(asignacionId) {
  var id = String(asignacionId == null ? '' : asignacionId).trim();

  if (!id) {
    return { ok: false, mensaje: 'Falta la asignación que se va a completar.' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaAsignaciones = leerFilasConNumero(NOMBRE_HOJA_ASIGNACIONES);
    var hojaTerritorios = leerFilasConNumero(NOMBRE_HOJA_TERRITORIOS);

    var asignacion = buscarPorId(hojaAsignaciones.filas, id);
    if (!asignacion) {
      return { ok: false, mensaje: 'No encontré esa asignación.' };
    }

    var yaCompletada =
      String(
        asignacion.datos.fechacompletado == null ? '' : asignacion.datos.fechacompletado
      ).trim() !== '';
    if (yaCompletada) {
      return { ok: false, mensaje: 'Esa asignación ya está completada.' };
    }

    var colCompletado = hojaAsignaciones.encabezados.indexOf('fechacompletado');
    if (colCompletado === -1) {
      throw new Error('La hoja ASIGNACIONES necesita la columna "FechaCompletado".');
    }

    var colEstado = hojaTerritorios.encabezados.indexOf('estado');
    if (colEstado === -1) {
      throw new Error('La hoja TERRITORIOS necesita la columna "Estado".');
    }

    var territorio = buscarPorId(hojaTerritorios.filas, asignacion.datos.territorioid);

    // Primero el territorio: si falla, la asignación sigue abierta.
    if (territorio) {
      hojaTerritorios.hoja.getRange(territorio.numeroFila, colEstado + 1).setValue('DISPONIBLE');
    }

    hojaAsignaciones.hoja
      .getRange(asignacion.numeroFila, colCompletado + 1)
      .setValue(fechaDeHoy());

    var numero = territorio
      ? String(territorio.datos.numeroterritorio == null ? '' : territorio.datos.numeroterritorio).trim()
      : '';

    return {
      ok: true,
      mensaje:
        'Territorio ' +
        (numero || 'sin número') +
        ' completado. Ahora está disponible.' +
        (territorio ? '' : ' Revisa la hoja TERRITORIOS: no encontré ese territorio.')
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}

/* ============================================================
   Historial
   ============================================================ */

/**
 * Historial de asignaciones, incluidas las completadas.
 * filtros = { territorio: "texto", hermano: "texto", anio: "2026" }
 * - territorio busca en el número y en el nombre.
 * - hermano busca en el nombre.
 * - año debe ser igual al AñoServicio de la fila.
 * Los filtros vacíos no filtran nada.
 * Devuelve { ok: true, filas: [...], total: n }.
 */
function obtenerHistorial(filtros) {
  filtros = filtros || {};

  var textoTerritorio = normalizar(filtros.territorio);
  var textoHermano = normalizar(filtros.hermano);
  var textoAnio = String(filtros.anio == null ? '' : filtros.anio).trim();

  var asignaciones;
  var territorios;
  var hermanos;

  try {
    asignaciones = leerTabla(NOMBRE_HOJA_ASIGNACIONES);
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var filas = asignaciones.map(function (fila) {
    var territorio = buscarDatosPorId(territorios, fila.territorioid);
    var hermano = buscarDatosPorId(hermanos, fila.hermanoid);

    return {
      id: String(fila.id == null ? '' : fila.id),
      numero: territorio
        ? String(territorio.numeroterritorio == null ? '' : territorio.numeroterritorio).trim()
        : '',
      nombreTerritorio: territorio
        ? String(territorio.nombre == null ? '' : territorio.nombre).trim()
        : '',
      territorioId: String(fila.territorioid == null ? '' : fila.territorioid).trim(),
      hermano: hermano ? String(hermano.nombre == null ? '' : hermano.nombre).trim() : '',
      fechaAsignacion: textoFecha(fila.fechaasignacion),
      fechaCompletado: textoFecha(fila.fechacompletado),
      anioServicio: String(fila.anoservicio == null ? '' : fila.anoservicio).trim()
    };
  });

  var total = filas.length;

  var filtradas = filas.filter(function (fila) {
    if (textoAnio && fila.anioServicio !== textoAnio) {
      return false;
    }
    if (textoHermano && normalizar(fila.hermano).indexOf(textoHermano) === -1) {
      return false;
    }
    if (textoTerritorio) {
      var numero = normalizar(fila.numero);
      var nombre = normalizar(fila.nombreTerritorio);
      var id = normalizar(fila.territorioId);
      var todo = id + ' ' + numero + ' ' + nombre;

      if (todo.indexOf(textoTerritorio) === -1) {
        return false;
      }
    }
    return true;
  });

  // Primero la fecha de asignación más reciente.
  filtradas.sort(function (a, b) {
    if (a.fechaAsignacion !== b.fechaAsignacion) {
      return a.fechaAsignacion < b.fechaAsignacion ? 1 : -1;
    }
    return Number(b.id) - Number(a.id);
  });

  return { ok: true, filas: filtradas, total: total };
}

/* ============================================================
   Administrar territorios
   ============================================================ */

/**
 * Lista los territorios de la hoja TERRITORIOS.
 * filtros = { numero: "12" } busca por número (coincidencia parcial).
 * Devuelve { ok: true, filas: [...], total: n }.
 */
function obtenerTerritorios(filtros) {
  filtros = filtros || {};
  var textoNumero = normalizar(filtros.numero);

  var territorios;
  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var filas = territorios.map(function (territorio) {
    var numero = String(territorio.numeroterritorio == null ? '' : territorio.numeroterritorio).trim();
    var linkMapa = String(territorio.linkmapa == null ? '' : territorio.linkmapa).trim();
    var coordenadas = String(territorio.coordenadas == null ? '' : territorio.coordenadas).trim();

    return {
      id: String(territorio.id == null ? '' : territorio.id).trim(),
      numero: numero,
      nombre: String(territorio.nombre == null ? '' : territorio.nombre).trim(),
      estado: String(territorio.estado == null ? '' : territorio.estado).trim(),
      linkMapa: linkMapa,
      coordenadas: coordenadas,
      urlMapa: urlMapaDeTerritorio(linkMapa, coordenadas)
    };
  });

  var total = filas.length;

  var filtradas = filas.filter(function (fila) {
    if (!textoNumero) {
      return true;
    }
    return normalizar(fila.numero).indexOf(textoNumero) !== -1;
  });

  // Primero por número (numérico si se puede) y después por ID.
  filtradas.sort(function (a, b) {
    var numeroA = Number(a.numero);
    var numeroB = Number(b.numero);
    var sonNumeros =
      a.numero !== '' && b.numero !== '' && !isNaN(numeroA) && !isNaN(numeroB);

    if (sonNumeros && numeroA !== numeroB) {
      return numeroA - numeroB;
    }
    if (a.numero !== b.numero) {
      return a.numero < b.numero ? -1 : 1;
    }
    return Number(a.id) - Number(b.id);
  });

  return { ok: true, filas: filtradas, total: total };
}

/**
 * Crea un territorio nuevo o actualiza uno existente.
 * - El ID se genera solo al crear.
 * - El estado inicial al crear es DISPONIBLE.
 * - No permite números de territorio repetidos.
 * - Al editar, el Estado se conserva. Si se pide DISPONIBLE y el territorio
 *   tiene una asignación activa, se rechaza.
 * datos = { id, numero, nombre, linkMapa, coordenadas, token }
 */
function guardarTerritorio(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var idTexto = String(datos.id == null ? '' : datos.id).trim();
  var numero = String(datos.numero == null ? '' : datos.numero).trim();
  var nombre = String(datos.nombre == null ? '' : datos.nombre).trim();
  var linkMapa = String(datos.linkMapa == null ? '' : datos.linkMapa).trim();
  var coordenadas = String(datos.coordenadas == null ? '' : datos.coordenadas).trim();

  if (!numero) {
    return { ok: false, mensaje: 'Escribe el número de territorio.' };
  }
  if (!nombre) {
    return { ok: false, mensaje: 'Escribe el nombre del territorio.' };
  }
  if (linkMapa && !/^https?:\/\/\S+$/i.test(linkMapa)) {
    return {
      ok: false,
      mensaje: 'El enlace de Google Maps debe empezar con https:// y no tener espacios.'
    };
  }
  if (coordenadas) {
    if (!esCoordenadaSimple(coordenadas)) {
      if (coordenadas.length > LIMITE_CARACTERES_CELDA) {
        return {
          ok: false,
          mensaje:
            'El polígono es demasiado grande para guardarlo en la hoja (máximo 50.000 caracteres). Usa un KML con menos vértices.'
        };
      }
      var revision = validarGeoJSON(coordenadas);
      if (!revision.ok) {
        return { ok: false, mensaje: revision.mensaje };
      }
    }
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaTerritorios = leerFilasConNumero(NOMBRE_HOJA_TERRITORIOS);
    var encabezados = hojaTerritorios.encabezados;

    var necesarias = ['id', 'numeroterritorio', 'nombre', 'estado'];
    for (var n = 0; n < necesarias.length; n++) {
      if (encabezados.indexOf(necesarias[n]) === -1) {
        throw new Error(
          'La hoja ' + NOMBRE_HOJA_TERRITORIOS + ' necesita la columna "' + necesarias[n] + '".'
        );
      }
    }

    var repetido = hojaTerritorios.filas.some(function (fila) {
      if (idTexto && normalizar(fila.datos.id) === normalizar(idTexto)) {
        return false; // Es el mismo territorio que se está editando.
      }
      return normalizar(fila.datos.numeroterritorio) === normalizar(numero);
    });
    if (repetido) {
      return {
        ok: false,
        mensaje: 'Ya existe un territorio con el número ' + numero + '.'
      };
    }

    if (!idTexto) {
      // Territorio nuevo.
      var nuevoId = siguienteId(hojaTerritorios.filas);
      var filaNueva = nuevaFila(encabezados, {
        id: nuevoId,
        numeroterritorio: numero,
        nombre: nombre,
        estado: 'DISPONIBLE',
        linkmapa: linkMapa,
        coordenadas: coordenadas
      });

      hojaTerritorios.hoja.appendRow(filaNueva);

      return {
        ok: true,
        id: String(nuevoId),
        creado: true,
        mensaje: 'Territorio ' + numero + ' guardado. Su estado es DISPONIBLE.'
      };
    }

    // Editar un territorio que ya existe.
    var territorio = buscarPorId(hojaTerritorios.filas, idTexto);
    if (!territorio) {
      return { ok: false, mensaje: 'No encontré ese territorio.' };
    }

    var estadoActual = String(territorio.datos.estado == null ? '' : territorio.datos.estado).trim();
    var estadoPedido = String(datos.estado == null ? '' : datos.estado).trim();

    if (estadoPedido) {
      if (normalizar(estadoPedido) === 'disponible') {
        var hojaAsignaciones = leerFilasConNumero(NOMBRE_HOJA_ASIGNACIONES);
        var tieneActiva = hojaAsignaciones.filas.some(function (fila) {
          return (
            normalizar(fila.datos.territorioid) === normalizar(idTexto) &&
            String(fila.datos.fechacompletado == null ? '' : fila.datos.fechacompletado).trim() === ''
          );
        });
        if (tieneActiva) {
          return {
            ok: false,
            mensaje: 'No se puede poner DISPONIBLE: el territorio tiene una asignación activa.'
          };
        }
      }
      estadoActual = estadoPedido;
    }

    var filaEditada = nuevaFila(encabezados, {
      id: isNaN(Number(idTexto)) ? idTexto : Number(idTexto),
      numeroterritorio: numero,
      nombre: nombre,
      estado: estadoActual,
      linkmapa: linkMapa,
      coordenadas: coordenadas
    });

    hojaTerritorios.hoja
      .getRange(territorio.numeroFila, 1, 1, encabezados.length)
      .setValues([filaEditada]);

    return {
      ok: true,
      id: idTexto,
      creado: false,
      mensaje: 'Territorio ' + numero + ' actualizado.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}


/**
 * Elimina un territorio si no tiene asignaciones ni registros asociados.
 * - Valida la sesión.
 * - No elimina si tiene asignaciones (activas o históricas).
 * - No elimina si tiene manzanas o historial de manzanas asociado.
 * datos = { id, token }
 */
function eliminarTerritorio(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var idTexto = String(datos.id == null ? '' : datos.id).trim();
  if (!idTexto) {
    return { ok: false, mensaje: 'Falta el territorio que se va a eliminar.' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaTerritorios = leerFilasConNumero(NOMBRE_HOJA_TERRITORIOS);
    var territorio = buscarPorId(hojaTerritorios.filas, idTexto);
    if (!territorio) {
      return { ok: false, mensaje: 'No encontré ese territorio.' };
    }

    var hojaAsignaciones = leerFilasConNumero(NOMBRE_HOJA_ASIGNACIONES);
    var tieneAsignacionActiva = false;
    var tieneAsignaciones = false;
    for (var i = 0; i < hojaAsignaciones.filas.length; i++) {
      var fila = hojaAsignaciones.filas[i];
      if (normalizar(fila.datos.territorioid) === normalizar(idTexto)) {
        tieneAsignaciones = true;
        if (String(fila.datos.fechacompletado == null ? '' : fila.datos.fechacompletado).trim() === '') {
          tieneAsignacionActiva = true;
        }
      }
    }

    if (tieneAsignacionActiva) {
      return {
        ok: false,
        mensaje: 'No se puede eliminar: el territorio tiene una asignación activa.'
      };
    }
    if (tieneAsignaciones) {
      return {
        ok: false,
        mensaje: 'No se puede eliminar: el territorio tiene asignaciones registradas y se debe conservar el historial.'
      };
    }

    // Comprobar manzanas / registros asociados (si existen esas hojas).
    var asociado = tieneRegistrosAsociados('MANZANAS', idTexto);
    if (asociado.error) {
      return asociado.error;
    }
    if (asociado.tiene) {
      return {
        ok: false,
        mensaje: 'No se puede eliminar: el territorio tiene manzanas asociadas.'
      };
    }

    var asociadoHistorial = tieneRegistrosAsociados('HISTORIAL_MANZANAS', idTexto);
    if (asociadoHistorial.error) {
      return asociadoHistorial.error;
    }
    if (asociadoHistorial.tiene) {
      return {
        ok: false,
        mensaje: 'No se puede eliminar: el territorio tiene historial de manzanas asociado.'
      };
    }

    hojaTerritorios.hoja.deleteRow(territorio.numeroFila);

    var numero = String(
      territorio.datos.numeroterritorio == null ? '' : territorio.datos.numeroterritorio
    ).trim();

    return {
      ok: true,
      mensaje: 'Territorio ' + (numero || '') + ' eliminado.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}

/**
 * Revisa si una hoja tiene filas asociadas a un territorio.
 * Si la hoja no existe, devuelve { tiene: false }.
 */
function tieneRegistrosAsociados(nombreHoja, territorioId) {
  var hoja;
  try {
    hoja = obtenerHoja(nombreHoja);
  } catch (error) {
    // Si la hoja no existe, no hay registros asociados que revisar.
    var mensaje = String(error.message || error);
    if (mensaje.indexOf('No encontr') !== -1) {
      return { tiene: false };
    }
    return { error: { ok: false, mensaje: mensaje } };
  }

  var ultimaFila = hoja.getLastRow();
  var ultimaColumna = hoja.getLastColumn();
  if (ultimaFila < 2 || ultimaColumna < 1) {
    return { tiene: false };
  }

  var datos = hoja.getRange(1, 1, ultimaFila, ultimaColumna).getValues();
  var encabezados = datos[0].map(function (texto) {
    return normalizar(texto);
  });
  var colTerritorio = encabezados.indexOf('territorioid');
  if (colTerritorio === -1) {
    return { tiene: false };
  }

  var buscado = normalizar(territorioId);
  for (var i = 1; i < datos.length; i++) {
    if (normalizar(datos[i][colTerritorio]) === buscado) {
      return { tiene: true };
    }
  }
  return { tiene: false };
}
/**
 * Enlace para abrir el mapa de un territorio.
 * Usa LinkMapa si existe; si no, arma la búsqueda solo con coordenadas
 * simples (latitud, longitud). Un polígono GeoJSON se dibuja en el visor
 * de la aplicación y no se manda a la búsqueda de Google Maps.
 */
function urlMapaDeTerritorio(linkMapa, coordenadas) {
  var link = String(linkMapa == null ? '' : linkMapa).trim();
  if (link) {
    return /^https?:\/\//i.test(link) ? link : 'https://' + link;
  }

  var coords = String(coordenadas == null ? '' : coordenadas).trim();
  if (coords && esCoordenadaSimple(coords)) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(coords);
  }

  return '';
}

/* ============================================================
   Coordenadas: texto simple o GeoJSON de polígono
   ============================================================ */

var PATRON_COORDENADAS_SIMPLES = /^-?\d+(?:[.,]\d+)?\s*,\s*-?\d+(?:[.,]\d+)?$/;
var LIMITE_CARACTERES_CELDA = 50000; // Límite de una celda de Google Sheets.

/**
 * Revisa si el texto tiene la forma "latitud, longitud".
 */
function esCoordenadaSimple(texto) {
  return PATRON_COORDENADAS_SIMPLES.test(String(texto == null ? '' : texto).trim());
}

/**
 * Revisa un texto GeoJSON antes de guardarlo.
 * Solo acepta Polygon o MultiPolygon (dentro de un Feature,
 * FeatureCollection o como geometría directa).
 * Devuelve { ok: true, poligonos, vertices, tipo } o { ok: false, mensaje }.
 */
function validarGeoJSON(texto) {
  var limpio = String(texto == null ? '' : texto).trim();

  if (!limpio) {
    return { ok: false, mensaje: 'El GeoJSON está vacío.' };
  }

  var objeto;
  try {
    objeto = JSON.parse(limpio);
  } catch (error) {
    return {
      ok: false,
      mensaje:
        'Las coordenadas deben ser "latitud, longitud" o un GeoJSON válido de Polygon o MultiPolygon generado desde KML.'
    };
  }

  return validarObjetoGeoJSON(objeto);
}

/**
 * Valida un objeto GeoJSON ya convertido desde texto.
 */
function validarObjetoGeoJSON(objeto) {
  if (!objeto || typeof objeto !== 'object' || Object.prototype.toString.call(objeto) === '[object Array]') {
    return { ok: false, mensaje: 'El GeoJSON no es un objeto válido.' };
  }

  var geometrias = [];
  var i;

  if (objeto.type === 'FeatureCollection') {
    if (Object.prototype.toString.call(objeto.features) !== '[object Array]' || !objeto.features.length) {
      return { ok: false, mensaje: 'El GeoJSON no tiene geometrías.' };
    }
    for (i = 0; i < objeto.features.length; i++) {
      var caracteristica = objeto.features[i];
      if (
        !caracteristica ||
        caracteristica.type !== 'Feature' ||
        !caracteristica.geometry
      ) {
        return { ok: false, mensaje: 'El GeoJSON tiene una característica sin geometría.' };
      }
      geometrias.push(caracteristica.geometry);
    }
  } else if (objeto.type === 'Feature') {
    geometrias.push(objeto.geometry);
  } else if (objeto.type === 'Polygon' || objeto.type === 'MultiPolygon') {
    geometrias.push(objeto);
  } else {
    return {
      ok: false,
      mensaje: 'El GeoJSON debe ser de tipo Feature, Polygon o MultiPolygon.'
    };
  }

  var poligonos = 0;
  var vertices = 0;
  var hayPolygon = false;
  var hayMultiPolygon = false;

  for (i = 0; i < geometrias.length; i++) {
    var geometria = geometrias[i];
    if (!geometria || typeof geometria !== 'object') {
      return { ok: false, mensaje: 'El GeoJSON tiene una geometría vacía.' };
    }

    if (geometria.type === 'Polygon') {
      var revisionPoligono = validarPoligonoGeoJSON(geometria.coordinates);
      if (!revisionPoligono.ok) {
        return revisionPoligono;
      }
      poligonos += 1;
      vertices += revisionPoligono.vertices;
      hayPolygon = true;
    } else if (geometria.type === 'MultiPolygon') {
      if (
        Object.prototype.toString.call(geometria.coordinates) !== '[object Array]' ||
        !geometria.coordinates.length
      ) {
        return { ok: false, mensaje: 'El MultiPolygon no tiene polígonos.' };
      }
      for (var p = 0; p < geometria.coordinates.length; p++) {
        var revisionParte = validarPoligonoGeoJSON(geometria.coordinates[p]);
        if (!revisionParte.ok) {
          return revisionParte;
        }
        poligonos += 1;
        vertices += revisionParte.vertices;
      }
      hayMultiPolygon = true;
    } else {
      return { ok: false, mensaje: 'Solo se permiten polígonos (Polygon o MultiPolygon).' };
    }
  }

  var tipo = 'Polygon';
  if (hayMultiPolygon && !hayPolygon) {
    tipo = 'MultiPolygon';
  } else if (hayMultiPolygon && hayPolygon) {
    tipo = 'Mixto';
  }

  return { ok: true, poligonos: poligonos, vertices: vertices, tipo: tipo };
}

/**
 * Valida un polígono: una lista de anillos (el primero es el exterior).
 */
function validarPoligonoGeoJSON(anillos) {
  if (Object.prototype.toString.call(anillos) !== '[object Array]' || !anillos.length) {
    return { ok: false, mensaje: 'El polígono no tiene anillos de coordenadas.' };
  }

  var vertices = 0;
  for (var i = 0; i < anillos.length; i++) {
    var revision = validarAnilloGeoJSON(anillos[i]);
    if (!revision.ok) {
      return revision;
    }
    vertices += revision.vertices;
  }
  return { ok: true, vertices: vertices };
}

/**
 * Valida un anillo de coordenadas GeoJSON [longitud, latitud].
 * Debe tener al menos 3 vértices distintos y cerrarse con el primer punto.
 */
function validarAnilloGeoJSON(anillo) {
  if (Object.prototype.toString.call(anillo) !== '[object Array]' || anillo.length < 4) {
    return {
      ok: false,
      mensaje:
        'Un anillo del polígono necesita al menos 4 posiciones (el primer punto se repite al final).'
    };
  }

  var distintos = {};
  var totalDistintos = 0;

  for (var i = 0; i < anillo.length; i++) {
    var posicion = anillo[i];
    if (Object.prototype.toString.call(posicion) !== '[object Array]' || posicion.length < 2) {
      return {
        ok: false,
        mensaje: 'Una posición del polígono no tiene longitud y latitud.'
      };
    }

    var lng = posicion[0];
    var lat = posicion[1];

    if (
      typeof lng !== 'number' ||
      typeof lat !== 'number' ||
      !isFinite(lng) ||
      !isFinite(lat)
    ) {
      return { ok: false, mensaje: 'Una coordenada del polígono no es un número válido.' };
    }
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      return {
        ok: false,
        mensaje:
          'Una coordenada está fuera de rango (longitud -180 a 180, latitud -90 a 90).'
      };
    }

    var clave = lng + ',' + lat;
    if (!distintos[clave]) {
      distintos[clave] = true;
      totalDistintos += 1;
    }
  }

  var primero = anillo[0];
  var ultimo = anillo[anillo.length - 1];
  if (primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
    return {
      ok: false,
      mensaje: 'El anillo del polígono no está cerrado: el primer punto debe repetirse al final.'
    };
  }
  if (totalDistintos < 3) {
    return { ok: false, mensaje: 'Un anillo del polígono necesita al menos 3 vértices distintos.' };
  }

  // El último punto repite al primero: no se cuenta dos veces como vértice.
  return { ok: true, vertices: anillo.length - 1 };
}

/* ============================================================
   Utilidades
   ============================================================ */

/**
 * Abre una hoja del libro de cálculo.
 * Prueba el nombre tal cual, en mayúsculas y en minúsculas,
 * así da igual cómo se llame la pestaña.
 */
function obtenerHoja(nombre) {
  var libro = ID_HOJA_CALCULO
    ? SpreadsheetApp.openById(ID_HOJA_CALCULO)
    : SpreadsheetApp.getActiveSpreadsheet();

  if (!libro) {
    throw new Error('No hay hoja de cálculo. Escribe el ID en ID_HOJA_CALCULO.');
  }

  var candidatos = [nombre, String(nombre).toUpperCase(), String(nombre).toLowerCase()];
  for (var i = 0; i < candidatos.length; i++) {
    var hoja = libro.getSheetByName(candidatos[i]);
    if (hoja) {
      return hoja;
    }
  }

  throw new Error('No encontré la hoja "' + nombre + '".');
}

/**
 * Lee una hoja y devuelve sus filas con el número de fila real.
 * Sirve para escribir después en la celda correcta con setValue().
 */
function leerFilasConNumero(nombreHoja) {
  var hoja = obtenerHoja(nombreHoja);
  var ultimaFila = hoja.getLastRow();
  var ultimaColumna = hoja.getLastColumn();

  if (ultimaFila < 1 || ultimaColumna < 1) {
    return { hoja: hoja, encabezados: [], filas: [] };
  }

  var datos = hoja.getRange(1, 1, ultimaFila, ultimaColumna).getValues();
  var encabezados = datos[0].map(function (texto) {
    return normalizar(texto);
  });
  var filas = [];

  for (var i = 1; i < datos.length; i++) {
    var valores = datos[i];
    var vacia = valores.every(function (valor) {
      return String(valor == null ? '' : valor).trim() === '';
    });
    if (vacia) {
      continue;
    }

    var objeto = { numeroFila: i + 1, datos: {} };
    for (var j = 0; j < encabezados.length; j++) {
      if (encabezados[j]) {
        objeto.datos[encabezados[j]] = valores[j];
      }
    }
    filas.push(objeto);
  }

  return { hoja: hoja, encabezados: encabezados, filas: filas };
}

/**
 * Busca una fila (ya leída con leerTabla) por su columna ID.
 */
function buscarDatosPorId(filas, id) {
  var buscado = normalizar(id);
  for (var i = 0; i < filas.length; i++) {
    if (normalizar(filas[i].id) === buscado) {
      return filas[i];
    }
  }
  return null;
}

/**
 * Busca una fila por su columna ID.
 */
function buscarPorId(filas, id) {
  var buscado = normalizar(id);
  for (var i = 0; i < filas.length; i++) {
    if (normalizar(filas[i].datos.id) === buscado) {
      return filas[i];
    }
  }
  return null;
}

/**
 * Un hermano está activo si la columna Activo no está vacía
 * y no es 0, "no" ni "false".
 */
function estaActivo(valor) {
  var texto = normalizar(valor);
  if (texto === '') {
    return true; // Sin dato: se toma como activo.
  }
  return texto !== '0' && texto !== 'no' && texto !== 'false' && texto !== 'inactivo';
}

/**
 * Siguiente ID: el mayor que ya existe más uno. Empieza en 1.
 */
function siguienteId(filas) {
  var mayor = 0;
  filas.forEach(function (fila) {
    var id = Number(fila.datos.id);
    if (!isNaN(id) && id > mayor) {
      mayor = id;
    }
  });
  return mayor + 1;
}

/**
 * Arma la fila en el mismo orden de los encabezados de la hoja.
 * datos usa los nombres de encabezado ya normalizados: "territorioid", "anoservicio".
 */
function nuevaFila(encabezados, datos) {
  var fila = [];
  for (var i = 0; i < encabezados.length; i++) {
    var encabezado = encabezados[i];
    fila.push(datos[encabezado] == null ? '' : datos[encabezado]);
  }
  return fila;
}

/**
 * Fecha de la hoja en texto AAAA-MM-DD.
 * Si la celda guarda una fecha (Date) se formatea; si es texto se deja tal cual.
 */
function textoFecha(valor) {
  if (!valor) {
    return '';
  }
  if (Object.prototype.toString.call(valor) === '[object Date]') {
    return (
      valor.getFullYear() +
      '-' +
      ('0' + (valor.getMonth() + 1)).slice(-2) +
      '-' +
      ('0' + valor.getDate()).slice(-2)
    );
  }
  return String(valor).trim();
}

/**
 * Texto simple de una celda: sin espacios en los extremos y sin valores nulos.
 * Si la celda trae una fecha (Date), la devuelve como AAAA-MM-DD.
 */
function textoLimpio(valor) {
  if (valor == null) {
    return '';
  }
  if (Object.prototype.toString.call(valor) === '[object Date]') {
    if (isNaN(valor.getTime())) {
      return '';
    }
    return (
      valor.getFullYear() +
      '-' +
      ('0' + (valor.getMonth() + 1)).slice(-2) +
      '-' +
      ('0' + valor.getDate()).slice(-2)
    );
  }
  return String(valor).trim();
}

/**
 * Fecha de una celda como texto AAAA-MM-DD.
 * Acepta una fecha de Sheets (Date), "AAAA-MM-DD" o "DD/MM/AAAA".
 * Si la celda no tiene una fecha válida, devuelve "".
 */
function fechaISODeCelda(valor) {
  if (valor == null || valor === '') {
    return '';
  }

  if (Object.prototype.toString.call(valor) === '[object Date]') {
    if (isNaN(valor.getTime())) {
      return '';
    }
    var isoFecha = textoLimpio(valor);
    return esFechaValida(isoFecha) ? isoFecha : '';
  }

  var texto = String(valor).trim();
  if (!texto) {
    return '';
  }

  var conGuiones = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (conGuiones) {
    var iso1 = conGuiones[1] + '-' + conGuiones[2] + '-' + conGuiones[3];
    return esFechaValida(iso1) ? iso1 : '';
  }

  var conBarras = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (conBarras) {
    var iso2 =
      conBarras[3] + '-' + ('0' + conBarras[2]).slice(-2) + '-' + ('0' + conBarras[1]).slice(-2);
    return esFechaValida(iso2) ? iso2 : '';
  }

  return '';
}

/**
 * Año de servicio de una celda como texto simple.
 */
function anioDeCelda(valor) {
  if (valor == null) {
    return '';
  }
  if (Object.prototype.toString.call(valor) === '[object Date]') {
    if (isNaN(valor.getTime())) {
      return '';
    }
    return String(valor.getFullYear());
  }
  return String(valor).trim();
}

/**
 * Fecha en formato AAAA-MM-DD del día de hoy.
 */
function fechaDeHoy() {
  var hoy = new Date();
  return (
    hoy.getFullYear() +
    '-' +
    ('0' + (hoy.getMonth() + 1)).slice(-2) +
    '-' +
    ('0' + hoy.getDate()).slice(-2)
  );
}

/**
 * Revisa que el texto sea una fecha real en formato AAAA-MM-DD.
 */
function esFechaValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    return false;
  }
  var partes = texto.split('-');
  var anio = Number(partes[0]);
  var mes = Number(partes[1]);
  var dia = Number(partes[2]);
  var fecha = new Date(anio, mes - 1, dia);

  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
}

/**
 * Texto en minúsculas, sin espacios en los extremos y sin acentos.
 * Así "Contraseña" y "contrasena" cuentan como lo mismo.
 */
function normalizar(valor) {
  var texto = String(valor == null ? '' : valor).trim().toLowerCase();
  if (texto.normalize) {
    texto = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return texto;
}

/**
 * Ayuda de instalación: crea las hojas CLAVE, TERRITORIOS y HERMANOS
 * con sus encabezados si no existen.
 * Ejecútala una vez desde el editor de Apps Script.
 */
function instalarHojas() {
  var libro = ID_HOJA_CALCULO
    ? SpreadsheetApp.openById(ID_HOJA_CALCULO)
    : SpreadsheetApp.getActiveSpreadsheet();

  if (!libro) {
    throw new Error('No hay hoja de cálculo. Escribe el ID en ID_HOJA_CALCULO.');
  }

  crearHojaConEncabezados(libro, NOMBRE_HOJA_CLAVE, ['usuario', 'contraseña']);
  crearHojaConEncabezados(libro, NOMBRE_HOJA_TERRITORIOS, [
    'ID',
    'NumeroTerritorio',
    'Nombre',
    'Estado',
    'LinkMapa',
    'Coordenadas'
  ]);
  crearHojaConEncabezados(libro, NOMBRE_HOJA_HERMANOS, ['ID', 'Nombre', 'Teléfono', 'Activo']);
  crearHojaConEncabezados(libro, NOMBRE_HOJA_ASIGNACIONES, [
    'ID',
    'TerritorioID',
    'HermanoID',
    'FechaAsignacion',
    'FechaCompletado',
    'AñoServicio'
  ]);

  return (
    'Hojas listas: ' +
    NOMBRE_HOJA_CLAVE +
    ', ' +
    NOMBRE_HOJA_TERRITORIOS +
    ', ' +
    NOMBRE_HOJA_HERMANOS +
    ' y ' +
    NOMBRE_HOJA_ASIGNACIONES +
    '.'
  );
}

function crearHojaConEncabezados(libro, nombre, encabezados) {
  var hoja = libro.getSheetByName(nombre);
  if (!hoja) {
    hoja = libro.insertSheet(nombre);
  }
  if (hoja.getLastRow() === 0) {
    hoja.appendRow(encabezados);
    hoja.getRange(1, 1, 1, encabezados.length).setFontWeight('bold');
  }
  return hoja;
}

/* ============================================================
   Mapa general (Google My Maps)
   ============================================================
   Lee y guarda el enlace del mapa general en la hoja "mapa_general".
   Columnas: Clave | Valor
   Solo se guarda una fila con Clave = mapa_general.
   No usa un ID de mapa fijo: el enlace sale de la hoja.
   ============================================================ */

/**
 * Revisa que el texto sea un enlace de Google My Maps.
 * Acepta el enlace tal cual o un <iframe> copiado de My Maps
 * (solo se toma su atributo src; nunca se guarda HTML).
 * Devuelve { ok: true, url, mid, urlEmbed } o { ok: false, mensaje }.
 */
function normalizarEnlaceMyMaps(texto) {
  var original = String(texto == null ? '' : texto).trim();
  if (!original) {
    return { ok: false, mensaje: 'Pega el enlace del mapa general.' };
  }
  if (original.length > 2000) {
    return { ok: false, mensaje: 'El enlace es demasiado largo.' };
  }

  var limpio = original;

  // Si pegaron el iframe completo, se saca solo el src.
  if (/<iframe/i.test(limpio)) {
    var etiqueta = limpio.match(/<iframe[^>]*>/i);
    var src = etiqueta && etiqueta[0].match(/src\s*=\s*["']([^"']+)["']/i);
    if (!src) {
      return { ok: false, mensaje: 'El código HTML no tiene un enlace (src) de mapa.' };
    }
    limpio = src[1].replace(/&amp;/g, '&');
  }

  limpio = limpio.replace(/&amp;/g, '&').trim();

  if (/<[^>]*>/.test(limpio)) {
    return { ok: false, mensaje: 'Pega solo el enlace del mapa, sin etiquetas HTML.' };
  }
  if (/\s/.test(limpio)) {
    return { ok: false, mensaje: 'El enlace no debe tener espacios.' };
  }
  if (!/^https?:\/\//i.test(limpio)) {
    return { ok: false, mensaje: 'El enlace debe empezar con https://.' };
  }

  var partes = limpio.match(/^https?:\/\/([^\/?#]+)(\/[^?#]*)?(?:\?([^#]*))?/i);
  if (!partes) {
    return { ok: false, mensaje: 'El enlace no es válido.' };
  }

  var host = String(partes[1] || '').toLowerCase();
  var ruta = String(partes[2] || '').toLowerCase();
  var consulta = String(partes[3] || '');

  if (/(^|\.)drive\.google\.com$/.test(host)) {
    return {
      ok: false,
      mensaje:
        'Ese enlace es de Google Drive y no sirve para incrustar. En Google My Maps pulsa «Compartir» y copia el enlace del mapa.'
    };
  }

  if (!/^(www\.|maps\.)?google\.[a-z]{2,}(\.[a-z]{2,})?$/i.test(host)) {
    return {
      ok: false,
      mensaje: 'El enlace debe pertenecer a Google My Maps (google.com/maps/d/...).'
    };
  }

  if (!/^\/maps\/d\/(?:(?:u\/\d+)\/)?(?:viewer|edit|embed)?\/?$/i.test(ruta)) {
    return {
      ok: false,
      mensaje:
        'El enlace no es de Google My Maps. Abre tu mapa en Google My Maps, pulsa «Compartir» y copia el enlace.'
    };
  }

  // Buscar el identificador del mapa (mid) en la URL.
  var mid = '';
  var pares = consulta.split('&');
  for (var i = 0; i < pares.length; i++) {
    var par = pares[i].split('=');
    var nombre = String(par[0] || '').toLowerCase();
    if (nombre === 'mid') {
      mid = par.slice(1).join('=');
      try {
        mid = decodeURIComponent(mid);
      } catch (error) {
        mid = String(mid || '');
      }
      break;
    }
  }

  mid = String(mid || '').trim();
  if (!mid || !/^[A-Za-z0-9._~-]+$/.test(mid) || mid.length > 500) {
    return {
      ok: false,
      mensaje:
        'El enlace no tiene el identificador del mapa (mid). En Google My Maps pulsa «Compartir» y copia el enlace completo.'
    };
  }

  return {
    ok: true,
    url: limpio,
    mid: mid,
    urlEmbed: 'https://www.google.com/maps/d/embed?mid=' + encodeURIComponent(mid)
  };
}

/**
 * Comprueba si el enlace de inserción de My Maps se puede mostrar en un iframe.
 * Revisa el código de respuesta y las cabeceras que bloquean iframes.
 * Devuelve { puede: true/false, mensaje }.
 */
function comprobarIncrustacionMapa(urlEmbed) {
  try {
    var respuesta = UrlFetchApp.fetch(urlEmbed, {
      muteHttpExceptions: true,
      followRedirects: true
    });
    var codigo = respuesta.getResponseCode();

    if (codigo < 200 || codigo >= 400) {
      return {
        puede: false,
        mensaje:
          'El mapa no respondió bien (' + codigo + '). Revisa que el enlace siga activo y que el mapa esté compartido.'
      };
    }

    var cabeceras = respuesta.getHeaders();
    var xFrame = '';
    var csp = '';
    Object.keys(cabeceras).forEach(function (nombre) {
      var clave = String(nombre).toLowerCase();
      if (clave === 'x-frame-options') {
        xFrame = String(cabeceras[nombre] || '').toLowerCase();
      }
      if (clave === 'content-security-policy') {
        csp = String(cabeceras[nombre] || '').toLowerCase();
      }
    });

    if (xFrame === 'deny' || xFrame === 'sameorigin') {
      return {
        puede: false,
        mensaje:
          'Google no permite mostrar este mapa dentro de otra página. Cambia el mapa a «Cualquier persona con el enlace» o ábrelo directamente en Google My Maps.'
      };
    }
    if (csp && csp.indexOf('frame-ancestors') !== -1) {
      var regla = csp.substring(csp.indexOf('frame-ancestors'));
      var fin = regla.indexOf(';');
      if (fin !== -1) {
        regla = regla.substring(0, fin);
      }
      if (regla.indexOf('*') === -1) {
        return {
          puede: false,
          mensaje:
            'Google no permite mostrar este mapa dentro de otra página. Cambia el mapa a «Cualquier persona con el enlace» o ábrelo directamente en Google My Maps.'
        };
      }
    }

    return { puede: true, mensaje: '' };
  } catch (error) {
    // Si no se pudo comprobar desde el servidor, se intenta mostrar igual.
    return { puede: true, mensaje: '' };
  }
}

/**
 * Lee el enlace del mapa general guardado en la hoja mapa_general.
 * Devuelve { ok, configurado, url, urlEmbed, puedeIncrustar, mensaje }.
 */
function obtenerMapaGeneral() {
  var hojaInfo;
  try {
    hojaInfo = leerFilasConNumero(NOMBRE_HOJA_MAPA_GENERAL);
  } catch (error) {
    return {
      ok: false,
      mensaje:
        'No pude leer la hoja ' + NOMBRE_HOJA_MAPA_GENERAL + '. ' + String(error.message || error)
    };
  }

  var fila = null;
  for (var i = 0; i < hojaInfo.filas.length; i++) {
    if (normalizar(hojaInfo.filas[i].datos.clave) === CLAVE_MAPA_GENERAL) {
      fila = hojaInfo.filas[i];
      break;
    }
  }

  var valor = fila ? String(fila.datos.valor == null ? '' : fila.datos.valor).trim() : '';
  if (!valor) {
    return { ok: true, configurado: false };
  }

  var revision = normalizarEnlaceMyMaps(valor);
  if (!revision.ok) {
    return {
      ok: true,
      configurado: true,
      url: valor,
      urlEmbed: '',
      puedeIncrustar: false,
      mensaje:
        'El enlace guardado en la hoja no es un enlace válido de Google My Maps. Pulsa «Editar enlace» y pega uno correcto.'
    };
  }

  var comprobacion = comprobarIncrustacionMapa(revision.urlEmbed);
  return {
    ok: true,
    configurado: true,
    url: revision.url,
    urlEmbed: revision.urlEmbed,
    puedeIncrustar: comprobacion.puede,
    mensaje: comprobacion.puede ? '' : comprobacion.mensaje
  };
}

/**
 * Lee solo el enlace del mapa general guardado en la hoja mapa_general,
 * sin comprobar la incrustación. Sirve para armar el enlace
 * "Ver en Google Maps" de un territorio.
 * Devuelve { ok, configurado, valido, url, mid, urlEmbed, mensaje }.
 */
function obtenerEnlaceMapaGeneral() {
  var hojaInfo;
  try {
    hojaInfo = leerFilasConNumero(NOMBRE_HOJA_MAPA_GENERAL);
  } catch (error) {
    return {
      ok: false,
      mensaje:
        'No pude leer la hoja ' + NOMBRE_HOJA_MAPA_GENERAL + '. ' + String(error.message || error)
    };
  }

  var fila = null;
  for (var i = 0; i < hojaInfo.filas.length; i++) {
    if (normalizar(hojaInfo.filas[i].datos.clave) === CLAVE_MAPA_GENERAL) {
      fila = hojaInfo.filas[i];
      break;
    }
  }

  var valor = fila ? String(fila.datos.valor == null ? '' : fila.datos.valor).trim() : '';
  if (!valor) {
    return { ok: true, configurado: false, valido: false, url: '', mid: '', urlEmbed: '' };
  }

  var revision = normalizarEnlaceMyMaps(valor);
  if (!revision.ok) {
    return {
      ok: true,
      configurado: true,
      valido: false,
      url: valor,
      mid: '',
      urlEmbed: '',
      mensaje: revision.mensaje
    };
  }

  return {
    ok: true,
    configurado: true,
    valido: true,
    url: revision.url,
    mid: revision.mid,
    urlEmbed: revision.urlEmbed,
    mensaje: ''
  };
}

/**
 * Guarda o actualiza el enlace del mapa general.
 * datos = { enlace, token }
 * - Valida la sesión en el servidor.
 * - Valida que el enlace sea de Google My Maps y guarda solo la URL.
 * - Actualiza la fila con Clave = mapa_general. No crea duplicados.
 */
function guardarMapaGeneral(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var revision = normalizarEnlaceMyMaps(datos.enlace);
  if (!revision.ok) {
    return revision;
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaInfo = leerFilasConNumero(NOMBRE_HOJA_MAPA_GENERAL);
    var encabezados = hojaInfo.encabezados;
    var colClave = encabezados.indexOf('clave');
    var colValor = encabezados.indexOf('valor');

    if (colClave === -1 || colValor === -1) {
      return {
        ok: false,
        mensaje: 'La hoja ' + NOMBRE_HOJA_MAPA_GENERAL + ' necesita las columnas "Clave" y "Valor".'
      };
    }

    var filasClave = hojaInfo.filas.filter(function (fila) {
      return normalizar(fila.datos.clave) === CLAVE_MAPA_GENERAL;
    });

    if (filasClave.length) {
      // Actualizar la primera fila existente.
      hojaInfo.hoja.getRange(filasClave[0].numeroFila, colValor + 1).setValue(revision.url);
      // Quitar filas repetidas con la misma clave, si las hubiera.
      for (var i = filasClave.length - 1; i >= 1; i--) {
        hojaInfo.hoja.deleteRow(filasClave[i].numeroFila);
      }
    } else {
      hojaInfo.hoja.appendRow(
        nuevaFila(encabezados, { clave: CLAVE_MAPA_GENERAL, valor: revision.url })
      );
    }

    var comprobacion = comprobarIncrustacionMapa(revision.urlEmbed);
    return {
      ok: true,
      creado: !filasClave.length,
      mensaje: 'Mapa general guardado.',
      url: revision.url,
      urlEmbed: revision.urlEmbed,
      puedeIncrustar: comprobacion.puede,
      avisoIncrustacion: comprobacion.puede ? '' : comprobacion.mensaje
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}

/**
 * Quita la configuración del mapa general.
 * datos = { token }
 * Solo borra la fila con Clave = mapa_general de la hoja mapa_general.
 * No toca territorios ni coordenadas.
 */
function quitarMapaGeneral(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaInfo = leerFilasConNumero(NOMBRE_HOJA_MAPA_GENERAL);
    var filasClave = hojaInfo.filas.filter(function (fila) {
      return normalizar(fila.datos.clave) === CLAVE_MAPA_GENERAL;
    });

    for (var i = filasClave.length - 1; i >= 0; i--) {
      hojaInfo.hoja.deleteRow(filasClave[i].numeroFila);
    }

    return {
      ok: true,
      quitado: filasClave.length > 0,
      mensaje: filasClave.length
        ? 'Mapa general quitado. Los territorios y sus coordenadas no se tocaron.'
        : 'No había un mapa general configurado.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}
/* ============================================================
   Administrar hermanos
   ============================================================
   Hoja: HERMANOS
   Columnas: ID | Nombre | Activo (SI / NO)
   No se cambia la estructura de la hoja.
   ============================================================ */

/**
 * Revisa si el valor de Activo cuenta como activo.
 * Solo las variantes de "SI" son activas.
 */
function esHermanoActivo(valor) {
  var texto = normalizar(valor);
  return texto === 'si' || texto === '1' || texto === 'true' || texto === 'activo' || texto === 'x';
}

/**
 * Normaliza el estado Activo a "SI" o "NO".
 */
function textoActivoHermano(valor) {
  return esHermanoActivo(valor) ? 'SI' : 'NO';
}

/**
 * Quita espacios repetidos y deja el texto listo para comparar nombres.
 */
function nombreParaComparar(texto) {
  return normalizar(texto).replace(/\s+/g, ' ');
}

/**
 * Lista todos los hermanos de la hoja HERMANOS.
 * Devuelve { ok: true, filas: [{ id, nombre, activo }], total }.
 */
function obtenerHermanos() {
  var hojaInfo;
  try {
    hojaInfo = leerFilasConNumero(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return {
      ok: false,
      mensaje:
        'No pude leer la hoja ' + NOMBRE_HOJA_HERMANOS + '. ' + String(error.message || error)
    };
  }

  var encabezados = hojaInfo.encabezados;
  if (
    encabezados.indexOf('id') === -1 ||
    encabezados.indexOf('nombre') === -1 ||
    encabezados.indexOf('activo') === -1
  ) {
    return {
      ok: false,
      mensaje: 'La hoja ' + NOMBRE_HOJA_HERMANOS + ' necesita las columnas "ID", "Nombre" y "Activo".'
    };
  }

  var filas = hojaInfo.filas.map(function (fila) {
    return {
      id: String(fila.datos.id == null ? '' : fila.datos.id).trim(),
      nombre: String(fila.datos.nombre == null ? '' : fila.datos.nombre).trim(),
      activo: textoActivoHermano(fila.datos.activo)
    };
  });

  filas.sort(function (a, b) {
    var na = Number(a.id);
    var nb = Number(b.id);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) {
      return na - nb;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return { ok: true, filas: filas, total: filas.length };
}

/**
 * Crea un hermano nuevo o actualiza uno existente.
 * - Valida la sesión en el servidor.
 * - Genera el ID automático al crear.
 * - Nombre obligatorio y sin duplicados (sin importar mayúsculas ni acentos).
 * - Activo se guarda como "SI" o "NO".
 * datos = { id, nombre, activo, token }
 */
function guardarHermano(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var idTexto = String(datos.id == null ? '' : datos.id).trim();
  var nombre = String(datos.nombre == null ? '' : datos.nombre).trim().replace(/\s+/g, ' ');
  var activo = textoActivoHermano(datos.activo == null ? 'SI' : datos.activo);

  if (!nombre) {
    return { ok: false, mensaje: 'Escribe el nombre del hermano.' };
  }
  if (nombre.length > 150) {
    return { ok: false, mensaje: 'El nombre es demasiado largo (máximo 150 caracteres).' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaInfo = leerFilasConNumero(NOMBRE_HOJA_HERMANOS);
    var encabezados = hojaInfo.encabezados;
    var colId = encabezados.indexOf('id');
    var colNombre = encabezados.indexOf('nombre');
    var colActivo = encabezados.indexOf('activo');

    if (colId === -1 || colNombre === -1 || colActivo === -1) {
      return {
        ok: false,
        mensaje:
          'La hoja ' + NOMBRE_HOJA_HERMANOS + ' necesita las columnas "ID", "Nombre" y "Activo".'
      };
    }

    var nombreBuscado = nombreParaComparar(nombre);
    var repetido = hojaInfo.filas.some(function (fila) {
      if (idTexto && normalizar(fila.datos.id) === normalizar(idTexto)) {
        return false; // Es el mismo hermano que se está editando.
      }
      return nombreParaComparar(fila.datos.nombre) === nombreBuscado;
    });
    if (repetido) {
      return { ok: false, mensaje: 'Ya existe un hermano con ese nombre.' };
    }

    if (!idTexto) {
      // Hermano nuevo: ID automático.
      var nuevoId = siguienteId(hojaInfo.filas);
      var filaNueva = nuevaFila(encabezados, {
        id: nuevoId,
        nombre: nombre,
        activo: activo
      });
      hojaInfo.hoja.appendRow(filaNueva);

      return {
        ok: true,
        id: String(nuevoId),
        creado: true,
        mensaje:
          'Hermano ' + nombre + ' guardado' + (activo === 'SI' ? '.' : ' como inactivo (NO).')
      };
    }

    // Editar un hermano existente.
    var hermano = buscarPorId(hojaInfo.filas, idTexto);
    if (!hermano) {
      return { ok: false, mensaje: 'No encontré ese hermano.' };
    }

    hojaInfo.hoja.getRange(hermano.numeroFila, colNombre + 1).setValue(nombre);
    hojaInfo.hoja.getRange(hermano.numeroFila, colActivo + 1).setValue(activo);

    return {
      ok: true,
      id: idTexto,
      creado: false,
      mensaje: 'Hermano ' + nombre + ' actualizado. Activo: ' + activo + '.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}

/**
 * Elimina un hermano si no tiene asignaciones registradas.
 * - Valida la sesión en el servidor.
 * - Si tiene asignaciones (activas o del historial), no elimina
 *   y recomienda desactivarlo.
 * datos = { id, token }
 */
function eliminarHermano(datos) {
  datos = datos || {};

  if (!sesionValida(datos.token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var idTexto = String(datos.id == null ? '' : datos.id).trim();
  if (!idTexto) {
    return { ok: false, mensaje: 'Falta el hermano que se va a eliminar.' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(10000)) {
    return { ok: false, mensaje: 'La hoja está ocupada. Inténtalo otra vez en un momento.' };
  }

  try {
    var hojaHermanos = leerFilasConNumero(NOMBRE_HOJA_HERMANOS);
    var hermano = buscarPorId(hojaHermanos.filas, idTexto);
    if (!hermano) {
      return { ok: false, mensaje: 'No encontré ese hermano.' };
    }

    var hojaAsignaciones = leerFilasConNumero(NOMBRE_HOJA_ASIGNACIONES);
    var tieneAsignaciones = hojaAsignaciones.filas.some(function (fila) {
      return normalizar(fila.datos.hermanoid) === normalizar(idTexto);
    });

    if (tieneAsignaciones) {
      return {
        ok: false,
        tieneAsignaciones: true,
        mensaje:
          'No se puede eliminar este hermano porque tiene asignaciones registradas. Te recomiendo desactivarlo (Activo = NO) para conservar el historial.'
      };
    }

    hojaHermanos.hoja.deleteRow(hermano.numeroFila);

    var nombre = String(hermano.datos.nombre == null ? '' : hermano.datos.nombre).trim();
    return {
      ok: true,
      mensaje: 'Hermano ' + (nombre || '') + ' eliminado.'
    };
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  } finally {
    bloqueo.releaseLock();
  }
}
