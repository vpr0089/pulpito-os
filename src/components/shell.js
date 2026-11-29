/**
 * @file src/components/shell.js
 * @brief Monta o "casco" do app: navegação inferior (<768px), barra lateral
 * (>=768px) e a área onde cada tela é desenhada.
 */

import { el, icone, limpar } from './dom.js';

/** Itens de navegação (mesmos nomes em todas as telas). */
export const ITENS_NAV = Object.freeze([
  { id: 'biblioteca', hash: '#/biblioteca', titulo: 'Sermões', icone: 'sermao' },
  { id: 'estudio', hash: '#/estudio', titulo: 'Estúdio', icone: 'estudio' },
  { id: 'pulpito', hash: '#/pulpito', titulo: 'Púlpito', icone: 'pulpito' },
  { id: 'configuracoes', hash: '#/configuracoes', titulo: 'Configurações', icone: 'config' },
]);

/** Nome da app (visível no cabeçalho e no ecrã inicial do telemóvel). */
export const NOME_APP = 'Púlpito OS';

/** Caminho do logótipo da app (emblema hexagonal dourado). */
export const LOGO_SRC = './src/icons/logo-320.png';

/**
 * Monta o shell dentro de um elemento raiz.
 * @param {HTMLElement} raiz Elemento que recebe o shell (o #app do index.html).
 * @param {{onNavegar?:(id:string)=>void, onInstalar?:()=>void, visitante?:boolean}} opcoes
 *        `visitante: true` monta um shell SEM navegação: quem abre uma
 *        pregação partilhada só vê a pregação, nada mais do app.
 * @returns {{conteudo:HTMLElement, marcarAtivo:(id:string)=>void, botaoInstalar:HTMLElement}}
 */
export function montarShell(raiz, opcoes = {}) {
  limpar(raiz);

  /* MODO VISITANTE: sem barra lateral, sem barra inferior, sem instalação.
     A pregação partilhada é o ÚNICO conteúdo visível. */
  if (opcoes.visitante) return montarShellVisitante(raiz, opcoes);

  const botaoInstalar = el('button', {
    className: 'botao botao-ouro botao-instalar',
    attrs: { type: 'button', hidden: true, title: 'Instalar o app no ecrã inicial' },
    text: 'Instalar app',
    on: { click: () => opcoes.onInstalar?.() },
  });

  const marca = el('div', { className: 'marca' }, [
    el('img', {
      className: 'marca-icone',
      attrs: { src: LOGO_SRC, alt: '', width: '28', height: '28' },
    }),
    el('span', { className: 'marca-nome', text: NOME_APP }),
  ]);

  const cabecalho = el('header', { className: 'cabecalho' }, [
    marca,
    el('div', { className: 'cabecalho-acoes' }, [botaoInstalar]),
  ]);

  const linksLaterais = ITENS_NAV.map((item) => el('a', {
    className: 'nav-link',
    attrs: { href: item.hash, 'data-rota': item.id },
  }, [icone(item.icone), el('span', { text: item.titulo })]));

  const barraLateral = el('aside', { className: 'barra-lateral', attrs: { 'aria-label': 'Navegação principal' } }, [
    el('nav', { className: 'nav-lateral' }, linksLaterais),
  ]);

  const conteudo = el('main', { className: 'conteudo', attrs: { id: 'conteudo', role: 'main' } });

  const linksInferiores = ITENS_NAV.map((item) => el('a', {
    className: 'nav-item',
    attrs: { href: item.hash, 'data-rota': item.id },
  }, [icone(item.icone, 24), el('span', { className: 'nav-item-texto', text: item.titulo })]));

  const barraInferior = el('nav', { className: 'barra-inferior', attrs: { 'aria-label': 'Navegação principal' } },
    linksInferiores);

  const estrutura = el('div', { className: 'app-estrutura' }, [barraLateral, conteudo]);
  raiz.appendChild(cabecalho);
  raiz.appendChild(estrutura);
  raiz.appendChild(barraInferior);


  const marcarAtivo = (id) => {
    for (const link of [...linksLaterais, ...linksInferiores]) {
      const ativo = link.getAttribute('data-rota') === id;
      link.classList.toggle('ativo', ativo);
      if (ativo) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  };

  return {
    conteudo,
    marcarAtivo,
    botaoInstalar,
    cabecalho,
    barraInferior,
    barraLateral,
    limpar: () => limpar(raiz),
  };
}

/**
 * Shell do Modo Visitante: SEM navegação, SEM instalação, SEM cabeçalho com
 * menu. Quem abre uma pregação partilhada vê apenas a pregação — não há
 * caminho para a Biblioteca, o Estúdio, o Assistente ou as Configurações.
 * @param {HTMLElement} raiz
 * @param {{onInstalar?:()=>void}} opcoes
 * @returns {{conteudo:HTMLElement, marcarAtivo:(id:string)=>void, botaoInstalar:HTMLElement}}
 */
function montarShellVisitante(raiz, opcoes = {}) {
  const botaoInstalar = el('button', {
    className: 'botao botao-ouro botao-instalar',
    attrs: { type: 'button', hidden: true },
    text: 'Instalar app',
  });

  /* Cabeçalho mínimo: identifica a origem, sem ligações de navegação. */
  const cabecalho = el('header', { className: 'cabecalho cabecalho-visitante' }, [
    el('div', { className: 'marca' }, [
      el('img', {
        className: 'marca-icone',
        attrs: { src: LOGO_SRC, alt: '', width: '28', height: '28' },
      }),
      el('span', { className: 'marca-nome', text: NOME_APP }),
    ]),
    el('span', { className: 'marca-visitante', text: 'Pregação partilhada' }),
  ]);

  const conteudo = el('main', { className: 'conteudo', attrs: { id: 'conteudo', role: 'main' } });

  const estrutura = el('div', { className: 'app-estrutura' }, [conteudo]);
  raiz.appendChild(cabecalho);
  raiz.appendChild(estrutura);

  const marcarAtivo = () => {
    /* Sem navegação, nada a marcar. */
  };

  return {
    conteudo,
    marcarAtivo,
    botaoInstalar,
    cabecalho,
    barraInferior: null,
    barraLateral: null,
    visitante: true,
    limpar: () => limpar(raiz),
  };
}
