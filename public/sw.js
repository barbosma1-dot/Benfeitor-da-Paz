const CACHE_NAME = 'benfeitor-da-paz-cache-v5';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-192-maskable.png',
  '/icon-512-maskable.png',
  '/favicon-32.png',
  '/brand/dove-brown.png',
  '/brand/dove-white.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Cacheia cada recurso individualmente para que, se um falhar (404, etc.),
      // a instalação do Service Worker inteira não seja abortada.
      return Promise.all(
        ASSETS.map((asset) => {
          return cache.add(asset).catch((err) => {
            console.warn(`[Service Worker] Falha ao cachear recurso individual: ${asset}`, err);
          });
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Ignora chamadas de API (sempre precisam ir direto à rede) e requisições de outra origem
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin || event.request.method !== 'GET') {
    return;
  }

  // ---------------------------------------------------------------------
  // Arquivos de build do Vite (/assets/*.js, /assets/*.css) têm hash no
  // nome do arquivo — ou seja, o conteúdo de um arquivo com esse nome
  // NUNCA muda. Podemos servir 100% do cache (Cache First) sem nunca
  // checar a rede, o que deixa a abertura do app quase instantânea em
  // computadores mais fracos ou com internet lenta. Quando há um deploy
  // novo, os nomes dos arquivos mudam e o cache antigo é limpo no "activate".
  // ---------------------------------------------------------------------
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // ---------------------------------------------------------------------
  // Para o restante (HTML, manifest, ícones): Stale-While-Revalidate.
  // Responde IMEDIATAMENTE com a versão em cache (se existir) para o app
  // abrir na hora, e em paralelo busca a versão nova na rede para
  // atualizar o cache para a próxima abertura. Assim o usuário nunca
  // fica esperando a rede para ver a tela.
  // ---------------------------------------------------------------------
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        // Atualiza o cache em segundo plano, mas não faz o usuário esperar por isso
        networkFetch;
        return cached;
      }

      return networkFetch.then((response) => {
        if (response) return response;
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
      });
    })
  );
});
