/**
 * Landing.gs
 * Datos públicos de solo lectura para la landing page.
 * No modifica hojas, no expone contraseñas ni tokens y no permite escrituras.
 */

/**
 * Datos públicos de la landing page:
 * contadores, territorios disponibles, asignaciones activas,
 * últimos territorios completados y mapa general.
 * Devuelve { ok: true, ... } o { ok: false, mensaje }.
 */
function obtenerDatosLanding() {
  var territorios;
  var asignaciones;
  var hermanos;

  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
    asignaciones = leerTabla(NOMBRE_HOJA_ASIGNACIONES);
    hermanos = leerTabla(NOMBRE_HOJA_HERMANOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var totalTerritorios = territorios.length;
  var totalDisponibles = 0;
  var totalAsignados = 0;
  var territoriosPorId = {};
  var listaDisponibles = [];

  territorios.forEach(function (territorio) {
    var estado = textoLimpio(territorio.estado);
    if (normalizar(estado) === 'asignado') {
      totalAsignados++;
    } else if (normalizar(estado) === 'disponible') {
      totalDisponibles++;
    }

    var linkMapa = textoLimpio(territorio.linkmapa);
    var coordenadas = textoLimpio(territorio.coordenadas);
    var registro = {
      id: textoLimpio(territorio.id),
      numero: textoLimpio(territorio.numeroterritorio),
      nombre: textoLimpio(territorio.nombre),
      estado: estado,
      urlMapa: urlMapaDeTerritorio(linkMapa, coordenadas)
    };

    territoriosPorId[normalizar(registro.id)] = registro;

    if (normalizar(estado) === 'disponible') {
      listaDisponibles.push(registro);
    }
  });

  listaDisponibles.sort(compararTerritoriosLanding);

  var nombresHermanos = {};
  hermanos.forEach(function (hermano) {
    nombresHermanos[normalizar(textoLimpio(hermano.id))] = textoLimpio(hermano.nombre);
  });

  var asignacionesActivas = [];
  var completados = [];

  asignaciones.forEach(function (fila) {
    var territorio = territoriosPorId[normalizar(textoLimpio(fila.territorioid))] || null;
    var completada = textoLimpio(fila.fechacompletado) !== '';
    var registro = {
      id: textoLimpio(fila.id),
      territorioId: textoLimpio(fila.territorioid),
      numero: territorio ? territorio.numero : '',
      nombreTerritorio: territorio ? territorio.nombre : '',
      hermano: nombresHermanos[normalizar(textoLimpio(fila.hermanoid))] || '',
      fechaAsignacion: fechaISODeCelda(fila.fechaasignacion) || textoLimpio(fila.fechaasignacion),
      urlMapa: territorio ? territorio.urlMapa : ''
    };

    if (!completada) {
      asignacionesActivas.push(registro);
    } else {
      registro.fechaCompletado =
        fechaISODeCelda(fila.fechacompletado) || textoLimpio(fila.fechacompletado);
      registro.anioServicio = anioDeCelda(fila.anoservicio);
      completados.push(registro);
    }
  });

  // Primero la asignación más reciente.
  asignacionesActivas.sort(function (a, b) {
    if (a.fechaAsignacion !== b.fechaAsignacion) {
      return a.fechaAsignacion < b.fechaAsignacion ? 1 : -1;
    }
    return Number(b.id) - Number(a.id);
  });

  // Primero el completado más reciente.
  completados.sort(function (a, b) {
    if (a.fechaCompletado !== b.fechaCompletado) {
      return a.fechaCompletado < b.fechaCompletado ? 1 : -1;
    }
    return Number(b.id) - Number(a.id);
  });

  var mapaGeneral = { configurado: false, url: '', urlEmbed: '' };
  try {
    var enlaceMapa = obtenerEnlaceMapaGeneral();
    if (enlaceMapa && enlaceMapa.ok && enlaceMapa.configurado) {
      mapaGeneral = {
        configurado: true,
        url: enlaceMapa.url || '',
        urlEmbed: enlaceMapa.urlEmbed || ''
      };
    }
  } catch (error) {
    mapaGeneral = { configurado: false, url: '', urlEmbed: '' };
  }

  return {
    ok: true,
    totalTerritorios: totalTerritorios,
    totalDisponibles: totalDisponibles,
    totalAsignados: totalAsignados,
    territoriosDisponibles: listaDisponibles,
    territoriosAsignados: asignacionesActivas,
    ultimosCompletados: completados.slice(0, 10),
    mapaGeneral: mapaGeneral
  };
}

/**
 * Datos públicos de un territorio para dibujar su polígono o abrir su enlace.
 * Solo lectura: no modifica nada.
 * Devuelve { ok: true, territorio: { ... } } o { ok: false, mensaje }.
 */
function obtenerTerritorioPublico(id) {
  var buscado = String(id == null ? '' : id).trim();
  if (!buscado) {
    return { ok: false, mensaje: 'Falta el territorio que se va a mostrar.' };
  }

  var territorios;
  try {
    territorios = leerTabla(NOMBRE_HOJA_TERRITORIOS);
  } catch (error) {
    return { ok: false, mensaje: String(error.message || error) };
  }

  var territorio = buscarDatosPorId(territorios, buscado);
  if (!territorio) {
    return { ok: false, mensaje: 'No encontré ese territorio.' };
  }

  var linkMapa = textoLimpio(territorio.linkmapa);
  var coordenadas = textoLimpio(territorio.coordenadas);

  return {
    ok: true,
    territorio: {
      id: textoLimpio(territorio.id),
      numero: textoLimpio(territorio.numeroterritorio),
      nombre: textoLimpio(territorio.nombre),
      estado: textoLimpio(territorio.estado),
      linkMapa: linkMapa,
      coordenadas: coordenadas,
      urlMapa: urlMapaDeTerritorio(linkMapa, coordenadas)
    }
  };
}

/**
 * Ordena territorios por número (numérico si se puede) y después por ID.
 */
function compararTerritoriosLanding(a, b) {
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
}
