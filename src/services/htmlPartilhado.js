/**
 * @file src/services/htmlPartilhado.js
 * @brief Gera um ficheiro HTML ÚNICO e AUTOCONTIDO que reproduz o
 *        Modo Púlpito do app, limitado ao sermão partilhado, para
 *        enviar pelo WhatsApp e abrir igual ao app.
 *
 * PORQUÊ UM HTML E NÃO SÓ UM LINK:
 *   - O ficheiro viaja no WhatsApp como anexo e abre em qualquer navegador,
 *     mesmo sem o Púlpito OS instalado e sem internet.
 *   - Não precisa de servidor, nem de Apps Script, nem de token do Drive.
 *
 * A MESMA EXPERIÊNCIA (não o mesmo texto):
 *   - O artefacto replica o ecrã do Modo Púlpito: cronómetro a correr, contador
 *     de "Passo N de M", barra de progresso com estados (normal/atenção/estouro),
 *     versículo realçado, gatilhos, cartão de ilustração e botões
 *     Anterior / Próximo Passo.
 *   - O que se limita é o ALCANCE (só aquele sermão, sem biblioteca, sem
 *     configurações, sem Drive, sem rede) — não a INTERACÇÃO.
 *   - O CSS é copiado do `styles.css` do app (mesmas variáveis, mesmas
 *     classes) para o aspecto ser realmente o do Púlpito OS.
 *
 * SEGURANÇA (o que torna isto realmente "só do proprietário"):
 *   - O conteúdo NÃO é texto solto: vai dentro de um PAYLOAD CANÓNICO
 *     assinado (ECDSA) com a chave privada do dono.
 *   - A página é desenhada A PARTIR desse payload, depois de verificar a
 *     assinatura com a chave pública. Quem mexer no texto perde a
 *     assinatura e a página avisa que o documento não é do dono.
 *   - NUNCA leva token do Drive, URL do Apps Script ou chave privada.
 */

import { serializarSermao, bytesParaBase64Url } from './partilha.js';
import { CSS_PARTILHADO } from './cssPartilhado.js';
import { NOME_AUTOR, WHATSAPP_AUTOR, LINK_WHATSAPP_AUTOR } from './autor.js';

/**
 * Versão do formato do HTML partilhado.
 * @type {number}
 */
export const VERSAO_HTML_PARTILHADO = 2;

/**
 * Logótipo da app embutido (data URI) — o artefacto tem de ser
 * autocontido, logo não pode ir buscar o ficheiro.
 * @type {string}
 */
const LOGO_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAwFBMVEX89rTs15Dou1nBtYvYnDy2nGGpmWydiVvJbSSkdTaVeEWSZC6Cc1N4Zkh+XDJpW0OwRhZ9SCNlTzVkQCZVTD5SRDZQPzNQOCpEPjg+OTU/NjE2Njk9My0yMzYvMjgqMTpJKxw2KSIwLi4wIx0qLzYrLDEqJycqHRklLjckLDUkKjMjKTAgKDEiJi0kJCcjHyEjGBQeJi8dIiodHSEYHCIZFxsUFx4RFh0XExURExoOExwNEhoUDg0LDRQLBggBAgjS6cOsAAAJWUlEQVR42l2WC1+6ThPFUQTknstVxOKiUFpCIgQK8v7f1XN20X79n6lM+TDfPXN2dpD7Rnx+fh4Ohw8W7+/vu/c3Fq8bxPb19ZV9ohff39k9h8/P7ynOZ+4BAOHjnaW/7absV5b/QEwMAN7/C/j+5h4CPqfFKYARXhlgvZ0Y/0c4HOiSTAEDADFV8A8wLe+vTXuz/qNih/I+Dh+/+Q8FkDAZ8L7b7f7IX/uBZq799fq3kjfcwGo4PgHUA+YAspkB//LXa9/3ie37QDwJyIcIWsPxSAmf50/usQcP/3d/020nELTAsf8jgjIOzAWW//0XQAXilu1zed3xRM0jOgWs138IBxpHmv/5p4SP3duUv6UJyHcJAIpHiOvi04TYbmkhByrhePimKrhnEwDwXJ+lO44lGERUDEXwHGcirBlgt9vvADhgVSRzv324YwCaT1d3HNcSFEmUBAZwHiLWIOz2+z3Lp3sxAX7zt9tpedd1XN0QFJECRMN0JsQ6CEx/u00mAuuG9yfgsN/vksANgmAduC4K9yRFZACo0FyTUE2OGTjrCbD/2B1oAx+YB0eWv907ghkEju650sxUFAXqBSiQ8FabaSAAEAThBDhSGz8ObxPgeNzvkyRxdSdwHUvnOY5YivoAyLJqadyMN1GXDwIksCJgJKqmgK9HvhOEjhk5IsdxvOsbhqzKCFU2SEDAnEmu59IiA6bhiG58P+6476+vL+QDEAaB63naDLeaOe50nwDPdYJUm81mPKojHqpgErCbb7SEbwawwzAMvNBkK+Wl74qio6psfdXmJScsIxEIgaiCF4QgsCp2x8MDsA2wfuiJWJ4P+8wPTY6zQxShylagczPHD9KezBGC6vmMQJ3cHV4fgCTBRZ3HGmZbhuu1zfN64BBDVVUcSIXnfT+Iy1KjBCN6FgHAG3ee8sPYpulS0Wc4Cz6v9yk9jbIa2Laf95KIAxKmfSgAIbmoF4AjtY/DCxyMQ2aSc6+Tje9vJLENfBupsurYtuOHOW+iQTdxSetYzPWYSfg6AoAKqAB+Np/pfZsl9DDsRb3A/UglhAHWuaRt/Q0aIO1zZbFYKDGVcMLqtIQsif35XCzGGuk2DV63TdPUaWgaXkxbEul1f5vE5T0EgQIyVsL5RAHhfO6MoYiTAie4PzFjMX+EtN0SJR3VhRyHWZYxBftTlsUUYA+mVPlHaS6Jz+B5XkDIz5jru00hBw0AaZwkyMeD5TQBhLl9lfTjZpfw5b2/j3cafV/S6BH3vh1codhszqrxAIQU8M2dij+Aw2bT6dJQSGx1/qFAkmRZ0IpS8KrN5qgwQB6jghNVkJgxADEAN1P62my/WsEZRO5pxHzxCGMw5GH/usnkEIBlHqcAnAEI9fABuKxFf/e6/7GFUuIEk26AphpTLBZWLKTn1+0HUZIzBXgkngBZmtEaADifqi2GWlJrrsZJY1uWeZ6meZ6XfQsAIU2CkZq1pwlgPhScqIsYoABsT5gMx9O5HiROLFycjlAlsRd6XrxYkKHOtmi5TCd/S7gwQBxHwtz58k2Nhn2sKcB2feIohkEwC7PFnDSwzJY0WFoAkMZxlnxNgOzhwZfv6KaJdnutJI7PaDPqeCwQwyXZfE4yQkwFhutmbSzkkhL+lcAAe9+GccnlvD9LIkltR9cVBQMFD6fUEMyMOE4aBlnXxjDGkOOsCEHgKgCSNJ3PqALNTiRJ0jBvTBtjw9RlVbEi3zftLIHXISpKQzqlJUG2CmYCh9eiTFOBd06BjxLwFAuStUR7gLdTxSjplOM4c31KXBJUTShhsOQlMUrm4oXLssrRcM77OgshWocsmMlzPG0lLY7ZjOY5eOufoDZU4pa1d6p6xam6XLjqXOAZpE3Bjm8lihTAfk3p8UbURC1WVNgHYxRMOozLGgIAONWOHudlDQU+ISTJElHDGJ3yJPHxhtc1qciKOpLjMkV/lZEaVZOCqurvba5IYRUG2KnwYlMAzhFSZ5o4E9mbmQmAZ1l1pOYtPLCsvi2egLosU2xjFXqktdRYl3RtxgDiTJMmAD9DT7hpbKltBPGqulxG9YkBLiAUeSosnCqOiLWKO0m3pTk9z6I40+k7kISZbir6JRg8o8OepflKTYuiYgAQijiSF26TxZ7nnU6S6dAZIPCiNDfpgKKf5uhIuTasIa2q22qpYtdY/gOQUsC1K+pbc3UV26bTfzaXtLmpCJrExqHgErmIZKtMqysKaMuKARoKKFCCvHBuoZZdTlfTMGPHsU1NmMuCiYf7XNBM23EjokaRukrVHApe2gIA5FNAEUyAwSHD+dwoOFI4gW4YE2FBjIXixoFlWSvVWK0GLx9XMQWUWL9CfjOVUOay7Nx093q+nBTqBMJ141ohOqnw0LdoRJbcDd0NGArIJwEN19BtqAFwB+Lezo2nllE8DaJ2GOJ0vGMwYTRFiJf0Bw5aFBCTkgn44ZqKAlJZ9obQvJ4bItMZSGfhyljl4xitaLy8qHhZetdLraZMQVxQwM8P99NAQ12osjvWZnK5tG2PXzwG8OPJq9Uy6su+xDOibNu2vlyjVTuoMHFy4B9AXimkG6uqGcbxPoa6O8ZlPOaW1Y5pmd+JkePyvcMCY4H8ZVvVzQSg/y51T/BlRvF/mkuHGIyFPpJoFaX9PUqtyBuWS2tsu66uuposkW+1VR5XyIcCSGhqrKMAoWe35tLUA4wYDFq7Ya3wY3UADHVdN50rI31VjnUTakXzc30Amm4Y7x495WZxvVQTgJ4ZlRq4mgBVfUvRgzhG49h3dZHWDwBDdMN97C1ah4syiGrAKXxHW8L/lxfrhr9rU69o+goO911H6/+5AoC/60To+zRl36riwQJAXsq4/YUBupeXaPBo8asc+1HcOqyK9AlwvXb49NO1LXYrQumqZalklBfIXzDAagAEWpYvUd/n2GAs3rH8XwAto+66th97DwhjZY2EPZSphGU0vExKetYNHb2/u07BANSHn+5UdzVa6F5S31fFmMsAvCyp59GUPvZlFJUolwZLv00AJgLXsFEtvkSNKd087z66UADPW4tuRU6/sfSG0sK+jhVwQ1w59koJuIgy6jjv+/Eeg7CKx7thjXeLNkR0H2mP12la/zxXv12fgD8IagTqgBU4vtbzMCH9PgyQ2KCXHtqvt38KJgAlUBVd3eFL1VhaUUTNAKEc7/3Qtd0jfpenif8D1Ubw2noGNPUAAAAASUVORK5CYII=';

/**
 * Escapa texto para HTML (evita injecção de marcação no documento partilhado).
 * @param {*} valor
 * @returns {string}
 */
function esc(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escapa texto para HTML. */
function escTexto(valor) {
  return esc(valor);
}

/**
 * CSS do artefacto: o mesmo do Modo Púlpito do app (variáveis + classes
 * `pulpito-*`), com os ajustes que o artefacto precisa (sem barra lateral,
 * sem barra inferior, cabeçalho próprio).
 *
 * Mantém-se em SÍNCRONIA com `app/styles.css` — o teste
 * "o HTML partilhado usa o mesmo CSS do Modo Púlpito" verifica.
 * @type {string}
 */
/**
 * CSS PRÓPRIO DO ARTEFACTO (o que o app não tem).
 * O aspecto do Modo Púlpito vem de `cssPartilhado.js`, gerado a partir do
 * `styles.css` do app — assim o artefacto é sempre igual ao app.
 * @type {string}
 */
const CSS_ARTEFATO = `
*{box-sizing:border-box}
html{overflow-x:hidden;margin:0;padding:0}
body{margin:0;padding:0;overflow-x:clip}
body{
  background:var(--bg); color:var(--texto);
  font-family:var(--fonte-ui); font-size:16px; line-height:1.55;
  -webkit-text-size-adjust:100%;
  padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
.papel{max-width:44rem;margin:0 auto;padding:1rem .95rem 3rem}

/* ------------------------- cabecalho partilhado ------------------------- */
.cabecalho-partilha{text-align:center;padding:.6rem 0 1rem;border-bottom:1px solid var(--borda);margin-bottom:1rem}
.marca{display:inline-flex;align-items:center;gap:.45rem;color:var(--gold);font-size:.78rem;letter-spacing:.14em;text-transform:uppercase;font-weight:600}
.marca-logo{width:1.5rem;height:1.5rem;border-radius:.35rem;display:block;flex:none}
.sermao-titulo{font-family:var(--fonte-titulo);font-size:1.9rem;line-height:1.2;margin:.6rem 0 .35rem;color:var(--texto)}
.sermao-meta{color:var(--texto-fraco-2);font-size:.86rem;margin:0;display:flex;flex-wrap:wrap;justify-content:center;gap:.15rem .5rem;align-items:baseline}
.sermao-meta .meta-item{white-space:nowrap}
.sermao-meta > * + *::before{content:'\u00B7';margin-right:.5rem;color:var(--texto-fraco-2)}
.sermao-referencia{color:var(--gold);font-weight:600}
.selo-verificacao{display:inline-block;margin-top:.6rem;font-size:.76rem;font-weight:600;letter-spacing:.03em;padding:.28rem .6rem;border-radius:999px;border:1px solid var(--borda-forte);color:var(--texto-fraco);background:var(--surface-2)}
.selo-verificacao.ok{color:#06210F;background:#34C759;border-color:#34C759}
.selo-verificacao.erro{color:#FCA5A5;background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.5)}
.aviso-verificacao{margin:0 0 1rem;padding:.75rem .9rem;border-radius:var(--raio-pequeno);border:1px solid rgba(239,68,68,.5);background:rgba(239,68,68,.12);color:#FCA5A5;font-size:.9rem}
.pulpito-nota{margin:.9rem 0 0;color:var(--texto-fraco-2);font-size:.78rem;text-align:center}

/* ------------------------------ rodape ---------------------------------- */
.rodape{color:var(--texto-fraco-2);font-size:.76rem;text-align:center;padding:1.2rem 0 .4rem;line-height:1.5}
.rodape strong{color:var(--gold);font-weight:600}
.rodape-autor{font-weight:600}
.rodape-whats{color:var(--gold);text-decoration:none;border-bottom:1px solid var(--gold-dark)}
.rodape-whats:hover{color:var(--gold-light)}

@media (min-width:768px){
  .papel{padding:1.5rem 1.5rem 3rem}
  .sermao-titulo{font-size:2.4rem}
}
@media print{
  body{background:#fff;color:#111}
  .pulpito-acoes{display:none}
  .pulpito-ecra{background:#fff;border-color:#ccc}
  .pulpito-versiculo{background:#faf6ec;color:#111}
  .pulpito-gatilho{background:#f6f6f6;border-color:#ddd;color:#111}
  .cabecalho-partilha{border-color:#ccc}
}
`;

/**
 * Script do artefacto: verifica a assinatura e replica o Modo Púlpito.
 * @type {string}
 */
const SCRIPT_PARTILHADO = `
(function () {
  'use strict';

  /* ------------------------- utilitários ------------------------- */
  function b64urlParaBytes(texto) {
    var normal = String(texto || '').replace(/-/g, '+').replace(/_/g, '/');
    while (normal.length % 4) normal += '=';
    var binario = atob(normal);
    var bytes = new Uint8Array(binario.length);
    for (var i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    return bytes;
  }
  function el(tag, classe, texto) {
    var no = document.createElement(tag);
    if (classe) no.className = classe;
    if (texto !== undefined && texto !== null) no.textContent = String(texto);
    return no;
  }
  function icone(caminho, tamanho) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'icone');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(tamanho));
    svg.setAttribute('height', String(tamanho));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', caminho);
    svg.appendChild(p);
    return svg;
  }
  function formatarTempo(segundos) {
    var total = Math.max(0, Math.floor(Number(segundos) || 0));
    var minutos = Math.floor(total / 60);
    var resto = total % 60;
    return String(minutos).padStart(2, '0') + ':' + String(resto).padStart(2, '0');
  }
  function aviso(texto) {
    var caixa = document.getElementById('aviso-verificacao');
    if (!caixa) return;
    caixa.appendChild(el('p', 'aviso-verificacao', texto));
  }
  function selo(estado, texto) {
    var caixa = document.getElementById('selo-verificacao');
    if (!caixa) return;
    caixa.innerHTML = '';
    caixa.appendChild(el('span', 'selo-verificacao ' + estado, texto));
  }

  /* ------------------------- estado ------------------------- */
  var etapas = [];
  var indice = 0;
  var decorrido = 0;
  var totalMinutos = 0;
  var temporizador = null;
  var aCorrer = false;

  var ecrã, barraAviso, cabecalhoPulpito, cronometro, barraProgresso, painel;
  var tituloPasso, versiculo, listaGatilhos, botaoIlustracao, detalheIlustracao;
  var btnAnterior, btnProximo, noCrono, noPlano, noTotal, noPosicao, preenchimento;

  function corDoEstado(percentagem) {
    if (percentagem > 100) return 'estouro';
    if (percentagem >= 85) return 'atencao';
    return 'normal';
  }
  function percentagemDoBloco() {
    var planejado = (etapas[indice] && etapas[indice].durationMin || 0) * 60;
    if (!planejado) return 0;
    return (decorrido / planejado) * 100;
  }
  function totalDecorrido() {
    var anterior = 0;
    for (var i = 0; i < indice; i += 1) anterior += (etapas[i] && etapas[i].durationMin || 0) * 60;
    return anterior + decorrido;
  }

  /* --------- desenha a ESTRUTURA do Modo Púlpito (igual ao app) --------- */
  function montarEcrã() {
    barraAviso = el('div', 'pulpito-barra');
    barraAviso.id = 'pulpito-barra';

    cabecalhoPulpito = el('div', 'pulpito-cabecalho');
    var contagemTotal = el('div', 'pulpito-contagem');
    contagemTotal.appendChild(el('span', 'pulpito-etiqueta', 'Total do sermão'));
    noTotal = el('span', 'pulpito-total', '00:00 / ' + formatarTempo(totalMinutos * 60));
    noTotal.id = 'pulpito-total';
    contagemTotal.appendChild(noTotal);

    var contagemPasso = el('div', 'pulpito-contagem');
    contagemPasso.appendChild(el('span', 'pulpito-etiqueta', 'Passo'));
    noPosicao = el('span', 'pulpito-posicao', '1 de ' + etapas.length);
    noPosicao.id = 'pulpito-posicao';
    contagemPasso.appendChild(noPosicao);
    cabecalhoPulpito.appendChild(contagemTotal);
    cabecalhoPulpito.appendChild(contagemPasso);

    cronometro = el('div', 'pulpito-crono');
    noCrono = el('span', 'pulpito-crono-valor', formatarTempo(0));
    noCrono.id = 'pulpito-crono';
    noPlano = el('span', 'pulpito-crono-plan', '');
    noPlano.id = 'pulpito-plano';
    cronometro.appendChild(noCrono);
    cronometro.appendChild(noPlano);

    barraProgresso = el('div', 'pulpito-progresso');
    barraProgresso.setAttribute('role', 'progressbar');
    barraProgresso.setAttribute('aria-label', 'Progresso do bloco');
    preenchimento = el('div', 'pulpito-progresso-preenchimento');
    preenchimento.id = 'pulpito-progresso';
    barraProgresso.appendChild(preenchimento);

    tituloPasso = el('h1', 'pulpito-titulo');
    tituloPasso.id = 'pulpito-titulo';
    versiculo = el('blockquote', 'pulpito-versiculo');
    versiculo.id = 'pulpito-versiculo';
    listaGatilhos = el('ul', 'pulpito-gatilhos');
    listaGatilhos.id = 'pulpito-gatilhos';

    botaoIlustracao = el('button', 'botao botao-contorno botao-largo');
    botaoIlustracao.type = 'button';
    botaoIlustracao.id = 'pulpito-illustracao-botao';
    detalheIlustracao = el('div', 'pulpito-ilustracao');
    detalheIlustracao.id = 'pulpito-ilustracao';
    detalheIlustracao.hidden = true;

    var acoes = el('div', 'pulpito-acoes');
    btnAnterior = el('button', 'botao botao-contorno');
    btnAnterior.type = 'button';
    btnAnterior.id = 'pulpito-anterior';
    btnAnterior.appendChild(icone('M15 6l-6 6 6 6', 20));
    btnAnterior.appendChild(el('span', null, 'Anterior'));
    btnProximo = el('button', 'botao botao-ouro');
    btnProximo.type = 'button';
    btnProximo.id = 'pulpito-proximo';
    btnProximo.appendChild(el('span', null, 'Próximo Passo'));
    btnProximo.appendChild(icone('M9 6l6 6-6 6', 20));
    acoes.appendChild(btnAnterior);
    acoes.appendChild(btnProximo);

    painel = el('div', 'pulpito-painel');
    painel.id = 'pulpito-painel';
    painel.appendChild(tituloPasso);
    painel.appendChild(versiculo);
    painel.appendChild(listaGatilhos);
    painel.appendChild(botaoIlustracao);
    painel.appendChild(detalheIlustracao);
    painel.appendChild(acoes);

    ecrã = el('div', 'pulpito-ecra');
    ecrã.id = 'pulpito-ecra';
    ecrã.appendChild(barraAviso);
    ecrã.appendChild(cabecalhoPulpito);
    ecrã.appendChild(cronometro);
    ecrã.appendChild(barraProgresso);
    ecrã.appendChild(painel);

    btnAnterior.addEventListener('click', function () { irPara(indice - 1); });
    btnProximo.addEventListener('click', function () { irPara(indice + 1); });
    botaoIlustracao.addEventListener('click', function () {
      detalheIlustracao.hidden = !detalheIlustracao.hidden;
    });
    window.addEventListener('keydown', function (evento) {
      if (evento.key === 'ArrowRight' || evento.key === 'ArrowDown' || evento.key === 'PageDown') irPara(indice + 1);
      if (evento.key === 'ArrowLeft' || evento.key === 'ArrowUp' || evento.key === 'PageUp') irPara(indice - 1);
    });
  }

  /* ------------------- desenha o PASSO actual ------------------- */
  function desenharPasso() {
    var etapa = etapas[indice] || {};
    tituloPasso.textContent = etapa.title || 'Sem título';

    versiculo.innerHTML = '';
    if (etapa.verse && etapa.verse.text) {
      versiculo.appendChild(el('span', 'pulpito-versiculo-ref', etapa.verse.ref || ''));
      versiculo.appendChild(el('span', 'pulpito-versiculo-texto', etapa.verse.text));
    } else {
      versiculo.appendChild(el('span', 'pulpito-versiculo-fraca', 'Sem versículo definido neste passo.'));
    }

    listaGatilhos.innerHTML = '';
    var bullets = etapa.bullets || [];
    for (var i = 0; i < bullets.length; i += 1) {
      listaGatilhos.appendChild(el('li', 'pulpito-gatilho', bullets[i]));
    }
    if (!bullets.length) {
      listaGatilhos.appendChild(el('li', 'pulpito-gatilho pulpito-gatilho-vazio', 'Sem gatilhos neste passo.'));
    }

    var ilustracao = etapa.illustration || {};
    botaoIlustracao.innerHTML = '';
    if (ilustracao.title || ilustracao.tag) {
      botaoIlustracao.appendChild(el('span', null, 'Ilustração: ' + (ilustracao.tag || ilustracao.title)));
      botaoIlustracao.disabled = false;
    } else {
      botaoIlustracao.appendChild(el('span', null, 'Ilustracao: (sem ilustracao neste passo)'));
      botaoIlustracao.disabled = true;
    }

    detalheIlustracao.innerHTML = '';
    detalheIlustracao.hidden = true;
    if (ilustracao.title || ilustracao.body) {
      if (ilustracao.title) {
        detalheIlustracao.appendChild(el('h3', 'pulpito-ilustracao-titulo', ilustracao.title));
      }
      if (ilustracao.body) {
        detalheIlustracao.appendChild(el('p', null, ilustracao.body));
      }
      if (ilustracao.punchline) {
        detalheIlustracao.appendChild(el('p', 'pulpito-ilustracao-fecho', ilustracao.punchline));
      }
      if (ilustracao.source) {
        detalheIlustracao.appendChild(el('p', 'pulpito-ilustracao-fonte', 'Fonte: ' + ilustracao.source));
      }
    }

    noPosicao.textContent = (indice + 1) + ' de ' + etapas.length;
    noPlano.textContent = 'planejado ' + formatarTempo((etapa.durationMin || 0) * 60);
    btnAnterior.disabled = indice <= 0;
    btnProximo.disabled = indice >= etapas.length - 1;
  }

  /* ------------------ cronómetro, barra e estados ------------------ */
  function desenharCronometro() {
    var planejado = (etapas[indice] && etapas[indice].durationMin || 0) * 60;
    var percentagem = percentagemDoBloco();
    var estado = corDoEstado(percentagem);

    if (noCrono) {
      noCrono.textContent = formatarTempo(decorrido);
      var aEstourar = planejado > 0 && decorrido >= planejado;
      if (aEstourar) noCrono.classList.add('piscando');
      else noCrono.classList.remove('piscando');
    }
    if (preenchimento) {
      preenchimento.style.width = Math.min(100, Math.max(0, percentagem)) + '%';
      preenchimento.className = 'pulpito-progresso-preenchimento estado-' + estado;
    }
    if (barraAviso) barraAviso.className = 'pulpito-barra estado-' + estado;
    if (ecrã) ecrã.className = 'pulpito-ecra estado-' + estado;
    if (noTotal) noTotal.textContent = formatarTempo(totalDecorrido()) + ' / ' + formatarTempo(totalMinutos * 60);
  }

  function correr() {
    if (temporizador) return;
    temporizador = setInterval(function () {
      decorrido += 1;
      desenharCronometro();
    }, 1000);
  }
  function parar() {
    if (!temporizador) return;
    clearInterval(temporizador);
    temporizador = null;
  }
  var bloqueioWakeLock = null;
  function pedirWakeLock() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').then(function (b) {
          bloqueioWakeLock = b;
        }).catch(function () {
          bloqueioWakeLock = null;
        });
      }
    } catch (e) {
      bloqueioWakeLock = null;
    }
  }
  function libertarWakeLock() {
    try {
      if (bloqueioWakeLock) bloqueioWakeLock.release();
    } catch (e) {
      /* ignora */
    }
    bloqueioWakeLock = null;
  }

  function irPara(destino) {
    var novo = Math.min(Math.max(destino, 0), etapas.length - 1);
    if (novo === indice) return;
    indice = novo;
    decorrido = 0;
    desenharPasso();
    desenharCronometro();
    if (aCorrer) correr();
  }

  /* ---------------- verificação da assinatura ---------------- */
  var dados = {};
  try {
    dados = JSON.parse(document.getElementById('dados-verificacao').textContent);
  } catch (e) {
    dados = {};
  }

  function semAssinatura() {
    selo('', 'Documento sem assinatura do proprietário');
    aviso('Este documento não traz a assinatura do proprietário. Abra-o apenas se confiar em quem o enviou.');
  }
  function falhar(mensagem) {
    selo('erro', 'Assinatura inválida');
    aviso(mensagem);
  }

  if (!dados.payload || !dados.assinatura || !dados.chavePublica) {
    semAssinatura();
    return;
  }
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    falhar('Este navegador não permite verificar a assinatura. O conteúdo pode ter sido alterado.');
    return;
  }

  var textoPayload = new TextDecoder().decode(b64urlParaBytes(dados.payload));
  var assinatura = b64urlParaBytes(dados.assinatura);

  globalThis.crypto.subtle.importKey(
    'jwk',
    dados.chavePublica,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  ).then(function (chave) {
    return globalThis.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      chave,
      assinatura,
      new TextEncoder().encode(textoPayload)
    );
  }).then(function (valido) {
    if (!valido) {
      falhar('A assinatura não confere. O conteúdo foi alterado depois de ser assinado pelo proprietário.');
      return;
    }
    var sermao = JSON.parse(textoPayload).s;
    var rapida = sermao.palavraRapida && Array.isArray(sermao.palavraRapida.steps)
      ? sermao.palavraRapida
      : null;
    var usaRapida = !(Array.isArray(sermao.steps) && sermao.steps.length)
      && rapida && rapida.steps.length;
    etapas = usaRapida ? rapida.steps : (sermao.steps || []);
    if (!etapas.length) {
      falhar('O sermão partilhado não tem passos.');
      return;
    }
    totalMinutos = usaRapida
      ? Number(rapida.totalDurationMin) || etapas.reduce(function (soma, e) {
        return soma + (Number(e.durationMin) || 0);
      }, 0)
      : Number(sermao.totalDurationMin) || etapas.reduce(function (soma, e) {
        return soma + (Number(e.durationMin) || 0);
      }, 0);

    var alvo = document.getElementById('pulpito');
    alvo.innerHTML = '';
    montarEcrã();
    alvo.appendChild(ecrã);
    alvo.appendChild(el('p', 'pulpito-nota', 'Pregação partilhada — apenas este sermão, sem instalação e sem internet.'));

    desenharPasso();
    desenharCronometro();
    selo('ok', 'Assinado pelo proprietário');

    /* Arranque: IGUAL ao app — cronómetro e wake lock arrancam sozinhos
       ao abrir o ecrã. A única diferença é não persistir o estado
       (o artefacto não guarda nada). */
    var ecra = document.getElementById('pulpito-ecra');
    ecra.style.setProperty('--escala-pulpito', '1');
    desenharPasso();
    desenharCronometro();
    aCorrer = true;
    correr();
    pedirWakeLock();

    var aoSair = function () {
      parar();
      libertarWakeLock();
    };
    globalThis.addEventListener('pagehide', aoSair);
    globalThis.addEventListener('beforeunload', aoSair);

    /* Gesto de arrastar para trocar de passo — igual ao app. */
    var toqueX = 0;
    var toqueY = 0;
    ecra.addEventListener('touchstart', function (evento) {
      toqueX = evento.changedTouches[0].clientX;
      toqueY = evento.changedTouches[0].clientY;
    }, { passive: true });
    ecra.addEventListener('touchend', function (evento) {
      var deltaX = evento.changedTouches[0].clientX - toqueX;
      var deltaY = evento.changedTouches[0].clientY - toqueY;
      if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY)) return;
      if (deltaX < 0) irPara(indice + 1);
      else irPara(indice - 1);
    }, { passive: true });

    /* Ecrã sempre ligado durante a pregação — igual ao app. */
  }).catch(function () {
    falhar('Não foi possível verificar a assinatura deste documento.');
  });
}());
`;

/**
 * Constrói o documento HTML partilhável de um sermão.
 * @param {object} sermao Sermão canónico.
 * @param {{assinatura?:string, chavePublica?:object, logoDataUri?:string}} [opcoes]
 *        `assinatura` = base64url da assinatura do payload canónico.
 * @returns {string} Documento HTML completo.
 */
export function gerarHtmlSermao(sermao, opcoes = {}) {
  /* B2/1.4.1: um sermão só com Palavra Rápida também é partilhável como ficheiro. */
  const rapida = sermao.palavraRapida && Array.isArray(sermao.palavraRapida.steps)
    ? sermao.palavraRapida
    : null;
  const usaRapida = !(Array.isArray(sermao.steps) && sermao.steps.length)
    && rapida && rapida.steps.length;
  const passos = usaRapida ? rapida.steps : (sermao.steps || []);
  const totalMin = usaRapida
    ? (Number(rapida.totalDurationMin) || passos.reduce((soma, e) => soma + (Number(e.durationMin) || 0), 0))
    : (Number(sermao.totalDurationMin) || passos.reduce((soma, e) => soma + (Number(e.durationMin) || 0), 0));

  /* Payload canónico (é isto que vai assinado). */
  const payload = serializarSermao(sermao);
  const payloadB64 = bytesParaBase64Url(new TextEncoder().encode(payload));
  const assinatura = opcoes.assinatura || '';
  const chavePublica = opcoes.chavePublica || null;

  const dadosVerificacao = JSON.stringify({
    payload: payloadB64,
    assinatura,
    chavePublica: chavePublica
      ? { kty: chavePublica.kty, crv: chavePublica.crv, x: chavePublica.x, y: chavePublica.y }
      : null,
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escTexto(sermao.title || 'Sermão')}</title>
<style>${CSS_PARTILHADO}\n${CSS_ARTEFATO}</style>
</head>
<body>
<main class="papel">
  <header class="cabecalho-partilha">
    <span class="marca"><img class="marca-logo" alt="" src="${opcoes.logoDataUri || LOGO_DATA_URI}"> Púlpito OS · Modo Púlpito</span>
    <h1 class="sermao-titulo" id="sermao-titulo">${escTexto(sermao.title || 'Sermão')}</h1>
    <p class="sermao-meta" id="sermao-meta">
      ${sermao.baseReference ? `<span class="sermao-referencia">${escTexto(sermao.baseReference)}</span>` : ''}
      ${sermao.targetAudience ? `<span class="meta-item">${escTexto(sermao.targetAudience)}</span>` : ''}
      <span class="meta-item">${escTexto(totalMin)} min</span>
      <span class="meta-item">${escTexto(passos.length)} ${passos.length === 1 ? 'passo' : 'passos'}</span>
    </p>
    <div id="selo-verificacao"></div>
  </header>

  <div id="aviso-verificacao"></div>

  <div id="pulpito"></div>

  <footer class="rodape">
    <strong>Púlpito OS</strong> — partilhado pelo proprietário.<br>
    <strong class="rodape-autor">${escTexto(NOME_AUTOR)}</strong> ·
    <a class="rodape-whats" href="${escTexto(LINK_WHATSAPP_AUTOR)}" rel="noopener noreferrer" target="_blank">WhatsApp ${escTexto(WHATSAPP_AUTOR)}</a><br>
    Documento autónomo: abre sem internet e sem instalar nada.
  </footer>
</main>

<script id="dados-verificacao" type="application/json">${dadosVerificacao}</script>
<script>${SCRIPT_PARTILHADO}</script>
</body>
</html>`;
}

/**
 * Nome de ficheiro seguro para o HTML partilhado.
 * @param {object} sermao
 * @returns {string}
 */
export function nomeFicheiroPartilha(sermao) {
  const base = String(sermao?.title || 'sermao')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${base || 'sermao'}.html`;
}
