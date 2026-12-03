/**
 * @file tests/dom-minimo.mjs
 * @brief DOM mínimo (sem dependências) para testar o render em Node.
 *
 * Cobre só o que as telas usam: criar elementos, texto, atributos, classes,
 * eventos, hidden/disabled e o registo de ids para getElementById.
 */

class ClasseLista {
  constructor(dono) { this.dono = dono; }
  add(...nomes) { for (const n of nomes) if (n) this.dono._classes.add(n); }
  remove(...nomes) { for (const n of nomes) this.dono._classes.delete(n); }
  contains(nome) { return this.dono._classes.has(nome); }
  toggle(nome, forcar) {
    const tem = this.dono._classes.has(nome);
    const novo = forcar === undefined ? !tem : !!forcar;
    if (novo) this.dono._classes.add(nome); else this.dono._classes.delete(nome);
    return novo;
  }
  get value() { return [...this.dono._classes].join(' '); }
}

class TextoFalso {
  constructor(texto, doc) {
    this.nodeType = 3;
    this.ownerDocument = doc;
    this._text = String(texto ?? '');
    this.parentNode = null;
  }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v ?? ''); }
}

class ElementoFalso {
  constructor(tag, doc) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = { setProperty() {}, removeProperty() {} };
    this.dataset = {};
    this._classes = new Set();
    this._text = '';
    this.classList = new ClasseLista(this);
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.files = [];
    this.checked = false;
    this.scrollTop = 0;
  }

  get id() { return this.attributes.get('id') || ''; }
  set id(v) {
    const valor = String(v ?? '');
    if (valor) {
      this.attributes.set('id', valor);
      this.ownerDocument._registar(valor, this);
    } else {
      this.attributes.delete('id');
    }
  }

  get className() { return [...this._classes].join(' '); }
  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }

  get children() { return this.childNodes.filter((n) => n instanceof ElementoFalso); }
  get firstChild() { return this.childNodes[0] || null; }
  get parentElement() { return this.parentNode; }

  get textContent() {
    return this._text + this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(v) {
    this._text = String(v ?? '');
    this.childNodes = [];
  }

  get innerHTML() { return this.textContent; }
  set innerHTML(v) { this.textContent = v === '' ? '' : String(v); }

  appendChild(no) {
    if (!no) return no;
    if (no.parentNode) no.parentNode.removeChild(no);
    no.parentNode = this;
    this.childNodes.push(no);
    if (no.id) this.ownerDocument._registar(no.id, no);
    return no;
  }

  insertBefore(no, referencia) {
    if (!no) return no;
    if (!referencia) return this.appendChild(no);
    if (no.parentNode) no.parentNode.removeChild(no);
    no.parentNode = this;
    const i = this.childNodes.indexOf(referencia);
    if (i < 0) this.childNodes.push(no);
    else this.childNodes.splice(i, 0, no);
    if (no.id) this.ownerDocument._registar(no.id, no);
    return no;
  }

  removeChild(no) {
    const i = this.childNodes.indexOf(no);
    if (i >= 0) this.childNodes.splice(i, 1);
    no.parentNode = null;
    return no;
  }

  remove() { this.parentNode?.removeChild(this); }

  setAttribute(nome, valor) {
    const v = valor === undefined ? '' : String(valor);
    this.attributes.set(nome, v);
    if (nome === 'id') this.id = v;
    else if (nome === 'class') this.className = v;
    else if (nome === 'hidden') this.hidden = true;
    else if (nome === 'disabled') this.disabled = true;
    else if (nome === 'value') this.value = v;
  }

  getAttribute(nome) {
    if (nome === 'id') return this.id || null;
    if (nome === 'class') return this.className || null;
    return this.attributes.has(nome) ? this.attributes.get(nome) : null;
  }

  hasAttribute(nome) { return this.getAttribute(nome) !== null; }

  removeAttribute(nome) {
    this.attributes.delete(nome);
    if (nome === 'hidden') this.hidden = false;
    if (nome === 'disabled') this.disabled = false;
  }

  addEventListener(tipo, ouvinte) {
    if (!this.listeners.has(tipo)) this.listeners.set(tipo, []);
    this.listeners.get(tipo).push(ouvinte);
  }

  removeEventListener(tipo, ouvinte) {
    const lista = this.listeners.get(tipo) || [];
    this.listeners.set(tipo, lista.filter((f) => f !== ouvinte));
  }

  dispatchEvent(evento) {
    const ev = evento || {};
    ev.target = ev.target || this;
    ev.preventDefault = ev.preventDefault || (() => {});
    ev.stopPropagation = ev.stopPropagation || (() => {});
    for (const ouvinte of [...(this.listeners.get(ev.type) || [])]) ouvinte(ev);
    return true;
  }

  click() { return this.dispatchEvent({ type: 'click' }); }

  getBoundingClientRect() {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 };
  }

  querySelectorAll(seletor) {
    const alvo = String(seletor || '').trim();
    const filtra = (no) => {
      if (alvo.startsWith('#')) return no.id === alvo.slice(1);
      if (alvo.startsWith('.')) return no.classList.contains(alvo.slice(1));
      if (alvo.startsWith('[')) {
        const m = alvo.match(/^\[([^=\]]+)(?:="?([^"\]]*)"?)?\]$/);
        if (!m) return false;
        return m[2] === undefined ? no.hasAttribute(m[1]) : no.getAttribute(m[1]) === m[2];
      }
      return no.tagName === alvo.toUpperCase();
    };
    const achados = [];
    const anda = (no) => {
      for (const filho of no.children) {
        if (filtra(filho)) achados.push(filho);
        anda(filho);
      }
    };
    anda(this);
    return achados;
  }

  querySelector(seletor) { return this.querySelectorAll(seletor)[0] || null; }

  closest(seletor) {
    let no = this;
    while (no) {
      if (no.matches?.(seletor)) return no;
      no = no.parentNode;
    }
    return null;
  }

  matches(seletor) {
    const alvo = String(seletor || '').trim();
    if (alvo.startsWith('#')) return this.id === alvo.slice(1);
    if (alvo.startsWith('.')) return this.classList.contains(alvo.slice(1));
    return this.tagName === alvo.toUpperCase();
  }

  focus() {}
  blur() {}
}

class DocumentoFalso {
  constructor() {
    this._ids = new Map();
    this.listeners = new Map();
    this.visibilityState = 'visible';
    this.fullscreenElement = null;
    this.documentElement = new ElementoFalso('html', this);
    this.body = new ElementoFalso('body', this);
    this.documentElement.appendChild(this.body);
  }

  _registar(id, no) { this._ids.set(String(id), no); }

  createElement(tag) { return new ElementoFalso(tag, this); }
  createElementNS(_ns, tag) { return new ElementoFalso(tag, this); }
  createTextNode(texto) { return new TextoFalso(texto, this); }
  getElementById(id) { return this._ids.get(String(id)) || null; }
  querySelector(sel) { return this.body.querySelector(sel); }
  querySelectorAll(sel) { return this.body.querySelectorAll(sel); }

  addEventListener(tipo, ouvinte) {
    if (!this.listeners.has(tipo)) this.listeners.set(tipo, []);
    this.listeners.get(tipo).push(ouvinte);
  }
  removeEventListener(tipo, ouvinte) {
    this.listeners.set(tipo, (this.listeners.get(tipo) || []).filter((f) => f !== ouvinte));
  }
  dispatchEvent(evento) {
    for (const ouvinte of [...(this.listeners.get(evento.type) || [])]) ouvinte(evento);
  }
}

/** Instala os globais mínimos e devolve o documento falso. */
export function instalarDom() {
  const doc = new DocumentoFalso();
  const armazenamento = new Map();
  const localStorageFalso = {
    getItem: (k) => (armazenamento.has(k) ? armazenamento.get(k) : null),
    setItem: (k, v) => {
      if (localStorageFalso.__cheio) throw new Error('QuotaExceededError');
      armazenamento.set(k, String(v));
    },
    removeItem: (k) => armazenamento.delete(k),
    clear: () => armazenamento.clear(),
    __cheio: false,
  };

  const definir = (nome, valor) => {
    Object.defineProperty(globalThis, nome, { value: valor, configurable: true, writable: true });
  };

  definir('document', doc);
  definir('localStorage', localStorageFalso);
  definir('navigator', { onLine: true, wakeLock: null, userAgent: 'node-test' });
  definir('location', { hash: '#/pulpito' });
  definir('history', { back() {} });
  definir('window', globalThis);
  definir('scrollTo', () => {});
  definir('innerWidth', 1280);
  if (typeof globalThis.addEventListener !== 'function') {
    const ouvintes = new Map();
    definir('addEventListener', (tipo, fn) => {
      if (!ouvintes.has(tipo)) ouvintes.set(tipo, []);
      ouvintes.get(tipo).push(fn);
    });
    definir('removeEventListener', (tipo, fn) => {
      ouvintes.set(tipo, (ouvintes.get(tipo) || []).filter((f) => f !== fn));
    });
  }

  return { doc, localStorageFalso };
}
