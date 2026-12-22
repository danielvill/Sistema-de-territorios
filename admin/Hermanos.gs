/**
 * Hermanos.gs
 * CRUD de hermanos y validaciones de eliminación.
 */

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

