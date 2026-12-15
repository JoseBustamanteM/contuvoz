/*M!999999\- enable the sandbox mode */ 
-- MariaDB dump 10.19-11.7.2-MariaDB, for Win64 (AMD64)
--
-- Host: localhost    Database: nest_db
-- ------------------------------------------------------
-- Server version	11.4.2-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*M!100616 SET @OLD_NOTE_VERBOSITY=@@NOTE_VERBOSITY, NOTE_VERBOSITY=0 */;

--
-- Table structure for table `actividad`
--

DROP TABLE IF EXISTS `actividad`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `actividad` (
  `id_actividad` int(11) NOT NULL AUTO_INCREMENT,
  `id_usuario` int(11) NOT NULL,
  `id_tipo_actividad` int(11) NOT NULL,
  `fecha_actividad` datetime NOT NULL DEFAULT current_timestamp(),
  `duracion` int(11) DEFAULT NULL COMMENT 'Segundos que duró el intento',
  `id_intento` char(36) DEFAULT NULL COMMENT 'UUID del intento, generado en el navegador',
  `version_reglas` smallint(6) NOT NULL DEFAULT 1 COMMENT 'Versión de las reglas con que se evaluó el intento',
  `es_demo` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1 = la hizo un adulto (demostración), no un alumno',
  PRIMARY KEY (`id_actividad`),
  UNIQUE KEY `uq_actividad_intento` (`id_usuario`,`id_intento`),
  KEY `idx_actividad_usuario` (`id_usuario`),
  KEY `idx_actividad_usuario_fecha` (`id_usuario`,`fecha_actividad`),
  KEY `idx_actividad_tipo` (`id_tipo_actividad`),
  CONSTRAINT `actividad_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE,
  CONSTRAINT `actividad_ibfk_2` FOREIGN KEY (`id_tipo_actividad`) REFERENCES `tipo_actividad` (`id_tipo_actividad`) ON UPDATE CASCADE,
  CONSTRAINT `chk_actividad_duracion` CHECK (`duracion` is null or `duracion` >= 0),
  CONSTRAINT `chk_actividad_es_demo` CHECK (`es_demo` in (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `archivo_biblioteca`
--

DROP TABLE IF EXISTS `archivo_biblioteca`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `archivo_biblioteca` (
  `id_archivo` int(11) NOT NULL AUTO_INCREMENT,
  `titulo_archivo` varchar(200) NOT NULL,
  `descripcion_archivo` text DEFAULT NULL,
  `tema` varchar(30) DEFAULT NULL COMMENT 'NULL = sin tema',
  `ruta_archivo_url` varchar(500) DEFAULT NULL COMMENT 'Nombre del PDF en archivos/',
  `tipo_archivo` varchar(50) NOT NULL,
  `fecha_subido` datetime NOT NULL DEFAULT current_timestamp(),
  `id_usuario` int(11) NOT NULL,
  `imagen_url` varchar(500) DEFAULT NULL COMMENT 'Nombre de la imagen en archivos/',
  `descripcion_imagen` varchar(500) NOT NULL COMMENT 'Texto: qué se ve en la imagen',
  PRIMARY KEY (`id_archivo`),
  KEY `idx_archivo_usuario` (`id_usuario`),
  CONSTRAINT `archivo_biblioteca_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE,
  CONSTRAINT `chk_archivo_contenido` CHECK (`ruta_archivo_url` IS NOT NULL OR `imagen_url` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `auditoria`
--

DROP TABLE IF EXISTS `auditoria`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `auditoria` (
  `id_auditoria` int(11) NOT NULL AUTO_INCREMENT,
  `fecha` datetime NOT NULL DEFAULT current_timestamp(),
  `id_actor` int(11) NOT NULL COMMENT 'Quién hizo el cambio',
  `id_usuario_afectado` int(11) DEFAULT NULL COMMENT 'A quién afecta el cambio',
  `accion` varchar(40) NOT NULL,
  `detalle` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (`detalle` is null or json_valid(`detalle`)),
  `ip_origen` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id_auditoria`),
  KEY `idx_auditoria_afectado_fecha` (`id_usuario_afectado`,`fecha`),
  KEY `idx_auditoria_actor_fecha` (`id_actor`,`fecha`),
  CONSTRAINT `auditoria_ibfk_1` FOREIGN KEY (`id_actor`) REFERENCES `usuario` (`id_usuario`),
  CONSTRAINT `auditoria_ibfk_2` FOREIGN KEY (`id_usuario_afectado`) REFERENCES `usuario` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `cambios_aplicados`
--

DROP TABLE IF EXISTS `cambios_aplicados`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `cambios_aplicados` (
  `nombre` varchar(100) NOT NULL COMMENT 'Archivo de script DB + insert/cambios/',
  `fecha_aplicado` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `ciudad`
--

DROP TABLE IF EXISTS `ciudad`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `ciudad` (
  `id_ciudad` int(11) NOT NULL,
  `nom_ciudad` varchar(100) NOT NULL,
  `id_region` int(11) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  PRIMARY KEY (`id_ciudad`),
  KEY `idx_ciudad_region` (`id_region`),
  CONSTRAINT `ciudad_ibfk_1` FOREIGN KEY (`id_region`) REFERENCES `region` (`id_region`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `colegio`
--

DROP TABLE IF EXISTS `colegio`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `colegio` (
  `id_colegio` int(11) NOT NULL,
  `nom_colegio` varchar(200) NOT NULL,
  `direc_colegio` varchar(255) NOT NULL,
  `colegio_normal` tinyint(1) NOT NULL CHECK (`colegio_normal` in (0,1)),
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  `id_comuna` int(11) NOT NULL,
  PRIMARY KEY (`id_colegio`),
  KEY `idx_colegio_comuna` (`id_comuna`),
  CONSTRAINT `colegio_ibfk_1` FOREIGN KEY (`id_comuna`) REFERENCES `comuna` (`id_comuna`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `comuna`
--

DROP TABLE IF EXISTS `comuna`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `comuna` (
  `id_comuna` int(11) NOT NULL,
  `nom_comuna` varchar(100) NOT NULL,
  `id_ciudad` int(11) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  PRIMARY KEY (`id_comuna`),
  KEY `idx_comuna_ciudad` (`id_ciudad`),
  CONSTRAINT `comuna_ibfk_1` FOREIGN KEY (`id_ciudad`) REFERENCES `ciudad` (`id_ciudad`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pais`
--

DROP TABLE IF EXISTS `pais`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `pais` (
  `id_pais` int(11) NOT NULL,
  `nom_pais` varchar(100) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  PRIMARY KEY (`id_pais`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `region`
--

DROP TABLE IF EXISTS `region`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `region` (
  `id_region` int(11) NOT NULL,
  `nom_region` varchar(100) NOT NULL,
  `id_pais` int(11) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  PRIMARY KEY (`id_region`),
  KEY `idx_region_pais` (`id_pais`),
  CONSTRAINT `region_ibfk_1` FOREIGN KEY (`id_pais`) REFERENCES `pais` (`id_pais`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `resultado_pintado`
--

DROP TABLE IF EXISTS `resultado_pintado`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `resultado_pintado` (
  `id_res_pintado` int(11) NOT NULL AUTO_INCREMENT,
  `id_actividad` int(11) NOT NULL,
  `letra_esperada` varchar(10) NOT NULL,
  `trazo_interno` double NOT NULL,
  `trazo_externo` double NOT NULL,
  `area_completada` double NOT NULL,
  `puntaje_final` double NOT NULL,
  `aprobado_pintado` tinyint(1) NOT NULL DEFAULT 0 CHECK (`aprobado_pintado` in (0,1)),
  PRIMARY KEY (`id_res_pintado`),
  UNIQUE KEY `id_actividad` (`id_actividad`),
  CONSTRAINT `resultado_pintado_ibfk_1` FOREIGN KEY (`id_actividad`) REFERENCES `actividad` (`id_actividad`) ON UPDATE CASCADE,
  CONSTRAINT `chk_pintado_rangos` CHECK (`trazo_interno` between 0 and 100 and `trazo_externo` between 0 and 100 and `area_completada` between 0 and 100 and `puntaje_final` between 0 and 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `resultado_pronunciacion`
--

DROP TABLE IF EXISTS `resultado_pronunciacion`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `resultado_pronunciacion` (
  `id_res_pronun` int(11) NOT NULL AUTO_INCREMENT,
  `id_actividad` int(11) NOT NULL,
  `texto_esperado` varchar(10) NOT NULL,
  `texto_detectado` varchar(10) NOT NULL,
  `porc_confianza` double NOT NULL,
  `aprobado_pronun` tinyint(1) NOT NULL DEFAULT 0 CHECK (`aprobado_pronun` in (0,1)),
  `f0_hz` smallint(5) unsigned DEFAULT NULL COMMENT 'Tono de la voz (Hz)',
  `f1_hz` smallint(5) unsigned DEFAULT NULL COMMENT 'Primer formante (Hz)',
  `f2_hz` smallint(5) unsigned DEFAULT NULL COMMENT 'Segundo formante (Hz)',
  `f3_hz` smallint(5) unsigned DEFAULT NULL COMMENT 'Tercer formante (Hz)',
  `snr_db` double DEFAULT NULL COMMENT 'Voz sobre el ruido de la sala (dB)',
  `ms_voz` smallint(5) unsigned DEFAULT NULL COMMENT 'Duración de la vocal medida (ms)',
  `version_detector` tinyint(3) unsigned DEFAULT NULL COMMENT 'NULL = detector anterior',
  PRIMARY KEY (`id_res_pronun`),
  UNIQUE KEY `id_actividad` (`id_actividad`),
  CONSTRAINT `resultado_pronunciacion_ibfk_1` FOREIGN KEY (`id_actividad`) REFERENCES `actividad` (`id_actividad`) ON UPDATE CASCADE,
  CONSTRAINT `chk_pronun_confianza` CHECK (`porc_confianza` between 0 and 100),
  CONSTRAINT `chk_pronun_medidas` CHECK ((`f0_hz` is null or `f0_hz` between 50 and 1000) and (`f1_hz` is null or `f1_hz` <= 8000) and (`f2_hz` is null or `f2_hz` <= 8000) and (`f3_hz` is null or `f3_hz` <= 8000) and (`snr_db` is null or `snr_db` between -20 and 150) and (`ms_voz` is null or `ms_voz` <= 10000))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `resultado_sign`
--

DROP TABLE IF EXISTS `resultado_sign`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `resultado_sign` (
  `id_res_sign` int(11) NOT NULL AUTO_INCREMENT,
  `id_actividad` int(11) NOT NULL,
  `letra_esperada` varchar(10) NOT NULL,
  `letra_detectada` varchar(10) NOT NULL,
  `porc_confianza` double NOT NULL,
  `aprobado_sign` tinyint(1) NOT NULL DEFAULT 0 CHECK (`aprobado_sign` in (0,1)),
  PRIMARY KEY (`id_res_sign`),
  UNIQUE KEY `id_actividad` (`id_actividad`),
  CONSTRAINT `resultado_sign_ibfk_1` FOREIGN KEY (`id_actividad`) REFERENCES `actividad` (`id_actividad`) ON UPDATE CASCADE,
  CONSTRAINT `chk_sign_confianza` CHECK (`porc_confianza` between 0 and 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `resultado_une_palabras`
--

DROP TABLE IF EXISTS `resultado_une_palabras`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `resultado_une_palabras` (
  `id_res_une` int(11) NOT NULL AUTO_INCREMENT,
  `id_actividad` int(11) NOT NULL,
  `total_pares` int(11) NOT NULL,
  `aciertos` int(11) NOT NULL,
  `errores` int(11) NOT NULL,
  `puntaje_final` double NOT NULL DEFAULT 0,
  `aprobado_une` tinyint(1) NOT NULL DEFAULT 0,
  `detalle` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`detalle`)),
  PRIMARY KEY (`id_res_une`),
  UNIQUE KEY `uq_res_une_actividad` (`id_actividad`),
  CONSTRAINT `fk_res_une_actividad` FOREIGN KEY (`id_actividad`) REFERENCES `actividad` (`id_actividad`),
  CONSTRAINT `chk_une_rangos` CHECK (`total_pares` between 1 and 20 and `aciertos` between 0 and `total_pares` and `errores` >= 0 and `puntaje_final` between 0 and 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `rol`
--

DROP TABLE IF EXISTS `rol`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `rol` (
  `id_rol` int(11) NOT NULL,
  `nom_rol` varchar(100) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  PRIMARY KEY (`id_rol`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `sesion`
--

DROP TABLE IF EXISTS `sesion`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `sesion` (
  `id_sesion` int(11) NOT NULL AUTO_INCREMENT,
  `id_usuario` int(11) DEFAULT NULL,
  `rut_intentado` varchar(20) NOT NULL,
  `exitosa` tinyint(1) NOT NULL CHECK (`exitosa` in (0,1)),
  `fecha_inicio` datetime NOT NULL DEFAULT current_timestamp(),
  `fecha_fin` datetime DEFAULT NULL,
  `ip_origen` varchar(45) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `motivo_fin` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_sesion`),
  KEY `idx_sesion_usuario` (`id_usuario`),
  KEY `idx_sesion_rut_fecha` (`rut_intentado`,`fecha_inicio`),
  KEY `idx_sesion_ip_fecha` (`ip_origen`,`fecha_inicio`),
  CONSTRAINT `sesion_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `sesion_token`
--

DROP TABLE IF EXISTS `sesion_token`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `sesion_token` (
  `id_sesion_token` int(11) NOT NULL AUTO_INCREMENT,
  `id_usuario` int(11) NOT NULL,
  `id_sesion` int(11) DEFAULT NULL,
  `refresh_token_hash` varchar(255) NOT NULL,
  `fecha_creacion` datetime NOT NULL DEFAULT current_timestamp(),
  `fecha_expiracion` datetime NOT NULL,
  `revocado` tinyint(1) NOT NULL DEFAULT 0 CHECK (`revocado` in (0,1)),
  `ip_origen` varchar(45) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_sesion_token`),
  UNIQUE KEY `refresh_token_hash` (`refresh_token_hash`),
  KEY `idx_sesion_token_usuario` (`id_usuario`),
  KEY `sesion_token_ibfk_2` (`id_sesion`),
  CONSTRAINT `sesion_token_ibfk_1` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE,
  CONSTRAINT `sesion_token_ibfk_2` FOREIGN KEY (`id_sesion`) REFERENCES `sesion` (`id_sesion`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `tipo_actividad`
--

DROP TABLE IF EXISTS `tipo_actividad`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `tipo_actividad` (
  `id_tipo_actividad` int(11) NOT NULL,
  `nom_actividad` varchar(150) NOT NULL,
  `activa` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activa` in (0,1)),
  PRIMARY KEY (`id_tipo_actividad`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `usuario`
--

DROP TABLE IF EXISTS `usuario`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `usuario` (
  `id_usuario` int(11) NOT NULL AUTO_INCREMENT,
  `id_rol` int(11) NOT NULL,
  `id_colegio` int(11) NOT NULL,
  `rut_usuario` varchar(20) NOT NULL,
  `clave_hash` varchar(255) NOT NULL,
  `debe_cambiar_clave` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1 = debe cambiar la clave que le dieron antes de seguir',
  `primer_nombre` varchar(100) NOT NULL,
  `segundo_nombre` varchar(100) NOT NULL,
  `a_paterno` varchar(100) NOT NULL,
  `a_materno` varchar(100) NOT NULL,
  `telefono_usuario` varchar(20) DEFAULT NULL,
  `correo` varchar(150) DEFAULT NULL,
  `url_avatar` varchar(255) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1 CHECK (`activo` in (0,1)),
  `ult_actividad` datetime DEFAULT current_timestamp(),
  `fecha_registro` datetime NOT NULL DEFAULT current_timestamp(),
  `creado_por` int(11) NOT NULL,
  `deshabilitado_por` int(11) DEFAULT NULL,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `rut_usuario` (`rut_usuario`),
  UNIQUE KEY `correo` (`correo`),
  KEY `idx_usuario_rol` (`id_rol`),
  KEY `idx_usuario_colegio` (`id_colegio`),
  KEY `idx_usuario_creado_por` (`creado_por`),
  KEY `idx_usuario_deshabilitado_por` (`deshabilitado_por`),
  CONSTRAINT `usuario_ibfk_1` FOREIGN KEY (`id_colegio`) REFERENCES `colegio` (`id_colegio`) ON UPDATE CASCADE,
  CONSTRAINT `usuario_ibfk_2` FOREIGN KEY (`id_rol`) REFERENCES `rol` (`id_rol`) ON UPDATE CASCADE,
  CONSTRAINT `usuario_ibfk_3` FOREIGN KEY (`creado_por`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE,
  CONSTRAINT `usuario_ibfk_4` FOREIGN KEY (`deshabilitado_por`) REFERENCES `usuario` (`id_usuario`) ON UPDATE CASCADE,
  CONSTRAINT `chk_usuario_debe_cambiar_clave` CHECK (`debe_cambiar_clave` in (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping routines for database 'nest_db'
--
--
-- Table structure for table `vinculo_estudiante`
-- (agregada el 2026-10-06; ver cambios/2026-10-06_vinculo_estudiante.sql)
--

DROP TABLE IF EXISTS `vinculo_estudiante`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `vinculo_estudiante` (
  `id_vinculo`        int(11) NOT NULL AUTO_INCREMENT,
  `id_estudiante`     int(11) NOT NULL,
  `id_adulto`         int(11) NOT NULL,
  `tipo_vinculo`      enum('PROFESOR','APODERADO') NOT NULL,
  `creado_por`        int(11) NOT NULL,
  `fecha_inicio`      datetime NOT NULL DEFAULT current_timestamp(),
  `fecha_fin`         datetime DEFAULT NULL,
  `deshabilitado_por` int(11) DEFAULT NULL,

  -- 1 mientras el vínculo está vigente, NULL cuando terminó. La calcula la
  -- base: nunca se escribe. Existe solo para el índice único de abajo.
  `vigente` tinyint(1) GENERATED ALWAYS AS (IF(`fecha_fin` IS NULL, 1, NULL)) STORED,

  PRIMARY KEY (`id_vinculo`),

  -- Un solo vínculo VIGENTE por pareja y tipo. Los históricos tienen
  -- vigente = NULL y los NULL no chocan en un índice único, así que el
  -- historial puede repetir la pareja todas las veces que haga falta.
  UNIQUE KEY `uq_vinculo_vigente` (`id_estudiante`, `id_adulto`, `tipo_vinculo`, `vigente`),

  -- "Mis alumnos" del profesor / "mis hijos" del apoderado.
  KEY `idx_vinculo_adulto` (`id_adulto`, `tipo_vinculo`),
  -- Filtros "sin profesor" / "sin apoderado".
  KEY `idx_vinculo_estudiante_tipo` (`id_estudiante`, `tipo_vinculo`),
  KEY `idx_vinculo_creado_por` (`creado_por`),
  KEY `idx_vinculo_deshabilitado_por` (`deshabilitado_por`),

  -- Nadie es su propio profesor o apoderado.
  CONSTRAINT `chk_vinculo_distintos` CHECK (`id_estudiante` <> `id_adulto`),
  -- Cerrado = tiene fecha de término Y quién lo cerró; vigente = ninguna de las dos.
  CONSTRAINT `chk_vinculo_cierre` CHECK ((`fecha_fin` IS NULL) = (`deshabilitado_por` IS NULL)),
  CONSTRAINT `chk_vinculo_fechas` CHECK (`fecha_fin` IS NULL OR `fecha_fin` >= `fecha_inicio`),

  CONSTRAINT `vinculo_estudiante_ibfk_1` FOREIGN KEY (`id_estudiante`)     REFERENCES `usuario` (`id_usuario`),
  CONSTRAINT `vinculo_estudiante_ibfk_2` FOREIGN KEY (`id_adulto`)         REFERENCES `usuario` (`id_usuario`),
  CONSTRAINT `vinculo_estudiante_ibfk_3` FOREIGN KEY (`creado_por`)        REFERENCES `usuario` (`id_usuario`),
  CONSTRAINT `vinculo_estudiante_ibfk_4` FOREIGN KEY (`deshabilitado_por`) REFERENCES `usuario` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*M!100616 SET NOTE_VERBOSITY=@OLD_NOTE_VERBOSITY */;

-- Dump completed
