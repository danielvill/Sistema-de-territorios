# Instrucciones para la IA — Sistema de Territorios

Este documento es la guía que tu IA debe leer antes de escribir una sola línea de código.
La base de datos está definida en `docs/ESQUEMA.sql`. Si algo no aparece aquí, la IA no lo inventa: pregunta.

---

## 1. Prompt para pegar al inicio de cada sesión

Copia este texto y pégalo cuando abras el chat con tu IA:

```
Vas a programar mi "Sistema de Territorios".

Antes de escribir código, lee completos estos archivos del proyecto:
- docs/INSTRUCCIONES-IA.md
- docs/ESQUEMA.sql

Reglas que no puedes romper:
1. Las tablas y los campos son exactamente los de docs/ESQUEMA.sql.
   No agregues, renombres ni borres columnas sin preguntarme.
2. Trabaja UNA sola fase a la vez (sección 8). No empieces la siguiente
   hasta que yo confirme que la anterior funciona.
3. Antes de programar una fase, explícame en 5 líneas qué archivos vas a
   tocar y qué va a hacer el usuario. Espera mi "sí" cuando te lo pida.
4. Todo el texto que ve el usuario va en español.
5. La interfaz debe funcionar igual de bien en celular que en computadora
   (sección 7). Nada de tablas que se salgan de la pantalla.
6. Al final de cada fase dime: qué archivos creaste, cómo lo pruebo yo
   mismo y qué quedó pendiente.
7. No agregues funciones que no estén en este documento.

Hoy hacemos la Fase __.
```

---

## 2. Qué es el sistema

Una aplicación web para llevar el control de los territorios de predicación:

- Se registran los territorios y sus manzanas.
- Se asignan territorios a hermanos.
- Se marca cuándo se completó cada asignación.
- Se guarda el historial de las manzanas trabajadas y la fecha.

Una sola persona (administrador) entra con usuario y contraseña.
No hay registro público de usuarios.

---

## 3. Tecnología

Para no complicar el proyecto:

- **Plataforma:** Google Apps Script (aplicación web).
- **Datos:** una hoja de cálculo de Google. Cada tabla de la sección 4 es una pestaña.
- **Páginas:** archivos HTML de Apps Script, armados con `HtmlService`.
- **Estilos:** CSS propio, sin librerías pesadas.
- **JavaScript del navegador:** sencillo, sin frameworks.
- **Login:** usuario y contraseña leídos de la hoja `CLAVE`. Sin cuentas de Google ni OAuth.
- **Datos entre página y servidor:** `google.script.run`.

Archivos del proyecto:

```
/admin
  Code.gs          servidor: login, resumen y utilidades
  Index.html       junta todas las piezas
  Login.html       pantalla de entrada
  Dashboard.html   panel con menú lateral y tarjetas
  style.css        estilos, primero para celular
  app.js           navegación y llamadas al servidor
  docs/            instrucciones y esquema
```

Si la IA propone otra tecnología, debe preguntar antes y justificar por qué.

---

## 4. Las tablas (resumen legible)

El detalle exacto está en `docs/ESQUEMA.sql`. Esto es para entender.

### territorios
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| NumeroTerritorio | texto | obligatorio y único |
| Nombre | texto | obligatorio |
| Estado | texto | solo: `Disponible`, `Asignado`, `Completado` |
| LinkMapa | texto | enlace al mapa (opcional) |
| Coordenadas | texto | formato `latitud,longitud` (opcional) |

### hermanos
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| Nombre | texto | obligatorio |
| Teléfono | texto | opcional |
| Activo | sí/no (1/0) | por defecto 1. Un hermano inactivo no se puede asignar |

### asignaciones
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| TerritorioID | número | apunta a territorios.ID |
| HermanoID | número | apunta a hermanos.ID |
| FechaAsignacion | fecha | por defecto hoy (formato `AAAA-MM-DD`) |
| FechaCompletado | fecha o vacío | **vacío = asignación en curso** |
| AñoServicio | número | año del servicio, ejemplo 2026 |

### clave
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| usuario | texto | único |
| contraseña | texto | se compara con lo que escribe la persona; la hoja la guarda en texto plano |

### manzanas
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| TerritorioID | número | apunta a territorios.ID |
| NumeroManzana | texto | no se repite dentro del mismo territorio |

### historial_manzanas
| Campo | Tipo | Notas |
|---|---|---|
| ID | número, automático | llave primaria |
| TerritorioID | número | apunta a territorios.ID |
| NumeroManzana | texto | número de la manzana trabajada |
| Fecha | fecha | por defecto hoy |

---

## 5. Reglas del negocio

1. **Un territorio tiene un solo estado** y cambia así:
   - Se crea → `Disponible`.
   - Se le asigna a un hermano → `Asignado`.
   - Se completa la asignación → `Completado`.
2. **Un territorio no puede tener dos asignaciones activas.** Antes de asignar otro hermano, hay que completar la asignación actual.
3. **Al completar una asignación** se guarda `FechaCompletado` y el territorio pasa a `Completado`.
4. **El historial no se borra.** Las asignaciones y el historial de manzanas son registro histórico.
5. **No se borra un hermano ni un territorio que tenga historial.** En su lugar se desactiva (hermano) o se deja como está.
6. **Solo hermanos activos** se pueden asignar.
7. **Fecha de hoy por defecto** en todos los campos de fecha; el usuario puede cambiarla.
8. **Una manzana se registra una sola vez por día** en el historial.

---

## 6. Pantallas del sistema

Todas piden sesión iniciada, menos el login.

| # | Pantalla | Ruta | Qué hace |
|---|---|---|---|
| 1 | Entrar | `/login` | usuario y contraseña; error claro si falla |
| 2 | Panel | `/` | resumen: cuántos territorios hay en cada estado, asignaciones activas, hermanos activos y los últimos registros de historial |
| 3 | Territorios | `/territorios` | lista con buscador y filtro por estado; botones Nuevo, Ver, Editar, Eliminar |
| 4 | Detalle del territorio | `/territorios/:id` | datos, enlace al mapa, sus manzanas, su asignación actual y su historial |
| 5 | Hermanos | `/hermanos` | lista con buscador; Nuevo, Editar, Activar/Desactivar |
| 6 | Asignaciones | `/asignaciones` | lista con filtro por año y por estado; botón Asignar; botón Completar |
| 7 | Historial | `/historial` | registros de manzanas, filtrados por territorio y por fecha |

Campos de cada formulario:

- **Territorio:** número, nombre, estado, link del mapa, coordenadas.
- **Hermano:** nombre, teléfono, activo.
- **Asignación:** territorio (solo disponibles), hermano (solo activos), fecha de asignación, año de servicio.
- **Manzana:** número de manzana.
- **Completar asignación:** fecha de completado (por defecto hoy).

Toda acción destructiva (eliminar) pide confirmación y dice qué se va a borrar.

---

## 7. La interfaz debe ser responsive

Significa: se ve bien en celular, tableta y computadora. Reglas concretas:

1. Diseñar **primero para celular** y luego agrandar (mobile first).
2. Un solo `index.css` con variables de color y tamaño. Sin estilos sueltos por todos lados.
3. Puntos de quiebre: **360 px** (celular), **768 px** (tableta), **1024 px** (computadora).
4. **Nada de scroll horizontal.** Ni tablas, ni formularios, ni botones.
5. Las tablas en celular se convierten en **tarjetas** (una tarjeta por fila, con el nombre del campo y su valor). No se achican las letras para que quepan.
6. El menú: barra superior con botón de hamburguesa en celular; menú fijo lateral o superior en computadora.
7. Formularios: **una columna** en celular, dos columnas en computadora. Los campos ocupan todo el ancho disponible.
8. Botones y enlaces grandes: mínimo **44 px de alto** para tocarlos con el dedo.
9. Texto de campos de escritura de **16 px** o más (si es menor, el celular hace zoom solo y se ve feo).
10. Avisos de éxito y de error visibles arriba del formulario, en texto simple.
11. Cuando una lista está vacía, mostrar un mensaje: "Todavía no hay territorios. Presiona Nuevo territorio."

---

## 8. Paso a paso (fases)

Una fase por sesión. No adelantar.

### Fase 1 — Base del proyecto y base de datos
- Crear `package.json`, instalar Express, EJS y bcrypt.
- Crear `src/db.js` y `datos/territorios.db` usando `docs/ESQUEMA.sql` tal cual.
- Cargar los datos de prueba del final del esquema.
- Arrancar en `http://127.0.0.1:3000` y mostrar una página simple que diga "Sistema de Territorios".
- **Listo cuando:** el servidor arranca, la base se crea con las 6 tablas y se ve la página de inicio.

### Fase 2 — Entrar (login)
- Pantalla de login, sesión con cookie, ruta que cierra sesión.
- Todas las demás rutas redirigen al login si no hay sesión.
- Agregar las filas de usuario y contraseña en la hoja `CLAVE` (las escribe el usuario, no van en el código).
- **Listo cuando:** sin sesión no se puede ver nada; con la contraseña correcta se entra.

### Fase 3 — Hermanos
- Lista, alta, edición y activar/desactivar.
- Validar: nombre obligatorio; no se puede asignar a un hermano inactivo.
- **Listo cuando:** puedo crear, editar y desactivar un hermano, y los datos siguen ahí al recargar.

### Fase 4 — Territorios
- Lista con buscador y filtro por estado; alta, edición, eliminación con confirmación.
- Número de territorio no repetido; estado solo entre los tres permitidos.
- **Listo cuando:** puedo crear y editar territorios y el filtro por estado funciona.

### Fase 5 — Manzanas e historial
- En el detalle del territorio: agregar y quitar manzanas.
- Marcar una manzana como trabajada → crea un registro en `historial_manzanas` con la fecha de hoy.
- Pantalla de historial con filtro por territorio y por fecha.
- **Listo cuando:** marco una manzana y aparece en el historial con la fecha correcta; no se puede repetir el mismo día.

### Fase 6 — Asignaciones
- Asignar territorio disponible a hermano activo; el territorio pasa a `Asignado`.
- Completar asignación con fecha; el territorio pasa a `Completado`.
- Bloquear segunda asignación activa del mismo territorio.
- Lista con filtro por año de servicio y por estado.
- **Listo cuando:** asigno, completo y el estado del territorio cambia solo, sin tocarlo a mano.

### Fase 7 — Panel
- Tarjetas con totales por estado, asignaciones activas y hermanos activos.
- Últimos 5 movimientos de historial.
- **Listo cuando:** los números coinciden con lo que hay en las listas.

### Fase 8 — Repaso responsive
- Revisar cada pantalla en 360 px, 768 px y 1024 px.
- Arreglar tablas que se salgan, botones pequeños, formularios apretados.
- **Listo cuando:** ninguna pantalla tiene scroll horizontal en celular.

### Fase 9 — Respaldo
- Botón para descargar una copia del archivo `.db`.
- Opción de exportar territorios, hermanos y asignaciones a CSV.
- **Listo cuando:** descargo la copia y la abro en una base nueva.

---

## 9. Cómo debe trabajar la IA

1. Leer este documento y `docs/ESQUEMA.sql` antes de tocar código.
2. Explicar el plan de la fase en pocas líneas y esperar confirmación.
3. Cambios pequeños y ordenados; un archivo bien hecho vale más que diez a medias.
4. Explicar cada decisión en palabras simples: qué archivo, qué hace y por qué.
5. Probar la fase antes de decir que terminó. Si no la puede probar, decirlo con claridad.
6. Dejar en cada respuesta: qué cambió, cómo se prueba en 3 pasos y qué falta.
7. Nunca escribir contraseñas ni datos reales en el código.
8. Nunca borrar la base de datos sin avisar. Los respaldos van en `datos/respaldos/`.

---

## 10. Lo que NO debe hacer

- No agregar tablas nuevas (por ejemplo "roles", "notas", "predicación") sin preguntar.
- No cambiar nombres de campos ni tipos.
- No usar frameworks de interfaz ni librerías grandes si no se pidieron.
- No escribir contraseñas en el código.
- No traducir la interfaz a otro idioma.
- No inventar pantallas que no están en la lista de la sección 6.
- No hacer que la lista de territorios cargue todo sin filtro cuando haya cientos de registros: paginar o filtrar.

---

## 11. Glosario de estados

| Estado | Significado |
|---|---|
| `Disponible` | territorio sin asignar, listo para entregar |
| `Asignado` | un hermano lo tiene ahora mismo |
| `Completado` | el trabajo en ese territorio ya terminó |

| Activo (hermano) | Significado |
|---|---|
| `1` / sí | puede recibir territorios |
| `0` / no | no se le asignan territorios, pero su historial se conserva |
