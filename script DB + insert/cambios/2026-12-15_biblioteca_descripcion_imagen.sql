-- =====================================================================
-- 2026-12-15 · Biblioteca: `imagen_descripcion_url` pasa a `descripcion_imagen`
--
-- La columna guarda un TEXTO que dice qué se ve en la imagen ("Una boca bien
-- abierta"), no una dirección. La tabla aún no se usa (está vacía).
--
-- Aplicar en una base existente (después de 2026-11-17_debe_cambiar_clave.sql),
-- con deploy/aplicar-cambios.sh o a mano:
--   mariadb -u root -p nest_db < "script DB + insert/cambios/2026-12-15_biblioteca_descripcion_imagen.sql"
-- =====================================================================

ALTER TABLE `archivo_biblioteca`
  CHANGE COLUMN `imagen_descripcion_url` `descripcion_imagen` varchar(500) NOT NULL COMMENT 'Texto: qué se ve en la imagen';
