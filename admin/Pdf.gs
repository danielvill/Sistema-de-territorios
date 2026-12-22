/**
 * Pdf.gs
 * Módulo PDF: datos del Registro de Asignación de Territorio (S-13),
 * configuración de la carpeta de Google Drive y guardado opcional del PDF.
 *
 * No lee ni modifica encabezados de las hojas existentes.
 * El ID de la carpeta principal se guarda en las propiedades del script
 * (PropertiesService), no en el código.
 */

var NOMBRE_PROPIEDAD_CARPETA_PDF = 'pdf_carpeta_drive_id';
var PREFIJO_SUBCARPETA_PDF = 'Documentos generados año ';
var PREFIJO_ARCHIVO_PDF = 'Registro_Territorios_';
var LIMITE_BYTES_PDF = 10 * 1024 * 1024; // 10 MB

/* ============================================================
   Datos para el módulo PDF
   ============================================================ */

/**
 * Revisa que la sesión sea válida antes de cualquier acción del módulo PDF.
 */
function sesionPdfValida_(datos) {
  datos = datos || {};
  if (!sesionValida(datos.token)) {
    return false;
  }
  return true;
}

/**
 * Opciones del módulo PDF:
 * - Años de servicio disponibles (de ASIGNACIONES y el año actual).
 * - Territorios registrados (para el filtro "Todos" o uno específico).
 * - Estado de la carpeta principal configurada en Drive.
 * datos = { token }
 */
function obtenerOpcionesPdf(datos) {
  datos = datos || {};
  if (!sesionPdfValida_(datos)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var territorios;
  var asignaciones;

  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    asignaciones = leerTabla(NOMBRE_HOJA_ASIGNACIONES);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var aniosMap = {};
  asignaciones.forEach(function (fila) {
    var anio = anioDeCelda(fila.anoservicio);
    if (/^\d{4}$/.test(anio)) {
      aniosMap[anio] = true;
    }
  });

  var anioActual = String(new Date().getFullYear());
  aniosMap[anioActual] = true;

  var anios = Object.keys(aniosMap).sort(function (a, b) {
    return Number(b) - Number(a);
  });

  var listaTerritorios = territorios
    .map(function (territorio) {
      return {
        id: textoLimpio(territorio.id),
        numero: textoLimpio(territorio.numeroterritorio),
        nombre: textoLimpio(territorio.nombre)
      };
    })
    .filter(function (territorio) {
      return territorio.id !== '';
    });

  listaTerritorios.sort(compararTerritoriosPdf_);

  var configuracion = leerConfiguracionPdf_();

  return {
    ok: true,
    anioActual: anioActual,
    anios: anios,
    territorios: listaTerritorios,
    carpetaConfigurada: configuracion.configurada,
    carpetaValida: configuracion.valida,
    carpetaId: configuracion.carpetaId,
    carpetaNombre: configuracion.carpetaNombre,
    carpetaMensaje: configuracion.mensaje
  };
}

/**
 * Ordena territorios por número (numérico si se puede) y después por ID.
 */
function compararTerritoriosPdf_(a, b) {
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
  var idA = Number(a.id);
  var idB = Number(b.id);
  if (!isNaN(idA) && !isNaN(idB) && idA !== idB) {
    return idA - idB;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Datos del documento para un año de servicio.
 * datos = { token, anio, territorioId }
 * - anio: año de servicio (AAAA).
 * - territorioId: vacío o "todos" = todos los territorios.
 * Devuelve territorios en orden, con sus asignaciones del periodo
 * ordenadas por fecha de asignación y la última fecha de completado.
 */
function generarDatosPdf(datos) {
  datos = datos || {};
  if (!sesionPdfValida_(datos)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var anio = String(datos.anio == null ? '' : datos.anio).trim();
  if (!/^\d{4}$/.test(anio)) {
    return { ok: false, mensaje: 'Elige un año de servicio válido.' };
  }

  var filtroId = String(datos.territorioId == null ? '' : datos.territorioId).trim();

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

  // Asignaciones del periodo agrupadas por TerritorioID.
  var porTerritorio = {};
  var totalPeriodo = 0;

  asignaciones.forEach(function (fila) {
    if (anioDeCelda(fila.anoservicio) !== anio) {
      return;
    }
    var territorioId = textoLimpio(fila.territorioid);
    if (!territorioId) {
      return;
    }
    if (!porTerritorio[territorioId]) {
      porTerritorio[territorioId] = [];
    }
    porTerritorio[territorioId].push(fila);
    totalPeriodo++;
  });

  if (!totalPeriodo) {
    return {
      ok: true,
      sinDatos: true,
      anio: anio,
      mensaje: 'No hay asignaciones registradas para el año de servicio ' + anio + '.'
    };
  }

  var base = territorios
    .map(function (territorio) {
      return {
        id: textoLimpio(territorio.id),
        numero: textoLimpio(territorio.numeroterritorio),
        nombre: textoLimpio(territorio.nombre)
      };
    })
    .filter(function (territorio) {
      return territorio.id !== '';
    });

  base.sort(compararTerritoriosPdf_);

  var territorioFiltro = null;
  if (filtroId) {
    territorioFiltro =
      base.filter(function (territorio) {
        return normalizar(territorio.id) === normalizar(filtroId);
      })[0] || null;

    if (!territorioFiltro) {
      return { ok: false, mensaje: 'No encontré el territorio seleccionado.' };
    }
    base = [territorioFiltro];
  }

  var resultado = [];
  var totalAsignaciones = 0;

  base.forEach(function (territorio) {
    var filas = porTerritorio[territorio.id] || [];
    if (!filas.length && filtroId) {
      return;
    }

    var listaAsignaciones = filas.map(function (fila) {
      var hermano = buscarDatosPorId(hermanos, fila.hermanoid);
      return {
        id: textoLimpio(fila.id),
        hermano: hermano ? textoLimpio(hermano.nombre) : '',
        fechaAsignacion: fechaISODeCelda(fila.fechaasignacion),
        fechaCompletado: fechaISODeCelda(fila.fechacompletado)
      };
    });

    listaAsignaciones.sort(function (a, b) {
      if (a.fechaAsignacion !== b.fechaAsignacion) {
        if (!a.fechaAsignacion) {
          return 1;
        }
        if (!b.fechaAsignacion) {
          return -1;
        }
        return a.fechaAsignacion < b.fechaAsignacion ? -1 : 1;
      }
      var idA = Number(a.id);
      var idB = Number(b.id);
      if (!isNaN(idA) && !isNaN(idB) && idA !== idB) {
        return idA - idB;
      }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    var ultimaCompletado = '';
    listaAsignaciones.forEach(function (asignacion) {
      if (asignacion.fechaCompletado && asignacion.fechaCompletado > ultimaCompletado) {
        ultimaCompletado = asignacion.fechaCompletado;
      }
    });

    totalAsignaciones += listaAsignaciones.length;

    resultado.push({
      id: territorio.id,
      numero: territorio.numero,
      nombre: territorio.nombre,
      ultimaCompletado: ultimaCompletado,
      asignaciones: listaAsignaciones
    });
  });

  if (!totalAsignaciones) {
    return {
      ok: true,
      sinDatos: true,
      anio: anio,
      mensaje: filtroId
        ? 'El territorio seleccionado no tiene asignaciones registradas en el año de servicio ' + anio + '.'
        : 'No hay asignaciones registradas para el año de servicio ' + anio + '.'
    };
  }

  return {
    ok: true,
    sinDatos: false,
    anio: anio,
    anioActual: String(new Date().getFullYear()),
    territorioFiltro: territorioFiltro
      ? {
          id: territorioFiltro.id,
          numero: territorioFiltro.numero,
          nombre: territorioFiltro.nombre
        }
      : null,
    totalTerritorios: resultado.length,
    totalAsignaciones: totalAsignaciones,
    territorios: resultado
  };
}

/* ============================================================
   Configuración de Google Drive
   ============================================================ */

/**
 * Lee el ID de la carpeta principal guardado en las propiedades del script.
 */
function obtenerIdCarpetaPdf_() {
  try {
    return String(
      PropertiesService.getScriptProperties().getProperty(NOMBRE_PROPIEDAD_CARPETA_PDF) || ''
    ).trim();
  } catch (error) {
    return '';
  }
}

/**
 * Acepta el ID de la carpeta o el enlace completo de Google Drive.
 */
function extraerIdCarpetaPdf_(texto) {
  var limpio = String(texto == null ? '' : texto).trim();
  if (!limpio) {
    return '';
  }
  var enlace = limpio.match(/folders\/([A-Za-z0-9_-]+)/);
  if (enlace) {
    limpio = enlace[1];
  }
  limpio = limpio.replace(/[?#].*$/, '').trim();
  return limpio;
}

/**
 * Revisa que la carpeta exista, no esté en la papelera y tenga permisos
 * de escritura para el usuario que ejecuta el script.
 * Devuelve { ok: true, carpeta, nombre } o { ok: false, mensaje }.
 */
function revisarCarpetaPdf_(idCarpeta) {
  var id = String(idCarpeta == null ? '' : idCarpeta).trim();
  if (!id) {
    return { ok: false, mensaje: 'Escribe el ID de la carpeta principal de Google Drive.' };
  }
  if (!/^[A-Za-z0-9_-]{8,}$/.test(id)) {
    return { ok: false, mensaje: 'El ID de la carpeta no es válido.' };
  }

  var carpeta;
  try {
    carpeta = DriveApp.getFolderById(id);
  } catch (error) {
    return {
      ok: false,
      mensaje:
        'No encontré una carpeta de Google Drive con ese ID, o no tengo permiso para verla.'
    };
  }

  try {
    if (carpeta.isTrashed()) {
      return { ok: false, mensaje: 'La carpeta está en la papelera de Google Drive.' };
    }
  } catch (error) {
    // Si no se puede revisar la papelera, se sigue con las otras revisiones.
  }

  var puedeEscribir = false;

  try {
    var editores = carpeta.getEditors();
    if (editores && editores.length > 0) {
      puedeEscribir = true;
    }
  } catch (error) {
    puedeEscribir = false;
  }

  if (!puedeEscribir) {
    try {
      var permiso = carpeta.getAccess(Session.getEffectiveUser());
      if (
        permiso == DriveApp.Permission.EDIT ||
        permiso == DriveApp.Permission.OWNER ||
        permiso == DriveApp.Permission.ORGANIZER ||
        permiso == DriveApp.Permission.FILE_ORGANIZER
      ) {
        puedeEscribir = true;
      }
    } catch (error) {
      puedeEscribir = false;
    }
  }

  if (!puedeEscribir) {
    return {
      ok: false,
      mensaje:
        'La carpeta existe, pero no tengo permisos de escritura. Compártela con permiso de edición o usa otra carpeta.'
    };
  }

  var nombre = '';
  try {
    nombre = carpeta.getName();
  } catch (error) {
    nombre = '';
  }

  return { ok: true, carpeta: carpeta, nombre: nombre };
}

/**
 * Devuelve el estado de la configuración guardada.
 */
function leerConfiguracionPdf_() {
  var id = obtenerIdCarpetaPdf_();
  if (!id) {
    return {
      ok: true,
      configurado: false,
      configurada: false,
      valida: false,
      carpetaId: '',
      carpetaNombre: '',
      mensaje: ''
    };
  }

  var revision = revisarCarpetaPdf_(id);
  if (!revision.ok) {
    return {
      ok: true,
      configurado: true,
      configurada: true,
      valida: false,
      carpetaId: id,
      carpetaNombre: '',
      mensaje: revision.mensaje
    };
  }

  return {
    ok: true,
    configurado: true,
    configurada: true,
    valida: true,
    carpetaId: id,
    carpetaNombre: revision.nombre,
    mensaje: ''
  };
}

/**
 * Lee la configuración actual de la carpeta principal.
 * datos = { token }
 */
function obtenerConfiguracionPdf(datos) {
  datos = datos || {};
  if (!sesionPdfValida_(datos)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }
  return leerConfiguracionPdf_();
}

/**
 * Guarda o actualiza el ID de la carpeta principal en Drive.
 * datos = { token, carpetaId }
 * Valida que la carpeta exista y tenga permisos de escritura.
 */
function guardarConfiguracionPdf(datos) {
  datos = datos || {};
  if (!sesionPdfValida_(datos)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var id = extraerIdCarpetaPdf_(datos.carpetaId);
  var revision = revisarCarpetaPdf_(id);
  if (!revision.ok) {
    return { ok: false, mensaje: revision.mensaje };
  }

  try {
    PropertiesService.getScriptProperties().setProperty(NOMBRE_PROPIEDAD_CARPETA_PDF, id);
  } catch (error) {
    return {
      ok: false,
      mensaje: 'No pude guardar la configuración. ' + String(error.message || error)
    };
  }

  return {
    ok: true,
    carpetaId: id,
    carpetaNombre: revision.nombre,
    mensaje: 'Carpeta principal guardada: ' + (revision.nombre || id) + '.'
  };
}

/* ============================================================
   Guardar el PDF en Google Drive
   ============================================================ */

/**
 * Revisa si una carpeta ya tiene un archivo con ese nombre (sin contar papelera).
 */
function existeArchivoEnCarpetaPdf_(carpeta, nombre) {
  try {
    var archivos = carpeta.getFilesByName(nombre);
    while (archivos.hasNext()) {
      var archivo = archivos.next();
      var enPapelera = false;
      try {
        enPapelera = archivo.isTrashed();
      } catch (error) {
        enPapelera = false;
      }
      if (!enPapelera) {
        return true;
      }
    }
  } catch (error) {
    return false;
  }
  return false;
}

/**
 * Busca una subcarpeta por nombre (sin contar papelera) o la crea.
 */
function obtenerOCrearSubcarpetaPdf_(carpetaPadre, nombre) {
  try {
    var carpetas = carpetaPadre.getFoldersByName(nombre);
    while (carpetas.hasNext()) {
      var carpeta = carpetas.next();
      var enPapelera = false;
      try {
        enPapelera = carpeta.isTrashed();
      } catch (error) {
        enPapelera = false;
      }
      if (!enPapelera) {
        return { carpeta: carpeta, creada: false };
      }
    }
  } catch (error) {
    // Si no se pudo buscar, se intenta crear.
  }

  var nueva = carpetaPadre.createFolder(nombre);
  return { carpeta: nueva, creada: true };
}

/**
 * Arma un nombre que no exista en la subcarpeta.
 * Primero usa Registro_Territorios_2026.pdf.
 * Si ya existe, agrega fecha y hora del servidor (hora de Ecuador).
 */
function nombreArchivoPdfDisponible_(carpeta, anio) {
  var base = PREFIJO_ARCHIVO_PDF + anio + '.pdf';
  if (!existeArchivoEnCarpetaPdf_(carpeta, base)) {
    return base;
  }

  var zona = Session.getScriptTimeZone() || 'America/Guayaquil';
  var marca = Utilities.formatDate(new Date(), zona, 'yyyy-MM-dd_HH-mm-ss');
  var conFecha = PREFIJO_ARCHIVO_PDF + anio + '_' + marca + '.pdf';

  if (!existeArchivoEnCarpetaPdf_(carpeta, conFecha)) {
    return conFecha;
  }

  var contador = 2;
  while (existeArchivoEnCarpetaPdf_(carpeta, PREFIJO_ARCHIVO_PDF + anio + '_' + marca + '_' + contador + '.pdf')) {
    contador++;
  }
  return PREFIJO_ARCHIVO_PDF + anio + '_' + marca + '_' + contador + '.pdf';
}

/**
 * Guarda una copia del PDF generado en Google Drive.
 * datos = { token, anio, pdfBase64 }
 * - Valida la sesión.
 * - Valida la carpeta principal y los permisos.
 * - Usa o crea la subcarpeta "Documentos generados año <año>".
 * - No sobrescribe archivos anteriores: si el nombre existe, agrega fecha y hora.
 * - No cambia los permisos del archivo (no se comparte públicamente).
 */
function guardarPdfEnDrive(datos) {
  datos = datos || {};
  if (!sesionPdfValida_(datos)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }

  var anio = String(datos.anio == null ? '' : datos.anio).trim();
  if (!/^\d{4}$/.test(anio)) {
    return { ok: false, mensaje: 'El año de servicio no es válido.' };
  }

  var pdfBase64 = String(datos.pdfBase64 == null ? '' : datos.pdfBase64).trim();
  var prefijo = 'data:application/pdf;base64,';
  if (pdfBase64.indexOf(prefijo) === 0) {
    pdfBase64 = pdfBase64.substring(prefijo.length);
  }
  if (!pdfBase64) {
    return { ok: false, mensaje: 'No hay un documento PDF para guardar.' };
  }
  if (pdfBase64.length > Math.ceil(LIMITE_BYTES_PDF * 1.4)) {
    return { ok: false, mensaje: 'El documento es demasiado grande para guardarlo (máximo 10 MB).' };
  }

  var idCarpeta = obtenerIdCarpetaPdf_();
  if (!idCarpeta) {
    return {
      ok: false,
      codigo: 'SIN_CONFIGURACION',
      mensaje:
        'Primero configura el ID de la carpeta principal en «Configuración de Google Drive».'
    };
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(pdfBase64);
  } catch (error) {
    return { ok: false, mensaje: 'El documento PDF no es válido.' };
  }

  if (
    !bytes ||
    bytes.length < 5 ||
    bytes[0] != 0x25 ||
    bytes[1] != 0x50 ||
    bytes[2] != 0x44 ||
    bytes[3] != 0x46 ||
    bytes[4] != 0x2d
  ) {
    return { ok: false, mensaje: 'El documento PDF no es válido.' };
  }
  if (bytes.length > LIMITE_BYTES_PDF) {
    return { ok: false, mensaje: 'El documento es demasiado grande para guardarlo (máximo 10 MB).' };
  }

  var bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(15000)) {
    return { ok: false, mensaje: 'Google Drive está ocupado. Inténtalo otra vez en un momento.' };
  }

  try {
    var revision = revisarCarpetaPdf_(idCarpeta);
    if (!revision.ok) {
      return { ok: false, codigo: 'SIN_CONFIGURACION', mensaje: revision.mensaje };
    }
    var carpetaPrincipal = revision.carpeta;

    var nombreSubcarpeta = PREFIJO_SUBCARPETA_PDF + anio;
    var subcarpetaInfo = obtenerOCrearSubcarpetaPdf_(carpetaPrincipal, nombreSubcarpeta);
    var subcarpeta = subcarpetaInfo.carpeta;

    var nombreArchivo = nombreArchivoPdfDisponible_(subcarpeta, anio);
    var blob = Utilities.newBlob(bytes, 'application/pdf', nombreArchivo);
    var archivo = subcarpeta.createFile(blob);

    return {
      ok: true,
      mensaje: 'Documento guardado correctamente',
      nombreArchivo: archivo.getName(),
      anio: anio,
      carpetaPrincipal: revision.nombre || carpetaPrincipal.getName(),
      carpetaNombre: subcarpeta.getName(),
      carpetaUrl: subcarpeta.getUrl(),
      archivoUrl: archivo.getUrl(),
      archivoId: archivo.getId(),
      carpetaId: subcarpeta.getId(),
      subcarpetaCreada: subcarpetaInfo.creada
    };
  } catch (error) {
    return {
      ok: false,
      mensaje: 'No pude guardar el documento en Google Drive. ' + String(error.message || error)
    };
  } finally {
    bloqueo.releaseLock();
  }
}
