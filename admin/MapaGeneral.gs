/**
 * MapaGeneral.gs
 * Configuración del mapa general (Google My Maps) en hoja mapa_general.
 */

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
