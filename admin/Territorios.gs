/**
 * Territorios.gs
 * CRUD de territorios, validación/eliminación segura y validación GeoJSON/KML.
 */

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

