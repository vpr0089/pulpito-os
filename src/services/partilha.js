/**
 * @file src/services/partilha.js
 * @brief MODO PARTILHAR — ligaçao de acesso que abre direto no Modo Púlpito.
 *
 * COMO FUNCIONA:
 *   1. O DONO tem uma chave privada (ECDSA P-256) que vive SÓ no aparelho
 *      dele (localStorage). A chave PÚBLICA vai dentro do app (pública).
 *   2. O dono escolhe um sermão; o app serializa, comprime e ASSINA o
 *      conteúdo com a chave privada.
 *   3. A ligaçao leva o sermão comprimido + a assinatura. NUNCA leva token:
 *      nem o do Drive, nem chave de API, nem qualquer credencial.
 *   4. Quem abre a ligaçao valida a assinatura com a chave pública. Se o
 *      link não foi assinado pelo dono, o app RECUSA e não abre o sermão.
 *
 * PORQUÊ ASSINATURA (e não um simples "flag"):
 *   Sem assinatura, qualquer pessoa podia fabricar um link e fazer o app de
 *   outra pessoa abrir um sermão falso. Com assinatura, só quem tem a chave
 *   PRIVADA (o dono) produz um link aceite pelo app. É isto que garante
 *   "somente eu posso gerar o link e escolher o sermão".
 *
 * PRIVACIDADE:
 *   - O conteúdo viaja no FRAGMENTO (#) da ligação — o fragmento nunca é
 *     enviado ao servidor, portanto o texto do sermão não chega ao Vercel.
 *   - A chave privada nunca sai do localStorage do aparelho do dono.
 *   - A ligaçao não é guardada nem pelo servidor nem pelo histórico.
 */

import { getSermao, putSermao } from '../store/db.js';
import { migrarSermao, validateSermao } from '../store/schema.js';
import { definirSermaoAtual } from '../store/estado.js';

/**
 * Chave PÚBLICA do proprietário (ECDSA P-256, JWK).
 * É pública por natureza — pode e deve ir no app.
 * A correspondente chave PRIVADA NUNCA entra no repositório.
 */
export const CHAVE_PUBLICA_DONO = Object.freeze({
  kty: 'EC',
  crv: 'P-256',
  x: 'uc0rMJKh2lvraL3s6M4DaK4Q10_9TvA08XaSnIacXtE',
  y: 'XBgKjHLxF-xfSJDZ1vuDJuCLaYcLqvfyVNyMer4vWb8',
});

/** URL pública do app (usada para construir a ligaçao partilhada). */
export const URL_APP_PADRAO = 'https://kerygma-flow-lyart.vercel.app/';

const CHAVE_ARMAZENAMENTO = 'partilha:chavePrivada';
const CHAVE_URL_APP = 'partilha:urlApp';
const PREFIXO_CHAVE = 'KF1.';

/* ------------------------------------------------------------------ */
/* Armazenamento local (a chave privada nunca sai daqui)              */
/* ------------------------------------------------------------------ */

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
      /* ignora */
    }
  }
  memoriaLocal.delete(chave);
}

/* ------------------------------------------------------------------ */
/* Base64url (sem dependências)                                        */
/* ------------------------------------------------------------------ */

/** Converte bytes em texto base64url (sem preenchimento). */
export function bytesParaBase64Url(bytes) {
  let binario = '';
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + passo));
  }
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Converte texto base64url em bytes. */
export function base64UrlParaBytes(texto) {
  let normal = String(texto || '').replace(/-/g, '+').replace(/_/g, '/');
  while (normal.length % 4) normal += '=';
  const binario = atob(normal);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/* ------------------------------------------------------------------ */
/* Compressão (gzip) com alternativa sem compressão                    */
/* ------------------------------------------------------------------ */

async function comprimir(bytes) {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const fluxo = new CompressionStream('gzip');
    const escritor = fluxo.writable.getWriter();
    escritor.write(bytes);
    escritor.close();
    const partes = [];
    const leitor = fluxo.readable.getReader();
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      partes.push(value);
    }
    const total = partes.reduce((soma, parte) => soma + parte.length, 0);
    const saida = new Uint8Array(total);
    let posicao = 0;
    for (const parte of partes) {
      saida.set(parte, posicao);
      posicao += parte.length;
    }
    return saida;
  } catch {
    return null;
  }
}

async function descomprimir(bytes) {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const fluxo = new DecompressionStream('gzip');
    const escritor = fluxo.writable.getWriter();
    escritor.write(bytes);
    escritor.close();
    const partes = [];
    const leitor = fluxo.readable.getReader();
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      partes.push(value);
    }
    const total = partes.reduce((soma, parte) => soma + parte.length, 0);
    const saida = new Uint8Array(total);
    let posicao = 0;
    for (const parte of partes) {
      saida.set(parte, posicao);
      posicao += parte.length;
    }
    return saida;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Chave do proprietário                                                */
/* ------------------------------------------------------------------ */

/** A chave guardada é a do dono desta versão do app? */
export function chaveEdoDono(jwk) {
  return !!jwk
    && jwk.kty === 'EC'
    && jwk.crv === 'P-256'
    && jwk.x === CHAVE_PUBLICA_DONO.x
    && jwk.y === CHAVE_PUBLICA_DONO.y;
}

/**
 * Lê a chave privada guardada neste aparelho (ou null).
 * @returns {object|null} JWK da chave privada.
 */
export function obterChavePrivada() {
  const bruto = lsLer(CHAVE_ARMAZENAMENTO);
  if (!bruto) return null;
  try {
    const jwk = JSON.parse(bruto);
    return jwk && jwk.d ? jwk : null;
  } catch {
    return null;
  }
}

/**
 * Guarda a chave privada do dono neste aparelho.
 * @param {string} texto Blob "KF1.<base64url>" ou JWK em JSON.
 * @returns {{ok:boolean, mensagem:string, doDono:boolean}}
 */
export function guardarChavePrivada(texto) {
  let jwk = null;
  const bruto = String(texto || '').trim();
  if (!bruto) {
    return { ok: false, mensagem: 'Cole a chave do proprietário.', doDono: false };
  }
  try {
    if (bruto.startsWith(PREFIXO_CHAVE)) {
      const json = new TextDecoder().decode(base64UrlParaBytes(bruto.slice(PREFIXO_CHAVE.length)));
      jwk = JSON.parse(json);
    } else {
      jwk = JSON.parse(bruto);
    }
  } catch {
    return { ok: false, mensagem: 'A chave não tem um formato válido.', doDono: false };
  }
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d || !jwk.x || !jwk.y) {
    return { ok: false, mensagem: 'A chave não é uma chave P-256 válida.', doDono: false };
  }
  lsEscrever(CHAVE_ARMAZENAMENTO, JSON.stringify({
    kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y,
  }));
  const doDono = chaveEdoDono(jwk);
  return {
    ok: true,
    doDono,
    mensagem: doDono
      ? 'Chave do proprietário guardada neste aparelho.'
      : 'Chave guardada, mas NÃO é a chave do proprietário desta versão do app. Os links gerados não serão aceites.',
  };
}

/** Apaga a chave privada deste aparelho. */
export function limparChavePrivada() {
  lsRemover(CHAVE_ARMAZENAMENTO);
  return true;
}

/** Exporta a chave privada em blob (para backup fora do aparelho). */
export function exportarChavePrivada() {
  const jwk = obterChavePrivada();
  if (!jwk) return '';
  return PREFIXO_CHAVE + bytesParaBase64Url(new TextEncoder().encode(JSON.stringify(jwk)));
}

/** Importe criptográfico (ECDSA P-256) da chave privada guardada. */
async function chavePrivadaSubtle() {
  const jwk = obterChavePrivada();
  if (!jwk) throw new Error('sem chave');
  return crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/** Importe criptográfico da chave pública do dono. */
async function chavePublicaSubtle(jwk = CHAVE_PUBLICA_DONO) {
  return crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
}

/* ------------------------------------------------------------------ */
/* Configuração da URL do app                                           */
/* ------------------------------------------------------------------ */

/** URL pública usada para montar a ligação partilhada. */
export function obterUrlApp() {
  return lsLer(CHAVE_URL_APP) || URL_APP_PADRAO;
}

/** Guarda a URL pública do app. */
export function guardarUrlApp(url) {
  const limpo = String(url || '').trim();
  lsEscrever(CHAVE_URL_APP, limpo);
  return obterUrlApp();
}

/* ------------------------------------------------------------------ */
/* Assinatura e verificação                                            */
/* ------------------------------------------------------------------ */

/**
 * Assina os dados com a chave privada do dono.
 * @param {Uint8Array} dados
 * @returns {Promise<Uint8Array>} assinatura (formato bruto WebCrypto)
 */
export async function assinar(dados) {
  const jwk = obterChavePrivada();
  if (!jwk) throw new Error('Chave do proprietário não configurada neste aparelho.');
  if (!chaveEdoDono(jwk)) throw new Error('A chave guardada não é a chave do proprietário.');
  const chave = await chavePrivadaSubtle();
  const assinatura = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    dados,
  );
  return new Uint8Array(assinatura);
}

/**
 * Assina dados com uma chave privada JWK QUALQUER (sem exigir que seja a do
 * dono). Usado pela suíte de testes com uma chave descartável.
 * @param {Uint8Array} dados
 * @param {{kty:string,crv:string,d:string,x:string,y:string}} jwk
 * @returns {Promise<Uint8Array>}
 */
export async function assinarCom(dados, jwk) {
  const chave = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const assinatura = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    chave,
    dados,
  );
  return new Uint8Array(assinatura);
}

/**
 * Gera o URL de partilha a partir de um bloco e assinatura JÁ calculados.
 * Sem tocar na chave do dono — usado pela suíte de testes.
 * @param {string} bloco
 * @param {string} assinaturaB64
 * @param {string} [urlApp]
 * @returns {string}
 */
export function montarUrlPartilha(bloco, assinaturaB64, urlApp) {
  const base = String(urlApp || obterUrlApp() || URL_APP_PADRAO).replace(/\/+$/, '');
  return `${base}/#/pulpito?p=${encodeURIComponent(bloco)}&a=${encodeURIComponent(assinaturaB64)}`;
}

/**
 * Verifica a assinatura dos dados com a chave pública do dono.
 * @param {Uint8Array} dados
 * @param {Uint8Array} assinatura
 * @param {object} [chavePublica] chave pública (por omissão, a do dono).
 * @returns {Promise<boolean>}
 */
export async function verificar(dados, assinatura, chavePublica = CHAVE_PUBLICA_DONO) {
  if (!dados || !assinatura) return false;
  try {
    const chave = await chavePublicaSubtle(chavePublica);
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      chave,
      assinatura,
      dados,
    );
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Codificação do sermão                                                */
/* ------------------------------------------------------------------ */

/** Empacota uma etapa no formato compacto do link (sem campos derivados). */
function empacotarEtapa(etapa) {
  return {
    id: etapa.id,
    order: etapa.order,
    title: etapa.title,
    durationMin: etapa.durationMin,
    verse: { ref: etapa.verse?.ref || '', text: etapa.verse?.text || '' },
    bullets: etapa.bullets || [],
    illustration: {
      type: etapa.illustration?.type || '',
      tag: etapa.illustration?.tag || '',
      title: etapa.illustration?.title || '',
      body: etapa.illustration?.body || '',
      punchline: etapa.illustration?.punchline || '',
      source: etapa.illustration?.source || '',
    },
  };
}

/**
 * Serializa o sermão num bloco compacto (JSON canónico).
 * @param {object} sermao
 * @returns {string}
 */
export function serializarSermao(sermao) {
  const rapida = sermao.palavraRapida
    && Array.isArray(sermao.palavraRapida.steps)
    && sermao.palavraRapida.steps.length
    ? {
      title: sermao.palavraRapida.title || '',
      totalDurationMin: Number(sermao.palavraRapida.totalDurationMin) || 0,
      steps: sermao.palavraRapida.steps.map(empacotarEtapa),
    }
    : null;
  return JSON.stringify({
    v: 1,
    s: {
      id: sermao.id,
      title: sermao.title,
      baseReference: sermao.baseReference,
      targetAudience: sermao.targetAudience,
      totalDurationMin: sermao.totalDurationMin,
      createdAt: sermao.createdAt,
      updatedAt: sermao.updatedAt,
      steps: (sermao.steps || []).map(empacotarEtapa),
      /* D-02/M1: a versão curta também viaja no link (o recetor passa por migrarSermao). */
      ...(rapida ? { palavraRapida: rapida } : {}),
    },
  });
}

/**
 * Codifica o sermão num bloco de texto (comprimido quando possível).
 * O prefixo indica o formato: "z" = gzip, "r" = texto simples.
 * @param {object} sermao
 * @returns {Promise<string>}
 */
export async function codificarSermao(sermao) {
  const texto = serializarSermao(sermao);
  const bytes = new TextEncoder().encode(texto);
  const comprimido = await comprimir(bytes);
  if (comprimido && comprimido.length < bytes.length) {
    return 'z' + bytesParaBase64Url(comprimido);
  }
  return 'r' + bytesParaBase64Url(bytes);
}

/**
 * Descodifica o bloco recebido.
 * @param {string} bloco
 * @returns {Promise<object|null>} objeto {v, s}
 */
export async function descodificarSermao(bloco) {
  const bruto = String(bloco || '');
  if (bloco.length < 2) return null;
  const formato = bruto[0];
  let bytes = base64UrlParaBytes(bruto.slice(1));
  if (formato === 'z') {
    const descompactado = await descomprimir(bytes);
    if (!descompactado) return null;
    bytes = descompactado;
  } else if (formato !== 'r') {
    return null;
  }
  try {
    const objeto = JSON.parse(new TextDecoder().decode(bytes));
    if (!objeto || objeto.v !== 1 || !objeto.s) return null;
    return objeto;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Ligação partilhada                                                   */
/* ------------------------------------------------------------------ */

/**
 * Gera a ligação partilhada de um sermão (assinado pelo dono).
 * @param {object} sermao
 * @param {{urlApp?:string}} [opcoes]
 * @returns {Promise<{ok:boolean, url?:string, mensagem?:string}>}
 */
export async function gerarLinkPartilha(sermao, opcoes = {}) {
  const valido = validateSermao(sermao);
  if (!valido.ok) {
    return {
      ok: false,
      mensagem: `O sermão ainda não está pronto: ${valido.errors[0].msg} (${valido.errors[0].path}).`,
    };
  }
  if (!obterChavePrivada()) {
    return { ok: false, mensagem: 'Configure a chave do proprietário nas Configurações.' };
  }

  let bloco;
  try {
    bloco = await codificarSermao(sermao);
  } catch (erro) {
    return { ok: false, mensagem: erro.message || 'Não foi possível preparar o sermão.' };
  }

  let assinatura;
  try {
    assinatura = await assinar(new TextEncoder().encode(bloco));
  } catch (erro) {
    return { ok: false, mensagem: erro.message || 'Não foi possível assinar o sermão.' };
  }

  const assinaturaB64 = bytesParaBase64Url(assinatura);
  const base = String(opcoes.urlApp || obterUrlApp() || URL_APP_PADRAO).replace(/\/+$/, '');
  return {
    ok: true,
    url: `${base}/#/pulpito?p=${encodeURIComponent(bloco)}&a=${encodeURIComponent(assinaturaB64)}`,
    bloco,
    assinatura: assinaturaB64,
  };
}

/**
 * Lê os parâmetros da ligação a partir do hash (#/rota?a=1&b=2).
 * @param {string} hash
 * @returns {Record<string,string>}
 */
export function parametrosDoHash(hash) {
  const bruto = String(hash || '');
  const posicao = bruto.indexOf('?');
  if (posicao === -1) return {};
  const saida = {};
  for (const [chave, valor] of new URLSearchParams(bruto.slice(posicao + 1))) {
    saida[chave] = valor;
  }
  return saida;
}

/**
 * Abre uma ligação partilhada: valida a assinatura e devolve o sermão.
 * @param {string} hash
 * @returns {Promise<{ok:boolean, sermao?:object, mensagem?:string}>}
 */
export async function abrirLinkPartilha(hash, chavePublica = CHAVE_PUBLICA_DONO) {
  const parametros = parametrosDoHash(hash);
  if (!parametros.p || !parametros.a) {
    return { ok: false, mensagem: 'Esta ligação não traz um sermão partilhado.' };
  }
  const bloco = parametros.p;
  const assinatura = base64UrlParaBytes(parametros.a);
  const assinaturaValida = await verificar(new TextEncoder().encode(bloco), assinatura, chavePublica);
  if (!assinaturaValida) {
    return {
      ok: false,
      mensagem: 'Esta ligação não foi assinada pelo proprietário. O link pode estar alterado.',
    };
  }
  const objeto = await descodificarSermao(bloco);
  if (!objeto) {
    return { ok: false, mensagem: 'O conteúdo da ligação está corrompido.' };
  }
  const sermao = migrarSermao(objeto.s);
  const valido = validateSermao(sermao);
  if (!valido.ok) {
    return { ok: false, mensagem: `O sermão da ligação está incompleto: ${valido.errors[0].msg}.` };
  }
  return { ok: true, sermao };
}

/**
 * Importa o sermão partilhado para a biblioteca local e deixa-o como atual.
 * Se o dono já tem esse sermão no aparelho, NÃO duplica: abre o dele.
 * @param {object} sermao Sermão (tal como veio do link).
 * @returns {Promise<{ok:boolean, id:string, mensagem:string, repetido?:boolean}>}
 */
export async function importarSermaoPartilhado(sermao) {
  if (!sermao?.id) return { ok: false, id: '', mensagem: 'Sermão inválido.' };

  const original = await getSermao(sermao.id);
  if (original) {
    await definirSermaoAtual(original.id);
    return {
      ok: true,
      id: original.id,
      repetido: true,
      mensagem: 'Este sermão já estava neste aparelho. A abrir a sua cópia.',
    };
  }

  const importado = {
    ...migrarSermao(sermao),
    id: `partilha:${sermao.id}`,
    origem: 'partilhado',
    origemId: sermao.id,
    localDirty: false,
  };
  await putSermao(importado);
  await definirSermaoAtual(importado.id);
  return {
    ok: true,
    id: importado.id,
    mensagem: 'Sermão partilhado importado. A abrir no Modo Púlpito.',
  };
}

/**
 * Prepara a app para abrir uma ligação partilhada (se o hash trouxer uma).
 * Deve ser chamado ANTES de desenhar a rota, porque o Púlpito lê o sermão atual.
 * @param {string} hash
 * @returns {Promise<{estado:'nada'|'ok'|'erro', mensagem?:string}>}
 */
export async function prepararLinkPartilhado(hash, chavePublica = CHAVE_PUBLICA_DONO) {
  const parametros = parametrosDoHash(hash);
  if (!parametros.p || !parametros.a) return { estado: 'nada' };

  const abertura = await abrirLinkPartilha(hash, chavePublica);
  if (!abertura.ok) {
    return { estado: 'erro', mensagem: abertura.mensagem };
  }
  /* IMPORTANTE (segurança): o sermão partilhado NÃO é importado para a
     biblioteca de quem abre a ligação. O Modo Visitante mostra-o só em
     memória, para o destinatário não ter acesso a mais nada do app. */
  return {
    estado: 'ok',
    id: `partilha:${abertura.sermao.id}`,
    sermao: abertura.sermao,
    mensagem: 'Pregação partilhada pelo proprietário. Modo Visitante: vê só a pregação, sem acesso ao resto do app.',
  };
}
