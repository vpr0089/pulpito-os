/**
 * @file src/components/partilhamento.js
 * @brief Tela "Partilhar sermão" — painel que mostra a ligação de acesso
 * assinada, pronta a copiar/enviar.
 *
 * O link abre o app direto no Modo Púlpito com o sermão já escolhido.
 * Só o DONO consegue gerar o link: a assinatura exige a chave privada que
 * vive apenas no aparelho dele.
 */

import { el, icone, limpar } from './dom.js';
import {
  gerarLinkPartilha,
  obterChavePrivada,
  chaveEdoDono,
  assinar,
  serializarSermao,
  CHAVE_PUBLICA_DONO,
} from '../services/partilha.js';
import { gerarHtmlSermao, nomeFicheiroPartilha } from '../services/htmlPartilhado.js';
import { NOME_AUTOR, WHATSAPP_AUTOR } from '../services/autor.js';

/**
 * Gera o HTML partilhado já assinado (se o dono tiver a chave configurada).
 * @param {object} sermao
 * @returns {Promise<{html:string, assinado:boolean, aviso?:string}>}
 */
async function montarHtmlAssinado(sermao) {
  const payload = serializarSermao(sermao);
  let assinatura = '';
  let aviso = '';

  const chave = obterChavePrivada();
  if (!chave) {
    aviso = 'Documento SEM assinatura: configure a chave do proprietário para o selo de confiança.';
  } else if (!chaveEdoDono(chave)) {
    aviso = 'Documento SEM assinatura: a chave guardada não é a do proprietário.';
  } else {
    try {
      const bytes = await assinar(new TextEncoder().encode(payload));
      assinatura = btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (erro) {
      aviso = `Documento SEM assinatura: ${erro.message || 'não foi possível assinar'}.`;
    }
  }

  const html = gerarHtmlSermao(sermao, {
    assinatura,
    chavePublica: assinatura ? CHAVE_PUBLICA_DONO : null,
  });
  return { html, assinado: !!assinatura, aviso };
}

/** Copia texto para a área de transferência (com recurso alternativo). */
async function copiarTexto(texto) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* segue para o método antigo */
  }
  try {
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.setAttribute('readonly', '');
    campo.style.position = 'fixed';
    campo.style.opacity = '0';
    document.body.appendChild(campo);
    campo.select();
    const ok = document.execCommand?.('copy');
    document.body.removeChild(campo);
    return !!ok;
  } catch {
    return false;
  }
}

/**
 * Abre o painel de partilha para um sermão.
 * @param {object} sermao
 * @param {{navegar?:(rota:string)=>void}} ctx
 * @returns {Promise<{fechar:()=>void}>}
 */
export async function abrirPartilhamento(sermao, ctx = {}) {
  const existente = document.getElementById('overlay-partilha');
  if (existente) existente.remove();

  const estado = el('p', { className: 'nota', attrs: { id: 'partilha-estado', role: 'status' } });
  const campoLink = el('input', {
    className: 'campo campo-link',
    attrs: {
      type: 'text',
      id: 'partilha-link',
      readonly: true,
      'aria-label': 'Ligação partilhada',
      value: '',
    },
  });

  const botaoHtml = el('button', {
    className: 'botao botao-ouro',
    attrs: { type: 'button', id: 'partilha-html' },
    text: 'Gerar HTML para WhatsApp',
  });

  const botaoCopiar = el('button', {
    className: 'botao botao-contorno',
    attrs: { type: 'button', id: 'partilha-copiar' },
    text: 'Copiar ligação',
  });

  const botaoAbrir = el('button', {
    className: 'botao botao-contorno',
    attrs: { type: 'button', id: 'partilha-abrir' },
    text: 'Abrir para testar',
  });

  const botaoFechar = el('button', {
    className: 'botao botao-sutil',
    attrs: { type: 'button', id: 'partilha-fechar' },
    text: 'Fechar',
  });

  /* KF-11: o diálogo tem nome acessível, foco inicial, Escape e armadilha de Tab. */
  const cartao = el('div', {
    className: 'cartao cartao-partilha',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'partilha-titulo', tabindex: '-1' },
  }, [
    el('div', { className: 'cartao-titulo-linha' }, [
      el('h2', { className: 'cartao-titulo', attrs: { id: 'partilha-titulo' }, text: 'Partilhar sermão' }),
      icone('sermao', 20),
    ]),
    el('p', { className: 'cartao-meta', text: sermao.title || 'Sem título' }),
    el('p', {
      className: 'nota nota-destaque',
      text: 'Gere o ficheiro HTML e envie-o pelo WhatsApp. Quem abrir vê o sermão igual ao Modo Púlpito — sem instalar nada e sem internet.',
    }),
    el('div', { className: 'acoes-linha' }, [botaoHtml, botaoFechar]),
    estado,
    el('details', { className: 'detalhe-link' }, [
      el('summary', { text: 'Alternativa: ligação para abrir no app' }),
      campoLink,
      el('div', { className: 'acoes-linha' }, [botaoCopiar, botaoAbrir]),
    ]),
    el('p', {
      className: 'nota partilha-rodape',
      text: `${NOME_AUTOR} · WhatsApp ${WHATSAPP_AUTOR}`,
    }),
  ]);

  const overlay = el('div', {
    className: 'overlay-partilha',
    attrs: { id: 'overlay-partilha' },
  }, [cartao]);

  document.body.appendChild(overlay);

  /* KF-11: guardar quem tinha o foco para o devolver ao fechar. */
  const focoAnterior = document.activeElement || null;

  const fechar = () => {
    overlay.removeEventListener('keydown', aoTeclar);
    overlay.remove();
    try { focoAnterior?.focus?.(); } catch { /* o elemento de origem já não existe */ }
  };

  /** Escape fecha; Tab fica preso dentro do diálogo (KF-11). */
  function aoTeclar(evento) {
    if (evento.key === 'Escape') {
      evento.preventDefault?.();
      fechar();
      return;
    }
    if (evento.key !== 'Tab') return;
    const focaveis = [
      ...cartao.querySelectorAll('button'),
      ...cartao.querySelectorAll('input'),
      ...cartao.querySelectorAll('summary'),
    ].filter((n) => !n.disabled && !n.hidden);
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (evento.shiftKey && ativo === primeiro) {
      evento.preventDefault?.();
      ultimo.focus();
    } else if (!evento.shiftKey && ativo === ultimo) {
      evento.preventDefault?.();
      primeiro.focus();
    }
  }
  overlay.addEventListener('keydown', aoTeclar);

  /* O foco ENTRA no diálogo assim que ele abre (antes ficava no fundo). */
  try { botaoHtml.focus(); } catch { /* foco não suportado */ }

  botaoFechar.addEventListener('click', fechar);
  overlay.addEventListener('click', (evento) => {
    if (evento.target === overlay) fechar();
  });

  /* ------------------------- HTML para WhatsApp ------------------------- */

  const nomeFicheiro = nomeFicheiroPartilha(sermao);

  botaoHtml.addEventListener('click', async () => {
    estado.textContent = 'A preparar o HTML…';
    estado.classList.remove('nota-erro');
    botaoHtml.disabled = true;

    let html = '';
    let assinado = false;
    let aviso = '';
    try {
      const montagem = await montarHtmlAssinado(sermao);
      html = montagem.html;
      assinado = montagem.assinado;
      aviso = montagem.aviso;
    } catch (erro) {
      estado.textContent = `Não foi possível preparar o HTML: ${erro.message || erro}`;
      estado.classList.add('nota-erro');
      botaoHtml.disabled = false;
      return;
    }

    /* Guardar o ficheiro (para anexar no WhatsApp). */
    try {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const ligacao = document.createElement('a');
      ligacao.href = url;
      ligacao.download = nomeFicheiro;
      document.body.appendChild(ligacao);
      ligacao.click();
      ligacao.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      /* o botão "ver" abaixo ainda deixa abrir o ficheiro */
    }

    /* Partilha nativa com o ficheiro (WhatsApp, Telegram, e-mail). */
    if (navigator.canShare) {
      try {
        const ficheiro = new File([html], nomeFicheiro, { type: 'text/html' });
        if (navigator.canShare({ files: [ficheiro] })) {
          const botaoEnviarFicheiro = el('button', {
            className: 'botao botao-ouro',
            attrs: { type: 'button', id: 'partilha-enviar-ficheiro' },
            text: 'Enviar ficheiro',
            on: {
              click: async () => {
                try {
                  await navigator.share({
                    files: [ficheiro],
                    title: sermao.title || 'Sermão',
                    text: 'Sermão partilhado — abre igual ao Modo Púlpito.',
                  });
                } catch {
                  /* o utilizador cancelou */
                }
              },
            },
          });
          cartao.querySelector('.acoes-linha')?.appendChild(botaoEnviarFicheiro);
        }
      } catch {
        /* sem partilha de ficheiros neste dispositivo */
      }
    }

    /* Pré-visualização (abre o HTML num separador). */
    const botaoVer = el('button', {
      className: 'botao botao-contorno',
      attrs: { type: 'button', id: 'partilha-ver' },
      text: 'Ver como fica',
      on: {
        click: () => {
          try {
            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            globalThis.open?.(url, '_blank', 'noopener');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
          } catch {
            /* ignora */
          }
        },
      },
    });
    cartao.querySelector('.acoes-linha')?.appendChild(botaoVer);

    estado.textContent = assinado
      ? `HTML pronto (${nomeFicheiro}). O ficheiro foi guardado e está assinado com o selo de confiança.`
      : `HTML pronto (${nomeFicheiro}). ${aviso}`;
    estado.classList.add(assinado ? 'nota-ok' : 'nota-erro');
    botaoHtml.disabled = false;
  });

  /* ------------------------- link alternativo ------------------------- */

  const chave = obterChavePrivada();
  if (!chave || !chaveEdoDono(chave)) {
    botaoCopiar.disabled = true;
    botaoAbrir.disabled = true;
    const notaLink = el('p', {
      className: 'nota',
      text: chave
        ? 'A chave guardada não é a do proprietário: a ligação alternativa fica indisponível.'
        : 'Configure a chave do proprietário nas Configurações para gerar a ligação alternativa.',
    });
    cartao.querySelector('.detalhe-link')?.appendChild(notaLink);
    return { fechar };
  }

  const resultado = await gerarLinkPartilha(sermao);
  if (!resultado.ok) {
    botaoCopiar.disabled = true;
    botaoAbrir.disabled = true;
    cartao.querySelector('.detalhe-link')?.appendChild(el('p', { className: 'nota nota-erro', text: resultado.mensagem }));
    return { fechar };
  }

  campoLink.value = resultado.url;

  botaoCopiar.addEventListener('click', async () => {
    const copiou = await copiarTexto(resultado.url);
    const nota = cartao.querySelector('#nota-link');
    if (nota) {
      nota.textContent = copiou
        ? 'Ligação copiada. Já pode colar onde quiser.'
        : 'Não foi possível copiar. Selecione o texto da caixa e copie à mão.';
      nota.className = copiou ? 'nota nota-ok' : 'nota nota-erro';
    }
  });

  botaoAbrir.addEventListener('click', () => {
    globalThis.open?.(resultado.url, '_blank', 'noopener');
  });

  /* Partilha nativa do telemóvel (Android/Samsung), quando existe. */
  if (navigator.share) {
    const botaoPartilhar = el('button', {
      className: 'botao botao-contorno',
      attrs: { type: 'button', id: 'partilha-enviar' },
      text: 'Enviar',
      on: {
        click: async () => {
          try {
            await navigator.share({
              title: sermao.title || 'Sermão',
              text: 'Sermão partilhado — abre direto no Modo Púlpito.',
              url: resultado.url,
            });
          } catch {
            /* o utilizador cancelou */
          }
        },
      },
    });
    cartao.querySelector('.acoes-linha')?.appendChild(botaoPartilhar);
  }

  return { fechar };
}

/**
 * Desenha a tela (usado quando a rota "#/partilhar" é aberta).
 * @param {HTMLElement} conteudo
 * @param {{navegar?:(rota:string)=>void}} ctx
 */
export async function renderPartilhamento(conteudo, ctx = {}) {
  limpar(conteudo);
  conteudo.appendChild(el('div', { className: 'estado-vazio' }, [
    el('h1', { text: 'Partilhar sermão' }),
    el('p', { text: 'Abra um sermão na biblioteca e toque em "Compartilhar".' }),
    el('button', {
      className: 'botao botao-ouro',
      attrs: { type: 'button' },
      text: 'Ir para Sermões',
      on: { click: () => ctx.navegar?.('biblioteca') },
    }),
  ]));
  return null;
}
