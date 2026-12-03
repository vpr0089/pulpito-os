/**
 * @file src/components/dom.js
 * @brief Ajudantes de DOM mínimos (sem framework, sem dependências).
 *
 * Todas as telas usam só estas funções, o que permite testar o render em Node
 * com um DOM mínimo de teste.
 */

const NS_SVG = 'http://www.w3.org/2000/svg';

/**
 * Cria um elemento HTML.
 * @param {string} tag
 * @param {{className?:string, text?:string, html?:string, id?:string,
 *          attrs?:Record<string,string>, dataset?:Record<string,string>,
 *          on?:Record<string,Function>, [chave:string]:any}} props
 * @param {Array<Node|string>} filhos
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, filhos = []) {
  const no = document.createElement(tag);
  if (props.className) no.className = props.className;
  if (props.id) no.id = props.id;
  if (props.text !== undefined && props.text !== null) no.textContent = String(props.text);
  if (props.attrs) {
    for (const [chave, valor] of Object.entries(props.attrs)) {
      if (valor === false || valor === null || valor === undefined) continue;
      no.setAttribute(chave, valor === true ? '' : String(valor));
    }
  }
  if (props.dataset) {
    for (const [chave, valor] of Object.entries(props.dataset)) {
      if (no.dataset) no.dataset[chave] = String(valor);
    }
  }
  if (props.on) {
    for (const [evento, ouvinte] of Object.entries(props.on)) {
      no.addEventListener(evento, ouvinte);
    }
  }
  for (const [chave, valor] of Object.entries(props)) {
    if (['className', 'text', 'html', 'id', 'attrs', 'dataset', 'on'].includes(chave)) continue;
    if (valor === undefined || valor === null) continue;
    no[chave] = valor;
  }
  for (const filho of [].concat(filhos)) {
    if (filho === null || filho === undefined || filho === false) continue;
    no.appendChild(typeof filho === 'string' ? document.createTextNode(filho) : filho);
  }
  return no;
}

/**
 * Cria um elemento SVG.
 * @param {string} tag
 * @param {Record<string,any>} props Atributos (exceto handlers).
 * @param {Array<Node>} filhos
 */
export function svg(tag, props = {}, filhos = []) {
  const no = document.createElementNS(NS_SVG, tag);
  for (const [chave, valor] of Object.entries(props)) {
    if (valor === undefined || valor === null) continue;
    if (chave === 'on') {
      for (const [evento, ouvinte] of Object.entries(valor)) no.addEventListener(evento, ouvinte);
      continue;
    }
    no.setAttribute(chave, String(valor));
  }
  for (const filho of [].concat(filhos)) {
    if (!filho) continue;
    no.appendChild(filho);
  }
  return no;
}

/** Limpa o conteúdo de um elemento. */
export function limpar(no) {
  if (!no) return no;
  while (no.firstChild) no.removeChild(no.firstChild);
  return no;
}

/** Substitui o conteúdo de um elemento por uma lista de nós. */
export function substituir(no, filhos) {
  if (!no) return no;
  limpar(no);
  for (const filho of [].concat(filhos)) {
    if (!filho) continue;
    no.appendChild(typeof filho === 'string' ? document.createTextNode(filho) : filho);
  }
  return no;
}

/** Ícones SVG usados na navegação (path de 24x24, traço). */
const CAMINHOS = {
  sermao: 'M4 5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5Zm3 4h8M7 13h8M7 16h5',
  estudio: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm10-13 3 3',
  pulpito: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Zm-7 9a7 7 0 0 0 14 0M12 19v2',
  config: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a8 8 0 0 0-2-1.2L15.2 3h-4l-.4 2.7a8 8 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a8 8 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a8 8 0 0 0 2 1.2l.4 2.7h4l.4-2.7a8 8 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.07-.4.1-.8.1-1.2Z',
  seta: 'M9 6l6 6-6 6',
  mais: 'M12 5v14M5 12h14',
  setaEsq: 'M15 6l-6 6 6 6',
  setaDir: 'M9 6l6 6-6 6',
  fechar: 'M6 6l12 12M18 6L6 18',
  atualizar: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
};

/**
 * Cria um ícone SVG.
 * @param {string} nome Chave em CAMINHOS.
 * @param {number} tamanho
 */
export function icone(nome, tamanho = 22) {
  const caminho = CAMINHOS[nome] || CAMINHOS.sermao;
  return svg('svg', {
    class: 'icone',
    viewBox: '0 0 24 24',
    width: tamanho,
    height: tamanho,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.7',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }, [svg('path', { d: caminho })]);
}

/**
 * Formata segundos como MM:SS.
 * @param {number} segundos
 */
export function formatarTempo(segundos) {
  const total = Math.max(0, Math.floor(Number(segundos) || 0));
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  return `${String(minutos).padStart(2, '0')}:${String(resto).padStart(2, '0')}`;
}

/**
 * Formata minutos como "1h 05min" ou "40min".
 * @param {number} minutos
 */
export function formatarDuracao(minutos) {
  const total = Math.max(0, Math.round(Number(minutos) || 0));
  if (total < 60) return `${total}min`;
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  return resto ? `${horas}h ${String(resto).padStart(2, '0')}min` : `${horas}h`;
}

/**
 * Duração planejada para o ecrã. Zero/mineria desconhecida não vira "0min":
 * mostra "duração a definir" (o sermão importado pode não trazer tempos).
 * @param {number} minutos
 */
export function formatarDuracaoPlanejada(minutos) {
  const total = Number(minutos);
  if (!Number.isFinite(total) || total <= 0) return 'duração a definir';
  return formatarDuracao(total);
}

/** Data curta em pt-BR. */
export function formatarData(iso) {
  try {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) return '';
    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

/**
 * Descarrega um ficheiro de texto (exportação .json).
 * @param {string} nomeFicheiro
 * @param {string} conteudo
 */
export function descarregarTexto(nomeFicheiro, conteudo) {
  try {
    const blob = new Blob([conteudo], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = el('a', { href: url, download: nomeFicheiro, className: 'oculto' });
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/** Lê um ficheiro .json escolhido pelo utilizador. */
export function lerFicheiroJson(input) {
  return new Promise((resolve, reject) => {
    const ficheiro = input?.files?.[0];
    if (!ficheiro) {
      reject(new Error('Nenhum ficheiro escolhido.'));
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => {
      try {
        resolve(JSON.parse(String(leitor.result || '')));
      } catch {
        reject(new Error('Ficheiro JSON inválido.'));
      }
    };
    leitor.onerror = () => reject(new Error('Não foi possível ler o ficheiro.'));
    leitor.readAsText(ficheiro);
  });
}
