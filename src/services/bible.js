/**
 * @file src/services/bible.js
 * @brief Leitura da base bíblica local (app/data/bible/<abbrev>.json).
 *
 * A base é um conjunto de ficheiros JSON, um por livro, no formato:
 *   {"abbrev":"mc","name":"Marcos","chapters":[["v1","v2",...], ...]}
 *
 * O serviço mantém cache em memória e NUNCA lança: um livro inexistente
 * devolve null / lista vazia.
 */

import { normalizeReference, formatReference } from '../store/schema.js';

/** Caminho da base relativo ao módulo (app/data/bible/). */
const BASE_BIBLIA = new URL('../../data/bible/', import.meta.url);

/** Cache em memória: abbrev -> livro já lido. */
const cacheLivros = new Map();

/** URL absoluta do ficheiro de um livro. */
export function urlLivro(abbrev) {
  return new URL(`${abbrev}.json`, BASE_BIBLIA).href;
}

/**
 * Carrega (e memoriza) um livro da base.
 * @param {string} abbrev Ex.: "mc".
 * @returns {Promise<{abbrev:string,name:string,chapters:string[][]}|null>}
 */
export async function carregarLivro(abbrev) {
  if (!abbrev || typeof abbrev !== 'string') return null;
  const chave = abbrev.toLowerCase();
  if (cacheLivros.has(chave)) return cacheLivros.get(chave);

  try {
    const resposta = await fetch(urlLivro(chave));
    if (!resposta || !resposta.ok) return null;
    const dados = await resposta.json();
    if (!dados || !Array.isArray(dados.chapters)) return null;
    cacheLivros.set(chave, dados);
    return dados;
  } catch {
    return null;
  }
}

/**
 * Lê um capítulo inteiro.
 * @param {string} abbrev
 * @param {number} capitulo Número do capítulo (1-based).
 * @returns {Promise<string[]>} Lista de versículos (vazio quando não existe).
 */
export async function fetchChapter(abbrev, capitulo) {
  const livro = await carregarLivro(abbrev);
  if (!livro) return [];
  const indice = Number(capitulo) - 1;
  if (!Number.isFinite(indice) || indice < 0) return [];
  const capitulos = livro.chapters;
  if (indice >= capitulos.length) return [];
  const capituloDados = capitulos[indice];
  return Array.isArray(capituloDados) ? capituloDados : [];
}

/**
 * Lê um versículo a partir de uma referência livre ("Marcos 4:38").
 * @param {string} referencia
 * @returns {Promise<{ref:string,text:string}|null>}
 */
export async function getVerse(referencia) {
  const normalizada = normalizeReference(referencia);
  if (!normalizada) return null;
  const capitulo = await fetchChapter(normalizada.abbrev, normalizada.chapter);
  if (!capitulo.length) return null;

  const indice = (normalizada.verse ?? 1) - 1;
  if (indice < 0 || indice >= capitulo.length) return null;

  const texto = capitulo[indice];
  if (typeof texto !== 'string') return null;

  return {
    ref: normalizada.verse != null
      ? formatReference(normalizada)
      : `${normalizada.book} ${normalizada.chapter}`,
    text: texto,
  };
}

/**
 * Lê um intervalo ("Marcos 4:35-41") e devolve o texto concatenated.
 * @param {string} referencia
 * @returns {Promise<{ref:string,text:string}|null>}
 */
export async function getVerseRange(referencia) {
  const normalizada = normalizeReference(referencia);
  if (!normalizada || normalizada.verseEnd == null) return getVerse(referencia);
  const capitulo = await fetchChapter(normalizada.abbrev, normalizada.chapter);
  if (!capitulo.length) return null;
  const inicio = Math.max(0, normalizada.verse - 1);
  const fim = Math.min(capitulo.length - 1, normalizada.verseEnd - 1);
  if (fim < inicio) return null;
  const partes = capitulo.slice(inicio, fim + 1);
  return { ref: formatReference(normalizada), text: partes.join(' ') };
}

/** Lista de livros disponíveis (usa o índice da base, com fallback local). */
export async function listarLivros() {
  try {
    const resposta = await fetch(new URL('index.json', BASE_BIBLIA).href);
    if (!resposta || !resposta.ok) return [];
    const dados = await resposta.json();
    return Array.isArray(dados.books) ? dados.books : [];
  } catch {
    return [];
  }
}

/** Limpa o cache em memória (usado em testes). */
export function limparCache() {
  cacheLivros.clear();
}
