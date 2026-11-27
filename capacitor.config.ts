import type { CapacitorConfig } from '@capacitor/cli';

/**
 * App Android del mensajero: envuelve la PWA de /mensajero (ver docs/app-mensajero.md).
 * La app carga el sitio real (server.url), así la sesión, las pantallas y la cola sin señal
 * son los mismos y los cambios llegan sin publicar una versión nueva.
 * Dominio: variable ISA_APP_URL al ejecutar `npx cap sync` (debe ser HTTPS).
 */
const url = process.env.ISA_APP_URL ?? 'https://isa-track.example.com';

const config: CapacitorConfig = {
    appId: 'com.isatrack.mensajero',
    appName: 'ISA Mensajero',
    webDir: 'public/mensajero-app',
    server: {
        url: `${url.replace(/\/$/, '')}/mensajero`,
        cleartext: false,
        // Solo este dominio se abre dentro de la app; los enlaces externos (Maps, Waze, WhatsApp) salen al sistema.
        allowNavigation: [new URL(url).host],
    },
    android: { allowMixedContent: false },
};

export default config;
