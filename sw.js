/**
 * @file sw.js
 * @brief Service worker do Púlpito OS (offline-first).
 *
 * Estratégia:
 *  - shell (index.html, styles.css, manifest, src/**, data/bible/index.json)
 *    -> PRECACHE na instalação;
 *  - ficheiros estáticos versionados -> cache-first;
 *  - CÓDIGO do app (html/js/css/manifest) -> REDE PRIMEIRO, cache offline (KF-02);
 *  - data/bible/<abbrev>.json -> cache-first com fallback de rede.
 *
 * REGRA CRÍTICA: NÃO há skipWaiting automático. A mensagem "skipWaiting" só é
 * processada quando o UTILIZADOR confirma a atualização no app.
 */

const APP_VERSION = '1.4.0';
const CACHE_NAME = `kerygma-${APP_VERSION}`;

/** Ficheiros do shell pré-carregados na instalação. */
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './src/icons/icon-192.png',
  './src/icons/icon-512.png',
  './src/icons/icon-maskable-512.png',
  './src/icons/icon.svg',
  './src/icons/icon-maskable.svg',
  './src/icons/logo-320.png',
  './src/main.js',
  './src/components/router.js',
  './src/components/shell.js',
  './src/components/dom.js',
  './src/components/biblioteca.js',
  './src/components/estudio.js',
  './src/components/pulpito.js',
  './src/components/configuracoes.js',
  './src/components/assistente.js',
  './src/components/partilhamento.js',
  './src/store/schema.js',
  './src/store/db.js',
  './src/store/estado.js',
  './src/store/seed.js',
  './src/store/validador.js',
  './src/services/bible.js',
  './src/services/ia.js',
  './src/services/driveSync.js',
  './src/services/partilha.js',
  './src/services/htmlPartilhado.js',
  './src/services/cssPartilhado.js',
  './src/services/autor.js',
  './data/bible/index.json',
];

/** Instala: pré-carrega o shell. */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined),
  );
});

/** Ativa: apaga caches antigos e assume o controlo. */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes
          .filter((nome) => nome.startsWith('kerygma-') && nome !== CACHE_NAME)
          .map((nome) => caches.delete(nome)),
      ))
      .then(() => self.clients.claim()),
  );
});

/** Mensagens: "skipWaiting" só quando o utilizador confirma. */
self.addEventListener('message', (evento) => {
  const dados = evento.data || {};
  if (dados.type === 'skipWaiting') {
    self.skipWaiting();
  }
});

/** True quando o pedido é um livro da base bíblica. */
function ehLivroBiblia(url) {
  return /\/data\/bible\/[a-z0-9]+\.json$/.test(url.pathname);
}

/** True quando o pedido é um ficheiro do shell versionado. */
function ehEstaticoVersionado(url) {
  return /\.(css|js|mjs|html|webmanifest|svg|png|json)$/.test(url.pathname);
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;

  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return; /* só o mesmo domínio */

  /* Livros da base bíblica: cache-first com fallback de rede. */
  if (ehLivroBiblia(url)) {
    evento.respondWith(
      caches.match(pedido).then((emCache) => emCache || fetch(pedido).then((resposta) => {
        if (resposta && resposta.ok) {
          const copia = resposta.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(pedido, copia));
        }
        return resposta;
      }).catch(() => new Response(JSON.stringify({ error: 'Livro indisponível offline' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }))),
    );
    return;
  }

  /* Navegação: tenta a rede, cai para o index.html em cache (app offline). */
  if (pedido.mode === 'navigate') {
    evento.respondWith(
      fetch(pedido)
        .then((resposta) => {
          const copia = resposta.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copia));
          return resposta;
        })
        .catch(() => caches.match('./index.html').then((emCache) => emCache || caches.match('./'))),
    );
    return;
  }

  /* KF-02 — CÓDIGO DO APP (html/js/css/manifest): REDE PRIMEIRO.
     Antes era cache-first: se um deploy mudava os ficheiros sem mudar o
     APP_VERSION, o utilizador ficava para sempre com o pacote antigo.
     Agora a rede manda quando existe; a cache só serve offline. */
  if (/\.(css|js|mjs|html|webmanifest)$/.test(url.pathname)) {
    evento.respondWith(
      fetch(pedido).then((resposta) => {
        if (resposta && resposta.ok) {
          const copia = resposta.clone();
          evento.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(pedido, copia)));
        }
        return resposta;
      }).catch(() => caches.match(pedido)),
    );
    return;
  }

  /* Restantes estáticos (ícones, imagens, json não bíblico): cache-first. */
  if (ehEstaticoVersionado(url)) {
    evento.respondWith(
      caches.match(pedido).then((emCache) => emCache || fetch(pedido).then((resposta) => {
        if (resposta && resposta.ok) {
          const copia = resposta.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(pedido, copia));
        }
        return resposta;
      })),
    );
  }
});
