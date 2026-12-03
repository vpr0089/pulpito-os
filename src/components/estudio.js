/**
 * @file src/components/estudio.js
 * @brief Tela "Estúdio": duas vistas sobre o MESMO JSON do sermão.
 *
 *  - "Mapa Mental": os `steps` desenhados como ramos num SVG.
 *  - "Esboço Linear": os `steps` em editor de blocos.
 *
 * Nenhuma das vistas guarda estado próprio de conteúdo: toda a escrita passa
 * por `steps[]` e é gravada no mesmo objeto.
 */

import { el, svg, limpar, formatarDuracaoPlanejada } from './dom.js';
import { getSermao, putSermao } from '../store/db.js';
import { obterSermaoAtual } from '../store/estado.js';
import { getVerseRange } from '../services/bible.js';
import { createStep, erroDeReferencia } from '../store/schema.js';

const VISTAS = [
  { id: 'mapa', titulo: 'Mapa Mental' },
  { id: 'esboco', titulo: 'Esboço Linear' },
];

/**
 * Desenha a tela do Estúdio.
 * @param {HTMLElement} conteudo
 * @param {{navegar?:(rota:string)=>void}} ctx
 */
export async function renderEstudio(conteudo, ctx = {}) {
  limpar(conteudo);

  const idSermao = await obterSermaoAtual();
  const sermao = idSermao ? await getSermao(idSermao) : null;

  if (!sermao) {
    conteudo.appendChild(el('div', { className: 'estado-vazio' }, [
      el('h1', { text: 'Nada aberto no Estúdio' }),
      el('p', { text: 'Escolha um sermão na biblioteca para começar a preparar.' }),
      el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button' },
        text: 'Ir para Sermões',
        on: { click: () => ctx.navegar?.('biblioteca') },
      }),
    ]));
    return null;
  }

  let vistaAtiva = 'esboco';
  const aviso = el('p', { className: 'aviso', attrs: { hidden: true, role: 'status' } });
  const corpo = el('div', { className: 'estudio-corpo' });

  const abas = el('div', { className: 'segmentado', attrs: { role: 'tablist' } },
    VISTAS.map((vista) => el('button', {
      className: 'segmentado-item',
      attrs: { type: 'button', role: 'tab', 'data-vista': vista.id },
      text: vista.titulo,
      on: {
        click: () => {
          vistaAtiva = vista.id;
          marcarAbas();
          desenharCorpo();
        },
      },
    })));

  const marcarAbas = () => {
    for (const item of abas.children) {
      const ativo = item.getAttribute('data-vista') === vistaAtiva;
      item.classList.toggle('ativo', ativo);
      item.setAttribute('aria-selected', ativo ? 'true' : 'false');
    }
  };

  const cabecalho = el('div', { className: 'tela-cabecalho' }, [
    el('div', {}, [
      el('h1', { className: 'tela-titulo', attrs: { id: 'estudio-titulo' }, text: sermao.title || 'Sem título' }),
      el('p', { className: 'tela-subtitulo', attrs: { id: 'estudio-subtitulo' }, text: `${sermao.targetAudience || 'Sem público'} · ${formatarDuracaoPlanejada(sermao.totalDurationMin)} · base ${sermao.baseReference || '—'}` }),
    ]),
    el('div', { className: 'acoes-cabecalho' }, [
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button' },
        text: 'Abrir no Púlpito',
        on: { click: () => ctx.navegar?.('pulpito') },
      }),
    ]),
  ]);

  conteudo.appendChild(cabecalho);
  /* KF-05: título, referência-base, público e duração editáveis no próprio Estúdio. */
  conteudo.appendChild(desenharCabecalhoSermao(sermao, guardar));
  conteudo.appendChild(abas);
  conteudo.appendChild(aviso);
  conteudo.appendChild(corpo);

  /* FAB dourado: abre o Assistente IA no bloco selecionado (fase IA).
     A chave de IA nunca entra no sermão — só a configuração é lida. */
  const fab = el('button', {
    className: 'fab-ouro',
    attrs: { type: 'button', id: 'estudio-fab-ia', 'aria-label': 'Abrir o Assistente IA' },
    on: { click: () => ctx.navegar?.('assistente') },
  }, [el('span', { className: 'fab-ouro-icone', text: '✦' })]);
  conteudo.appendChild(fab);

  marcarAbas();
  desenharCorpo();

  /** Grava o rascunho. Nunca bloqueia a escrita por campos em falta (KF-05). */
  async function guardar() {
    sermao.updatedAt = new Date().toISOString();
    /* `localDirty` avisa a sincronização do Drive que há edição local:
       a versão do Drive NÃO pode sobrescrever este sermão sem perguntar. */
    sermao.localDirty = true;
    sermao.origem = 'local';
    try {
      /* Rascunho grava SEMPRE. A validação completa (título/referência/público)
         continua a ser exigida ao partilhar — não ao escrever. */
      const gravado = await putSermao(sermao);
      if (!gravado) throw new Error('registo inválido');
      if (gravado.persistencia === 'volatil' || gravado.persistencia === 'degradada') {
        /* KF-14: caiu no fallback — o utilizador tem de saber. */
        aviso.textContent = 'Atenção: o armazenamento principal falhou e o sermão ficou apenas '
          + (gravado.persistencia === 'volatil'
            ? 'em memória (perde-se ao fechar o separador). '
            : 'no armazenamento de recurso. ')
          + 'Exporta o sermão na Biblioteca para garantires uma cópia.';
        aviso.hidden = false;
      } else {
        aviso.hidden = true;
      }
    } catch (erro) {
      /* KF-14: falha de persistência tem de ser visível, nunca silenciosa. */
      aviso.textContent = `Não foi possível guardar neste aparelho (${erro?.message || erro}). `
        + 'O texto continua no ecrã: exporta o sermão na Biblioteca para não o perderes.';
      aviso.hidden = false;
    }
    atualizarCabecalho();
  }

  /* KF-04/KF-05: título, subtítulo e soma dos passos sempre atualizados. */
  function atualizarCabecalho() {
    const titulo = conteudo.querySelector('#estudio-titulo');
    if (titulo) titulo.textContent = sermao.title || 'Sem título';
    const subtitulo = conteudo.querySelector('#estudio-subtitulo');
    if (subtitulo) {
      subtitulo.textContent = `${sermao.targetAudience || 'Sem público'} · ${formatarDuracaoPlanejada(sermao.totalDurationMin)} · base ${sermao.baseReference || '—'}`;
    }
    const soma = conteudo.querySelector('#sermao-soma-passos');
    if (soma) soma.textContent = formatarDuracaoPlanejada(somaDosPassos(sermao));
  }

  function desenharCorpo() {
    limpar(corpo);
    if (vistaAtiva === 'mapa') corpo.appendChild(desenharMapa(sermao));
    else {
      corpo.appendChild(desenharEsboco(sermao, guardar, {
        aoMudarEstrutura: () => {
          desenharCorpo();
          atualizarCabecalho();
        },
      }));
    }
  }

  return { guardar, redesenhar: desenharCorpo };
}

/** Soma das durações dos passos, em minutos (KF-04). */
export function somaDosPassos(sermao) {
  const etapas = Array.isArray(sermao?.steps) ? sermao.steps : [];
  return etapas.reduce((total, passo) => total + (Number(passo.durationMin) || 0), 0);
}

/**
 * Cabeçalho editável do sermão (KF-05): título, referência-base, público
 * e duração planeada. A soma dos passos aparece ao lado, sempre recalculada.
 */
export function desenharCabecalhoSermao(sermao, guardar) {
  const campo = (id, rotulo, valor, aoEscrever, tipo = 'text') => el('label', { className: 'campo-sermao' }, [
    el('span', { className: 'rotulo', text: rotulo }),
    el('input', {
      className: 'campo',
      attrs: { type: tipo, id, value: String(valor ?? ''), ...(tipo === 'number' ? { min: '0', step: '1' } : {}) },
      on: {
        input: (evento) => {
          aoEscrever(evento.target.value);
          guardar();
        },
      },
    }),
  ]);

  const erroRef = el('p', { className: 'aviso aviso-campo', attrs: { id: 'sermao-referencia-erro', hidden: true, role: 'status' } });

  return el('section', { className: 'sermao-cabecalho', attrs: { 'aria-label': 'Dados do sermão' } }, [
    campo('sermao-titulo', 'Título do sermão', sermao.title, (v) => { sermao.title = v; }),
    el('div', { className: 'campo-sermao' }, [
      campo('sermao-referencia', 'Referência-base', sermao.baseReference, (v) => {
        sermao.baseReference = v;
        /* KF-10: explica a referência inválida em vez de a ignorar. */
        const problema = v.trim() ? erroDeReferencia(v) : null;
        erroRef.textContent = problema || '';
        erroRef.hidden = !problema;
      }),
      erroRef,
    ]),
    campo('sermao-publico', 'Público', sermao.targetAudience, (v) => { sermao.targetAudience = v; }),
    campo('sermao-duracao', 'Duração planeada (min)', sermao.totalDurationMin, (v) => {
      const numero = Number.parseInt(v, 10);
      sermao.totalDurationMin = Number.isFinite(numero) && numero >= 0 ? numero : 0;
    }, 'number'),
    el('p', { className: 'nota soma-passos' }, [
      el('span', { text: 'Soma dos passos: ' }),
      el('strong', { attrs: { id: 'sermao-soma-passos' }, text: formatarDuracaoPlanejada(somaDosPassos(sermao)) }),
    ]),
  ]);
}

/* ------------------------------------------------------------------ */
/* Mapa Mental (SVG, sem biblioteca externa)                           */
/* ------------------------------------------------------------------ */

export function desenharMapa(sermao) {
  const etapas = Array.isArray(sermao.steps) ? sermao.steps : [];

  /* Layout adaptativo:
   * - ecra largo (PC/tablet): ramos em roda em torno do centro;
   * - ecra estreito (telemóvel): cadeia vertical, que cabe sem scroll.
   * O SVG e o mesmo nos dois casos — muda so a geometria. */
  const estreito = janelaEstreita();

  const raiz = estreito
    ? desenharMapaVertical(etapas, sermao)
    : desenharMapaCircular(etapas, sermao);

  return el('div', { className: 'mapa-caixa' }, [raiz]);
}

/** Verdadeiro quando o ecrã é estreito (telemóvel em pé). */
function janelaEstreita() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 640;
}

/** Mapa em roda: o centro com os passos à volta. */
function desenharMapaCircular(etapas, sermao) {
  const largura = 900;
  const altura = 520;
  const centroX = largura / 2;
  const centroY = altura / 2;

  const raiz = svg('svg', {
    class: 'mapa-mental',
    viewBox: `0 0 ${largura} ${altura}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': `Mapa mental do sermão ${sermao.title || ''}`,
  });

  const total = etapas.length || 1;
  const raio = Math.min(190, altura / 2 - 60);

  etapas.forEach((etapa, indice) => {
    const angulo = (-Math.PI / 2) + (indice * (2 * Math.PI)) / total;
    const x = centroX + Math.cos(angulo) * raio;
    const y = centroY + Math.sin(angulo) * raio;

    raiz.appendChild(svg('line', {
      x1: centroX, y1: centroY, x2: x, y2: y,
      class: 'mapa-ramo',
    }));

    raiz.appendChild(svg('circle', { cx: x, cy: y, r: 54, class: 'mapa-no' }));
    raiz.appendChild(svg('text', {
      x, y: y - 6, class: 'mapa-no-ordem',
    }, [document.createTextNode(String(indice + 1))]));
    raiz.appendChild(svg('text', {
      x, y: y + 14, class: 'mapa-no-tempo',
    }, [document.createTextNode(`${etapa.durationMin ?? 0} min`)]));

    const rotulo = svg('text', {
      x, y: y + 76, class: 'mapa-rotulo',
    }, [document.createTextNode(recortar(etapa.title || 'Sem título', 26))]);
    raiz.appendChild(rotulo);
  });

  raiz.appendChild(svg('circle', { cx: centroX, cy: centroY, r: 78, class: 'mapa-centro' }));
  raiz.appendChild(svg('text', {
    x: centroX, y: centroY - 4, class: 'mapa-centro-titulo',
  }, [document.createTextNode(recortar(sermao.title || 'Tema do sermão', 22))]));
  raiz.appendChild(svg('text', {
    x: centroX, y: centroY + 22, class: 'mapa-centro-meta',
  }, [document.createTextNode(`${etapas.length} passos · ${sermao.totalDurationMin ?? 0} min`)]));

  return raiz;
}

/**
 * Mapa em cadeia vertical (telemóvel).
 * O centro fica em cima e os passos descem, ligados por uma haste —
 * cabe na largura do ecrã sem scroll horizontal.
 */
function desenharMapaVertical(etapas, sermao) {
  const largura = 360;
  const centroY = 78;
  const passoY = 150;
  const altura = centroY + 120 + Math.max(etapas.length, 1) * passoY;

  const raiz = svg('svg', {
    class: 'mapa-mental mapa-vertical',
    viewBox: `0 0 ${largura} ${altura}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': `Mapa mental do sermão ${sermao.title || ''}`,
  });

  /* Centro, em cima. */
  raiz.appendChild(svg('circle', { cx: largura / 2, cy: centroY, r: 62, class: 'mapa-centro' }));
  raiz.appendChild(svg('text', {
    x: largura / 2, y: centroY - 4, class: 'mapa-centro-titulo',
  }, [document.createTextNode(recortar(sermao.title || 'Tema do sermão', 20))]));
  raiz.appendChild(svg('text', {
    x: largura / 2, y: centroY + 22, class: 'mapa-centro-meta',
  }, [document.createTextNode(`${etapas.length} passos · ${sermao.totalDurationMin ?? 0} min`)]));

  /* Haste central que liga os passos. */
  if (etapas.length) {
    raiz.appendChild(svg('line', {
      x1: largura / 2, y1: centroY + 62, x2: largura / 2, y2: centroY + 150,
      class: 'mapa-ramo',
    }));
  }

  etapas.forEach((etapa, indice) => {
    const y = centroY + 150 + indice * passoY;

    raiz.appendChild(svg('circle', { cx: largura / 2, cy: y, r: 42, class: 'mapa-no' }));
    raiz.appendChild(svg('text', {
      x: largura / 2, y: y - 4, class: 'mapa-no-ordem',
    }, [document.createTextNode(String(indice + 1))]));
    raiz.appendChild(svg('text', {
      x: largura / 2, y: y + 16, class: 'mapa-no-tempo',
    }, [document.createTextNode(`${etapa.durationMin ?? 0} min`)]));

    const rotulo = svg('text', {
      x: largura / 2, y: y + 68, class: 'mapa-rotulo',
    }, [document.createTextNode(recortar(etapa.title || 'Sem título', 30))]);
    raiz.appendChild(rotulo);

    /* Haste para o passo seguinte. */
    if (indice < etapas.length - 1) {
      raiz.appendChild(svg('line', {
        x1: largura / 2, y1: y + 42, x2: largura / 2, y2: y + passoY,
        class: 'mapa-ramo',
      }));
    }
  });

  return raiz;
}

/** Recorta um texto para o SVG. */
function recortar(texto, limite) {
  const limpo = String(texto || '');
  return limpo.length > limite ? `${limpo.slice(0, limite - 1)}…` : limpo;
}

/* ------------------------------------------------------------------ */
/* Esboço Linear (editor de blocos)                                    */
/* ------------------------------------------------------------------ */

export function desenharEsboco(sermao, guardar, acoes = {}) {
  const caixa = el('div', { className: 'esboco' });

  caixa.appendChild(el('div', { className: 'esboco-cabecalho' }, [
    el('h2', { text: 'Esboço Linear' }),
    el('p', { className: 'esboco-dica', text: 'O texto do versículo é livre: pode apagar, reescrever ou colar outra tradução.' }),
  ]));

  const etapas = Array.isArray(sermao.steps) ? sermao.steps : [];

  /* KF-04/KF-13: qualquer mudança de estrutura grava E redesenha já,
     sem obrigar a trocar de aba para ver o passo novo. */
  const renumerar = () => etapas.forEach((passo, i) => { passo.order = i + 1; });
  const mudouEstrutura = async () => {
    renumerar();
    await guardar();
    await acoes.aoMudarEstrutura?.();
  };
  const mover = async (de, para) => {
    if (para < 0 || para >= etapas.length || de === para) return;
    const [passo] = etapas.splice(de, 1);
    etapas.splice(para, 0, passo);
    await mudouEstrutura();
  };

  etapas.forEach((etapa, indice) => {
    const bloco = el('article', { className: 'bloco', attrs: { 'data-ordem': String(indice + 1) } });

    bloco.appendChild(el('div', { className: 'bloco-cabecalho' }, [
      el('span', { className: 'bloco-ordem', text: `Passo ${indice + 1}` }),
      /* KF-13: subir, descer e eliminar o passo, sem sair do esboço. */
      el('div', { className: 'bloco-controles' }, [
        el('button', {
          className: 'botao botao-sutil',
          attrs: { type: 'button', 'data-acao': 'subir', 'aria-label': `Subir o passo ${indice + 1}`, ...(indice === 0 ? { disabled: 'disabled' } : {}) },
          text: '↑',
          on: { click: () => mover(indice, indice - 1) },
        }),
        el('button', {
          className: 'botao botao-sutil',
          attrs: { type: 'button', 'data-acao': 'descer', 'aria-label': `Descer o passo ${indice + 1}`, ...(indice === etapas.length - 1 ? { disabled: 'disabled' } : {}) },
          text: '↓',
          on: { click: () => mover(indice, indice + 1) },
        }),
        el('button', {
          className: 'botao botao-sutil',
          attrs: { type: 'button', 'data-acao': 'eliminar-passo', 'aria-label': `Eliminar o passo ${indice + 1}` },
          text: 'Eliminar',
          on: {
            click: async () => {
              if (typeof globalThis.confirm === 'function') {
                const sim = globalThis.confirm(`Eliminar o passo ${indice + 1} ("${etapa.title || 'Sem título'}")?`);
                if (!sim) return;
              }
              etapas.splice(indice, 1);
              await mudouEstrutura();
            },
          },
        }),
      ]),
      el('input', {
        className: 'campo campo-titulo',
        attrs: { type: 'text', 'aria-label': `Título do passo ${indice + 1}`, value: etapa.title || '' },
        on: {
          input: (evento) => {
            etapa.title = evento.target.value;
            guardar();
          },
        },
      }),
      el('div', { className: 'bloco-duracao' }, [
        el('label', { className: 'rotulo', text: 'min' }),
        el('input', {
          className: 'campo campo-curto',
          attrs: { type: 'number', min: '0', step: '1', 'aria-label': `Duração do passo ${indice + 1}`, value: String(etapa.durationMin ?? 0) },
          on: {
            input: (evento) => {
              const valor = Number.parseInt(evento.target.value, 10);
              etapa.durationMin = Number.isFinite(valor) && valor >= 0 ? valor : 0;
              guardar();
            },
          },
        }),
      ]),
    ]));

    /* Referência + texto do versículo (campo livre). */
    const erroRef = el('p', { className: 'aviso aviso-campo', attrs: { hidden: true, role: 'status' } });
    const versoRef = el('input', {
      className: 'campo',
      attrs: { type: 'text', placeholder: 'Referência (ex.: Marcos 4:38)', 'aria-label': `Referência do versículo do passo ${indice + 1}`, value: etapa.verse?.ref || '' },
      on: {
        change: async (evento) => {
          const referencia = evento.target.value.trim();
          etapa.verse.ref = referencia;
          /* KF-10: referência inválida (ex.: vírgulas) é explicada, não ignorada. */
          const problema = referencia ? erroDeReferencia(referencia) : null;
          erroRef.textContent = problema || '';
          erroRef.hidden = !problema;
          /* Auto-preenche SÓ se o campo de texto estiver vazio e a ref for válida. */
          if (!problema && !etapa.verse.text.trim() && referencia) {
            const versiculo = await getVerseRange(referencia);
            if (versiculo) {
              etapa.verse.text = versiculo.text;
              campoTexto.value = versiculo.text;
              erroRef.textContent = '';
              erroRef.hidden = true;
            } else {
              /* D-06: nunca falhar em silencio. Offline, o livro pode nunca
                 ter sido aberto neste aparelho (o precache so tem o indice). */
              erroRef.textContent = navigator.onLine === false
                ? 'Sem rede: não consegui buscar este versículo. Cole o texto no campo abaixo.'
                : 'Não encontrei este versículo na base local. Cole o texto no campo abaixo.';
              erroRef.hidden = false;
            }
          }
          guardar();
        },
      },
    });

    const campoTexto = el('textarea', {
      className: 'campo campo-texto-versiculo',
      attrs: { rows: '3', placeholder: 'Texto do versículo (livre — pode colar outra tradução)', 'aria-label': `Texto do versículo do passo ${indice + 1}` },
      value: etapa.verse?.text || '',
      on: {
        input: (evento) => {
          etapa.verse.text = evento.target.value;
          guardar();
        },
      },
    });

    bloco.appendChild(el('div', { className: 'bloco-versiculo' }, [versoRef, erroRef, campoTexto]));

    /* Gatilhos. */
    const campoGatilhos = el('textarea', {
      className: 'campo',
      attrs: { rows: '3', placeholder: 'Um gatilho por linha', 'aria-label': `Gatilhos do passo ${indice + 1}` },
      value: (etapa.bullets || []).join('\n'),
      on: {
        input: (evento) => {
          etapa.bullets = evento.target.value
            .split('\n')
            .map((linha) => linha.trim())
            .filter(Boolean);
          guardar();
        },
      },
    });
    bloco.appendChild(el('div', { className: 'bloco-campo' }, [
      el('label', { className: 'rotulo', text: 'Gatilhos' }),
      campoGatilhos,
    ]));

    /* Ilustração. */
    const ilustracao = etapa.illustration || (etapa.illustration = {
      type: '', tag: '', title: '', body: '', punchline: '', source: '',
    });
    bloco.appendChild(el('div', { className: 'bloco-campo' }, [
      el('label', { className: 'rotulo', text: 'Ilustração (título / fecho)' }),
      el('input', {
        className: 'campo',
        attrs: { type: 'text', placeholder: 'Título da ilustração', 'aria-label': `Título da ilustração do passo ${indice + 1}`, value: ilustracao.title || '' },
        on: {
          input: (evento) => {
            ilustracao.title = evento.target.value;
            guardar();
          },
        },
      }),
      el('input', {
        className: 'campo',
        attrs: { type: 'text', placeholder: 'Fecho (punchline)', 'aria-label': `Fecho da ilustração do passo ${indice + 1}`, value: ilustracao.punchline || '' },
        on: {
          input: (evento) => {
            ilustracao.punchline = evento.target.value;
            guardar();
          },
        },
      }),
    ]));

    caixa.appendChild(bloco);
  });

  caixa.appendChild(el('button', {
    className: 'botao botao-contorno botao-largo',
    attrs: { type: 'button' },
    text: '+ Adicionar passo',
    on: {
      click: async () => {
        const novo = createStep({
          order: etapas.length + 1,
          title: 'Novo passo',
          durationMin: 5,
        });
        etapas.push(novo);
        /* KF-04: grava e redesenha imediatamente; a soma é recalculada. */
        await mudouEstrutura();
      },
    },
  }));

  return caixa;
}
