/**
 * @file src/store/validador.js
 * @brief Validação de sermão com mensagem legível em pt-BR para a interface.
 */

import { validateSermao } from './schema.js';

/**
 * Valida um sermão e devolve uma mensagem pronta para mostrar.
 * @param {object} sermao
 * @returns {string|null} null quando o sermão está válido.
 */
export function validarParaSalvar(sermao) {
  const resultado = validateSermao(sermao);
  if (resultado.ok) return null;
  const primeiro = resultado.errors[0];
  const caminho = primeiro.path ? ` (${primeiro.path})` : '';
  return `Não foi possível guardar: ${primeiro.msg}${caminho}`;
}

/**
 * Lista completa de problemas (para mostrar vários avisos).
 * @param {object} sermao
 * @returns {string[]}
 */
export function listarProblemas(sermao) {
  return validateSermao(sermao).errors.map((e) => `${e.path}: ${e.msg}`);
}
