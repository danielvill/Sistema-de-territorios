/**
 * Asignaciones.gs
 * Asignaciones de territorios, completado e historial.
 */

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
 * - Guarda el año de la fecha de asignación en AñoServicio.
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
    // El año de servicio sale de la fecha de asignación elegida (AAAA-MM-DD).
    var anioServicio = Number(fecha.substring(0, 4));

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
        anioServicio: String(fila.anoservicio == null ? '' : fila.anoservicio).trim(),
        coordenadas: territorio
          ? String(territorio.coordenadas == null ? '' : territorio.coordenadas).trim()
          : '',
        urlMapa: territorio
          ? urlMapaDeTerritorio(territorio.linkmapa, territorio.coordenadas)
          : ''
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
 * - Valida la sesión en el servidor.
 * - Escribe la fecha de completado (o la de hoy si no se indica) en FechaCompletado.
 * - Cambia el Estado del territorio a DISPONIBLE.
 * - La fila de ASIGNACIONES se queda: es el historial.
 * - No permite una fecha anterior a la fecha de asignación.
 * - No completa dos veces la misma asignación.
 * Se usa desde Asignaciones y desde Marcar Territorio.
 */
function completarAsignacion(asignacionId, fechaCompletado, token) {
  if (!sesionValida(token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var id = String(asignacionId == null ? '' : asignacionId).trim();

  if (!id) {
    return { ok: false, mensaje: 'Falta la asignación que se va a completar.' };
  }

  var fechaPedida = String(fechaCompletado == null ? '' : fechaCompletado).trim();
  var fechaFinal = fechaPedida || fechaDeHoy();
  if (!esFechaValida(fechaFinal)) {
    return { ok: false, mensaje: 'La fecha de completado no es válida.' };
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

    var fechaAsignacion = fechaISODeCelda(asignacion.datos.fechaasignacion);
    if (fechaAsignacion && fechaFinal < fechaAsignacion) {
      return {
        ok: false,
        mensaje: 'La fecha de completado no puede ser anterior a la fecha de asignación.'
      };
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
      .setValue(fechaFinal);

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

