# App del mensajero (PWA)

La app del mensajero vive dentro del mismo proyecto, en **`/mensajero`**. Es una página web hecha para el celular
que se instala como app (ícono en la pantalla de inicio, pantalla completa). Usa la misma sesión, los mismos
permisos y los mismos casos de uso que el panel y la API.

## Qué hace

| Pantalla | Qué puede hacer el mensajero |
|---|---|
| **Mi ruta de hoy** (`/mensajero`) | Ver sus entregas pendientes en el orden de la ruta (las que van en camino o con novedad, arriba), cuánto debe cobrar, iniciar y terminar la ruta, ver lo entregado hoy y su caja (efectivo que debe entregar y lo cobrado por Nequi, Daviplata, etc.). Se actualiza sola cada minuto. |
| **Pedido** (`/mensajero/pedidos/{id}`) | Llamar o escribir por WhatsApp al cliente, abrir la dirección en Google Maps o Waze, ver paquetes e historial. **Salir a entregar** (en camino), **Reportar novedad** (con motivo) y **Entregar**. |
| **Entregar** | Nombre de quien recibe, foto con la cámara (se reduce a ~300 KB antes de subirla), firma con el dedo y cobro contra entrega con uno o varios medios de pago (avisa si no cuadra). Adjunta el GPS. |

- Al iniciar sesión, un usuario con rol **Mensajero** llega directo a `/mensajero` (y `/` lo manda ahí).
- Mientras tenga una ruta en curso o un pedido en camino, la app **comparte la ubicación** cada 30 s
  (`POST /mensajero/ubicacion`) y pide que no se apague la pantalla (Wake Lock). El mapa en vivo la muestra.
- Cada cambio de estado y la entrega guardan la ubicación en el historial.
- Sin señal, al abrir la app se ve una página de "Estás sin señal" en vez del error del navegador.
- **Entregas sin señal:** si al confirmar una entrega (o al salir a entregar / reportar novedad) no hay conexión, el envío
  queda guardado en el celular (IndexedDB, con foto y firma) y se reenvía solo al volver la señal, al abrir la app y cada
  minuto. Arriba aparece "N envío(s) guardado(s) sin enviar" con botón *Reintentar*. Si el servidor lo rechaza (p. ej. despacho
  reasignó el pedido) se muestra el motivo y se descarta; si la sesión venció, se conserva y pide iniciar sesión de nuevo.

## Instalarla en el celular

**Requisito: HTTPS.** Sin HTTPS el celular no deja usar la cámara, el GPS ni instalar la app
(en `http://192.168.x.x` solo funciona como página web normal, sin GPS).

- **Android (Chrome):** entrar a `https://<dominio>/mensajero` → aparece el aviso **"Instalar"** (o menú ⋮ → "Instalar app").
- **iPhone (Safari):** botón **Compartir** → **"Agregar a inicio"**. La app muestra estas instrucciones.

## Archivos

```
public/mensajero-app/        manifest.json, íconos, página sin conexión
public/sw-mensajero.js       service worker (alcance /mensajero). Nunca guarda páginas ni datos de pedidos.
app/Http/Controllers/Web/DriverAppController.php   pantallas y acciones (rutas driver.* en routes/web.php)
src/Shipping/Infrastructure/Http/DeliverOrderRequest.php   validación de la entrega (compartida con la API)
resources/js/modules/driver/
  pages/DriverHome.vue, pages/DriverOrder.vue
  components/DeliveryForm.vue, SignaturePad.vue, InstallBanner.vue
  layouts/DriverLayout.vue
  device/   ← todo lo que toca el celular: location.ts (GPS), camera.ts (foto), http.ts (sesión), pwa.ts (instalar),
              offlineQueue.ts (cola de envíos sin señal)
tests/Feature/DriverAppTest.php
```

Si cambias el service worker, sube `VERSION` en `public/sw-mensajero.js` para que los celulares tomen el nuevo.

## App Android con GPS en segundo plano (Capacitor)

El navegador **deja de enviar el GPS si el mensajero bloquea la pantalla o cambia de app**. Por eso la misma PWA
viene envuelta en una app Android (proyecto en `android/`, configuración en `capacitor.config.ts`):

- La app **carga el sitio real** (`/mensajero` del dominio): misma sesión, mismas pantallas y misma cola sin señal.
  Un cambio en las pantallas llega con `npm run build` + despliegue, **sin publicar una versión nueva** de la app.
- `device/location.ts` detecta `Capacitor.isNativePlatform()` y usa `@capacitor-community/background-geolocation`:
  un servicio en primer plano con la notificación fija "Compartiendo tu ubicación…" (la exige Android) que sigue
  enviando cada ~30 s (o al moverse 25 m) con la pantalla bloqueada. Se activa solo mientras hay ruta en curso o pedido en camino.
- Los permisos (ubicación, servicio en primer plano, notificaciones) los declara el propio plugin. En el primer uso
  Android pide ubicación; para segundo plano el mensajero debe elegir **"Permitir todo el tiempo"** (la app lo explica y abre Ajustes).
- Dentro de la app no se muestra el aviso de "instalar".

### Generar el APK (necesita Android Studio, en tu computador)

```bash
export ISA_APP_URL=https://tu-dominio.com     # HTTPS obligatorio
npm ci && npm run android:sync                # copia la configuración al proyecto Android
npm run android:open                          # abre Android Studio → Build > Build APK(s) / Android App Bundle
```

Antes de repartirla: cambiar el ícono y el nombre en `android/app/src/main/res`, firmar el APK/AAB (Play Store exige AAB firmado)
y, si se publica en Play Store, **declarar el uso de ubicación en segundo plano** en el formulario de Play Console
(con el motivo: seguimiento de la entrega en curso, visible para el cliente y para despacho).

### Pendiente
- Compilar y probar en un celular real (este entorno no tiene Android SDK).
- iPhone: `npx cap add ios` (requiere Mac con Xcode); el plugin ya trae soporte iOS.
- Si se reparte el APK directo: Android avisa de "origen desconocido"; para flotas grandes conviene Play Store (distribución interna).

Limitación de la cola sin señal: si el celular pierde la señal justo antes de que la respuesta llegue, el reenvío
resulta duplicado; el servidor lo rechaza (pedido ya entregado) y la app lo descarta mostrando el aviso.
