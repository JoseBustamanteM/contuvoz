-- =====================================================================
-- REVERTIR 2026-12-15_biblioteca_tema.sql: quita el tema de la biblioteca.
--
-- Se pierde solo el tema de cada recurso; los recursos y sus archivos quedan
-- igual. deploy/aplicar-cambios.sh NO lee esta carpeta: se aplica a mano, y
-- después de publicar la versión de la app que ya no usa el tema.
--
--   mariadb -u root -p nest_db < "script DB + insert/cambios/revertir/2026-12-15_biblioteca_tema.sql"
--
-- El script original queda anotado en cambios_aplicados a propósito, para que
-- no se vuelva a aplicar solo. Quitar también la columna de 01_estructura.sql
-- y de schema.prisma.
-- =====================================================================

ALTER TABLE `archivo_biblioteca` DROP COLUMN `tema`;
