/**
 * Dashboard.gs
 * Resumen y datos del panel principal.
 */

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

