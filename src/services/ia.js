/**
 * @file src/services/ia.js
 * @brief Cliente BYOK (a chave fica no aparelho do utilizador).
 *
 * O app fala com provedores compatíveis com a API OpenAI (`/chat/completions`).
 * A configuração (base + chave + modelo) é guardada em IndexedDB, na store
 * "aiConfig", e NUNCA é incluída na exportação do sermão.
 */

import {
  getAiConfig as lerAiConfig,
  setAiConfig as gravarAiConfig,
  clearAiConfig as apagarAiConfig,
} from '../store/db.js';

/**
 * Presets de provedores compatíveis com OpenAI.
 * Cada preset traz baseUrl e headers prontos a usar.
 */
export const PRESETS_IA = Object.freeze({
  deepseek: {
    id: 'deepseek',
    nome: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    modelo: 'deepseek-chat',
    headers: {},
    observacao: 'Compatível com a API OpenAI. Chave em Authorization: Bearer.',
  },
  gemini: {
    id: 'gemini',
    nome: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelo: 'gemini-2.0-flash',
    headers: {},
    observacao: 'Endpoint compatível com OpenAI. Some chaves "unrestricted" já não são aceites pelo Google.',
  },
  openrouter: {
    id: 'openrouter',
    nome: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelo: 'openai/gpt-4o-mini',
    headers: { 'HTTP-Referer': 'https://kerygma-flow.local', 'X-Title': 'Púlpito OS' },
    observacao: 'Compatível com a API OpenAI. Muitos modelos gratuitos (":free").',
  },
  groq: {
    id: 'groq',
    nome: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    modelo: 'llama-3.3-70b-versatile',
    headers: {},
    observacao: 'Compatível com a API OpenAI. Tem modelos gratuitos.',
  },
  custom: {
    id: 'custom',
    nome: 'Personalizado',
    baseUrl: '',
    modelo: '',
    headers: {},
    observacao: 'Preencha a URL base e o modelo do seu próprio servidor.',
  },
});

/** Erros por código HTTP — mensagem honesta em pt-BR (sem stack trace). */
function mensagemPorStatus(status) {
  if (status === 401) return 'Chave inválida ou ausente (401). Verifique a chave nas Configurações.';
  if (status === 403) return 'Sem permissão para este modelo ou recurso (403). Verifique o modelo escolhido.';
  if (status === 404) return 'Endereço ou modelo não encontrado (404). Verifique a URL base e o modelo.';
  if (status === 429) return 'Cota esgotada ou pedido demasiado rápido (429). Tente outra vez mais tarde.';
  if (status >= 500) return `O provedor respondeu com erro (${status}). Tente outra vez mais tarde.`;
  return `O provedor respondeu com erro ${status}.`;
}

/** Normaliza a base URL (sem barra no fim). */
function normalizarBase(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}

/**
 * Grava a configuração de IA.
 * @param {{preset?:string, baseUrl?:string, apiKey?:string, model?:string, temperature?:number}} cfg
 */
export async function saveAiConfig(cfg) {
  const preset = PRESETS_IA[cfg?.preset] ? cfg.preset : 'custom';
  const registro = {
    preset,
    baseUrl: normalizarBase(cfg?.baseUrl ?? PRESETS_IA[preset].baseUrl),
    apiKey: String(cfg?.apiKey ?? ''),
    model: String(cfg?.model ?? PRESETS_IA[preset].modelo ?? ''),
    temperature: Number.isFinite(cfg?.temperature) ? cfg.temperature : 0.7,
    headers: cfg?.headers && typeof cfg.headers === 'object' ? cfg.headers : {},
    updatedAt: new Date().toISOString(),
  };
  await gravarAiConfig(registro);
  return registro;
}

/** Lê a configuração de IA guardada (ou null). */
export async function getAiConfig() {
  return lerAiConfig();
}

/** Apaga a configuração de IA guardada. */
export async function clearAiConfigSaved() {
  return apagarAiConfig();
}

/** Headers finais da chamada (preset + extras do utilizador). */
function montarHeaders(cfg, corpo) {
  const headers = {
    'Content-Type': 'application/json',
    ...(PRESETS_IA[cfg.preset]?.headers || {}),
    ...(cfg.headers || {}),
  };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  return headers;
}

/**
 * Testa a ligação ao provedor com uma chamada mínima.
 * @param {object} cfg Configuração (baseUrl, apiKey, model, preset).
 * @returns {Promise<{ok:boolean, error?:string, detalhe?:string}>}
 */
export async function testConnection(cfg) {
  const base = normalizarBase(cfg?.baseUrl);
  if (!base) return { ok: false, error: 'Preencha a URL base da API.' };
  if (!cfg?.apiKey) return { ok: false, error: 'Preencha a chave da API.' };

  const modelo = cfg.model || PRESETS_IA[cfg.preset]?.modelo || '';
  try {
    const resposta = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: montarHeaders(cfg, null),
      body: JSON.stringify({
        model: modelo,
        messages: [{ role: 'user', content: 'Responde apenas com a palavra: ok' }],
        max_tokens: 8,
        temperature: 0,
      }),
    });

    if (!resposta.ok) {
      const detalhe = await lerErro(resposta);
      return { ok: false, error: mensagemPorStatus(resposta.status), detalhe };
    }
    return { ok: true, detalhe: `Ligação OK com ${PRESETS_IA[cfg.preset]?.nome || cfg.preset} (modelo ${modelo}).` };
  } catch (erro) {
    return {
      ok: false,
      error: 'Não foi possível ligar ao provedor. Verifique a URL, a internet e se o provedor aceita chamadas do navegador (CORS).',
    };
  }
}

/** Lê o corpo de erro do provedor (texto simples). */
async function lerErro(resposta) {
  try {
    const texto = await resposta.text();
    if (!texto) return '';
    try {
      const dados = JSON.parse(texto);
      return dados?.error?.message || dados?.message || texto.slice(0, 300);
    } catch {
      return texto.slice(0, 300);
    }
  } catch {
    return '';
  }
}

/**
 * Gera texto com a IA.
 * @param {{messages?:Array, prompt?:string, cfg?:object, temperature?:number,
 *          maxTokens?:number, model?:string}} ctx
 * @returns {Promise<{ok:boolean, text?:string, error?:string}>}
 */
export async function generate(ctx = {}) {
  const cfg = ctx.cfg || (await getAiConfig());
  if (!cfg) return { ok: false, error: 'Não há configuração de IA. Configure nas Configurações.' };

  const base = normalizarBase(cfg.baseUrl);
  if (!base) return { ok: false, error: 'A URL base da API não está configurada.' };
  if (!cfg.apiKey) return { ok: false, error: 'A chave da API não está configurada.' };

  const mensagens = Array.isArray(ctx.messages) && ctx.messages.length
    ? ctx.messages
    : [{ role: 'user', content: String(ctx.prompt || '') }];

  const modelo = ctx.model || cfg.model || PRESETS_IA[cfg.preset]?.modelo || '';
  if (!modelo) return { ok: false, error: 'Escolha um modelo nas Configurações.' };

  try {
    const resposta = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: montarHeaders(cfg, null),
      body: JSON.stringify({
        model: modelo,
        messages: mensagens,
        temperature: Number.isFinite(ctx.temperature) ? ctx.temperature : (cfg.temperature ?? 0.7),
        max_tokens: ctx.maxTokens ?? 1200,
      }),
    });

    if (!resposta.ok) {
      const detalhe = await lerErro(resposta);
      return { ok: false, error: mensagemPorStatus(resposta.status), detalhe };
    }

    const dados = await resposta.json();
    const texto = dados?.choices?.[0]?.message?.content;
    if (typeof texto !== 'string' || !texto.trim()) {
      return { ok: false, error: 'O provedor respondeu sem texto. Tente outra vez.' };
    }
    return { ok: true, text: texto };
  } catch (erro) {
    return {
      ok: false,
      error: 'Falha de rede ao falar com a IA. O restante do app continua a funcionar offline.',
    };
  }
}
