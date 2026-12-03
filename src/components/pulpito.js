/**
 * @file src/components/pulpito.js
 * @brief Tela "Púlpito": Modo Púlpito — um passo por vez, com cronômetro.
 *
 * Regras dedecided pelo dono (22/11/2026):
 *  - cronômetro conta PARA CIMA (elapsed) a partir do tempo planejado do bloco;
 *  - cores: normal #E5A93C · >=85% #F59E0B · >100% #EF4444 (barra superior + borda da tela);
 *  - alerta VISUAL: o MM:SS pisca devagar (opacidade alternando, ciclo ~1,2s)
 *    quando o bloco termina ou ultrapassa. SEM SOM;
 *  - vibração DESLIGADA por padrão (opção em Configurações, usa navigator.vibrate);
 *  - Wake Lock ao entrar no Modo Púlpito (com try/catch);
 *  - ao trocar de passo, o cronômetro reinicia no bloco novo;
 *  - o passo atual e o tempo decorrido são persistidos em settings (retomar).
 */

import { el, icone, limpar, formatarTempo } from './dom.js';
import { getSermao } from '../store/db.js';
import { obterSermaoAtual, obterEstadoPulpito, guardarEstadoPulpito, obterPreferencia, guardarPreferencia } from '../store/estado.js';
import { definirPulpitoAtivo } from '../services/driveSync.js';

export const CHAVE_ESCALA = 'pulpito:escalaTexto';
export const CHAVE_VIBRACAO = 'pulpito:vibracao';
export const ESCALAS = [90, 100, 115, 130];

/**
 * Interpreta se o gatilho é uma diretriz/ação para o pregador executar
 * (confronto, pergunta, ação, pausa, ministração) ou texto de exposição comum,
 * e separa o desdobramento para expansão (se houver).
 * @param {string} texto
 * @returns {{tipo: 'normal'|'expansivel'|'diretriz', rotulo?: string, classe?: string, corpo: string, expansao?: string|null}}
 */
export function interpretarGatilho(texto) {
  const t = String(texto || '').trim();
  const partesExpansao = t.split(/\s*\|\s*expans[aã]o:\s*/i);
  const textoPrincipal = partesExpansao[0].trim();
  const textoExpansao = partesExpansao[1] ? partesExpansao[1].trim() : null;

  const padrao = /^(?:\[(confronto\s+direto|confronto|pergunta\s+ret[oó]rica|pergunta\s+[àa]\s+igreja|pergunta\s+ao\s+p[uú]blico|pergunta|desafio|a[cç][aã]o|atitude|pausa|ministra[cç][aã]o|apelo|ora[cç][aã]o)\]|(confronto\s+direto|confronto|pergunta\s+ret[oó]rica|pergunta\s+[àa]\s+igreja|pergunta\s+ao\s+p[uú]blico|pergunta|desafio|a[cç][aã]o|atitude|pausa|ministra[cç][aã]o|apelo|ora[cç][aã]o))\s*[:—–-]?\s*(.*)$/i;
  const match = textoPrincipal.match(padrao);
  if (!match) {
    return {
      tipo: textoExpansao ? 'expansivel' : 'normal',
      corpo: textoPrincipal,
      expansao: textoExpansao,
    };
  }
  const termo = (match[1] || match[2] || '').toLowerCase().trim();
  const corpo = match[3] ? match[3].trim() : '';

  let rotulo = 'AÇÃO DE PÚLPITO';
  let classe = 'acao-geral';

  if (termo.includes('confronto')) {
    rotulo = 'CONFRONTO DIRETO';
    classe = 'acao-confronto';
  } else if (termo.includes('pergunta')) {
    rotulo = termo.includes('ret') ? 'PERGUNTA RETÓRICA' : 'PERGUNTA À IGREJA';
    classe = 'acao-pergunta';
  } else if (termo.includes('desafio')) {
    rotulo = 'DESAFIO';
    classe = 'acao-desafio';
  } else if (termo.includes('pausa')) {
    rotulo = 'PAUSA / SILÊNCIO';
    classe = 'acao-pausa';
  } else if (termo.includes('ministra') || termo.includes('apelo') || termo.includes('ora')) {
    rotulo = 'MINISTRAÇÃO / APELO';
    classe = 'acao-ministracao';
  }

  return {
    tipo: 'diretriz',
    rotulo,
    classe,
    corpo: corpo || textoPrincipal,
    expansao: textoExpansao,
  };
}

/* KF-07: só um Púlpito ativo de cada vez. Reentrar na tela fecha a sessão
   anterior (cronômetro + listeners), mesmo que o chamador se esqueça. */
let pulpitoEmCurso = null;

/**
 * Desenha o Modo Púlpito.
 * @param {HTMLElement} conteudo
 * @param {{navegar?:(rota:string)=>void, sermaoVisitante?:object|null}} ctx
 *        `sermaoVisitante` = sermão partilhado recebido por link. Vem em
 *        memória e NÃO é gravado na biblioteca de quem o recebeu.
 */
export async function renderPulpito(conteudo, ctx = {}) {
  limpar(conteudo);

  /* KF-07: se ficou uma sessão pendurada, fecha-a antes de criar outra. */
  try { await pulpitoEmCurso?.aoSair?.(); } catch { /* limpeza nunca falha a navegação */ }
  pulpitoEmCurso = null;

  /* REGRA CRÍTICA DE SEGURANÇA: com o Modo Púlpito aberto, nenhuma
     sincronização do Drive pode correr (nem substituir o sermão em ecrã).
     A flag fica em localStorage, por isso sobrevive a recarregamentos. */
  await definirPulpitoAtivo(true);

  /* KF-01: a classe do modo imersivo fica enquanto a rota for o Pulpito.
     Ao redesenhar (ex.: girar o telemovel), o aoSair da sessao anterior a
     remove; por isso voltamos a garanti-la aqui. */
  if (!ctx.sermaoVisitante) document.body.classList.add('modo-pulpito-ativo');

  /* MODO VISITANTE: o sermão partilhado vem em memória (nada gravado). */
  const sermaoVisitante = ctx.sermaoVisitante || null;
  const idSermao = await obterSermaoAtual();
  const sermao = sermaoVisitante || (idSermao ? await getSermao(idSermao) : null);

  if (!sermao) {
    conteudo.appendChild(el('div', { className: 'estado-vazio' }, [
      el('h1', { text: 'Nenhum sermão selecionado' }),
      el('p', { text: 'Escolha um sermão na biblioteca para entrar no Modo Púlpito.' }),
      /* No Modo Visitante não há biblioteca: não se oferece um caminho
         para lá (seria romper o isolamento da pregação partilhada). */
      ...(sermaoVisitante ? [] : [el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button' },
        text: 'Ir para Sermões',
        on: { click: () => ctx.navegar?.('biblioteca') },
      })]),
    ]));
    return null;
  }

  /* D-02: versao curta opcional que veio no JSON (palavraRapida). */
  const rapida = sermao.palavraRapida
    && Array.isArray(sermao.palavraRapida.steps)
    && sermao.palavraRapida.steps.length
    ? sermao.palavraRapida
    : null;

  const etapasCompletas = Array.isArray(sermao.steps) ? sermao.steps : [];
  /* B1: um sermão só com Palavra Rápida é pregável — não é "sem passos". */
  if (!etapasCompletas.length && !rapida) {
    /* D-03: nunca deixar o pregador preso. No PWA nao ha botao "voltar". */
    const saidas = [];
    if (!sermaoVisitante) {
      saidas.push(
        el('button', {
          className: 'botao botao-ouro botao-largo',
          attrs: { type: 'button' },
          text: 'Ir para Sermões',
          on: { click: () => ctx.navegar?.('biblioteca') },
        }),
        el('button', {
          className: 'botao botao-contorno botao-largo',
          attrs: { type: 'button' },
          text: 'Abrir no Estúdio',
          on: { click: () => ctx.navegar?.('estudio') },
        }),
        el('button', {
          className: 'botao botao-sutil botao-largo',
          attrs: { type: 'button' },
          text: 'Voltar',
          on: {
            click: () => {
              /* B3: histórico de 1 entrada não navega — cai na biblioteca. */
              if (Number(globalThis.history?.length) > 1) globalThis.history.back();
              else ctx.navegar?.('biblioteca');
            },
          },
        }),
      );
    }
    conteudo.appendChild(el('div', { className: 'estado-vazio' }, [
      el('h1', { text: 'Sermão sem passos' }),
      el('p', { text: 'Abra no Estúdio e crie os passos do esboço.' }),
      el('div', { className: 'acoes-linha acoes-vazio' }, saidas),
    ]));
    return null;
  }

  const totalCompleto = Number(sermao.totalDurationMin) || 0;

  const escala = await obterPreferencia(CHAVE_ESCALA, 100);
  const vibracaoAtiva = await obterPreferencia(CHAVE_VIBRACAO, false);
  /* KF-13: o tamanho do texto muda AQUI no Púlpito, sem sair da pregação. */
  let escalaAtual = ESCALAS.includes(Number(escala)) ? Number(escala) : 100;

  const estadoSalvo = await obterEstadoPulpito();
  const retomavel = estadoSalvo && estadoSalvo.sermaoId === sermao.id ? estadoSalvo : null;

  let modo = rapida && (!etapasCompletas.length || retomavel?.modo === 'rapida') ? 'rapida' : 'completa';
  let etapas = modo === 'rapida' ? rapida.steps : etapasCompletas;
  let totalPlanejado = modo === 'rapida'
    ? (Number(rapida.totalDurationMin) || 0)
    : totalCompleto;

  let indice = retomavel && Number.isInteger(retomavel.indice)
    ? Math.min(Math.max(retomavel.indice, 0), etapas.length - 1)
    : 0;
  let decorrido = retomavel && Number.isFinite(retomavel.decorridoSegundos)
    ? Math.max(0, Math.round(retomavel.decorridoSegundos))
    : 0;

  /* KF-06: TOTAL = segundos REAIS contados durante a pregação.
     Não soma a duração planeada dos passos anteriores nem reinicia
     quando se muda de passo. */
  let totalReal = retomavel && Number.isFinite(retomavel.totalSegundos)
    ? Math.max(0, Math.round(retomavel.totalSegundos))
    : 0;

  let temporizador = null;
  let bloqueioWakeLock = null;
  let vibracaoAvisada = false;
  let temporizadorAviso = null;

  /* ------------------------------ estrutura ------------------------------ */

  const barraAviso = el('div', { className: 'pulpito-barra', attrs: { id: 'pulpito-barra' } });

  const rotuloEscala = el('span', { className: 'pulpito-escala-valor', text: `${escalaAtual}%` });
  const controlesVista = el('div', { className: 'pulpito-vista-controles' }, [
    el('button', {
      className: 'botao botao-contorno botao-compacto',
      attrs: { type: 'button', 'data-acao': 'diminuir-texto', 'aria-label': 'Diminuir o texto' },
      text: 'A−',
      on: { click: () => mudarEscala(-1) },
    }),
    rotuloEscala,
    el('button', {
      className: 'botao botao-contorno botao-compacto',
      attrs: { type: 'button', 'data-acao': 'aumentar-texto', 'aria-label': 'Aumentar o texto' },
      text: 'A+',
      on: { click: () => mudarEscala(1) },
    }),
    el('button', {
      className: 'botao botao-contorno botao-compacto',
      attrs: { type: 'button', 'data-acao': 'sair-pulpito', title: 'Sair do Modo Púlpito' },
      on: {
        click: () => {
          if (document.fullscreenElement) {
            try { document.exitFullscreen?.(); } catch {}
          }
          ctx.navegar?.('biblioteca');
        },
      },
    }, [icone('fechar', 13), el('span', { text: ' Sair' })]),
  ]);

  const cabecalhoPulpito = el('div', { className: 'pulpito-cabecalho' }, [
    el('div', { className: 'pulpito-contagem' }, [
      el('span', { className: 'pulpito-etiqueta', text: 'Total do sermão' }),
      el('span', { className: 'pulpito-total', attrs: { id: 'pulpito-total' }, text: textoTotal() }),
    ]),
    el('div', { className: 'pulpito-contagem' }, [
      el('span', { className: 'pulpito-etiqueta', text: 'Passo' }),
      el('span', { className: 'pulpito-posicao', attrs: { id: 'pulpito-posicao' }, text: `${indice + 1} de ${etapas.length}` }),
    ]),
    controlesVista,
  ]);

  const cronometro = el('div', { className: 'pulpito-crono' }, [
    el('span', { className: 'pulpito-crono-valor', attrs: { id: 'pulpito-crono' }, text: formatarTempo(decorrido) }),
    el('span', { className: 'pulpito-crono-plan', attrs: { id: 'pulpito-plano' }, text: `planejado ${formatarTempo((etapas[indice]?.durationMin || 0) * 60)}` }),
  ]);

  const barraProgresso = el('div', { className: 'pulpito-progresso', attrs: { role: 'progressbar', 'aria-label': 'Progresso do bloco' } }, [
    el('div', { className: 'pulpito-progresso-preenchimento', attrs: { id: 'pulpito-progresso' } }),
  ]);

  const miniTempo = el('span', { className: 'pulpito-mini-tempo', attrs: { id: 'pulpito-mini-tempo' }, text: '00:00 / 00:00' });
  const miniPasso = el('span', { className: 'pulpito-mini-passo', attrs: { id: 'pulpito-mini-passo' }, text: `Passo ${indice + 1} de ${etapas.length}` });
  const miniPreenchimento = el('div', { className: 'pulpito-mini-progresso-preenchimento', attrs: { id: 'pulpito-mini-progresso' } });
  const miniBarra = el('div', {
    className: 'pulpito-mini-barra',
    attrs: { id: 'pulpito-mini-barra', 'aria-hidden': 'true' },
  }, [
    el('div', { className: 'pulpito-mini-linha' }, [
      miniTempo,
      el('span', { className: 'pulpito-mini-sep', text: '•' }),
      miniPasso,
    ]),
    el('div', { className: 'pulpito-mini-progresso' }, [miniPreenchimento]),
  ]);

  const tituloPasso = el('h1', { className: 'pulpito-titulo', attrs: { id: 'pulpito-titulo' }, text: etapas[indice]?.title || '' });

  const versiculo = el('blockquote', { className: 'pulpito-versiculo', attrs: { id: 'pulpito-versiculo' } });
  const listaGatilhos = el('ul', { className: 'pulpito-gatilhos', attrs: { id: 'pulpito-gatilhos' } });

  const botaoIlustracao = el('button', {
    className: 'botao botao-contorno botao-largo',
    attrs: { type: 'button', id: 'pulpito-illustracao-botao' },
    on: { click: alternarIlustracao },
  });
  const detalheIlustracao = el('div', { className: 'pulpito-ilustracao', attrs: { id: 'pulpito-ilustracao', hidden: true } });

  const acoes = el('div', { className: 'pulpito-acoes' }, [
    el('button', {
      className: 'botao botao-contorno',
      attrs: { type: 'button', id: 'pulpito-anterior' },
      on: {
        click: () => {
          irPara(indice - 1);
          rolarAoTopo();
        },
      },
    }, [icone('setaEsq', 20), el('span', { text: 'Anterior' })]),
    el('button', {
      className: 'botao botao-ouro',
      attrs: { type: 'button', id: 'pulpito-proximo' },
      on: {
        click: () => {
          irPara(indice + 1);
          rolarAoTopo();
        },
      },
    }, [el('span', { text: 'Próximo Passo' }), icone('setaDir', 20)]),
  ]);

  const painel = el('div', { className: 'pulpito-painel', attrs: { id: 'pulpito-painel' } }, [
    tituloPasso,
    versiculo,
    listaGatilhos,
    botaoIlustracao,
    detalheIlustracao,
    acoes,
  ]);

  /* Segmentado Completa | Palavra Rapida: so aparece quando o sermao traz
     as duas versoes. Alterna os blocos sem perder o total real. */
  let seletorModo = null;
  if (rapida && etapasCompletas.length) {
    const botaoModo = (id, rotulo) => el('button', {
      className: 'pulpito-modo-item' + (id === modo ? ' ativo' : ''),
      attrs: { type: 'button', 'data-modo': id, 'aria-pressed': id === modo ? 'true' : 'false' },
      text: rotulo,
      on: { click: () => { mudarModo(id); } },
    });
    seletorModo = el('div', { className: 'pulpito-modo', attrs: { role: 'group', 'aria-label': 'Versão da pregação' } }, [
      botaoModo('completa', 'Completa'),
      botaoModo('rapida', 'Palavra Rápida · <10 min'),
    ]);
  }

  const ecrã = el('div', { className: 'pulpito-ecra', attrs: { id: 'pulpito-ecra' } }, [
    miniBarra,
    barraAviso,
    cabecalhoPulpito,
    seletorModo,
    cronometro,
    barraProgresso,
    painel,
  ].filter(Boolean));

  conteudo.appendChild(ecrã);

  /* ------------------------------ behavior ------------------------------ */

  /** Calcula a cor de estado do bloco. */
  function corDoEstado(percentagem) {
    if (percentagem > 100) return 'estouro';
    if (percentagem >= 85) return 'atencao';
    return 'normal';
  }

  /** Percentage do bloco já percorrido. */
  function percentagemDoBloco() {
    const planejado = (etapas[indice]?.durationMin || 0) * 60;
    if (!planejado) return 0;
    return (decorrido / planejado) * 100;
  }

  /** Total REAL decorrido do sermão, em segundos (KF-06). */
  function totalDecorrido() {
    return totalReal;
  }

  /** Texto do total: sem tempo planejado nao inventa "00:00". */
  function textoTotal() {
    const decorridoTexto = formatarTempo(totalReal);
    if (!(totalPlanejado > 0)) return decorridoTexto;
    return `${decorridoTexto} / ${formatarTempo(totalPlanejado * 60)}`;
  }

  /** Alterna Completa <-> Palavra Rapida sem perder o total ja pregado. */
  async function mudarModo(novo) {
    if (!rapida || novo === modo) return;
    sincronizarTempo();
    modo = novo;
    etapas = modo === 'rapida' ? rapida.steps : etapasCompletas;
    totalPlanejado = modo === 'rapida'
      ? (Number(rapida.totalDurationMin) || 0)
      : totalCompleto;
    indice = 0;
    decorrido = 0;
    vibracaoAvisada = false;
    if (seletorModo) {
      for (const botao of [...seletorModo.children]) {
        const ativo = botao.getAttribute('data-modo') === modo;
        botao.classList.toggle('ativo', ativo);
        botao.setAttribute('aria-pressed', ativo ? 'true' : 'false');
      }
    }
    desenharPasso();
    desenharCronometro();
    rolarAoTopo();
    await guardarEstado();
  }

  /** Redesenha o passo atual. */
  function desenharPasso() {
    const etapa = etapas[indice] || {};

    tituloPasso.textContent = etapa.title || 'Sem título';

    limpar(versiculo);
    if (etapa.verse?.text) {
      versiculo.appendChild(el('span', { className: 'pulpito-versiculo-ref', text: etapa.verse.ref || '' }));
      versiculo.appendChild(el('span', { className: 'pulpito-versiculo-texto', text: etapa.verse.text }));
    } else {
      versiculo.appendChild(el('span', { className: 'pulpito-versiculo-fraca', text: 'Sem versículo definido neste passo.' }));
    }

    limpar(listaGatilhos);
    for (const gatilho of etapa.bullets || []) {
      const info = interpretarGatilho(gatilho);
      if (info.tipo === 'diretriz') {
        const item = el('li', { className: `pulpito-gatilho pulpito-gatilho-diretriz ${info.classe}` }, [
          el('span', { className: 'pulpito-diretriz-tag', text: info.rotulo }),
          el('span', { className: 'pulpito-diretriz-texto', text: info.corpo }),
        ]);
        if (info.expansao) {
          const detalhe = el('div', { className: 'pulpito-gatilho-expansao', hidden: true }, [
            el('p', { text: info.expansao }),
          ]);
          const btnApoio = el('button', {
            className: 'pulpito-btn-apoio',
            attrs: { type: 'button', 'aria-label': 'Ver apoio' },
            text: '+ Apoio',
            on: {
              click: (e) => {
                e.stopPropagation();
                detalhe.hidden = !detalhe.hidden;
                btnApoio.textContent = detalhe.hidden ? '+ Apoio' : '− Fechar';
              },
            },
          });
          item.appendChild(btnApoio);
          item.appendChild(detalhe);
        }
        listaGatilhos.appendChild(item);
      } else if (info.tipo === 'expansivel') {
        const detalhe = el('div', { className: 'pulpito-gatilho-expansao', hidden: true }, [
          el('p', { text: info.expansao }),
        ]);
        const btnApoio = el('button', {
          className: 'pulpito-btn-apoio',
          attrs: { type: 'button', 'aria-label': 'Ver apoio bíblico e explicação' },
          text: '+ Apoio',
          on: {
            click: (e) => {
              e.stopPropagation();
              detalhe.hidden = !detalhe.hidden;
              btnApoio.textContent = detalhe.hidden ? '+ Apoio' : '− Fechar';
              item.classList.toggle('aberto', !detalhe.hidden);
            },
          },
        });
        const linhaPrincipal = el('div', { className: 'pulpito-gatilho-corpo' }, [
          el('span', { className: 'pulpito-gatilho-texto', text: info.corpo }),
          btnApoio,
        ]);
        const item = el('li', {
          className: 'pulpito-gatilho pulpito-gatilho-expansivel',
          on: {
            click: () => {
              detalhe.hidden = !detalhe.hidden;
              btnApoio.textContent = detalhe.hidden ? '+ Apoio' : '− Fechar';
              item.classList.toggle('aberto', !detalhe.hidden);
            },
          },
        }, [linhaPrincipal, detalhe]);
        listaGatilhos.appendChild(item);
      } else {
        listaGatilhos.appendChild(el('li', { className: 'pulpito-gatilho', text: info.corpo }));
      }
    }
    if (!(etapa.bullets || []).length) {
      listaGatilhos.appendChild(el('li', { className: 'pulpito-gatilho pulpito-gatilho-vazio', text: 'Sem gatilhos neste passo.' }));
    }

    const ilustracao = etapa.illustration || {};
    limpar(botaoIlustracao);
    if (ilustracao.title || ilustracao.tag) {
      botaoIlustracao.appendChild(el('span', { text: `Ilustração: ${ilustracao.tag || ilustracao.title}` }));
      /* Reabilitar: um passo sem ilustração desactiva o botão, e sem isto
         o botão ficava desactivado para sempre ao voltar a um passo com
         ilustração. */
      botaoIlustracao.disabled = false;
    } else {
      botaoIlustracao.appendChild(el('span', { text: 'Ilustração: (sem ilustração neste passo)' }));
      botaoIlustracao.disabled = true;
    }

    limpar(detalheIlustracao);
    detalheIlustracao.hidden = true;
    if (ilustracao.title || ilustracao.body) {
      detalheIlustracao.appendChild(el('h3', { className: 'pulpito-ilustracao-titulo', text: ilustracao.title || '' }));
      if (ilustracao.body) detalheIlustracao.appendChild(el('p', { text: ilustracao.body }));
      if (ilustracao.punchline) {
        detalheIlustracao.appendChild(el('p', { className: 'pulpito-ilustracao-fecho', text: ilustracao.punchline }));
      }
      if (ilustracao.source) {
        detalheIlustracao.appendChild(el('p', { className: 'pulpito-ilustracao-fonte', text: `Fonte: ${ilustracao.source}` }));
      }
    }

    document.getElementById('pulpito-posicao').textContent = `${indice + 1} de ${etapas.length}`;
    const plano = document.getElementById('pulpito-plano');
    const planejadoBloco = (Number(etapa.durationMin) || 0) * 60;
    if (plano) {
      plano.textContent = `planejado ${formatarTempo(planejadoBloco)}`;
      plano.hidden = !(planejadoBloco > 0);
    }
    barraProgresso.hidden = !(planejadoBloco > 0);
    miniPreenchimento.parentElement.hidden = !(planejadoBloco > 0);
    miniPasso.textContent = `Passo ${indice + 1} de ${etapas.length}`;

    const anterior = document.getElementById('pulpito-anterior');
    const proximo = document.getElementById('pulpito-proximo');
    if (anterior) anterior.disabled = indice <= 0;
    if (proximo) proximo.disabled = indice >= etapas.length - 1;
  }

  /** Atualiza cronômetro, barra e cores. */
  function desenharCronometro() {
    const planejado = (etapas[indice]?.durationMin || 0) * 60;
    const percentagem = percentagemDoBloco();
    const estado = corDoEstado(percentagem);

    const noCrono = document.getElementById('pulpito-crono');
    if (noCrono) {
      noCrono.textContent = formatarTempo(decorrido);
      /* Alerta visual: piscar devagar quando o bloco termina ou ultrapassa. */
      const aEstourar = planejado > 0 && decorrido >= planejado;
      noCrono.classList.toggle('piscando', aEstourar);
    }

    const preenchimento = document.getElementById('pulpito-progresso');
    const larguraPct = `${Math.min(100, Math.max(0, percentagem))}%`;
    if (preenchimento) {
      preenchimento.style.width = larguraPct;
      preenchimento.className = `pulpito-progresso-preenchimento estado-${estado}`;
    }

    const aEstourar = planejado > 0 && decorrido >= planejado;
    miniTempo.textContent = planejado > 0
      ? `${formatarTempo(decorrido)} / ${formatarTempo(planejado)}`
      : formatarTempo(decorrido);
    miniTempo.classList.toggle('piscando', aEstourar);
    miniPreenchimento.style.width = larguraPct;
    miniPreenchimento.className = `pulpito-mini-progresso-preenchimento estado-${estado}`;

    const barra = document.getElementById('pulpito-barra');
    if (barra) barra.className = `pulpito-barra estado-${estado}`;

    const ecra = document.getElementById('pulpito-ecra');
    if (ecra) ecra.className = `pulpito-ecra estado-${estado}`;

    const total = document.getElementById('pulpito-total');
    if (total) total.textContent = textoTotal();

    /* Vibração opcional (DESLIGADA por padrão). */
    if (vibracaoAtiva && planejado > 0 && decorrido >= planejado && !vibracaoAvisada) {
      vibracaoAvisada = true;
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        /* vibração não suportada — segue sem aviso */
      }
    }
  }

  /** Alterna o cartão de ilustração. */
  function alternarIlustracao() {
    const visivel = !detalheIlustracao.hidden;
    detalheIlustracao.hidden = visivel;
  }

  /** Garante que a tela sobe para o topo imediatamente a cada avanço ou troca de passo */
  function rolarAoTopo() {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
    if (conteudo) conteudo.scrollTop = 0;
    if (ecrã) ecrã.scrollTop = 0;
    const p = document.getElementById('pulpito-painel');
    if (p) p.scrollTop = 0;
    atualizarMiniBarra();
  }

  /** Exibe a barra compacta fixa no topo quando a barra principal sai da tela. */
  function atualizarMiniBarra() {
    /* B2: passo sem duração esconde a barra principal; sem esta guarda o
       rect (0) fazia a mini barra aparecer no arranque e cobrir o cabeçalho. */
    if (barraProgresso.hidden) {
      miniBarra.classList.remove('visivel');
      miniBarra.setAttribute('aria-hidden', 'true');
      return;
    }
    const rect = barraProgresso.getBoundingClientRect();
    const mostrar = rect.bottom < 8;
    miniBarra.classList.toggle('visivel', mostrar);
    miniBarra.setAttribute('aria-hidden', mostrar ? 'false' : 'true');
  }

  /** Vai para um passo (reinicia o cronômetro no bloco novo e ancora no topo). */
  async function irPara(destino) {
    const novo = Math.min(Math.max(destino, 0), etapas.length - 1);
    if (novo === indice) return;
    indice = novo;
    decorrido = 0;
    vibracaoAvisada = false;
    desenharPasso();
    desenharCronometro();
    rolarAoTopo();
    setTimeout(rolarAoTopo, 15);
    await guardarEstado();
  }

  /** Persiste passo + tempo decorrido (para retomar depois).
      No Modo Visitante NÃO grava nada: o aparelho de quem recebeu a
      pregação fica sem rasto do sermão do proprietário. */
  async function guardarEstado() {
    if (sermaoVisitante) return;
    await guardarEstadoPulpito({
      sermaoId: sermao.id,
      indice,
      decorridoSegundos: decorrido,
      totalSegundos: totalReal, /* KF-06: retomar sem perder o total real. */
      modo,
      atualizadoEm: new Date().toISOString(),
    });
  }

  /* ------------------------------ gestures ------------------------------ */

  let toqueInicioX = null;
  let toqueInicioY = null;
  ecrã.addEventListener('touchstart', (evento) => {
    const toque = evento.touches?.[0];
    if (!toque) return;
    toqueInicioX = toque.clientX;
    toqueInicioY = toque.clientY;
  }, { passive: true });

  ecrã.addEventListener('touchend', (evento) => {
    if (toqueInicioX === null) return;
    const toque = evento.changedTouches?.[0];
    if (!toque) return;
    const deltaX = toque.clientX - toqueInicioX;
    const deltaY = toque.clientY - toqueInicioY;
    toqueInicioX = null;
    toqueInicioY = null;
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY)) return;
    if (deltaX < 0) irPara(indice + 1);
    else irPara(indice - 1);
  }, { passive: true });

  /* ------------------------------ temporizador ------------------------------ */

  /* M1: o tempo e medido pelo relogio, nao por ticks. Com a tela bloqueada
     o browser estrangula o setInterval; ao voltar, o intervalo real e somado. */
  let ultimoTick = Date.now();
  let ultimoSalvo = totalReal;

  function sincronizarTempo() {
    const agora = Date.now();
    const delta = Math.floor((agora - ultimoTick) / 1000);
    if (delta <= 0) return 0;
    ultimoTick += delta * 1000;
    decorrido += delta;
    totalReal += delta;
    return delta;
  }

  function arrancarTemporizador() {
    pararTemporizador();
    ultimoTick = Date.now();
    temporizador = setInterval(() => {
      if (sincronizarTempo() <= 0) return;
      desenharCronometro();
      if (totalReal - ultimoSalvo >= 5) {
        ultimoSalvo = totalReal;
        guardarEstado();
      }
    }, 1000);
  }

  function pararTemporizador() {
    if (temporizador) {
      clearInterval(temporizador);
      temporizador = null;
    }
  }

  /* ------------------------ escala e ecrã inteiro (KF-13) ------------------------ */

  /** Percorre ESCALAS (90 → 100 → 115 → 130) e guarda a preferência. */
  async function mudarEscala(direcao) {
    const posicao = ESCALAS.indexOf(escalaAtual);
    const destino = Math.min(ESCALAS.length - 1, Math.max(0, (posicao < 0 ? 1 : posicao) + direcao));
    if (ESCALAS[destino] === escalaAtual) return;
    escalaAtual = ESCALAS[destino];
    rotuloEscala.textContent = `${escalaAtual}%`;
    ecrã.style.setProperty('--escala-pulpito', String(escalaAtual / 100));
    try { await guardarPreferencia(CHAVE_ESCALA, escalaAtual); } catch { /* preferência não crítica */ }
  }

  /** Ecrã inteiro; em navegadores sem suporte o botão fica simplesmente sem efeito. */
  async function alternarEcraInteiro() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else {
        const alvo = document.documentElement || ecrã;
        await alvo.requestFullscreen?.();
      }
    } catch {
      /* fullscreen recusado ou indisponível — a pregação continua normal */
    }
  }

  /* ------------------------------ wake lock ------------------------------ */

  async function pedirWakeLock() {
    try {
      if (navigator.wakeLock?.request) {
        libertarWakeLock();
        bloqueioWakeLock = await navigator.wakeLock.request('screen');
        bloqueioWakeLock?.addEventListener?.('release', () => { bloqueioWakeLock = null; });
      }
    } catch {
      bloqueioWakeLock = null;
    }
  }

  function libertarWakeLock() {
    try {
      bloqueioWakeLock?.release?.();
    } catch {
      /* já libertado */
    }
    bloqueioWakeLock = null;
  }

  /* ------------------------------ arranque ------------------------------ */

  ecrã.style.setProperty('--escala-pulpito', String(escalaAtual / 100));
  desenharPasso();
  desenharCronometro();
  arrancarTemporizador();
  pedirWakeLock();
  rolarAoTopo();
  window.addEventListener('scroll', atualizarMiniBarra, { passive: true });
  conteudo.addEventListener('scroll', atualizarMiniBarra, { passive: true });

  /* M1: ao voltar do segundo plano, soma o tempo real que passou e renova
     o wake lock (o anterior e libertado pelo sistema quando a tela apaga). */
  const aoVisibilidade = () => {
    const visivel = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    sincronizarTempo();
    desenharCronometro();
    if (visivel) {
      pedirWakeLock();
      guardarEstado();
    } else {
      guardarEstado();
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', aoVisibilidade);

  const aoSair = async () => {
    /* D-07: fecha a contagem com o tempo real e para; fora do Pulpito nao conta. */
    sincronizarTempo();
    desenharCronometro();
    document.body.classList.remove('modo-pulpito-ativo');
    if (document.fullscreenElement) {
      try { document.exitFullscreen?.(); } catch {}
    }
    pararTemporizador();
    libertarWakeLock();
    if (temporizadorAviso) {
      clearTimeout(temporizadorAviso);
      temporizadorAviso = null;
    }
    /* KF-07: os listeners globais saem com a tela — não se acumulam. */
    window.removeEventListener('scroll', atualizarMiniBarra);
    conteudo.removeEventListener('scroll', atualizarMiniBarra);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', aoVisibilidade);
    globalThis.removeEventListener?.('pagehide', aoSair);
    globalThis.removeEventListener?.('beforeunload', aoSair);
    if (pulpitoEmCurso === api) pulpitoEmCurso = null;
    await guardarEstado();
  };
  globalThis.addEventListener?.('pagehide', aoSair);
  globalThis.addEventListener?.('beforeunload', aoSair);

  const api = { aoSair, pararTemporizador, irPara, mudarEscala, alternarEcraInteiro, totalDecorrido };
  pulpitoEmCurso = api;
  return api;
}
