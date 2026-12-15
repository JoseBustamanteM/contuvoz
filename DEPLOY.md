# Desplegar ContuVoz en una VPS (contuvoz.cl)

Todo queda en la VPS: frontend, backend y base de datos. La app se abre en
**https://contuvoz.cl**. El HTTPS (que necesitan la cámara, el micrófono y la
cookie de sesión) lo pone Nginx con un certificado gratuito de Let's Encrypt.

```
Cliente ──https──▶ VPS: Nginx ─┬─ /      → frontend (dist/)
                               └─ /api/ → NestJS (PM2) → MariaDB
```

## Demo rápida desde tu PC (sin VPS)

Para mostrarla mientras la VPS no está lista. La app funciona solo **mientras tu
PC esté encendido** y con estas tres terminales abiertas:

```bash
# 1) Backend
cd server-nest
npm run start:dev
```

```bash
# 2) Frontend de producción + servidor (sirve la app y manda /api al backend)
npm run demo
```

```bash
# 3) Túnel de Cloudflare
cloudflared tunnel --url http://localhost:8080
```

La terminal 3 imprime una dirección `https://…trycloudflare.com`: esa es la que se
comparte. Cambia cada vez que se vuelve a abrir el túnel. Si no cambiaste el
frontend, basta con `npm run demo:servir` (no lo recompila).

> No sirve `npm start` para esto: en modo desarrollo el frontend llama a
> `http://localhost:4000`, que para el cliente es su propio computador.

---

Los archivos de configuración están en [`deploy/`](deploy/). Los comandos son para
**Ubuntu 22.04/24.04 o Debian 12**. Los que empiezan con `sudo` piden la clave de
tu usuario en la VPS.

---

## 1. Conectarse

Desde tu PC (PowerShell o la terminal):

```bash
ssh USUARIO@IP_DE_LA_VPS
```

Revisa sistema, memoria y arquitectura:

```bash
cat /etc/os-release | head -2; free -h; uname -m
```

`uname -m` dice `x86_64` (lo más común) o `aarch64` (ARM). Si la memoria total es
**menos de 2 GB**, compila el frontend en tu PC (ver paso 6, opción B).

## 2. Instalar lo necesario

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx mariadb-server git curl build-essential python3
```

Node.js 22:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
node -v && npm -v && pm2 -v
```

cloudflared (para `x86_64`; si es ARM cambia `amd64` por `arm64`):

```bash
curl -L -o /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
sudo dpkg -i /tmp/cloudflared.deb
cloudflared --version
```

## 3. Bajar el código

```bash
sudo mkdir -p /opt/contuvoz && sudo chown "$USER": /opt/contuvoz
```

**Si el repositorio es público:**

```bash
git clone https://github.com/JoseBustamanteM/contuvoz.git /opt/contuvoz
```

**Si es privado**, con una *deploy key* (solo lectura, solo este repo; no pongas
tokens dentro de la URL):

```bash
ssh-keygen -t ed25519 -C "vps-contuvoz" -f ~/.ssh/contuvoz -N ""
cat ~/.ssh/contuvoz.pub
```

Copia lo que imprime y pégalo en GitHub → el repo → **Settings → Deploy keys →
Add deploy key** (sin marcar "Allow write access"). Luego:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/contuvoz\n' >> ~/.ssh/config
git clone git@github.com:JoseBustamanteM/contuvoz.git /opt/contuvoz
```

## 4. Base de datos

Elige una clave para la base y úsala en los dos lugares donde dice `CLAVE_DE_LA_BASE`:

```bash
sudo mariadb -e "CREATE DATABASE contuvoz CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER 'contuvoz'@'localhost' IDENTIFIED BY 'CLAVE_DE_LA_BASE';
GRANT ALL PRIVILEGES ON contuvoz.* TO 'contuvoz'@'localhost';
FLUSH PRIVILEGES;"
```

Estructura y datos base (roles, tipos de actividad, colegio de prueba):

```bash
cd /opt/contuvoz
sudo mariadb contuvoz < "script DB + insert/01_estructura.sql"
sudo mariadb contuvoz < "script DB + insert/02_datos_base.sql"
sudo mariadb contuvoz -e "SHOW TABLES;"
```

Deben aparecer 17 tablas.

## 5. Backend

```bash
cd /opt/contuvoz/server-nest
cp ../deploy/env.produccion.ejemplo .env
openssl rand -hex 32
nano .env
```

En `nano`: pon la clave del paso 4 en `DATABASE_URL`, pega el resultado de
`openssl` en `JWT_SECRET`, guarda con **Ctrl+O, Enter** y sal con **Ctrl+X**.

```bash
npm ci
npx prisma generate
npm run build
npm run crear-admin
```

`crear-admin` te pide RUT, nombres, correo, teléfono y contraseña del primer
administrador de esta base.

Arrancar y dejarlo como servicio:

```bash
pm2 start dist/main.js --name contuvoz-api
pm2 save
pm2 startup
```

`pm2 startup` imprime un comando que empieza con `sudo env PATH=…`: **cópialo y
ejecútalo**, así el backend vuelve solo si se reinicia la VPS.

Prueba (debe responder `401`, que significa "funciona, pero no iniciaste sesión"):

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:4000/api/auth/me
```

## 6. Frontend

**Opción A — compilar en la VPS** (2 GB de RAM o más):

```bash
cd /opt/contuvoz
npm ci
npm run build
ls dist/contuvoz/browser/index.html
```

**Opción B — compilar en tu PC** (VPS con poca memoria). En tu PC, en la carpeta del
proyecto:

```bash
npm run build
scp -r dist USUARIO@IP_DE_LA_VPS:/opt/contuvoz/
```

## 7. Nginx y certificado HTTPS

Antes, el dominio tiene que apuntar a la VPS. En Cloudflare → DNS → Records hay
dos registros **A** (`@` y `www`) con la IP de la VPS, en **DNS only** (nube
gris). Comprobar: `nslookup contuvoz.cl` debe mostrar esa IP.

**Certificado, una sola vez.** Nginx no arranca con nuestra configuración si el
certificado no existe, así que primero se responde solo a la comprobación de
Let's Encrypt:

```bash
sudo apt install -y certbot
sudo mkdir -p /var/www/letsencrypt
printf 'server {\n  listen 80;\n  listen [::]:80;\n  server_name contuvoz.cl www.contuvoz.cl;\n  location /.well-known/acme-challenge/ { root /var/www/letsencrypt; }\n}\n' | sudo tee /etc/nginx/sites-enabled/contuvoz-acme
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/letsencrypt -d contuvoz.cl -d www.contuvoz.cl
sudo rm /etc/nginx/sites-enabled/contuvoz-acme
```

Se renueva solo (`certbot.timer`). Nginx lee el certificado nuevo al recargar,
y de eso se encarga este archivo:

```bash
printf '#!/bin/sh\nsystemctl reload nginx\n' | sudo tee /etc/letsencrypt/renewal-hooks/deploy/recargar-nginx.sh
sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/recargar-nginx.sh
```

**Configuración de la app:**

```bash
sudo cp /opt/contuvoz/deploy/nginx-seguridad.conf /etc/nginx/snippets/contuvoz-seguridad.conf
sudo cp /opt/contuvoz/deploy/nginx-contuvoz-app.conf /etc/nginx/snippets/contuvoz-app.conf
sudo cp /opt/contuvoz/deploy/nginx-contuvoz.conf /etc/nginx/sites-available/contuvoz
sudo ln -sf /etc/nginx/sites-available/contuvoz /etc/nginx/sites-enabled/contuvoz
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -s -o /dev/null -w "%{http_code}\n" http://localhost/
curl -s -o /dev/null -w "%{http_code}\n" http://localhost/api/auth/me
```

Debe dar `200` y `401`. Luego, lo mismo en `https://contuvoz.cl/`.

`contuvoz-seguridad.conf` tiene las cabeceras de seguridad (política de
contenido, cámara y micrófono solo para la app, etc.). La configuración
la incluye, igual que `contuvoz-app.conf` (lo que sirve la app), así que
**siempre se copian los tres**, también al actualizar. Para revisar que llegan:
`curl -sI http://localhost/ | grep -i content-security`.

> Si la VPS **ya tiene otros sitios en Nginx**, no borres `default` sin revisar:
> avísame y ajustamos la configuración para que convivan.

## 8. Túnel de Cloudflare (opcional)

Ya no hace falta para entrar a la app. Sirve como dirección de emergencia si el
dominio o el certificado fallan.

```bash
sudo cp /opt/contuvoz/deploy/contuvoz-tunel.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now contuvoz-tunel
sleep 8
journalctl -u contuvoz-tunel --no-pager | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1
```

El último comando imprime la dirección. **Cambia cada vez que se
reinicia el túnel o la VPS**: vuelve a correr ese comando para verla.

## 9. Probar

Abre https://contuvoz.cl en el navegador y revisa:

- [ ] Iniciar sesión con el admin del paso 5, y recargar: la sesión se mantiene.
- [ ] Gestión de usuarios: crear un profesor y un estudiante.
- [ ] Con el estudiante: Pinta letras, Comunícate (cámara), Hablemos (micrófono),
      Une palabras.
- [ ] Mis logros del estudiante muestra lo que acaba de jugar.

---

## Actualizar después de nuevos cambios

```bash
bash /opt/contuvoz/deploy/actualizar.sh
```

Si el cambio tocó la configuración de Nginx (`deploy/nginx-*.conf`), cópiala
otra vez y recarga:

```bash
sudo cp /opt/contuvoz/deploy/nginx-seguridad.conf /etc/nginx/snippets/contuvoz-seguridad.conf
sudo cp /opt/contuvoz/deploy/nginx-contuvoz-app.conf /etc/nginx/snippets/contuvoz-app.conf
sudo cp /opt/contuvoz/deploy/nginx-contuvoz.conf /etc/nginx/sites-available/contuvoz
sudo nginx -t && sudo systemctl reload nginx
```

Si el cambio trae scripts nuevos de base de datos, `actualizar.sh` se detiene
después de bajar el código y los lista. Aplícalos (hace un respaldo antes) y
vuelve a ejecutar `actualizar.sh`:

```bash
sudo bash /opt/contuvoz/deploy/aplicar-cambios.sh
```

### Registro de scripts

La tabla `cambios_aplicados` guarda qué scripts de `script DB + insert/cambios/`
tiene la base; `aplicar-cambios.sh` aplica solo los que faltan, en orden, y los
anota. Para ver qué falta sin aplicar nada:
`sudo bash /opt/contuvoz/deploy/aplicar-cambios.sh --revisar`.

**Una sola vez, en una base que ya existía antes del registro:** crea la tabla
y marca como aplicados todos los scripts hasta `2026-11-17_cambios_aplicados.sql`.
Hazlo solo si la base de verdad los tiene. Para comprobarlo, esta consulta debe
mostrar 1 en todas las columnas:

```bash
sudo mariadb contuvoz -e "SELECT
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='vinculo_estudiante') AS vinculos,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='actividad' AND COLUMN_NAME='duracion') AS duracion,
  (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='contuvoz' AND INDEX_NAME='idx_sesion_rut_fecha') AS indices_sesion,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='actividad' AND COLUMN_NAME='id_intento') AS intento,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='actividad' AND COLUMN_NAME='version_reglas') AS version_reglas,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='resultado_pronunciacion' AND COLUMN_NAME='texto_esperado' AND DATA_TYPE='varchar') AS letras,
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='contuvoz' AND CONSTRAINT_NAME='chk_une_rangos') AS checks,
  (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='contuvoz' AND INDEX_NAME='idx_actividad_usuario_fecha') AS indice_fecha,
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='contuvoz' AND TABLE_NAME='auditoria') AS auditoria;"
```

Si alguna da 0, aplica primero ese script a mano. Luego:

```bash
sudo mariadb contuvoz < "/opt/contuvoz/script DB + insert/cambios/2026-11-17_cambios_aplicados.sql"
```

Al **agregar un script nuevo** a `cambios/`: nómbralo `AAAA-MM-DD_descripcion.sql`
(se aplican en orden alfabético), aplica el mismo cambio en `01_estructura.sql`
y suma su nombre al `INSERT` del final de `02_datos_base.sql`.

## Respaldos

La base tiene los datos de los niños y su progreso: si se pierde, no hay forma
de recuperarla sin un respaldo.

### Activar el respaldo diario

Una sola vez (y otra vez solo si cambian estos archivos):

```bash
sudo cp /opt/contuvoz/deploy/contuvoz-respaldo.service /opt/contuvoz/deploy/contuvoz-respaldo.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now contuvoz-respaldo.timer
```

Cada día a las 03:30 deja un archivo `contuvoz_AAAA-MM-DD_HHMM.sql.gz` en
`/var/backups/contuvoz` (solo root puede leerlo) y borra los de más de 14 días.
Si la VPS estaba apagada a esa hora, lo hace al encender.

También copia los PDF e imágenes de la biblioteca (`/opt/contuvoz/archivos`) a
`/var/backups/contuvoz/archivos`. De esos hay una sola copia que va sumando los
nuevos; lo que se elimina en la app sigue ahí hasta que lo borres a mano.

Hacer uno ahora y revisar que quedó:

```bash
sudo systemctl start contuvoz-respaldo
sudo ls -lh /var/backups/contuvoz
```

Ver si el último falló: `journalctl -u contuvoz-respaldo --no-pager | tail -20`.
Cuándo toca el próximo: `systemctl list-timers contuvoz-respaldo.timer`.

### Copia fuera de la VPS

Los respaldos en la misma VPS no sirven si se pierde la VPS. Al menos una vez
por semana, baja el más reciente a tu PC.

1. En la VPS, deja una copia del último respaldo en tu carpeta personal:

   ```bash
   sudo install -m 600 -o "$USER" "$(sudo ls -t /var/backups/contuvoz/*.sql.gz | head -1)" ~/contuvoz_respaldo.sql.gz
   ```

2. En tu PC (PowerShell), bájala:

   ```bash
   scp USUARIO@IP_DE_LA_VPS:contuvoz_respaldo.sql.gz .
   ```

3. De vuelta en la VPS, borra la copia: `rm ~/contuvoz_respaldo.sql.gz`.

La base no incluye los PDF e imágenes de la biblioteca. Para bajarlos, haz lo
mismo con este archivo en vez del anterior:

```bash
sudo tar -czf ~/contuvoz_archivos.tar.gz -C /var/backups/contuvoz archivos && sudo chown "$USER" ~/contuvoz_archivos.tar.gz
```

Guárdalo en un lugar privado: tiene RUTs, nombres y correos. No lo subas a git
ni a carpetas compartidas.

### Probar que se puede restaurar

Un respaldo que nunca se probó puede no servir. Cada cierto tiempo, en la VPS,
restaurarlo en una base **aparte** (no toca la real) y contar las filas:

```bash
sudo mariadb -e "CREATE DATABASE contuvoz_prueba CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
sudo sh -c 'zcat "$(ls -t /var/backups/contuvoz/*.sql.gz | head -1)" | mariadb contuvoz_prueba'
sudo mariadb contuvoz_prueba -e "SELECT COUNT(*) AS usuarios FROM usuario; SELECT COUNT(*) AS actividades FROM actividad;"
sudo mariadb -e "DROP DATABASE contuvoz_prueba;"
```

Los números deben parecerse a los de la base real.

### Restaurar de verdad

Solo si la base real se dañó o se perdió. **Reemplaza todo lo que haya en
`contuvoz`** por lo del respaldo: lo registrado después de ese respaldo se
pierde.

```bash
pm2 stop contuvoz-api
sudo systemctl start contuvoz-respaldo
sudo sh -c 'zcat /var/backups/contuvoz/NOMBRE_DEL_RESPALDO.sql.gz | mariadb contuvoz'
pm2 start contuvoz-api
```

El `systemctl start` de la segunda línea guarda primero el estado actual, por si
hay que volver atrás.

Si además se perdieron los PDF e imágenes de la biblioteca:

```bash
sudo mkdir -p /opt/contuvoz/archivos
sudo cp -au /var/backups/contuvoz/archivos/. /opt/contuvoz/archivos/
```

## Zona horaria

Todas las fechas de la base están en **UTC** (el backend las convierte a la
hora de Chile donde hace falta, como en Mis logros). Para que lo que escribe
la propia base (`DEFAULT current_timestamp()`) también quede en UTC:

```bash
sudo mariadb -e "SELECT @@global.time_zone, @@system_time_zone, NOW(), UTC_TIMESTAMP();"
```

Si `NOW()` y `UTC_TIMESTAMP()` son iguales, ya está en UTC. Si no:

```bash
sudo cp /opt/contuvoz/deploy/mariadb-utc.cnf /etc/mysql/mariadb.conf.d/60-contuvoz-utc.cnf
sudo systemctl restart mariadb
pm2 restart contuvoz-api
```

Para leer fechas a mano en hora de Chile:
`CONVERT_TZ(fecha_actividad, '+00:00', 'America/Santiago')` (requiere las
zonas cargadas: `sudo mariadb-tzinfo-to-sql /usr/share/zoneinfo | sudo mariadb mysql`).

## Comandos útiles

| Para | Comando |
|---|---|
| Ver si el backend está vivo | `pm2 status` |
| Ver errores del backend | `pm2 logs contuvoz-api --lines 50` |
| Reiniciar el backend | `pm2 restart contuvoz-api` |
| Ver el certificado y cuándo vence | `sudo certbot certificates` |
| Ensayar la renovación (puede tardar unos minutos) | `sudo certbot renew --dry-run` |
| Dirección actual del túnel | `journalctl -u contuvoz-tunel --no-pager \| grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' \| tail -1` |
| Reiniciar el túnel (cambia la dirección) | `sudo systemctl restart contuvoz-tunel` |
| Errores de Nginx | `sudo tail -n 50 /var/log/nginx/error.log` |

## Si algo falla

| Síntoma | Revisar |
|---|---|
| La página carga pero no se puede iniciar sesión | `pm2 logs contuvoz-api`: suele ser `DATABASE_URL` o `JWT_SECRET` en `.env` |
| `502 Bad Gateway` | El backend no está corriendo: `pm2 status` |
| Inicia sesión pero al recargar se sale | Se está entrando por `http://`: la cookie es `Secure`. Tiene que ser https://contuvoz.cl |
| Comunícate o Hablemos no piden cámara/micrófono | Mismo motivo: tiene que ser la dirección `https://` |
| El navegador dice que el certificado venció | `sudo certbot renew` y `systemctl status certbot.timer` |
| `npm run build` se corta sin error ("Killed") | Falta memoria: usa la opción B del paso 6 |

## Seguridad básica

- Puertos abiertos a internet: 443 (la app), 80 (solo redirige a https y renueva
  el certificado) y SSH. Si usas firewall (`ufw`):
  `sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable` —
  **antes de activarlo, asegúrate de
  que `OpenSSH` quedó permitido**, o te quedarás afuera.
- El `.env` de la VPS no se sube a git y su `JWT_SECRET` es distinto al de desarrollo.
- Para mostrar al cliente, usa **datos ficticios**: no copies la base de desarrollo,
  que tiene RUTs y correos del equipo.
