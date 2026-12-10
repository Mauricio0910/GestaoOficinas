const CACHE_NAME = 'gestao-oficinas-perfis-segregados-v15-9';
const ASSETS = [
  './', './index.html', './styles.css', './app.js',
  './auth-firebase.js', './resgate-login.js', './perfis-acesso.js', './ordens-projecoes.js', './usuarios-firebase.js', './firebase-db.js', './fotos-os.js', './senatran-adapter.js',
  './manifest.json', './icon-192.svg', './icon-512.svg',
  './data/vehicle-catalog.sample.json', './data/inspection-catalog.sample.json',
  './assets/vehicles/automovel.png', './assets/vehicles/suv.png',
  './assets/vehicles/caminhonete.jpg', './assets/vehicles/caminhao-toco.jpg',
  './assets/vehicles/caminhao-bau.svg', './assets/vehicles/onibus.jpg',
  './assets/vehicles/moto.svg'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // HTML, JavaScript e CSS sempre priorizam a versão publicada.
  const fresh = request.mode === 'navigate' || /\.(html|js|css)$/.test(url.pathname) || url.pathname.endsWith('/GestaoOficinas/');
  if (fresh) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
      }
      return response;
    }).catch(() => caches.match(request)));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
});
