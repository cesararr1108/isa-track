# Manual de instalación y puesta en producción — ISA Track

Dos partes, cada una paso a paso y con los errores que ya aparecieron:

1. **Montar el entorno de desarrollo en Windows** (también sirve si formateas el PC y empiezas de cero).
2. **Pasar a producción** el sistema (servidor) y la app del mensajero (APK).

> Escribe los comandos **sin** el `PS C:\...>` del inicio. Eso es el prompt de PowerShell, no parte del comando.

---

## Antes de formatear el PC: qué guardar

El código está en GitHub, así que se recupera con `git clone`. Lo que **no** está en GitHub y se pierde si no lo copias:

| Qué | Dónde está | Por qué importa |
|---|---|---|
| `.env` | raíz del proyecto | Configuración y claves. En desarrollo se rehace; el de **producción vive en el servidor**, no en tu PC. |
| `database\database.sqlite` | carpeta `database` | Solo datos de prueba. Se regenera con `migrate:fresh --seed`. |
| **Archivo de firma de la app** (`.jks`) | donde lo hayas guardado (ver 2.D) | **Sin él no puedes actualizar la app en Play Store.** Cópialo a un lugar seguro y guarda su contraseña. |
| Trabajo sin subir | commits locales | Antes de formatear: `git status` y `git push`. |

---

# PARTE 1 — Entorno de desarrollo en Windows

Tiempo aproximado: 1 hora (la mayoría es esperar descargas).

## 1.1 Programas que se instalan una sola vez

Abre **PowerShell** (normal, no como administrador):

```powershell
winget install Git.Git
winget install OpenJS.NodeJS.LTS
winget install PHP.PHP.8.3
```

**Composer no está en winget.** Descarga e instala https://getcomposer.org/Composer-Setup.exe con las opciones por defecto.

Cierra PowerShell, ábrelo de nuevo y verifica:

```powershell
git --version
php -v
composer -V
node -v
```

Se necesita PHP 8.3 o superior y Node 22 o superior.

### Errores comunes

| Mensaje | Causa y solución |
|---|---|
| `php : El término 'php' no se reconoce` | Windows no tiene PHP en el PATH. Cierra y abre PowerShell. Si sigue, busca dónde quedó: `Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter php.exe -Recurse` y agrega esa **carpeta** al PATH: `[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";C:\RUTA\DE\LA\CARPETA", "User")`. Cierra y abre PowerShell. |
| `winget: No package found matching input criteria` (Composer) | Normal: usa el instalador de getcomposer.org. |
| `npm : No se puede cargar el archivo npm.ps1 ... la ejecución de scripts está deshabilitada` | Ejecuta una vez `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` (responde `S`). Alternativa: escribe `npm.cmd` en vez de `npm`. |
| `No se encuentra ningún proceso con el nombre "C:\...>php"` | Pegaste el prompt junto con el comando. Escribe solo `php -v`. |

## 1.2 Activar extensiones de PHP

PHP en Windows trae varias extensiones apagadas.

```powershell
php --ini
```

Mira "Loaded Configuration File":

- **Vacío:** ve a la carpeta de PHP (`Split-Path (Get-Command php).Source`), copia `php.ini-development` y pégala como `php.ini`.
- **Con ruta:** ábrelo con `notepad "RUTA\php.ini"` (como administrador si da "acceso denegado").

Quita el `;` del inicio de estas líneas (Ctrl+F para buscarlas) y guarda:

```ini
extension=fileinfo
extension=mbstring
extension=openssl
extension=pdo_sqlite
extension=sqlite3
extension=curl
extension=gd
extension=zip
```

Verifica (deben salir las 8):

```powershell
php -m | findstr /i "sqlite mbstring openssl fileinfo gd zip curl"
```

## 1.3 Bajar el proyecto e instalarlo

```powershell
cd $HOME\Documents
git clone https://github.com/cesararr1108/isa-track.git
cd isa-track
git checkout claude/friendly-lamport-2dtj22
composer install
npm ci
copy .env.example .env
php artisan key:generate
```

> La rama `claude/friendly-lamport-2dtj22` tiene lo último. Cuando esos cambios estén en `main`, usa `main` en vez de esa rama.

Si `git clone` pide credenciales, el repositorio es privado: inicia sesión con tu cuenta de GitHub en la ventana que se abre.

## 1.4 Base de datos: SQLite (la más simple para desarrollo)

Abre `.env` (`notepad .env`):

- Cambia `DB_CONNECTION=pgsql` por `DB_CONNECTION=sqlite`.
- Borra o comenta con `#` las líneas `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`.

Crea la base con datos de demostración:

```powershell
New-Item database\database.sqlite -ItemType File
php artisan migrate:fresh --seed
```

> `migrate:fresh` **borra todo** y vuelve a crearlo. Úsalo solo en desarrollo.

Comprueba que todo está bien:

```powershell
php artisan test
```

Deben pasar todas las pruebas (249 al día de hoy).

## 1.5 Levantar el sistema

Dos ventanas de PowerShell, ambas dentro de `Documents\isa-track`:

```powershell
php artisan serve
```

```powershell
npm run dev
```

Abre http://localhost:8000.

| Usuario | Clave | Qué ve |
|---|---|---|
| `admin@demo.test` | `password` | Panel completo de la empresa |
| `despacho@demo.test` | `password` | Despachador |
| `gerencia@demo.test` | `password` | Solo consulta |
| `conductor@demo.test` | `password` | App del mensajero (`/mensajero`) |

### Errores comunes

| Síntoma | Causa y solución |
|---|---|
| `could not find driver` al migrar | Falta `pdo_sqlite` / `sqlite3` en `php.ini` (1.2). |
| `Vite manifest not found` | Falta compilar: `npm run build` (o tener `npm run dev` corriendo). |
| Página sin estilos o en blanco desde otro dispositivo o desde el emulador | `npm run dev` apunta a `localhost:5173`, que otro dispositivo no alcanza. Cierra `npm run dev`, borra `public\hot` y ejecuta `npm run build`. |
| `No application encryption key has been specified` | Falta `php artisan key:generate`. |
| Puerto 8000 ocupado | `php artisan serve --port=8001`. |
| Una prueba `ArchitectureTest` falla con "data provider ... empty" | Era un fallo en Windows ya corregido. Haz `git pull`. |
| Cambié `.env` y no se nota | `php artisan config:clear`. |

## 1.6 Probar la app del mensajero en el navegador

Entra con `conductor@demo.test`. Si "Mi ruta de hoy" sale vacía, no hay pedidos asignados: entra como `despacho@demo.test`, programa una ruta para el mensajero y recarga.

Para probar la **cola sin señal**: en Chrome, F12 → Network → "Offline", registra una entrega, desmarca "Offline" y mira que se envíe sola.

## 1.7 Probar la app Android (APK) en desarrollo

La app **carga tu sitio por HTTPS** (no acepta HTTP). Para probar desde el PC usa un túnel temporal.

**Instalar y abrir el túnel:**

```powershell
winget install --id Cloudflare.cloudflared -e
```

Cierra y abre PowerShell. Con `php artisan serve` corriendo:

```powershell
cloudflared tunnel --url http://localhost:8000
```

Imprime una dirección `https://algo-aleatorio.trycloudflare.com`. **Cámbiala por la tuya**: no copies un texto de ejemplo. Ábrela en el navegador; debe verse el login. **Esa dirección cambia cada vez que reinicias el túnel**, y la app debe recompilarse con la nueva.

**Instalar Android Studio:** https://developer.android.com/studio. Al abrir la carpeta `android` del proyecto pedirá el **Android SDK**: acepta la ruta que propone (`C:\Users\TU_USUARIO\AppData\Local\Android\Sdk`) y descarga **Android 16 (API 36)** y "SDK Platform-Tools" desde **File → Settings → Languages & Frameworks → Android SDK**. La primera sincronización de Gradle puede tardar casi 20 minutos.

**Compilar:**

```powershell
Remove-Item public\hot -ErrorAction SilentlyContinue
npm run build
$env:ISA_APP_URL = "https://TU-DIRECCION-REAL.trycloudflare.com"
npm run android:sync
```

En Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**. El archivo queda en:

`android\app\build\outputs\apk\debug\app-debug.apk`

**Instalar:** por cable (Depuración USB activada, botón Run verde) o pasando el `.apk` al celular. Para probar sin celular real sirve **BlueStacks**.

Inicia sesión con `conductor@demo.test`. Para probar el GPS en segundo plano: activa una ruta, bloquea la pantalla y mira el mapa en vivo del panel. Android debe tener la ubicación en **"Permitir todo el tiempo"**.

### Errores de la app

| Síntoma | Causa y solución |
|---|---|
| `Página web no disponible ... ERR_NAME_NOT_RESOLVED` | La app se compiló con una dirección falsa o vieja. Ejecuta `npm run android:sync` con la dirección **real y actual** y recompila. |
| `Android SDK path not specified` | Falta instalar el SDK (ver arriba). |
| No hay carpeta `build` ni APK | Aún no compilaste: usa Build → Build APK(s). |
| 502 / error 1033 en el túnel | `php artisan serve` no está corriendo, o cerraste el túnel. |
| La app abre pero sin estilos | Quedó `public\hot` o `npm run dev` activo: repite `Remove-Item public\hot` y `npm run build`. |
| El GPS se corta con la pantalla bloqueada | Falta el permiso "Permitir todo el tiempo" y la notificación fija de Android. |

---

# PARTE 2 — Paso a producción

## 2.A Qué necesitas

- Un **servidor** Ubuntu 22.04 o 24.04 (un VPS de 2 GB de RAM alcanza para empezar) con acceso SSH.
- Un **dominio** (por ejemplo `app.tuempresa.com`) apuntando a la IP del servidor (registro DNS tipo A).
- Los cambios en la rama **`main`** (el servidor hace `git pull origin main`). Pídelo cuando quieras que se suba a `main`.

## 2.B Preparar el servidor (una sola vez)

Conéctate por SSH y ejecuta:

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install nginx postgresql git unzip curl \
  php8.3-fpm php8.3-cli php8.3-pgsql php8.3-mbstring php8.3-xml php8.3-curl php8.3-zip php8.3-gd php8.3-bcmath php8.3-intl
sudo apt -y install composer
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs
```

Verifica: `php -v` (8.3+), `node -v` (22+), `composer -V`.

**Base de datos PostgreSQL** (cambia la clave por una larga y propia):

```bash
sudo -u postgres psql -c "CREATE USER isa WITH PASSWORD 'CAMBIA_ESTA_CLAVE';"
sudo -u postgres psql -c "CREATE DATABASE isa_track OWNER isa;"
```

## 2.C Instalar el sistema

```bash
sudo mkdir -p /var/www && cd /var/www
sudo git clone https://github.com/cesararr1108/isa-track.git
sudo chown -R $USER:$USER /var/www/isa-track
cd /var/www/isa-track
git checkout main
composer install --no-dev --optimize-autoloader
npm ci && npm run build
cp .env.example .env
php artisan key:generate
```

Edita `.env` (`nano .env`) con los valores de producción:

```ini
APP_ENV=production
APP_DEBUG=false
APP_URL=https://app.tuempresa.com

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=isa_track
DB_USERNAME=isa
DB_PASSWORD=CAMBIA_ESTA_CLAVE

SESSION_SECURE_COOKIE=true
LOG_LEVEL=warning

ISA_DEPOT_LAT=6.2120      # coordenadas de tu bodega
ISA_DEPOT_LNG=-75.5850
```

> `APP_DEBUG=false` es obligatorio: con `true` los errores muestran datos internos a cualquiera.

Crea las tablas **sin** datos de demostración:

```bash
php artisan migrate --force
```

> **No ejecutes `db:seed` ni `migrate:fresh --seed` en producción.** El seeder crea usuarios demo con la clave `password`, y `migrate:fresh` borra todos los datos.

**Crea tu empresa real y su administrador:**

```bash
php artisan isa:crear-empresa "Nombre de tu empresa" --nit=900123456-7 \
  --admin-nombre="Tu Nombre" --admin-email=tu@correo.com
```

Te pide la contraseña sin mostrarla (mínimo 8, con letras y números). Desde el panel, con ese administrador, creas después a los despachadores, mensajeros y demás usuarios.

**Permisos y cachés:**

```bash
sudo chown -R www-data:www-data storage bootstrap/cache
php artisan storage:link
php artisan optimize:clear
php artisan config:cache && php artisan route:cache && php artisan view:cache
```

## 2.D Nginx y HTTPS

Crea `/etc/nginx/sites-available/isa-track`:

```nginx
server {
    listen 80;
    server_name app.tuempresa.com;
    root /var/www/isa-track/public;
    index index.php;
    client_max_body_size 12M;   # fotos de entrega

    location / { try_files $uri $uri/ /index.php?$query_string; }
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }
    location ~ /\.(?!well-known).* { deny all; }
}
```

Actívalo y pide el certificado HTTPS gratuito:

```bash
sudo ln -s /etc/nginx/sites-available/isa-track /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt -y install certbot python3-certbot-nginx
sudo certbot --nginx -d app.tuempresa.com
```

Abre `https://app.tuempresa.com` y entra con el administrador que creaste.

## 2.E Actualizar el sistema cuando haya cambios

```bash
cd /var/www/isa-track
git pull origin main && composer install --no-dev --optimize-autoloader && npm ci && npm run build \
 && php artisan migrate --force && php artisan optimize:clear && php artisan config:cache && php artisan route:cache && php artisan view:cache
```

## 2.F Copias de seguridad (no te las saltes)

Diario, con `cron` (`crontab -e`):

```bash
0 3 * * * pg_dump -U isa -h 127.0.0.1 isa_track | gzip > /var/backups/isa_track_$(date +\%F).sql.gz
0 3 * * * tar czf /var/backups/isa_storage_$(date +\%F).tar.gz -C /var/www/isa-track storage/app
```

Las fotos y firmas de entrega están en `storage/app` (carpeta `evidence`). Copia esos archivos fuera del servidor de vez en cuando.

### Errores comunes en producción

| Síntoma | Causa y solución |
|---|---|
| `Vite manifest not found` | Falta `npm ci && npm run build`. Si existe `public/hot`, bórralo. |
| Error 500 sin detalle | Mira `storage/logs/laravel.log`. Casi siempre es `.env` mal escrito, o permisos: `sudo chown -R www-data:www-data storage bootstrap/cache`. |
| `502 Bad Gateway` | PHP-FPM caído o ruta del socket distinta: `sudo systemctl status php8.3-fpm`. |
| `413 Request Entity Too Large` al subir foto | Sube `client_max_body_size` en Nginx. Si usas más de 8 MB, ajusta también `upload_max_filesize` y `post_max_size` en `php.ini`. |
| Login que se queda cargando o se cierra la sesión | Falta HTTPS con `SESSION_SECURE_COOKIE=true`, o `APP_URL` no coincide con el dominio. Luego `php artisan config:cache`. |
| Cambié `.env` y no se nota | `php artisan config:clear` y luego `config:cache`. |
| `SQLSTATE ... connection refused` | PostgreSQL apagado o datos de `.env` mal: `sudo systemctl status postgresql`. |
| El mapa no carga | El servidor necesita salida a Internet para las teselas (OpenFreeMap, OpenStreetMap, Esri). |

---

## 2.G App del mensajero en producción

La app es una envoltura de la web. **Todo lo que cambie en el sistema llega solo a los celulares** al desplegar en el servidor. La app se recompila únicamente si cambia el **dominio**, el ícono o el nombre, o se actualiza el plugin de GPS.

**1. Con el sistema en producción y HTTPS funcionando**, en tu PC (dentro de `isa-track`):

```powershell
$env:ISA_APP_URL = "https://app.tuempresa.com"
npm ci
npm run build
npm run android:sync
npm run android:open
```

**2. Ícono y nombre** (opcional, antes de firmar): en Android Studio, clic derecho en `app` → **New → Image Asset** para el ícono. El nombre visible se cambia en `android\app\src\main\res\values\strings.xml`.

**3. Crear la firma de la app (una sola vez).** En Android Studio: **Build → Generate Signed App Bundle / APK → Android App Bundle (o APK) → Create new...**

- Guarda el archivo `.jks` y anota su contraseña y el alias.
- **Haz copia en un lugar seguro y fuera del PC.** Si lo pierdes no podrás actualizar la app en Play Store. **No lo subas a GitHub.**

**4. Generar el archivo firmado:** en el mismo asistente elige la firma, el modo **release** y termina.

- **APK** (reparto directo): `android\app\release\app-release.apk`.
- **AAB** (Play Store): `android\app\release\app-release.aab`.

**5. Repartir:**

- **Directo (pocos mensajeros):** pasa el `.apk` por WhatsApp, Drive o USB. Android pedirá "permitir instalar de esta fuente" y avisará de origen desconocido; es normal.
- **Play Store (flotas grandes):** crea una cuenta de desarrollador en Play Console, sube el `.aab`, crea la ficha y la política de privacidad, y **declara el uso de ubicación en segundo plano**: *seguimiento de la entrega en curso, visible para el cliente y para despacho*. Google revisa esa declaración y puede tardar días.

**6. Probar antes de repartir** con un mensajero real: inicio de sesión, ruta, entrega con foto y firma, y GPS con pantalla bloqueada.

### Errores de la app en producción

| Síntoma | Causa y solución |
|---|---|
| La app dice "Página web no disponible" | El dominio con el que se compiló no responde, o se compiló con la dirección equivocada. Revisa `ISA_APP_URL` y repite `npm run android:sync` y la compilación. |
| La app no abre el sitio (HTTPS) | El certificado venció: `sudo certbot renew`. |
| No se actualiza una pantalla en los celulares | Despliega en el servidor (2.E). Si se instaló como PWA, sube `VERSION` en `public/sw-mensajero.js` para forzar el cambio. |
| El mapa en vivo no muestra al mensajero | La app no tiene la ubicación en "Permitir todo el tiempo", o el celular ahorra batería y cierra la app. Desactiva la optimización de batería para la app. |
| Play Store rechaza la app | Casi siempre falta la declaración de ubicación en segundo plano o la política de privacidad. |
| "App no instalada" al actualizar un APK | El APK nuevo está firmado con otra llave. Hay que usar siempre el mismo `.jks`. |
| iPhone | No hay versión iOS aún: necesita un Mac con Xcode. Mientras tanto se usa la web (PWA) desde Safari, sin GPS en segundo plano. |

---

## Lista rápida para el día del lanzamiento

- [ ] Dominio apuntando al servidor y HTTPS con candado.
- [ ] `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`.
- [ ] Empresa y administrador creados con `isa:crear-empresa` (sin usuarios demo).
- [ ] Zonas con tarifa, mensajeros y usuarios creados desde el panel.
- [ ] Copia diaria de la base y de `storage/app` funcionando.
- [ ] APK firmado con el dominio real, probado con un mensajero.
- [ ] Archivo `.jks` y su contraseña guardados fuera del PC.
