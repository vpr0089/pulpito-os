/**
 * @file src/services/driveSync.js
 * @brief Sincronização de sermões via Google Drive (ponte Google Apps Script).
 *
 * FLUXO:
 *   Gemini cria/edita um Google Doc com o JSON do sermão na pasta do Drive
 *        -> Apps Script (Web App) lê a pasta e devolve JSON por HTTPS
 *        -> este serviço compara com o IndexedDB local e grava as diferenças.
 *
 * SEGURANÇA:
 *  - O SYNC_TOKEN e a URL do Web App NUNCA entram na exportação de sermões
 *    (vivem em `localStorage`, store separada de `sermoes`).
 *  - O `fetch` usa `redirect: 'follow'`: o Apps Script responde com 302
 *    para `googleusercontent.com`.
 *  - A chave de IA (BYOK) também nunca sai do seu store.
 *
 * OFFLINE: se não houver rede, a sincronização falha com mensagem honesta
 * e o app continua a funcionar com os sermões já em cache.
 */

import { listSermoes, putSermao, getSermao } from '../store/db.js';

const CHAVE_URL = 'driveSync:url';

/**
 * URL do Web App publicado pelo dono (22/11/2026).
 *
 * NÃO é um segredo: sem o SYNC_TOKEN a ponte responde
 * `{"error":"Não autorizado"}`. O segredo (o token) NUNCA entra no
 * repositório — vive só no `localStorage` do aparelho.
 *
 * Serve de valor por defeito: o utilizador só tem de colar o token.
 */
export const URL_WEB_APP_PADRAO =
  'https://script.google.com/macros/s/AKfycbx3VtcT6zuM1CZk2uqHqulBqV4k_uHDn0JMj3qy1t7c7XPbALKaEm1NDjM74v9YmFUh/exec';
const CHAVE_TOKEN = 'driveSync:token';
const CHAVE_AUTOMATICO = 'driveSync:automatico';
const CHAVE_ULTIMO = 'driveSync:ultimoSync';
const CHAVE_CONFLITOS = 'driveSync:conflitos';

/**
 * Chave de estado que bloqueia a sincronização durante a pregação.
 * (Fica em localStorage para sobreviver a um recarregamento durante o culto.)
 */
export const CHAVE_PULPITO_ATIVO = 'driveSync:pulpitoAtivo';

/* ------------------------------------------------------------------
   Armazenamento da configuração do Drive.

   A spec pede `localStorage`: o URL e o token NUNCA entram no export
   de `sermoes.json` (que só leva a store "sermoes"). Se o
   localStorage não existir (node/testes), cai para memória volátil.
   ------------------------------------------------------------------ */

const memoriaLocal = new Map();

function lsDisponivel() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function lsLer(chave) {
  if (lsDisponivel()) {
    try {
      return localStorage.getItem(chave);
    } catch {
      /* segue para memória */
    }
  }
  return memoriaLocal.has(chave) ? memoriaLocal.get(chave) : null;
}

function lsEscrever(chave, valor) {
  const texto = String(valor);
  if (lsDisponivel()) {
    try {
      localStorage.setItem(chave, texto);
      return;
    } catch {
      /* segue para memória */
    }
  }
  memoriaLocal.set(chave, texto);
}

function lsRemover(chave) {
  if (lsDisponivel()) {
    try {
      localStorage.removeItem(chave);
    } catch {
      /* segue para memória */
    }
  }
  memoriaLocal.delete(chave);
}

/* ------------------------------------------------------------------ */

/**
 * Está o Modo Púlpito ativo AGORA?
 * Enquanto for verdade, NENHUMA sincronização pode correr (regra de segurança).
 * @returns {Promise<boolean>}
 */
export async function pulpitoAtivo() {
  return lsLer(CHAVE_PULPITO_ATIVO) === 'true';
}

/** Marca o Modo Púlpito como ativo/inativo (chamado pelo componente Púlpito). */
export async function definirPulpitoAtivo(ativo) {
  lsEscrever(CHAVE_PULPITO_ATIVO, ativo ? 'true' : 'false');
  return !!ativo;
}

/** Configuração guardada (URL + token). */
export async function obterConfiguracaoDrive() {
  /* Sem URL guardada, usamos a do Web App publicado (nao e segredo). */
  const url = lsLer(CHAVE_URL) || URL_WEB_APP_PADRAO;
  const token = lsLer(CHAVE_TOKEN) || '';
  const automatico = lsLer(CHAVE_AUTOMATICO) !== 'false';
  return { url: String(url), token: String(token), automatico };
}

/** Grava a configuração do Drive. */
export async function guardarConfiguracaoDrive(cfg) {
  lsEscrever(CHAVE_URL, String(cfg?.url || '').trim());
  lsEscrever(CHAVE_TOKEN, String(cfg?.token || '').trim());
  lsEscrever(CHAVE_AUTOMATICO, cfg?.automatico === false ? 'false' : 'true');
  return obterConfiguracaoDrive();
}

/** Apaga a configuração do Drive (URL, token e estado). */
export async function limparConfiguracaoDrive() {
  lsRemover(CHAVE_URL); /* volta ao valor por defeito */
  lsRemover(CHAVE_TOKEN);
  lsRemover(CHAVE_AUTOMATICO);
  lsRemover(CHAVE_ULTIMO);
  lsRemover(CHAVE_CONFLITOS);
  return true;
}

/** Momento da última sincronização bem-sucedida (ISO) ou null. */
export async function obterUltimaSincronizacao() {
  return lsLer(CHAVE_ULTIMO) || null;
}

/** Conflitos pendentes (Drive e local mudaram). */
export async function obterConflitos() {
  try {
    const lista = JSON.parse(lsLer(CHAVE_CONFLITOS) || '[]');
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function guardarConflitos(lista) {
  lsEscrever(CHAVE_CONFLITOS, JSON.stringify(Array.isArray(lista) ? lista : []));
}

/**
 * Limpa o texto do documento: remove cercas de markdown (```json ... ```)
 * e espaços à volta, para o JSON.parse não falhar.
 * @param {string} texto
 * @returns {string}
 */
export function limparJsonDoDocumento(texto) {
  return String(texto || '')
    .replace(/^\s*```json\s*/i, '')
    .replace(/^\s*```\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

/**
 * Extrai e faz parse do JSON de uma resposta da ponte.
 * @param {string} texto
 * @returns {object|null}
 */
export function extrairJson(texto) {
  const limpo = limparJsonDoDocumento(texto);
  const inicio = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  if (inicio === -1 || fim === -1 || fim <= inicio) return null;
  try {
    return JSON.parse(limpo.slice(inicio, fim + 1));
  } catch {
    return null;
  }
}

/**
 * Constrói a URL da ponte com o token.
 * @param {string} url
 * @param {string} token
 * @returns {string}
 */
export function montarUrlPontes(url, token) {
  const base = String(url || '').trim();
  if (!base) return '';
  const separador = base.includes('?') ? '&' : '?';
  return `${base}${separador}token=${encodeURIComponent(String(token || ''))}`;
}

/**
 * NORMALIZA UM SERMÃO VINDO DO DRIVE.
 *
 * O Gemini não conhece o schema do Púlpito OS e usa os seus próprios
 * nomes de campo ("theme", "reference", "audience", "totalMinutes",
 * "minutes", illustration com "text"...). Em vez de exigir um formato
 * perfeito (e falhar a sincronização inteira por causa disso), traduzimos
 * os apelidos conhecidos para o schema canónico.
 *
 * Campos que não existam em nenhum dos dois formatos ficam com o default
 * do schema — assim o sermão entra na biblioteca e o pregador corrige no
 * Estúdio, em vez de o app recusar o ficheiro.
 *
 * @param {object} bruto Sermão como veio do Drive.
 * @returns {object} Sermão no schema do Púlpito OS.
 */
export function normalizarSermaoDoDrive(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;

  /* --- Topo do sermão --- */
  const baseReference = primeiroDefinido(bruto, [
    'baseReference', 'reference', 'passage', 'base', 'textoBase', 'referencia',
  ]);
  const targetAudience = primeiroDefinido(bruto, [
    'targetAudience', 'audience', 'public', 'publico', 'target',
  ]);
  const totalDurationMin = primeiroNumero(bruto, [
    'totalDurationMin', 'totalMinutes', 'totalMin', 'durationMin', 'minutes',
  ]);

  const sermao = {
    ...bruto,
    id: String(bruto.id || bruto.driveFileId || ''),
    title: String(bruto.title || bruto.name || '(Sem título)'),
    baseReference: String(baseReference ?? ''),
    targetAudience: String(targetAudience ?? ''),
    totalDurationMin: Number.isFinite(totalDurationMin) ? totalDurationMin : 0,
    updatedAt: String(bruto.updatedAt || bruto.driveUpdatedAt || new Date().toISOString()),
    createdAt: String(bruto.createdAt || bruto.updatedAt || bruto.driveUpdatedAt || new Date().toISOString()),
    steps: [],
  };

  /* "theme" e "tema" são o tema do sermão: guardamos como campo extra. */
  if (!sermao.theme && bruto.tema) sermao.theme = String(bruto.tema);

  /* --- Passos --- */
  const passos = Array.isArray(bruto.steps) ? bruto.steps : [];
  passos.forEach((passo, indice) => {
    if (!passo || typeof passo !== 'object') return;

    const duracao = primeiroNumero(passo, [
      'durationMin', 'minutes', 'duration', 'min', 'tempo', 'tempoMin',
    ]);

    const verso = passo.verse && typeof passo.verse === 'object' ? passo.verse : {};
    const bullets = Array.isArray(passo.bullets)
      ? passo.bullets
      : (Array.isArray(passo.marcadores) ? passo.marcadores : []);

    const ilustracao = passo.illustration && typeof passo.illustration === 'object'
      ? passo.illustration
      : (passo.ilustracao && typeof passo.ilustracao === 'object' ? passo.ilustracao : {});

    sermao.steps.push({
      id: String(passo.id || `step-${indice + 1}`),
      /* A ordem tem de ser consecutiva: reescrevemos sempre pela posição. */
      order: indice + 1,
      title: String(passo.title || passo.titulo || `Passo ${indice + 1}`),
      durationMin: Number.isFinite(duracao) ? duracao : 0,
      verse: {
        ref: String(verso.ref || verso.reference || passo.verseRef || passo.ref || ''),
        text: String(verso.text || passo.verseText || passo.texto || ''),
      },
      bullets: bullets.map((b) => String(b)).filter((b) => b.trim()),
      illustration: {
        type: String(ilustracao.type || ilustracao.tipo || 'analogy'),
        tag: String(ilustracao.tag || ilustracao.etiqueta || ilustracao.categoria || 'Cotidiano'),
        title: String(ilustracao.title || ilustracao.titulo || ''),
        body: String(ilustracao.body || ilustracao.text || ilustracao.texto || ilustracao.corpo || ''),
        punchline: String(ilustracao.punchline || ilustracao.fecho || ilustracao.impacto || ''),
        source: String(ilustracao.source || ilustracao.fonte || ''),
      },
    });
  });

  /* --- Metadados do Drive (para o merge) --- */
  if (bruto.driveFileId) sermao.driveFileId = bruto.driveFileId;
  if (bruto.driveUpdatedAt) sermao.driveUpdatedAt = bruto.driveUpdatedAt;

  return sermao;
}

/** Primeiro campo presente (e não vazio) de uma lista de nomes. */
function primeiroDefinido(obj, nomes) {
  for (const nome of nomes) {
    const v = obj?.[nome];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return undefined;
}

/** Primeiro campo que seja um número finito. */
function primeiroNumero(obj, nomes) {
  for (const nome of nomes) {
    const v = obj?.[nome];
    const n = typeof v === 'number' ? v : Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Valida a forma de um sermão vindo do Drive.
 * @param {object} sermao
 * @returns {{ok:boolean, motivo?:string}}
 */
export function validarSermaoDoDrive(sermao) {
  if (!sermao || typeof sermao !== 'object') return { ok: false, motivo: 'Não é um objeto.' };
  if (!sermao.id) return { ok: false, motivo: 'Sem "id".' };
  if (!Array.isArray(sermao.steps)) return { ok: false, motivo: 'Sem lista "steps".' };
  if (!sermao.title) return { ok: false, motivo: 'Sem "title".' };
  return { ok: true };
}

/**
 * Normaliza e valida um sermão do Drive.
 * @param {object} bruto
 * @returns {{ok:boolean, sermao?:object, motivo?:string}}
 */
export function prepararSermaoDoDrive(bruto) {
  const normalizado = normalizarSermaoDoDrive(bruto);
  if (!normalizado) return { ok: false, motivo: 'Não é um objeto.' };
  const valido = validarSermaoDoDrive(normalizado);
  if (!valido.ok) return { ok: false, motivo: valido.motivo };
  return { ok: true, sermao: normalizado };
}

/**
 * Compara a versão do Drive com a local.
 * @param {object|null} local Sermão já guardado (ou null se é novo).
 * @param {object} drive Sermão vindo do Drive.
 * @returns {'novo'|'atualizar'|'igual'|'conflito'|'ignorar'}
 */
export function decidirMerge(local, drive) {
  if (!local) return 'novo';
  const localDirty = local.localDirty === true;
  const driveTime = Date.parse(drive.driveUpdatedAt || drive.updatedAt || '') || 0;
  const localTime = Date.parse(local.updatedAt || '') || 0;

  if (localDirty) {
    /* Editedo no telemóvel: se o Drive também mudou, é conflito. */
    return driveTime > localTime ? 'conflito' : 'ignorar';
  }
  if (driveTime > localTime) return 'atualizar';
  if (driveTime === 0 && localTime === 0) return 'igual';
  return driveTime === localTime ? 'igual' : 'ignorar';
}

/**
 * Pede os sermões à ponte do Apps Script.
 * @param {{url:string, token:string}} cfg
 * @returns {Promise<{ok:boolean, serm?:object[], erros?:object[], mensagem?:string}>}
 */
export async function buscarDoDrive(cfg) {
  const url = montarUrlPontes(cfg?.url, cfg?.token);
  if (!url) return { ok: false, mensagem: 'A URL do Web App não está configurada.' };
  if (!cfg?.token) return { ok: false, mensagem: 'O token de sincronização não está configurado.' };

  let resposta;
  try {
    resposta = await fetch(url, {
      method: 'GET',
      /* O Apps Script responde com 302 para googleusercontent.com. */
      redirect: 'follow',
      headers: { Accept: 'application/json' },
    });
  } catch (erro) {
    return {
      ok: false,
      mensagem: 'Sem ligação ao Google Drive. O app continua a funcionar com os sermões guardados.',
    };
  }

  if (!resposta.ok) {
    if (resposta.status === 401 || resposta.status === 403) {
      return { ok: false, mensagem: 'O token de sincronização foi recusado. Verifique o token nas Configurações.' };
    }
    return { ok: false, mensagem: `O Google Drive respondeu com erro ${resposta.status}.` };
  }

  let dados;
  try {
    dados = await resposta.json();
  } catch {
    return { ok: false, mensagem: 'A resposta do Drive não é um JSON válido.' };
  }

  if (dados?.error) {
    return { ok: false, mensagem: `Erro do Drive: ${dados.error}` };
  }

  const serm = Array.isArray(dados?.sermons) ? dados.sermons : [];
  return {
    ok: true,
    serm,
    /* KF-15: quantos documentos a ponte devolveu, antes de qualquer filtro. */
    lidos: serm.length,
    erros: Array.isArray(dados?.errors) ? dados.errors : [],
    syncedAt: dados?.syncedAt || null,
  };
}

/**
 * Sincroniza os sermões do Drive para o IndexedDB.
 *
 * Regras:
 *  - novo -> insere;
 *  - Drive mais novo e local limpo -> atualiza;
 *  - local editado E Drive mudou -> CONFLITO (não sobrescreve, devolve para o UI);
 *  - removido do Drive -> NÃO apaga; fica marcado como local.
 *
 * @param {{forcar?:boolean}} opcoes
 * @returns {Promise<{ok:boolean, mensagem:string, novos?:number, atualizados?:number,
 *   ignorados?:number, conflitos?:object[], erros?:object[], ultimaSync?:string}>}
 */
export async function sincronizarComDrive(opcoes = {}) {
  /* REGRA CRÍTICA: nunca sincronizar durante a pregação. */
  if (await pulpitoAtivo()) {
    return {
      ok: false,
      mensagem: 'Sincronização bloqueada: o Modo Púlpito está ativo. Termine a pregação e sincronize depois.',
    };
  }

  const cfg = await obterConfiguracaoDrive();
  if (!cfg.url || !cfg.token) {
    return { ok: false, mensagem: 'Configure a URL e o token do Google Drive nas Configurações.' };
  }

  const busca = await buscarDoDrive(cfg);
  if (!busca.ok) return { ok: false, mensagem: busca.mensagem };

  let novos = 0;
  let atualizados = 0;
  let ignorados = 0;
  const conflitos = [];

  for (const bruto of busca.serm) {
    /* O Gemini usa os seus próprios nomes de campo: normalizamos antes
       de validar, para o sermão entrar mesmo na biblioteca. */
    const preparo = prepararSermaoDoDrive(bruto);
    if (!preparo.ok) {
      busca.erros.push({ fileName: bruto?.title || '(sem título)', reason: preparo.motivo });
      ignorados += 1;
      continue;
    }
    const sermao = preparo.sermao;

    const local = await getSermao(sermao.id);
    const decisao = decidirMerge(local, sermao);

    if (decisao === 'novo') {
      await putSermao({ ...sermao, localDirty: false, origem: 'drive' });
      novos += 1;
    } else if (decisao === 'atualizar') {
      await putSermao({ ...sermao, localDirty: false, origem: 'drive' });
      atualizados += 1;
    } else if (decisao === 'conflito') {
      conflitos.push({
        id: sermao.id,
        title: sermao.title || '(sem título)',
        localUpdatedAt: local.updatedAt || null,
        driveUpdatedAt: sermao.driveUpdatedAt || sermao.updatedAt || null,
        drive: sermao,
      });
    } else {
      ignorados += 1;
    }
  }

  /* Sermões que existiam no Drive mas já não lá estão: manter local,
     apenas tirar o selo de sincronizado (NUNCA apagar sem confirmação). */
  const idsNoDrive = new Set(
    busca.serm
      .map((s) => normalizarSermaoDoDrive(s)?.id)
      .filter(Boolean),
  );
  const locais = await listSermoes();
  for (const sermao of locais) {
    if (sermao.origem === 'drive' && sermao.driveFileId && !idsNoDrive.has(sermao.id)) {
      await putSermao({ ...sermao, origem: 'local' });
    }
  }

  const ultimaSync = busca.syncedAt || new Date().toISOString();
  lsEscrever(CHAVE_ULTIMO, ultimaSync);
  guardarConflitos(conflitos);

  /* KF-15: o resultado tem de dizer o que foi LIDO e o que ficou de fora,
     com o motivo — antes mostrava só "nada de novo" e escondia os erros. */
  const lidos = busca.lidos ?? busca.serm.length;
  const partes = [`${lidos} lido(s) do Drive`];
  if (novos) partes.push(`${novos} novo(s)`);
  if (atualizados) partes.push(`${atualizados} atualizado(s)`);
  partes.push(`${ignorados} inalterado(s)/ignorado(s)`);
  if (conflitos.length) partes.push(`${conflitos.length} com conflito`);
  if (busca.erros.length) partes.push(`${busca.erros.length} com erro`);

  let mensagem = `Sincronizado: ${partes.join(', ')}.`;
  if (busca.erros.length) {
    const motivos = busca.erros.slice(0, 3)
      .map((e) => `“${e.fileName || e.nome || '(sem título)'}”: ${e.reason || e.motivo || 'motivo não indicado'}`);
    mensagem += ` Erros: ${motivos.join('; ')}${busca.erros.length > 3 ? ` (e mais ${busca.erros.length - 3})` : ''}.`;
  }

  return {
    ok: true,
    mensagem,
    lidos,
    novos,
    atualizados,
    ignorados,
    conflitos,
    erros: busca.erros,
    ultimaSync,
  };
}

/**
 * Resolve um conflito: 'drive' aplica a versão do Drive; 'local' mantém a local.
 * @param {string} id
 * @param {'drive'|'local'} escolha
 */
export async function resolverConflito(id, escolha) {
  const conflitos = await obterConflitos();
  const conflito = conflitos.find((c) => c.id === id);
  if (!conflito) return { ok: false, mensagem: 'Conflito não encontrado.' };

  if (escolha === 'drive') {
    await putSermao({ ...conflito.drive, localDirty: false, origem: 'drive' });
  } else {
    const local = await getSermao(id);
    if (local) await putSermao({ ...local, localDirty: true, origem: 'local' });
  }

  await guardarConflitos(conflitos.filter((c) => c.id !== id));
  return { ok: true, mensagem: escolha === 'drive' ? 'Versão do Drive aplicada.' : 'Versão local mantida.' };
}

/** Marca um sermão como editado localmente (para o merge não sobrescrever). */
export async function marcarLocalDirty(sermao) {
  if (!sermao?.id) return null;
  const registo = { ...sermao, localDirty: true, origem: 'local' };
  await putSermao(registo);
  return registo;
}
