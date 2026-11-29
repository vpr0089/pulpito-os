/**
 * @file src/components/router.js
 * @brief Roteador por hash (#/biblioteca, #/estudio, #/assistente, #/pulpito, #/configuracoes).
 * Sem dependências externas.
 */

/** Rotas disponíveis. */
export const ROTAS = Object.freeze([
  { id: 'biblioteca', hash: '#/biblioteca', titulo: 'Sermões' },
  { id: 'estudio', hash: '#/estudio', titulo: 'Estúdio' },
  { id: 'assistente', hash: '#/assistente', titulo: 'Assistente IA' },
  { id: 'pulpito', hash: '#/pulpito', titulo: 'Púlpito' },
  { id: 'configuracoes', hash: '#/configuracoes', titulo: 'Configurações' },
]);

const ROTA_PADRAO = 'biblioteca';
const ouvintes = new Set();
let rotaAtualId = null;

/* ------------------------------------------------------------------ */
/* Modo Visitante                                                      */
/* ------------------------------------------------------------------ */

/**
 * Quando o app é aberto por uma ligação partilhada, quem recebe NÃO pode
 * ver mais nada além da pregação. O Modo Visitante:
 *  - bloqueia a navegação para Biblioteca / Estúdio / Assistente / Config;
 *  - força o Púlpito (rota 'pulpito'), ignorando o que vier no endereço;
 *  - impede a importação do sermão para a biblioteca do visitante.
 */
let modoVisitante = false;

/** Ativa o Modo Visitante (chamado quando o endereço traz um sermão partilhado). */
export function ativarModoVisitante() {
  modoVisitante = true;
}

/** O app está em Modo Visitante? */
export function emModoVisitante() {
  return modoVisitante;
}

/** Rotas que o Modo Visitante permite. Só a pregação. */
export const ROTAS_VISITANTE = Object.freeze(['pulpito']);

/** Normaliza um hash para um id de rota válido. */
export function rotaDoHash(hash) {
  const limpo = String(hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  const encontrada = ROTAS.find((rota) => rota.id === limpo);
  if (modoVisitante) {
    /* O visitante só pode ver a pregação: qualquer outra rota cai no Púlpito. */
    return ROTAS_VISITANTE.includes(encontrada?.id) ? encontrada.id : ROTAS_VISITANTE[0];
  }
  return encontrada ? encontrada.id : ROTA_PADRAO;
}

/** Id da rota atualmente exibida. */
export function rotaAtual() {
  return rotaAtualId || rotaDoHash(globalThis.location?.hash);
}

/** Regista um callback para mudanças de rota. Devolve a função de cancelamento. */
export function onRoute(callback) {
  if (typeof callback !== 'function') return () => {};
  ouvintes.add(callback);
  return () => ouvintes.delete(callback);
}

/** Avisa os ouvintes da rota atual. */
export async function emitirRota(id) {
  rotaAtualId = id;
  for (const ouvinte of [...ouvintes]) {
    try {
      await ouvinte(id);
    } catch (erro) {
      console.error('[router] falhou ao tratar a rota', id, erro);
    }
  }
}

/** Vai para uma rota (muda o hash). */
export function navegar(id) {
  const rota = ROTAS.find((r) => r.id === id) || ROTAS[0];
  /* No Modo Visitante não há para onde ir além da pregação. */
  const destino = modoVisitante
    ? ROTAS.find((r) => r.id === ROTAS_VISITANTE[0])
    : rota;
  if (globalThis.location) {
    globalThis.location.hash = destino.hash;
  }
  return emitirRota(destino.id);
}

/**
 * Inicia o roteador: lê o hash inicial e escuta mudanças.
 * @param {{rotaInicial?:string}} opcoes
 */
export function iniciarRouter(opcoes = {}) {
  const inicial = opcoes.rotaInicial || rotaDoHash(globalThis.location?.hash);
  if (globalThis.location && !globalThis.location.hash) {
    globalThis.location.hash = `#/${inicial}`;
  }
  globalThis.addEventListener?.('hashchange', () => {
    const id = rotaDoHash(globalThis.location?.hash);
    /* No Modo Visitante, se o visitante escrever outra rota no endereço,
       volta-se à pregação (e limpa-se o endereço para não ficar a mostra). */
    if (modoVisitante && id !== rotaAtualId) {
      const continuaNaPregacao = rotaAtualId === ROTAS_VISITANTE[0];
      if (continuaNaPregacao) {
        globalThis.location.hash = `#/${ROTAS_VISITANTE[0]}`;
        return;
      }
    }
    if (id !== rotaAtualId) emitirRota(id);
  });
  return emitirRota(inicial);
}
