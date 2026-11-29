/**
 * @file src/store/estado.js
 * @brief Estado de navegação partilhado entre as telas (persiste em settings).
 */

import { getSetting, setSetting } from './db.js';

const CHAVE_SERMAO_ATUAL = 'sermaoAtual';
const CHAVE_PULPITO = 'pulpito:estado';

/** Id do sermão atualmente em edição/ministração (ou null). */
export async function obterSermaoAtual() {
  const valor = await getSetting(CHAVE_SERMAO_ATUAL);
  return typeof valor === 'string' && valor ? valor : null;
}

/** Define o sermão atual. */
export async function definirSermaoAtual(id) {
  if (!id) return null;
  await setSetting(CHAVE_SERMAO_ATUAL, id);
  return id;
}

/** Lê uma preferência genérica com valor por omissão. */
export async function obterPreferencia(chave, padrao = null) {
  const valor = await getSetting(chave);
  return valor === undefined || valor === null ? padrao : valor;
}

/** Grava uma preferência genérica. */
export async function guardarPreferencia(chave, valor) {
  return setSetting(chave, valor);
}

/** Estado do Modo Púlpito (passo atual e tempo decorrido), para retomar. */
export async function obterEstadoPulpito() {
  const valor = await getSetting(CHAVE_PULPITO);
  return valor && typeof valor === 'object' ? valor : null;
}

/** Grava o estado do Modo Púlpito. */
export async function guardarEstadoPulpito(estado) {
  return setSetting(CHAVE_PULPITO, estado);
}
