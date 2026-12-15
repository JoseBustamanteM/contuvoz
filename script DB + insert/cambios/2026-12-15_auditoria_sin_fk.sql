-- =====================================================================
-- 2026-12-15 · Auditoría: los ids de usuario dejan de ser claves foráneas
--
-- Los administradores pueden eliminar usuarios. Con las claves foráneas, quien
-- tuviera registros de auditoría (todos: al menos "crear_usuario") no se podría
-- borrar sin borrar también ese historial. Sin ellas, el registro queda con el
-- número del usuario, que no se vuelve a usar, y sin sus datos personales.
--
-- No cambia ni borra ninguna fila. Aplicar en una base existente (después de
-- 2026-11-17_auditoria.sql), con deploy/aplicar-cambios.sh o a mano:
--   mariadb -u root -p nest_db < "script DB + insert/cambios/2026-12-15_auditoria_sin_fk.sql"
-- =====================================================================

ALTER TABLE `auditoria`
  DROP FOREIGN KEY `auditoria_ibfk_1`,
  DROP FOREIGN KEY `auditoria_ibfk_2`;
