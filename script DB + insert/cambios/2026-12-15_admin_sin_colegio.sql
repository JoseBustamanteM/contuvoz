-- =====================================================================
-- 2026-12-15 · Administradores sin colegio, colegios desde la app y nombres
--              opcionales
--
-- - `usuario.id_colegio` admite NULL, y es NULL justo para el Administrador
--   (rol 1): administra la app, no pertenece a un colegio. Lo exige el
--   backend: MariaDB no acepta un CHECK sobre columnas con ON UPDATE CASCADE.
-- - `usuario.segundo_nombre` y `usuario.a_materno` son opcionales.
-- - `colegio`: los crea el Administrador desde la app. El id se numera solo, y
--   la dirección y la comuna son opcionales (la tabla de comunas solo tiene una).
--
-- Aplicar en una base existente (después de 2026-11-17_debe_cambiar_clave.sql),
-- con deploy/aplicar-cambios.sh o a mano:
--   mariadb -u root -p nest_db < "script DB + insert/cambios/2026-12-15_admin_sin_colegio.sql"
-- =====================================================================

ALTER TABLE `usuario`
  MODIFY `id_colegio` int(11) DEFAULT NULL COMMENT 'NULL solo para el Administrador (rol 1)',
  MODIFY `segundo_nombre` varchar(100) DEFAULT NULL,
  MODIFY `a_materno` varchar(100) DEFAULT NULL;

UPDATE `usuario` SET `id_colegio` = NULL WHERE `id_rol` = 1;

-- usuario.id_colegio apunta a esta columna y MariaDB no deja modificarla con la
-- revisión activa. El tipo no cambia: solo se le agrega AUTO_INCREMENT.
SET FOREIGN_KEY_CHECKS = 0;
ALTER TABLE `colegio`
  MODIFY `id_colegio` int(11) NOT NULL AUTO_INCREMENT,
  MODIFY `direc_colegio` varchar(255) DEFAULT NULL,
  MODIFY `id_comuna` int(11) DEFAULT NULL;
SET FOREIGN_KEY_CHECKS = 1;
