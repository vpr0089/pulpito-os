/**
 * @file src/store/db.js
 * @brief Persistência local do Púlpito OS.
 *
 * IndexedDB "kerygma" (versão 1) com três object stores:
 *  - "sermoes"  : keyPath "id", índice por "updatedAt";
 *  - "settings" : keyPath "key"  (preferências e estado do Púlpito);
 *  - "aiConfig" : keyPath "key"  (configuração BYOK — NUNCA entra no export do sermão).
 *
 * Se o IndexedDB não existir ou falhar, cai para `localStorage`.
 * Se também não existir (ambiente node/testes), cai para memória volátil.
 */

const NOME_BANCO = 'kerygma';
const VERSAO_BANCO = 1;
const STORE_SERMOES = 'sermoes';
const STORE_SETTINGS = 'settings';
const STORE_AI = 'aiConfig';
const CHAVE_AI_PADRAO = 'default';

let promessaBanco = null;
let modoAtual = 'indexeddb';
const memoria = { sermoes: new Map(), settings: new Map(), ai: new Map() };

/** Modo de armazenamento em uso: 'indexeddb' | 'localstorage' | 'memoria'. */
export function storageMode() {
  return modoAtual;
}

/** Há IndexedDB utilizável neste ambiente? */
function temIndexedDB() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

/** Há localStorage utilizável neste ambiente? */
function temLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

/** Abre (e cria) o banco IndexedDB. */
export function openDB() {
  if (modoAtual === 'memoria') return Promise.resolve(null);
  if (promessaBanco) return promessaBanco;

  if (!temIndexedDB()) {
    modoAtual = temLocalStorage() ? 'localstorage' : 'memoria';
    return Promise.resolve(null);
  }

  promessaBanco = new Promise((resolve, reject) => {
    let requisicao;
    try {
      requisicao = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
    } catch (erro) {
      modoAtual = temLocalStorage() ? 'localstorage' : 'memoria';
      resolve(null);
      return;
    }

    requisicao.onupgradeneeded = (evento) => {
      const banco = evento.target.result;
      if (!banco.objectStoreNames.contains(STORE_SERMOES)) {
        const loja = banco.createObjectStore(STORE_SERMOES, { keyPath: 'id' });
        loja.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!banco.objectStoreNames.contains(STORE_SETTINGS)) {
        banco.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!banco.objectStoreNames.contains(STORE_AI)) {
        banco.createObjectStore(STORE_AI, { keyPath: 'key' });
      }
    };

    requisicao.onsuccess = () => {
      modoAtual = 'indexeddb';
      resolve(requisicao.result);
    };

    requisicao.onerror = () => {
      modoAtual = temLocalStorage() ? 'localstorage' : 'memoria';
      resolve(null);
    };

    requisicao.onblocked = () => {
      modoAtual = temLocalStorage() ? 'localstorage' : 'memoria';
      resolve(null);
    };
  });

  return promessaBanco;
}

/** Executa uma operação numa object store (IndexedDB). */
function comLoja(nomeLoja, modo, operacao) {
  return openDB().then((banco) => {
    if (!banco) return null;
    return new Promise((resolve, reject) => {
      try {
        const transacao = banco.transaction(nomeLoja, modo);
        const loja = transacao.objectStore(nomeLoja);
        let resultado;
        try {
          const requisicao = operacao(loja);
          if (requisicao && typeof requisicao.onsuccess !== 'undefined') {
            requisicao.onsuccess = () => { resultado = requisicao.result; };
          } else {
            resultado = requisicao;
          }
        } catch (erro) {
          reject(erro);
          return;
        }
        transacao.oncomplete = () => resolve(resultado);
        transacao.onerror = () => reject(transacao.error);
        transacao.onabort = () => reject(transacao.error);
      } catch (erro) {
        reject(erro);
      }
    });
  }).catch(() => null);
}

/* ------------------------------------------------------------------ */
/* localStorage (fallback)                                            */
/* ------------------------------------------------------------------ */

const LS_PREFIXO = 'kerygma:';

function lsLer(chave) {
  try {
    const bruto = localStorage.getItem(LS_PREFIXO + chave);
    return bruto == null ? null : JSON.parse(bruto);
  } catch {
    return null;
  }
}

function lsEscrever(chave, valor) {
  try {
    localStorage.setItem(LS_PREFIXO + chave, JSON.stringify(valor));
    return true;
  } catch {
    return false;
  }
}

function lsApagar(chave) {
  try {
    localStorage.removeItem(LS_PREFIXO + chave);
  } catch {
    /* ignora */
  }
}

/* ------------------------------------------------------------------ */
/* API pública                                                         */
/* ------------------------------------------------------------------ */

/**
 * Junta uma lista do armazenamento com as versões voláteis desta sessão.
 *
 * KF-14: quando a cota enche, `putSermao` guarda a versão nova em `memoria`.
 * Sem esta junção a lista mostrava a versão antiga (ou nenhuma) — A1 da
 * auditoria 1.4.0. A versão com `updatedAt` mais recente ganha.
 */
function juntarComMemoria(lista) {
  const porId = new Map();
  for (const sermao of Array.isArray(lista) ? lista : []) {
    if (sermao && sermao.id) porId.set(sermao.id, sermao);
  }
  for (const [id, volatil] of memoria.sermoes) {
    const guardado = porId.get(id);
    const maisRecente = !guardado
      || String(volatil.updatedAt || '') >= String(guardado.updatedAt || '');
    if (maisRecente) porId.set(id, volatil);
  }
  return [...porId.values()]
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

/** Lista todos os sermões, do mais recente para o mais antigo. */
export async function listSermoes() {
  if (modoAtual === 'indexeddb') {
    const resultado = await comLoja(STORE_SERMOES, 'readonly', (loja) => loja.getAll());
    if (Array.isArray(resultado)) return juntarComMemoria(resultado);
  }
  if (modoAtual === 'localstorage') {
    return juntarComMemoria(lsLer('sermoes') || []);
  }
  return juntarComMemoria([]);
}

/** Lê um sermão pelo id (a versão volátil desta sessão tem prioridade). */
export async function getSermao(id) {
  if (!id) return null;
  let guardado = null;
  if (modoAtual === 'indexeddb') {
    const resultado = await comLoja(STORE_SERMOES, 'readonly', (loja) => loja.get(id));
    guardado = resultado !== null && resultado !== undefined ? resultado : null;
  }
  /* 1.4.2: comLoja pode cair para localStorage nesta mesma chamada; sem este
     segundo if, a primeira leitura devolvia null (a segunda já funcionava). */
  if (!guardado && modoAtual === 'localstorage') {
    const lista = lsLer('sermoes') || [];
    guardado = lista.find((s) => s && s.id === id) || null;
  }
  const volatil = memoria.sermoes.get(id) || null;
  const maisRecente = volatil
    && (!guardado || String(volatil.updatedAt || '') >= String(guardado.updatedAt || ''));
  return maisRecente ? volatil : guardado;
}

/**
 * Grava (cria ou atualiza) um sermão.
 *
 * KF-14: quando o armazenamento principal falha, o registo devolvido traz
 * `persistencia: 'degradada' | 'volatil'` para a interface AVISAR o utilizador
 * em vez de fingir que está tudo guardado.
 */
export async function putSermao(sermao) {
  if (!sermao || !sermao.id) return null;
  const registro = { ...sermao, updatedAt: sermao.updatedAt || new Date().toISOString() };
  let falhouPrimaria = false;

  if (modoAtual === 'indexeddb') {
    const resultado = await comLoja(STORE_SERMOES, 'readwrite', (loja) => loja.put(registro));
    if (resultado !== null) return registro;
    falhouPrimaria = true;
  }
  if (modoAtual === 'localstorage') {
    const lista = lsLer('sermoes') || [];
    const indice = lista.findIndex((s) => s && s.id === registro.id);
    if (indice >= 0) lista[indice] = registro; else lista.push(registro);
    const gravou = lsEscrever('sermoes', lista);
    if (!gravou) {
      /* M2/D-10: cota cheia no modo de recurso. NUNCA fingir que gravou:
         guarda em memoria e devolve 'volatil' para o Estudio avisar (KF-14). */
      memoria.sermoes.set(registro.id, registro);
      return { ...registro, persistencia: 'volatil' };
    }
    return falhouPrimaria ? { ...registro, persistencia: 'degradada' } : registro;
  }
  /* Só memória: os dados perdem-se ao fechar o separador. */
  memoria.sermoes.set(registro.id, registro);
  return { ...registro, persistencia: 'volatil' };
}

/** Apaga um sermão pelo id. */
export async function deleteSermao(id) {
  if (!id) return false;
  /* A cópia volátil também sai, senão o sermão apagado voltava à lista. */
  memoria.sermoes.delete(id);
  if (modoAtual === 'indexeddb') {
    await comLoja(STORE_SERMOES, 'readwrite', (loja) => loja.delete(id));
    return true;
  }
  if (modoAtual === 'localstorage') {
    const lista = (lsLer('sermoes') || []).filter((s) => s && s.id !== id);
    lsEscrever('sermoes', lista);
    return true;
  }
  return true;
}

/** Lê uma preferência (settings). */
export async function getSetting(chave) {
  if (!chave) return null;
  if (modoAtual === 'indexeddb') {
    const resultado = await comLoja(STORE_SETTINGS, 'readonly', (loja) => loja.get(chave));
    if (resultado) return resultado.value;
    if (modoAtual === 'indexeddb') return null;
  }
  if (modoAtual === 'localstorage') {
    const bruto = lsLer('setting:' + chave);
    return bruto ? bruto.value : null;
  }
  return memoria.settings.has(chave) ? memoria.settings.get(chave) : null;
}

/** Grava uma preferência (settings). */
export async function setSetting(chave, valor) {
  if (!chave) return null;
  if (modoAtual === 'indexeddb') {
    await comLoja(STORE_SETTINGS, 'readwrite', (loja) => loja.put({ key: chave, value: valor }));
    return valor;
  }
  if (modoAtual === 'localstorage') {
    lsEscrever('setting:' + chave, { value: valor });
    return valor;
  }
  memoria.settings.set(chave, valor);
  return valor;
}

/** Lê a configuração de IA (nunca é exportada junto do sermão). */
export async function getAiConfig() {
  if (modoAtual === 'indexeddb') {
    const resultado = await comLoja(STORE_AI, 'readonly', (loja) => loja.get(CHAVE_AI_PADRAO));
    if (!resultado) return null;
    const { key, ...resto } = resultado;
    return resto;
  }
  if (modoAtual === 'localstorage') {
    const bruto = lsLer('aiConfig:' + CHAVE_AI_PADRAO);
    return bruto || null;
  }
  return memoria.ai.get(CHAVE_AI_PADRAO) || null;
}

/** Grava a configuração de IA. */
export async function setAiConfig(cfg) {
  const registro = { key: CHAVE_AI_PADRAO, ...(cfg || {}) };
  if (modoAtual === 'indexeddb') {
    await comLoja(STORE_AI, 'readwrite', (loja) => loja.put(registro));
    return registro;
  }
  if (modoAtual === 'localstorage') {
    lsEscrever('aiConfig:' + CHAVE_AI_PADRAO, registro);
    return registro;
  }
  memoria.ai.set(CHAVE_AI_PADRAO, registro);
  return registro;
}

/** Apaga a configuração de IA guardada. */
export async function clearAiConfig() {
  if (modoAtual === 'indexeddb') {
    await comLoja(STORE_AI, 'readwrite', (loja) => loja.delete(CHAVE_AI_PADRAO));
    return true;
  }
  if (modoAtual === 'localstorage') {
    lsApagar('aiConfig:' + CHAVE_AI_PADRAO);
    return true;
  }
  memoria.ai.delete(CHAVE_AI_PADRAO);
  return true;
}
