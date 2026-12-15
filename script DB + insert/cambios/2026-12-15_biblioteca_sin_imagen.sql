-- =====================================================================
-- 2026-12-15 · Biblioteca: la imagen y el PDF son opcionales
--
-- Un recurso puede ser solo una imagen (una lámina) o solo un PDF. Si no hay
-- imagen, la tarjeta muestra `descripcion_imagen`. El CHECK exige al menos
-- uno de los dos archivos.
--
-- `ruta_archivo_url` e `imagen_url` guardan el NOMBRE del archivo dentro de la
-- carpeta `archivos/` del servidor, no una dirección pública: se entregan solo
-- a usuarios del mismo colegio (ver server-nest/src/biblioteca/).
--
-- Aplicar en una base existente (después de
-- 2026-12-15_biblioteca_descripcion_imagen.sql), con deploy/aplicar-cambios.sh
-- o a mano:
--   mariadb -u root -p nest_db < "script DB + insert/cambios/2026-12-15_biblioteca_sin_imagen.sql"
-- =====================================================================

ALTER TABLE `archivo_biblioteca`
  MODIFY `ruta_archivo_url` varchar(500) DEFAULT NULL COMMENT 'Nombre del PDF en archivos/',
  MODIFY `imagen_url` varchar(500) DEFAULT NULL COMMENT 'Nombre de la imagen en archivos/',
  ADD CONSTRAINT `chk_archivo_contenido` CHECK (`ruta_archivo_url` IS NOT NULL OR `imagen_url` IS NOT NULL);
