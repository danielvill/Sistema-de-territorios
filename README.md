# Sistema de Territorios

Aplicación web para administrar territorios, hermanos, asignaciones, historial y mapas.
Está implementada con **Google Apps Script** y usa una **hoja de cálculo de Google** como base de datos.

> Última actualización: 19/12/2026.  
> Este README describe el proyecto **como está ahora**. Los archivos dentro de `admin/docs/` son documentación histórica/diseño y pueden no coincidir con la implementación actual.

---

## 1. Estado actual del proyecto

La aplicación ya no está dividida en `Login.html`, `Dashboard.html`, `style.css` y `app.js`.
En la carpeta `admin/` el proyecto se encuentra consolidado así:

```text
Sistema de territorio/
├─ README.md
├─ admin/
│  ├─ Code.gs        # servidor: Apps Script, hojas, validaciones y seguridad
│  ├─ Index.html     # HTML + CSS + JavaScript de toda la interfaz
│  ├─ appsscript.json
│  ├─ .clasp.json    # configuración local de clasp (no versionar públicamente)
│  └─ docs/          # esquema/instrucciones de fases anteriores
└─ usuario/          # carpeta reservada; actualmente sin código
```

`Index.html` contiene:

- estilos,
- login,
- menú lateral,
- pantallas,
- modales de confirmación,
- JavaScript del cliente,
- carga de Leaflet desde CDN.

`Code.gs` contiene todas las funciones expuestas a `google.script.run`.

---

## 2. Módulos disponibles

### Login y sesión

- Pantalla inicial con usuario y contraseña.
- Validación contra la hoja `CLAVE`.
- No usa cuentas de Google ni OAuth.
- La sesión se guarda en `CacheService` con un token y dura **6 horas**.
- Las acciones que modifican datos validan el token **en el servidor**.

> Nota: el código actual compara la contraseña como texto contra la hoja `CLAVE`.  
> `docs/ESQUEMA.sql` menciona un hash, pero eso no está implementado en Apps Script.

### Dashboard

Muestra cuatro tarjetas:

- total de territorios,
- territorios asignados,
- territorios disponibles,
- total de hermanos.

### Administrar Territorios

Permite:

- agregar territorios,
- editar territorios,
- buscar por número,
- ver listado,
- eliminar territorios,
- guardar coordenadas simples (`latitud, longitud`) o GeoJSON de polígono,
- pegar KML y convertirlo a GeoJSON,
- dibujar puntos/polígonos en un visor Leaflet,
- abrir el territorio en Google Maps cuando hay enlace o coordenadas simples.

**Eliminar territorio:**

1. El botón **Eliminar** aparece junto a **Editar** en cada fila.
2. Se abre un modal de confirmación que muestra el número del territorio.
3. El mensaje es:  
   `¿Estás seguro de eliminar el territorio seleccionado? Esta acción no se puede deshacer.`
4. El modal tiene **Cancelar** y **Confirmar eliminación**.
5. Si cancela, no se modifica nada.
6. Si confirma, el servidor valida todo antes de borrar.

El servidor **no elimina** el territorio si:

- tiene una asignación activa,
- tiene asignaciones registradas en el historial,
- tiene manzanas asociadas,
- tiene historial de manzanas asociado.

Si no hay registros asociados, elimina únicamente la fila de `TERRITORIOS`.
No elimina automáticamente datos de otras hojas.

### Hermanos

Permite:

- listar hermanos,
- agregar hermanos,
- editar hermanos,
- activar/desactivar hermanos,
- eliminar hermanos.

El módulo usa la columna `Activo` con valores `SI` / `NO`.

**Eliminar hermano:** el servidor bloquea la eliminación si el hermano tiene asignaciones registradas. La interfaz recomienda desactivarlo (`Activo = NO`) para conservar el historial.

### Asignaciones

Permite:

- crear una asignación seleccionando territorio disponible y hermano activo,
- guardar fecha de asignación,
- guardar automáticamente el año de servicio,
- cambiar el territorio a `ASIGNADO`,
- ver asignaciones activas,
- completar una asignación.

Al completar:

- se escribe `FechaCompletado`,
- el territorio vuelve a `DISPONIBLE`,
- la fila de `ASIGNACIONES` se conserva como historial.

### Historial

Muestra todas las asignaciones, incluidas las completadas.
Filtros disponibles:

- territorio,
- hermano,
- año de servicio.

### Mapa general

Muestra y administra un mapa general de Google My Maps.

- El enlace se guarda en la hoja `mapa_general`.
- Acepta URL de Google My Maps o un `<iframe>` copiado; solo se guarda el `src`, nunca HTML.
- El servidor normaliza el enlace a formato de inserción (`embed?mid=...`).
- El servidor comprueba si Google permite incrustarlo.
- Si no se puede incrustar, la interfaz ofrece abrir el mapa directamente.
- Quitar el mapa general solo elimina la fila de configuración; no toca territorios ni coordenadas.

### PDF

La opción aparece en el menú como **Próximamente**.
No está implementada.

---

## 3. Hojas de Google Sheets

El nombre de la hoja de cálculo se configura en `Code.gs`:

```js
var ID_HOJA_CALCULO = '...';
```

El servidor busca las pestañas por nombre, también en mayúsculas o minúsculas.

### Hojas usadas

| Hoja | Columnas / estructura | Uso |
|---|---|---|
| `CLAVE` | `usuario`, `contraseña` | Login |
| `TERRITORIOS` | `ID`, `NumeroTerritorio`, `Nombre`, `Estado`, `LinkMapa`, `Coordenadas` | Territorios |
| `HERMANOS` | `ID`, `Nombre`, `Teléfono`, `Activo` | Hermanos |
| `ASIGNACIONES` | `ID`, `TerritorioID`, `HermanoID`, `FechaAsignacion`, `FechaCompletado`, `AñoServicio` | Asignaciones e historial |
| `mapa_general` | `Clave`, `Valor` | Enlace del mapa general; fila con `Clave = mapa_general` |

### Hojas opcionales para validación de borrado

El servidor revisa estas hojas si existen:

| Hoja | Columna relevante | Uso |
|---|---|---|
| `MANZANAS` | `TerritorioID` | Evitar borrar un territorio con manzanas |
| `HISTORIAL_MANZANAS` | `TerritorioID` | Evitar borrar un territorio con historial de manzanas |

Si esas hojas no existen, la eliminación de territorios no se bloquea por ese motivo.

### Instalación de hojas

La función `instalarHojas()` crea si falta:

- `CLAVE`,
- `TERRITORIOS`,
- `HERMANOS`,
- `ASIGNACIONES`.

**No crea `mapa_general`.** Si vas a usar el módulo Mapa, crea esa hoja manualmente con encabezados `Clave | Valor`.

---

## 4. Instalación y despliegue

1. Crear o abrir la hoja de cálculo de Google.
2. En `admin/Code.gs`, configurar `ID_HOJA_CALCULO` con el ID de esa hoja.
3. Ejecutar una vez `instalarHojas()` desde el editor de Apps Script.
4. Crear manualmente la hoja `mapa_general` si se usará el mapa general.
5. Verificar `admin/appsscript.json`:
   - `executeAs`: `USER_DEPLOYING`
   - `access`: `MYSELF`
6. Subir `Code.gs` e `Index.html` al proyecto de Apps Script.
7. Implementar como **Aplicación web** y usar la URL que genera Apps Script.
8. Para internet: Leaflet se carga desde CDN; los mapas requieren conexión.

---

## 5. Seguridad y reglas de integridad

- Toda acción sensible valida sesión en servidor con `sesionValida(token)`.
- El cliente no decide si se puede borrar; solo envía la intención.
- Las eliminaciones usan `LockService.getScriptLock()` para evitar escrituras simultáneas.
- No se alteran registros de `ASIGNACIONES` al eliminar territorios o hermanos.
- No se borran datos de hojas distintas a la que corresponda.
- Los nombres y textos se normalizan para comparar sin mayúsculas ni acentos.
- Los IDs se generan automáticamente con `siguienteId()`.

---

## 6. Funciones principales del servidor

### Entrada y sesión

- `doGet()`
- `verificarCredenciales(usuario, clave)`
- `crearSesion(usuario)`
- `sesionValida(token)`

### Dashboard

- `obtenerResumen()`

### Territorios

- `obtenerTerritorios(filtros)`
- `guardarTerritorio(datos)`
- `eliminarTerritorio(datos)`
- `tieneRegistrosAsociados(nombreHoja, territorioId)`

### Hermanos

- `obtenerHermanos()`
- `guardarHermano(datos)`
- `eliminarHermano(datos)`

### Asignaciones e historial

- `obtenerDatosFormulario()`
- `guardarAsignacion(datos)`
- `obtenerAsignacionesActivas()`
- `completarAsignacion(asignacionId)`
- `obtenerHistorial(filtros)`

### Mapa general

- `obtenerMapaGeneral()`
- `guardarMapaGeneral(datos)`
- `quitarMapaGeneral(datos)`
- `normalizarEnlaceMyMaps(texto)`
- `comprobarIncrustacionMapa(urlEmbed)`

### Instalación y utilidades

- `instalarHojas()`
- `leerTabla(nombreHoja)`
- `leerFilasConNumero(nombreHoja)`
- `normalizar(valor)`
- `textoFecha(valor)`
- `fechaDeHoy()`

---

## 7. Verificación rápida

Después de desplegar, probar en este orden:

1. Entrar con usuario y contraseña de `CLAVE`.
2. Confirmar que el dashboard muestra los cuatro totales.
3. En **Administrar Territorios**: crear, editar, buscar y eliminar un territorio sin registros.
4. Intentar eliminar un territorio con asignación activa: debe ser rechazado.
5. Intentar eliminar un territorio con historial de asignaciones: debe ser rechazado.
6. En **Hermanos**: crear, editar, desactivar y eliminar un hermano sin asignaciones.
7. Intentar eliminar un hermano con asignaciones: debe ser rechazado.
8. Crear una asignación y completarla.
9. Revisar que el historial conserve la asignación completada.
10. Configurar mapa general con un enlace de Google My Maps compartido públicamente.
11. Confirmar que **PDF** sigue marcado como próximamente.

---

## 8. Pendiente

- Implementar el módulo **PDF**.
- Alinear `docs/ESQUEMA.sql` y `docs/INSTRUCCIONES-IA.md` con la implementación real si se van a usar como guía activa.
- Considerar almacenar contraseñas con hash si se quiere reforzar seguridad.
