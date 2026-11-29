/**
 * @file src/components/assistente.js
 * @brief Tela "Assistente IA" — sugestões de situações reais para o bloco atual.
 *
 * Visual de referência: "IA Contextual • Situações Reais", com:
 *  - indicador "API Ativa" no canto superior direito;
 *  - chips de público-alvo (Família / Trabalho / Jovens / Grupos Young);
 *  - cartões de sugestão com botão "+ Inserir no Ponto N";
 *  - FAB dourado que abre a tela a partir do Estúdio.
 *
 * A chave da API (BYOK) NUNCA entra no sermão: fica só no IndexedDB,
 * em outra store. Esta tela só lê a configuração.
 *
 * Sem internet: a tela explica e oferece "Tentar de novo". O resto do app
 * continua a funcionar offline.
 */

import { el, icone, limpar } from './dom.js';
import { getSermao, putSermao } from '../store/db.js';
import { obterSermaoAtual } from '../store/estado.js';
import { generate, getAiConfig } from '../services/ia.js';
import { validarParaSalvar } from '../store/validador.js';

/** Públicos-alvo oferecidos (os mesmos da tela de referência). */
export const PUBLICOS = Object.freeze([
  { id: 'familia', nome: 'Família' },
  { id: 'trabalho', nome: 'Trabalho' },
  { id: 'jovens', nome: 'Jovens' },
  { id: 'jovens-grupo', nome: 'Grupos Young' },
]);

/** As 4 ações do assistente (rodapé da spec, fase IA). */
export const ACOES = Object.freeze([
  {
    id: 'analogias',
    titulo: 'Analogias',
    descricao: 'Situações do dia a dia que ilustram o bloco.',
    formato: 'analogias',
  },
  {
    id: 'ponte',
    titulo: 'Ponte prática',
    descricao: 'Como levar esta verdade para a vida real.',
    formato: 'ponte',
  },
  {
    id: 'contexto',
    titulo: 'Contexto',
    descricao: 'Fundo histórico e cultural do texto.',
    formato: 'contexto',
  },
  {
    id: 'fluidez',
    titulo: 'Revisor de fluidez',
    descricao: 'Aponta travas e repetições na fala do bloco.',
    formato: 'fluidez',
  },
]);

/** Monta o pedido (sistema + utilizador) para a IA. */
function montarMensagens(acao, sermao, passo, publico) {
  const bloco = passo
    ? `Bloco ${passo.order} — "${passo.title}" (${passo.durationMin} min)\n${(passo.bullets || []).join('\n- ')}`
    : 'Sermão sem bloco selecionado.';
  const base = `Sermão: "${sermao?.title || 'Sem título'}"\nReferência: ${sermao?.baseReference || '—'}\nPúblico-alvo: ${publico.nome}\n${bloco}`;

  return [
    {
      role: 'system',
      content:
        'És um assistente para pregadores. Responde SEMPRE em português do Brasil, '
        + 'de forma pastoral, bíblica e prática. Devolve APENAS um JSON válido, '
        + 'sem texto antes ou depois, sem cercas de código.',
    },
    {
      role: 'user',
      content:
        `${base}\n\nPedido: ${acao.descricao}\n\n`
        + 'Devolve exatamente este JSON: '
        + '{"sugestoes":[{"titulo":"...","texto":"...","ponto":1}]}\n'
        + 'Com 3 sugestões. "ponto" é o número do bloco onde a sugestão encaixa melhor.',
    },
  ];
}

/** Extrai o primeiro objeto JSON de uma resposta que pode vir com cercas ou texto. */
export function extrairJson(texto) {
  const bruto = String(texto || '');
  const inicio = bruto.indexOf('{');
  const fim = bruto.lastIndexOf('}');
  if (inicio === -1 || fim === -1 || fim <= inicio) return null;
  try {
    return JSON.parse(bruto.slice(inicio, fim + 1));
  } catch {
    return null;
  }
}

/** Normaliza a resposta da IA para a lista de cartões da tela. */
export function normalizarSugestoes(dados, passoPadrao) {
  if (!dados || !Array.isArray(dados.sugestoes)) return [];
  return dados.sugestoes
    .filter((item) => item && (item.titulo || item.texto))
    .map((item, indice) => ({
      titulo: String(item.titulo || `Sugestão ${indice + 1}`),
      texto: String(item.texto || ''),
      ponto: Number.isInteger(item.ponto) && item.ponto > 0 ? item.ponto : (passoPadrao || 1),
    }));
}

/**
 * Desenha a tela do Assistente IA.
 * @param {HTMLElement} conteudo
 * @param {{navegar?:(rota:string)=>void, passo?:object}} ctx
 */
export async function renderAssistente(conteudo, ctx = {}) {
  limpar(conteudo);

  const idSermao = await obterSermaoAtual();
  const sermao = idSermao ? await getSermao(idSermao) : null;
  const cfg = await getAiConfig();
  const semChave = !cfg || !cfg.apiKey || !cfg.baseUrl;

  let publicoAtivo = PUBLICOS[1];
  let acaoAtiva = ACOES[0];
  let passo = ctx.passo || (sermao?.steps || [])[0] || null;

  /* ------------------------------ cabeçalho ------------------------------ */

  const estadoApi = el('span', {
    className: semChave ? 'ia-estado-api ia-estado-api-off' : 'ia-estado-api',
    attrs: { id: 'ia-estado-api' },
    text: semChave ? 'API Desligada' : 'API Ativa',
  });

  const cabecalho = el('div', { className: 'ia-cabecalho' }, [
    el('button', {
      className: 'ia-voltar',
      attrs: { type: 'button', id: 'ia-voltar', 'aria-label': 'Voltar ao Estúdio' },
      on: { click: () => ctx.navegar?.('estudio') },
    }, [icone('setaEsq', 20)]),
    el('div', { className: 'ia-titulos' }, [
      el('h1', { className: 'ia-titulo', text: 'IA Contextual' }),
      el('span', { className: 'ia-ponto', text: '•' }),
      el('span', { className: 'ia-subtitulo', text: 'Situações Reais' }),
    ]),
    estadoApi,
  ]);

  /* ------------------------------ chips ---------------------------------- */

  const linhaChips = el('div', { className: 'ia-chips', attrs: { id: 'ia-chips', role: 'tablist' } });

  function desenharChips() {
    limpar(linhaChips);
    for (const publico of PUBLICOS) {
      const ativo = publico.id === publicoAtivo.id;
      linhaChips.appendChild(el('button', {
        className: ativo ? 'ia-chip ia-chip-ativo' : 'ia-chip',
        attrs: { type: 'button', role: 'tab', 'aria-selected': ativo ? 'true' : 'false', 'data-publico': publico.id },
        text: publico.nome,
        on: {
          click: () => {
            publicoAtivo = publico;
            desenharChips();
            pedirSugestoes();
          },
        },
      }));
    }
  }

  /* ------------------------------ ações ---------------------------------- */

  const linhaAcoes = el('div', { className: 'ia-acoes', attrs: { id: 'ia-acoes' } });

  function desenharAcoes() {
    limpar(linhaAcoes);
    for (const acao of ACOES) {
      const ativo = acao.id === acaoAtiva.id;
      linhaAcoes.appendChild(el('button', {
        className: ativo ? 'ia-acao ia-acao-ativa' : 'ia-acao',
        attrs: { type: 'button', 'data-acao': acao.id },
        text: acao.titulo,
        on: {
          click: () => {
            acaoAtiva = acao;
            desenharAcoes();
            pedirSugestoes();
          },
        },
      }));
    }
  }

  /* ------------------------------ cartões -------------------------------- */

  const listaSugestoes = el('div', { className: 'ia-sugestoes', attrs: { id: 'ia-sugestoes' } });
  const aviso = el('p', { className: 'aviso', attrs: { id: 'ia-aviso', hidden: true, role: 'status' } });
  const rodape = el('p', { className: 'ia-rodape', attrs: { id: 'ia-rodape' } });

  function mostrarAviso(texto) {
    aviso.textContent = texto || '';
    aviso.hidden = !texto;
  }

  function mostrarSemChave() {
    limpar(listaSugestoes);
    listaSugestoes.appendChild(el('div', { className: 'estado-vazio' }, [
      el('h2', { text: 'A IA ainda não está configurada' }),
      el('p', { text: 'Coloque a sua chave nas Configurações para pedir sugestões. O resto do app continua a funcionar sem internet.' }),
      el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button' },
        text: 'Abrir Configurações',
        on: { click: () => ctx.navegar?.('configuracoes') },
      }),
    ]));
  }

  function desenharSugestoes(sugestoes) {
    limpar(listaSugestoes);
    if (!sugestoes.length) {
      listaSugestoes.appendChild(el('p', { className: 'ia-sem-resultado', text: 'A IA não devolveu sugestões. Tente outra ação ou volte a pedir.' }));
      return;
    }
    for (const sugestao of sugestoes) {
      const cartao = el('article', { className: 'ia-cartao', attrs: { 'data-ponto': String(sugestao.ponto) } }, [
        el('h3', { className: 'ia-cartao-titulo', text: sugestao.titulo }),
        el('p', { className: 'ia-cartao-texto', text: sugestao.texto }),
        el('button', {
          className: 'botao botao-ouro botao-pequeno',
          attrs: { type: 'button' },
          text: `+ Inserir no Ponto ${sugestao.ponto}`,
          on: { click: () => inserirSugestao(sugestao) },
        }),
      ]);
      listaSugestoes.appendChild(cartao);
    }
  }

  /** Insere a sugestão no bloco indicado do sermão (mesmo JSON). */
  async function inserirSugestao(sugestao) {
    if (!sermao) return;
    const etapas = Array.isArray(sermao.steps) ? sermao.steps : [];
    const alvo = etapas.find((etapa) => etapa.order === sugestao.ponto) || etapas[0];
    if (!alvo) {
      mostrarAviso('Este sermão ainda não tem blocos. Crie o esboço primeiro.');
      return;
    }
    const texto = `${sugestao.titulo}: ${sugestao.texto}`;
    alvo.bullets = Array.isArray(alvo.bullets) ? alvo.bullets : [];
    alvo.bullets.push(texto);
    alvo.illustration = {
      ...(alvo.illustration || {}),
      type: alvo.illustration?.type || 'analogia',
      tag: alvo.illustration?.tag || 'Analogia',
      title: sugestao.titulo,
      body: sugestao.texto,
      punchline: alvo.illustration?.punchline || '',
      source: `Assistente IA · ${acaoAtiva.titulo}`,
    };
    sermao.updatedAt = new Date().toISOString();
    const problema = validarParaSalvar(sermao);
    if (problema) {
      mostrarAviso(problema);
      return;
    }
    await putSermao(sermao);
    mostrarAviso(`Inserido no Ponto ${alvo.order}.`);
  }

  /* ------------------------------ pedir ---------------------------------- */

  let aPedir = 0;

  async function pedirSugestoes() {
    if (semChave) {
      mostrarSemChave();
      mostrarAviso('');
      rodape.textContent = '';
      return;
    }
    const numero = (aPedir += 1);
    limpar(listaSugestoes);
    listaSugestoes.appendChild(el('p', { className: 'ia-carregando', text: 'A pensar…' }));
    mostrarAviso('');
    rodape.textContent = '';

    const resposta = await generate({
      messages: montarMensagens(acaoAtiva, sermao, passo, publicoAtivo),
    });

    if (numero !== aPedir) return; /* chegou outra resposta entretanto */

    limpar(listaSugestoes);

    if (!resposta.ok) {
      const semRede = /rede|internet|conex|fetch|failed to fetch|network/i.test(resposta.error || '');
      listaSugestoes.appendChild(el('div', { className: 'estado-vazio' }, [
        el('h2', { text: semRede ? 'O assistente precisa de conexão' : 'Não foi possível pedir as sugestões' }),
        el('p', { text: semRede
          ? 'Esta parte usa a sua chave de IA e precisa de internet. Todo o resto do app continua a funcionar offline.'
          : (resposta.error || 'Erro desconhecido.') }),
        el('button', {
          className: 'botao botao-ouro',
          attrs: { type: 'button' },
          text: 'Tentar de novo',
          on: { click: () => pedirSugestoes() },
        }),
      ]));
      return;
    }

    const sugestoes = normalizarSugestoes(extrairJson(resposta.text ?? resposta.texto), passo?.order);
    desenharSugestoes(sugestoes);
    rodape.textContent = `${sugestoes.length} sugestão(ões) para ${publicoAtivo.nome}.`;
  }

  /* ------------------------------ montagem ------------------------------- */

  conteudo.appendChild(cabecalho);
  conteudo.appendChild(el('div', { className: 'ia-rolagem' }, [
    linhaChips,
    linhaAcoes,
    aviso,
    listaSugestoes,
  ]));
  conteudo.appendChild(rodape);

  desenharChips();
  desenharAcoes();

  if (semChave) mostrarSemChave();
  else await pedirSugestoes();

  return { pedirSugestoes, inserirSugestao };
}
