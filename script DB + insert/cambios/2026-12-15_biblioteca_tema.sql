-- =====================================================================
-- 2026-12-15 · Biblioteca: tema del recurso (`archivo_biblioteca.tema`)
--
-- Para agrupar los recursos (señas, modulación, letras…). La lista de temas
-- va en el código, no aquí, para cambiarla sin tocar la base. Acepta NULL:
-- un recurso sin tema es válido.
--
-- Está en un script aparte para poder quitarlo sin afectar lo demás:
--   cambios/revertir/2026-12-15_biblioteca_tema.sql
--
-- Aplicar en una base existente (después de
-- 2026-12-15_biblioteca_descripcion_imagen.sql), con deploy/aplicar-cambios.sh
-- o a mano:
--   mariadb -u root -p nest_db < "script DB + insert/cambios/2026-12-15_biblioteca_tema.sql"
-- =====================================================================

ALTER TABLE `archivo_biblioteca`
  ADD COLUMN `tema` varchar(30) DEFAULT NULL COMMENT 'NULL = sin tema' AFTER `descripcion_archivo`;
