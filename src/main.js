/**
 * @file src/main.js
 * @brief Arranque do Púlpito OS.
 *
 * Regista o service worker, monta o shell, liga o router e trata:
 *  - a instalação da PWA (beforeinstallprompt);
 *  - a atualização do app (updatefound -> aviso "Nova versão disponível").
 *
 * IMPORTANTE: a atualização NUNCA é automática. O utilizador confirma.
 */

import { montarShell } from './components/shell.js';
import { el } from './components/dom.js';
import { iniciarRouter, onRoute, navegar, ativarModoVisitante, emModoVisitante } from './components/router.js';
import { renderBiblioteca } from './components/biblioteca.js';
import { renderEstudio } from './components/estudio.js';
import { renderAssistente } from './components/assistente.js';
import { renderPulpito } from './components/pulpito.js';
import { renderConfiguracoes } from './components/configuracoes.js';
import { definirPulpitoAtivo } from './services/driveSync.js';
import { prepararLinkPartilhado } from './services/partilha.js';
import { semearSeVazio } from './store/seed.js';

/** Elemento raiz do shell. */
const raiz = document.getElementById('app');

/** Banner de "Nova versão disponível". */
const avisoAtualizacao = (() => {
  const caixa = el('div', { className: 'aviso-atualizacao', attrs: { hidden: '' } }, [
    el('span', { className: 'aviso-atualizacao-texto', text: 'Nova versão disponível.' }),
    el('button', {
      className: 'botao botao-ouro botao-pequeno',
      attrs: { type: 'button', 'data-acao': 'atualizar' },
      text: 'Atualizar agora',
    }),
    el('button', {
      className: 'botao botao-sutil botao-pequeno',
      attrs: { type: 'button', 'data-acao': 'depois' },
      text: 'Agora não',
    }),
  ]);
  document.body.appendChild(caixa);
  return caixa;
})();

/** Reference ao service worker em espera (nova versão downloaded). */
let swEmEspera = null;

/**
 * Regista o service worker.
 * @returns {Promise<ServiceWorkerRegistration|null>}
 */
async function registarServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registo = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    registo.addEventListener('updatefound', () => {
      const novo = registo.installing;
      if (!novo) return;
      novo.addEventListener('statechange', () => {
        if (novo.state === 'installed' && navigator.serviceWorker.controller) {
          swEmEspera = novo;
          mostrarAvisoAtualizacao();
        }
      });
    });

    registo.addEventListener('updateavailable', () => {
      swEmEspera = registo.installing;
      mostrarAvisoAtualizacao();
    });

    return registo;
  } catch (erro) {
    console.warn('[kerygma] não foi possível registar o service worker', erro);
    return null;
  }
}

/** Mostra o aviso de nova versão (nunca troca o app sozinho). */
function mostrarAvisoAtualizacao() {
  avisoAtualizacao.removeAttribute('hidden');
}

/** Envia o pedido de "skipWaiting" — só quando o utilizador confirma. */
function confirmarAtualizacao() {
  if (swEmEspera) {
    swEmEspera.postMessage({ type: 'skipWaiting' });
  }
  avisoAtualizacao.setAttribute('hidden', '');
}

/** Esconde o aviso (o utilizador adia a atualização). */
function adiarAtualizacao() {
  avisoAtualizacao.setAttribute('hidden', '');
}

avisoAtualizacao.addEventListener('click', (evento) => {
  const alvo = evento.target;
  if (!alvo || !alvo.getAttribute) return;
  const acao = alvo.getAttribute('data-acao');
  if (acao === 'atualizar') confirmarAtualizacao();
  if (acao === 'depois') adiarAtualizacao();
});

/** Recarrega quando o novo service worker toma o controlo. */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });
}

/* ------------------------------------------------------------------ */
/* Instalação da PWA                                                   */
/* ------------------------------------------------------------------ */

let promptInstalacao = null;
let eventoInstalacaoRecebido = false;

/** O browser já está em modo app? Então não há nada para instalar. */
function jaInstalado() {
  return window.matchMedia?.('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

/**
 * Mostra o botão de instalar.
 * - Com `beforeinstallprompt`: instala em um toque.
 * - Sem esse evento (Samsung Internet antigo, Firefox, iOS): mostra o botão
 *   com as instruções manuais, porque o utilizador precisa de saber o caminho.
 */
function mostrarBotaoInstalar(comPrompt) {
  if (!shell || jaInstalado()) return;
  shell.botaoInstalar.removeAttribute('hidden');
  shell.botaoInstalar.dataset.modo = comPrompt ? 'prompt' : 'manual';
}

window.addEventListener('beforeinstallprompt', (evento) => {
  evento.preventDefault();
  promptInstalacao = evento;
  eventoInstalacaoRecebido = true;
  mostrarBotaoInstalar(true);
});

window.addEventListener('appinstalled', () => {
  promptInstalacao = null;
  if (shell) shell.botaoInstalar.setAttribute('hidden', '');
});

/**
 * Se o browser não disparou `beforeinstallprompt`, mostramos o botão na mesma
 * (com modo manual). Several browsers — Samsung Internet antigo incluído —
 * não implementam o evento, e sem isto o utilizador ficava sem caminho.
 */
function prepararInstalacaoManual() {
  setTimeout(() => {
    if (!eventoInstalacaoRecebido && !jaInstalado()) mostrarBotaoInstalar(false);
  }, 2500);
}

/** Mostra um aviso curto ao utilizador. */
function avisarInstalacao(texto) {
  if (!shell) return;
  let caixa = document.getElementById('aviso-instalacao');
  if (!caixa) {
    caixa = el('div', { className: 'aviso-instalacao', attrs: { id: 'aviso-instalacao' } });
    document.body.appendChild(caixa);
  }
  caixa.textContent = texto;
  caixa.removeAttribute('hidden');
  setTimeout(() => caixa.setAttribute('hidden', ''), 9000);
}

/** Instruções manuais por browser. */
const INSTRUCOES_INSTALACAO = {
  samsung: 'No Samsung Internet: toque no menu (⋮) e escolha "Adicionar à página inicial".',
  generico: 'Abra o menu do browser (⋮) e escolha "Instalar app" ou "Adicionar ao ecrã principal".',
};

function instrucaoInstalacao() {
  const ua = navigator.userAgent || '';
  if (/SamsungBrowser/i.test(ua)) return INSTRUCOES_INSTALACAO.samsung;
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'No Safari: toque no botão Partilhar (⤴) e depois em "Adicionar ao Ecra de Início".';
  }
  return INSTRUCOES_INSTALACAO.generico;
}

/** Trata o clique no botão "Instalar app". */
async function instalarApp() {
  if (jaInstalado()) {
    avisarInstalacao('O app já está instalado. Use o ícone no ecrã inicial.');
    return;
  }

  if (!promptInstalacao) {
    /* Sem evento do browser: instruções manuais. */
    avisarInstalacao(instrucaoInstalacao());
    return;
  }

  try {
    await promptInstalacao.prompt();
    const escolha = await promptInstalacao.userChoice;
    if (escolha?.outcome === 'accepted') {
      promptInstalacao = null;
      if (shell) shell.botaoInstalar.setAttribute('hidden', '');
      avisarInstalacao('App instalado. Fica disponível no ecrã inicial.');
    }
  } catch (erro) {
    console.warn('[kerygma] a instalação automática falhou', erro);
    avisarInstalacao(instrucaoInstalacao());
  }
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

let shell = null;

/**
 * Aviso de link partilhado (mostrado no topo da tela, quando aplicável).
 * @type {string|null}
 */
let avisoLinkPartilhado = null;

/**
 * Sermão partilhado em memória (Modo Visitante).
 * @type {object|null}
 */
let sermaoVisitante = null;

/**
 * Se o endereço tiver um link partilhado, valida a assinatura e devolve o
 * sermão. Tem de acontecer ANTES de montar o shell: quem abre uma pregação
 * partilhada entra em MODO VISITANTE — vê só a pregação, sem acesso à
 * Biblioteca, ao Estúdio, ao Assistente, às Configurações ou ao Drive.
 *
 * O sermão NÃO é importado para a biblioteca do visitante: fica só em
 * memória, para a pregação partilhada não deixar nada no aparelho dele.
 * @returns {Promise<void>}
 */
async function prepararPartilhaAoAbrir() {
  try {
    const preparacao = await prepararLinkPartilhado(globalThis.location?.hash || '');
    if (preparacao.estado === 'erro') {
      avisoLinkPartilhado = preparacao.mensagem;
    } else if (preparacao.estado === 'ok') {
      /* MODO VISITANTE: bloqueia a navegação antes de o shell ser montado. */
      ativarModoVisitante();
      sermaoVisitante = preparacao.sermao || null;
      avisoLinkPartilhado = preparacao.mensagem;
    }
  } catch (erro) {
    console.warn('[kerygma] não foi possível preparar o link partilhado', erro);
  }
}

/* KF-07: sessão do Púlpito em curso, para a fechar ao mudar de tela.
   Sem isto, o cronômetro e os listeners globais ficavam pendurados. */
let pulpitoEmCurso = null;

/** Renderiza a tela de acordo com a rota. */
async function desenharRota(rota) {
  if (!shell) return;
  shell.marcarAtivo(rota);

  /* Alterna modo imersivo (ecrã inteiro sem cabeçalho nem barras) no Modo Púlpito */
  const emPulpito = rota === "pulpito";
  document.body.classList.toggle("modo-pulpito-ativo", emPulpito);
  const ctx = {
    navegar: (destino) => navegar(destino),
    aoMudar: () => desenharRota(rota),
    /* No Modo Visitante, a pregação vem em memória (nada é gravado no
       aparelho de quem recebeu). */
    sermaoVisitante,
  };

  /* Ao sair do Modo Púlpito, liberta o bloqueio de sincronização.
     (O Púlpito liga a flag ao entrar; sem isto, a sync ficaria bloqueada
     para sempre depois da pregação.) */
  if (rota !== 'pulpito') {
    document.body.classList.remove("modo-pulpito-ativo");
    /* KF-07: parar o cronômetro e remover os listeners ao sair do Púlpito. */
    try { await pulpitoEmCurso?.aoSair?.(); } catch { /* a navegação não pode falhar */ }
    pulpitoEmCurso = null;
    try {
      await definirPulpitoAtivo(false);
    } catch {
      /* ignora: a flag é apenas um bloqueio de segurança */
    }
  }

  try {
    if (rota === 'biblioteca') await renderBiblioteca(shell.conteudo, ctx);
    else if (rota === 'estudio') await renderEstudio(shell.conteudo, ctx);
    else if (rota === 'assistente') await renderAssistente(shell.conteudo, ctx);
    else if (rota === 'pulpito') pulpitoEmCurso = await renderPulpito(shell.conteudo, ctx);
    else if (rota === 'configuracoes') await renderConfiguracoes(shell.conteudo, ctx);

    /* Aviso do link partilhado (uma vez, no topo da tela). */
    if (avisoLinkPartilhado) {
      const texto = avisoLinkPartilhado;
      avisoLinkPartilhado = null;
      const caixa = el('p', {
        className: rota === 'pulpito' ? 'aviso aviso-ok' : 'aviso',
        attrs: { role: 'status', id: 'aviso-partilha' },
        text: texto,
      });
      shell.conteudo.insertBefore(caixa, shell.conteudo.firstChild);
    }
  } catch (erro) {
    console.error('[kerygma] erro ao desenhar a tela', rota, erro);
    shell.conteudo.innerHTML = '';
    const caixa = document.createElement('div');
    caixa.className = 'estado-vazio';
    caixa.textContent = 'Não foi possível abrir esta tela. Tente novamente.';
    shell.conteudo.appendChild(caixa);
  }
}

async function arrancar() {
  /* Link partilhado: valida a assinatura ANTES de montar o shell, porque
     um link partilhado tem de abrir em Modo Visitante (só a pregação). */
  await prepararPartilhaAoAbrir();

  const visitante = emModoVisitante();

  shell = montarShell(raiz, {
    onInstalar: () => instalarApp(),
    visitante,
  });

  /* Cria o sermão de exemplo na 1.ª execução (se a base estiver vazia).
     NO MODO VISITANTE não se semeia nada: quem só recebeu uma pregação
     não deve ficar com um sermão de exemplo na biblioteca. */
  if (!visitante) {
    try {
      await semearSeVazio();
    } catch (erro) {
      console.warn('[kerygma] não foi possível criar o sermão de exemplo', erro);
    }
  }

  onRoute((rota) => desenharRota(rota));

  iniciarRouter({ rotaInicial: visitante ? 'pulpito' : undefined });

  /* O Mapa Mental tem dois layouts (roda no PC, cadeia vertical no telemóvel).
     Ao rodar o aparelho ou mudar de janela, redesenha-se a tela para o
     mapa ficar com o layout certo. */
  let larguraAnterior = window.innerWidth;
  let temporizadorRedimension = null;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - larguraAnterior) < 80) return;
    larguraAnterior = window.innerWidth;
    clearTimeout(temporizadorRedimension);
    temporizadorRedimension = setTimeout(() => {
      const rota = location.hash.replace(/^#\/?/, '') || 'biblioteca';
      desenharRota(rota);
    }, 250);
  });

  registarServiceWorker();
  prepararInstalacaoManual();
}

arrancar();
