import { computed, readonly, ref } from 'vue';

/**
 * Cola de envíos sin señal del mensajero (entregas y cambios de estado).
 *
 * Si el envío falla por falta de conexión, se guarda en el celular (IndexedDB, con foto y firma)
 * y se reenvía solo cuando vuelve la señal. Capacitor: funciona igual (mismo WebView).
 *
 * Reglas del reenvío:
 * - Error de red o servidor caído (5xx, 419 sesión/CSRF vencido): se conserva y se reintenta.
 * - Sesión vencida (redirige a /login): se conserva y se avisa que debe iniciar sesión.
 * - Rechazo de negocio (422, 404, 403): se descarta de la cola y queda en "rechazados" con el motivo
 *   (ej.: despacho ya reasignó el pedido) para que el mensajero lo vea.
 */
export interface QueuedField { key: string; value: string | Blob; filename?: string }
export interface QueuedItem {
    id?: number;
    url: string;
    label: string;
    fields: QueuedField[];
    createdAt: number;
}
export interface RejectedItem { label: string; message: string; at: number }
export type SendResult =
    | { kind: 'ok' }
    | { kind: 'rejected'; message: string }
    | { kind: 'retry'; reason: 'network' | 'server' | 'auth' };

const DB = 'isa-mensajero';
const STORE = 'queue';
const REJECTED_KEY = 'isa-mensajero-rechazados';

const pending = ref(0);
const flushing = ref(false);
const authNeeded = ref(false);
const rejected = ref<RejectedItem[]>(loadRejected());

function loadRejected(): RejectedItem[] {
    try { return JSON.parse(localStorage.getItem(REJECTED_KEY) ?? '[]'); } catch { return []; }
}
function saveRejected(): void {
    try { localStorage.setItem(REJECTED_KEY, JSON.stringify(rejected.value.slice(0, 20))); } catch { /* sin almacenamiento */ }
}

function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const r = run(t.objectStore(STORE));
        t.oncomplete = () => { db.close(); resolve(r.result); };
        t.onerror = () => { db.close(); reject(t.error); };
    });
}

const all = (): Promise<QueuedItem[]> => tx('readonly', (s) => s.getAll() as IDBRequest<QueuedItem[]>);

async function refreshCount(): Promise<void> {
    try { pending.value = await tx('readonly', (s) => s.count()); } catch { pending.value = 0; }
}

function xsrfToken(): string {
    const m = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    return m?.[1] ? decodeURIComponent(m[1]) : '';
}

function toFormData(fields: QueuedField[]): FormData {
    const fd = new FormData();
    for (const f of fields) {
        if (typeof f.value === 'string') fd.append(f.key, f.value);
        else fd.append(f.key, f.value, f.filename ?? 'archivo');
    }
    return fd;
}

/** Envía un formulario al servidor y clasifica la respuesta (ver reglas arriba). */
export async function send(url: string, fields: QueuedField[]): Promise<SendResult> {
    let res: Response;
    try {
        res = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-XSRF-TOKEN': xsrfToken() },
            body: toFormData(fields),
        });
    } catch {
        return { kind: 'retry', reason: 'network' };
    }
    if (res.redirected && new URL(res.url).pathname.startsWith('/login')) return { kind: 'retry', reason: 'auth' };
    if (res.status === 401) return { kind: 'retry', reason: 'auth' };
    if (res.status === 419 || res.status >= 500) return { kind: 'retry', reason: 'server' };
    if (res.ok) return { kind: 'ok' };
    let message = 'El servidor no aceptó el envío.';
    try {
        const body = await res.json();
        message = body.message ?? Object.values(body.errors ?? {}).flat()[0] ?? message;
    } catch { /* respuesta sin JSON */ }
    return { kind: 'rejected', message: String(message) };
}

export async function enqueue(item: Omit<QueuedItem, 'id' | 'createdAt'>): Promise<void> {
    await tx('readwrite', (s) => s.add({ ...item, createdAt: Date.now() }));
    await refreshCount();
}

/** Reenvía en orden lo guardado. Se detiene en el primer fallo de conexión para conservar el orden. */
export async function flush(): Promise<void> {
    if (flushing.value || !navigator.onLine) return;
    flushing.value = true;
    try {
        for (const item of await all()) {
            const r = await send(item.url, item.fields);
            if (r.kind === 'retry') {
                authNeeded.value = r.reason === 'auth';
                break;
            }
            authNeeded.value = false;
            if (r.kind === 'rejected') {
                rejected.value.unshift({ label: item.label, message: r.message, at: Date.now() });
                saveRejected();
            }
            await tx('readwrite', (s) => s.delete(item.id as number));
        }
    } finally {
        flushing.value = false;
        await refreshCount();
    }
}

export function dismissRejected(): void {
    rejected.value = [];
    saveRejected();
}

/** Envía ya; si no hay señal, lo guarda para después. Devuelve qué pasó. */
export async function sendOrQueue(url: string, label: string, fields: QueuedField[]): Promise<SendResult | { kind: 'queued' }> {
    const r = await send(url, fields);
    if (r.kind === 'retry') {
        await enqueue({ url, label, fields });
        return { kind: 'queued' };
    }
    return r;
}

let started = false;
/** Arranca el reenvío automático: al volver la señal, al abrir la app y cada minuto. */
export function startOfflineQueue(): void {
    if (started || typeof window === 'undefined' || !('indexedDB' in window)) return;
    started = true;
    void refreshCount().then(flush);
    window.addEventListener('online', () => void flush());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void flush());
    setInterval(() => void flush(), 60_000);
}

export const queue = {
    pending: readonly(pending),
    flushing: readonly(flushing),
    authNeeded: readonly(authNeeded),
    rejected: readonly(rejected),
    hasPending: computed(() => pending.value > 0),
};
