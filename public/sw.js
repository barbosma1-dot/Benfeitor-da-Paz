const CACHE_NAME = 'benfeitor-da-paz-cache-v6';

// Só pré-cacheia recursos ESTÁTICOS que não têm hash no nome e raramente mudam.
// index.html NUNCA entra aqui: ele referencia os nomes com hash dos arquivos em
// /assets/*, que mudam a cada deploy. Se o SW guardasse um index.html antigo,
// o navegador tentaria buscar chunks JS que já não existem mais no servidor
// (404 silencioso em import dinâmico) e travava o boot do app.
const STATIC_ASSETS = [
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
        STATIC_ASSETS.map((asset) => {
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
    })
    // IMPORTANTE: propositalmente NÃO chamamos self.clients.claim() aqui.
    // Sem isso, uma aba já aberta continua sendo controlada pela versão
    // ANTIGA do Service Worker até o usuário navegar/recarregar por conta
    // própria. Isso evita o SW assumir o controle de uma aba no meio do
    // carregamento e disparar 'controllerchange' (que forçava reload()) —
    // era esse ciclo de reivindicação + reload que travava a aba e derrubava
    // a CPU, inclusive no primeiro acesso. Uma aba nova (ou recarregada
    // manualmente) já nasce sob controle da versão nova normalmente.
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Ignora chamadas de API (sempre precisam ir direto à rede) e requisições de outra origem
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin || event.request.method !== 'GET') {
    return;
  }

  // ---------------------------------------------------------------------
  // Navegações (abrir/recarregar o app) e o próprio index.html: SEMPRE
  // rede primeiro. É o index.html que decide quais arquivos com hash em
  // /assets/ o navegador vai pedir — se ele vier de um cache antigo, pode
  // apontar para chunks que o deploy novo já removeu. Rede primeiro garante
  // que, sempre que houver internet, o usuário carrega o HTML mais recente,
  // consistente com os arquivos que realmente existem no servidor agora.
  // Só cai para o cache se estiver offline.
  // ---------------------------------------------------------------------
  if (event.request.mode === 'navigate' || url.pathname === '/index.html') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match('/index.html')))
    );
    return;
  }

  // ---------------------------------------------------------------------
  // Arquivos de build do Vite (/assets/*.js, /assets/*.css) têm hash no
  // nome do arquivo — ou seja, o conteúdo de um arquivo com esse nome
  // NUNCA muda. Podemos servir 100% do cache (Cache First) sem nunca
  // checar a rede, o que deixa a abertura do app quase instantânea em
  // computadores mais fracos ou com internet lenta. Quando há um deploy
  // novo, os nomes dos arquivos mudam e o index.html novo (buscado sempre
  // via rede, acima) já aponta para os nomes certos.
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
  // Para o restante (manifest, ícones, imagens da marca): Stale-While-
  // Revalidate. Responde imediatamente com a versão em cache (se existir)
  // e atualiza em segundo plano. Esses arquivos não têm hash, mas também
  // raramente mudam e não quebram o boot do app se ficarem um pouco
  // desatualizados.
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

      return networkFetch;
    })
  );
});
