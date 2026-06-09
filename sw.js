const CACHE_NAME = 'agrivision-cache-v2'; // <─── Quando farai modifiche in futuro, cambia questo in v3, v4, ecc.

// Elenco dei file da salvare in locale per l'utilizzo offline
const ASSETS = [
    './',
    './index.html',
    './script.js',
    './manifest.json',
    './libs/tf.min.js',
    './libs/tf-tflite.min.js',
    './assets/models/best_float32.tflite'
];

// 1. Installazione: Forza l'attivazione immediata (Skip Waiting)
self.addEventListener('install', (event) => {
    self.skipWaiting(); // Dice al browser di licenziare subito il vecchio SW
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
});

// 2. Attivazione: Prende il controllo delle schede e pulisce la vecchia cache
self.addEventListener('activate', (event) => {
    event.waitUntil(
        clients.claim().then(() => {
            return caches.keys().then((keys) => {
                return Promise.all(
                    keys.map((key) => {
                        if (key !== CACHE_NAME) {
                            return caches.delete(key); // Rimuove i vecchi file dal telefono
                        }
                    })
                );
            });
        })
    );
});

// 3. Strategia di Fetch: Cache First (Funziona Offline) con fallback su rete
self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            return cachedResponse || fetch(event.request);
        })
    );
});
