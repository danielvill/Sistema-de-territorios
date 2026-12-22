/**
 * Utilidades.gs
 * Acceso a hojas, normalización, fechas, IDs y utilidades compartidas.
 */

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

