/**
 * MarcarTerritorio.gs
 * Interfaz privada para marcar como completadas las asignaciones activas.
 * - Solo consulta asignaciones activas y reutiliza completarAsignacion (Asignaciones.gs).
 * - No crea asignaciones, no edita hermanos ni territorios.
 */

/**
 * Asignaciones activas con los datos del territorio para el botón Ver mapa.
 * Requiere una sesión válida: token.
 * Devuelve { ok: true, asignaciones: [...] } o { ok: false, mensaje }.
 */
function obtenerAsignacionesMarcar(token) {
  if (!sesionValida(token)) {
    return { ok: false, mensaje: 'Tu sesión terminó. Vuelve a entrar.' };
  }
  return obtenerAsignacionesActivas();
}
