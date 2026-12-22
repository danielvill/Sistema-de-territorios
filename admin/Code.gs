/**
 * Sistema de Territorios — Google Apps Script
 * Archivo principal: configuración, punto de entrada web e inclusión de plantillas.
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
 * Sirve Index.html como plantilla para poder incluir archivos HTML parciales.
 */
function doGet(e) {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(NOMBRE_APP)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Incluye un archivo HTML dentro de una plantilla.
 * Uso en HTML: <?!= incluir('Styles') ?>
 */
function incluir(nombre) {
  return HtmlService.createHtmlOutputFromFile(nombre).getContent();
}
