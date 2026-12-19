-- ============================================================
-- Sistema de Territorios - Esquema de base de datos (SQLite)
-- Este archivo es la UNICA fuente de verdad de las tablas.
-- La IA no debe agregar ni renombrar columnas sin preguntar.
-- ============================================================

PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------
-- territorios
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS territorios (
  ID               INTEGER PRIMARY KEY AUTOINCREMENT,
  NumeroTerritorio TEXT    NOT NULL UNIQUE,          -- ejemplo: "12" o "12-A"
  Nombre           TEXT    NOT NULL,
  Estado           TEXT    NOT NULL DEFAULT 'Disponible'
                   CHECK (Estado IN ('Disponible', 'Asignado', 'Completado')),
  LinkMapa         TEXT,                             -- enlace a Google Maps u otro
  Coordenadas      TEXT                              -- ejemplo: "19.4326,-99.1332"
);

-- ------------------------------------------------------------
-- hermanos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hermanos (
  ID       INTEGER PRIMARY KEY AUTOINCREMENT,
  Nombre   TEXT    NOT NULL,
  Telefono TEXT,
  Activo   INTEGER NOT NULL DEFAULT 1 CHECK (Activo IN (0, 1))
);

-- ------------------------------------------------------------
-- asignaciones
-- Una fila = un territorio entregado a un hermano.
-- FechaCompletado vacia (NULL) = asignacion en curso.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS asignaciones (
  ID               INTEGER PRIMARY KEY AUTOINCREMENT,
  TerritorioID     INTEGER NOT NULL REFERENCES territorios(ID) ON DELETE RESTRICT,
  HermanoID        INTEGER NOT NULL REFERENCES hermanos(ID)    ON DELETE RESTRICT,
  FechaAsignacion  TEXT    NOT NULL DEFAULT (date('now')),      -- formato YYYY-MM-DD
  FechaCompletado  TEXT,                                        -- NULL mientras sigue activa
  AñoServicio      INTEGER NOT NULL,                             -- ejemplo: 2026
  CHECK (FechaCompletado IS NULL OR FechaCompletado >= FechaAsignacion)
);

-- Un territorio no puede tener dos asignaciones activas al mismo tiempo.
CREATE UNIQUE INDEX IF NOT EXISTS un_asignacion_activa_por_territorio
  ON asignaciones (TerritorioID) WHERE FechaCompletado IS NULL;

CREATE INDEX IF NOT EXISTS idx_asignaciones_hermano ON asignaciones (HermanoID);
CREATE INDEX IF NOT EXISTS idx_asignaciones_anio    ON asignaciones (AñoServicio);

-- ------------------------------------------------------------
-- clave (usuarios del sistema)
-- IMPORTANTE: se guarda el hash de la contrasena, nunca el texto plano.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clave (
  ID              INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario         TEXT NOT NULL UNIQUE,
  contrasena_hash TEXT NOT NULL
);

-- ------------------------------------------------------------
-- manzanas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS manzanas (
  ID            INTEGER PRIMARY KEY AUTOINCREMENT,
  TerritorioID  INTEGER NOT NULL REFERENCES territorios(ID) ON DELETE CASCADE,
  NumeroManzana TEXT    NOT NULL,
  UNIQUE (TerritorioID, NumeroManzana)
);

-- ------------------------------------------------------------
-- historial_manzanas
-- Una fila = una manzana trabajada, con la fecha del dia.
-- La relacion es por TerritorioID + NumeroManzana (igual que en manzanas).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS historial_manzanas (
  ID            INTEGER PRIMARY KEY AUTOINCREMENT,
  TerritorioID  INTEGER NOT NULL REFERENCES territorios(ID) ON DELETE RESTRICT,
  NumeroManzana TEXT    NOT NULL,
  Fecha         TEXT    NOT NULL DEFAULT (date('now'))
);

CREATE INDEX IF NOT EXISTS idx_historial_territorio_fecha
  ON historial_manzanas (TerritorioID, Fecha);

-- Evita registrar dos veces la misma manzana el mismo dia.
-- Si algun dia se necesita repetir, se elimina este indice.
CREATE UNIQUE INDEX IF NOT EXISTS un_historial_manzana_dia
  ON historial_manzanas (TerritorioID, NumeroManzana, Fecha);


-- ============================================================
-- Datos de prueba (solo para desarrollo)
-- ============================================================
INSERT OR IGNORE INTO territorios (NumeroTerritorio, Nombre, Estado, LinkMapa, Coordenadas)
VALUES
  ('1', 'Centro',      'Disponible', 'https://maps.google.com/?q=19.4326,-99.1332', '19.4326,-99.1332'),
  ('2', 'Colonia Norte','Asignado',   'https://maps.google.com/?q=19.4500,-99.1400', '19.4500,-99.1400'),
  ('3', 'Colonia Sur',  'Completado', 'https://maps.google.com/?q=19.4100,-99.1500', '19.4100,-99.1500');

INSERT OR IGNORE INTO hermanos (Nombre, Telefono, Activo)
VALUES ('Hermano Ejemplo', '555-123-4567', 1);

INSERT OR IGNORE INTO manzanas (TerritorioID, NumeroManzana)
VALUES (1, '1'), (1, '2'), (1, '3');
