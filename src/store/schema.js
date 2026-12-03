/**
 * @file src/store/schema.js
 * @brief CONTRATO ÚNICO DE DADOS do Púlpito OS.
 *
 * Este módulo é a fonte da verdade do formato do sermão. Toda a escrita passa
 * por `steps[]` (etapa). As telas (Biblioteca, Estúdio, Púlpito) são três
 * vistas do MESMO objeto — nunca guardam conteúdo próprio.
 *
 * Contrato do sermão:
 * @typedef {Object} Ilustracao
 * @property {string} type     Tipo (ex.: "analogia", "historia").
 * @property {string} tag      Etiqueta curta para o cartão.
 * @property {string} title    Título do cartão.
 * @property {string} body     Corpo do texto.
 * @property {string} punchline Fecho de uma frase.
 * @property {string} source   Fonte / crédito.
 *
 * @typedef {Object} Versiculo
 * @property {string} ref  Referência bíblica (ex.: "Marcos 4:38").
 * @property {string} text Texto — campo LIVRE (padrão vem da base bíblica
 *                           local; o pregador pode apagar, reescrever ou colar
 *                           outra tradução).
 *
 * @typedef {Object} Etapa
 * @property {string} id
 * @property {number} order       Ordem (1..N, consecutiva).
 * @property {string} title
 * @property {number} durationMin  Minutos planejados (>= 0).
 * @property {Versiculo} verse
 * @property {string[]} bullets    Gatilhos / marcadores.
 * @property {Ilustracao} illustration
 *
 * @typedef {Object} Sermao
 * @property {string} id
 * @property {number} schemaVersion
 * @property {string} title
 * @property {string} baseReference
 * @property {string} targetAudience
 * @property {number} totalDurationMin
 * @property {string} createdAt  ISO 8601.
 * @property {string} updatedAt  ISO 8601.
 * @property {Etapa[]} steps
 */

/** Versão do formato do sermão (migração no import). */
export const SCHEMA_VERSION = 1;

/** Os 66 livros da Bíblia (nome em pt-BR -> abbrev da base local). */
export const LIVROS = Object.freeze([
  ['Gênesis', 'gn'], ['Êxodo', 'ex'], ['Levítico', 'lv'], ['Números', 'nm'],
  ['Deuteronômio', 'dt'], ['Josué', 'js'], ['Juízes', 'jz'], ['Rute', 'rt'],
  ['1 Samuel', '1sm'], ['2 Samuel', '2sm'], ['1 Reis', '1rs'], ['2 Reis', '2rs'],
  ['1 Crônicas', '1cr'], ['2 Crônicas', '2cr'], ['Esdras', 'esd'], ['Neemias', 'ne'],
  ['Ester', 'est'], ['Jó', 'job'], ['Salmos', 'sl'], ['Provérbios', 'prv'],
  ['Eclesiastes', 'ec'], ['Cântico dos Cânticos', 'cts'], ['Isaías', 'is'],
  ['Jeremias', 'jr'], ['Lamentações', 'lm'], ['Ezequiel', 'ez'], ['Daniel', 'dn'],
  ['Oseias', 'os'], ['Joel', 'jl'], ['Amós', 'am'], ['Obadias', 'ob'],
  ['Jonas', 'jn'], ['Miquéias', 'mi'], ['Naum', 'na'], ['Habacuque', 'hqc'],
  ['Sofonias', 'sf'], ['Ageu', 'ag'], ['Zacarias', 'zc'], ['Malaquias', 'ml'],
  ['Mateus', 'mt'], ['Marcos', 'mc'], ['Lucas', 'lc'], ['João', 'jo'],
  ['Atos', 'at'], ['Romanos', 'rm'], ['1 Coríntios', '1co'], ['2 Coríntios', '2co'],
  ['Gálatas', 'gl'], ['Efésios', 'ef'], ['Filipenses', 'fp'], ['Colossenses', 'cl'],
  ['1 Tessalonicenses', '1ts'], ['2 Tessalonicenses', '2ts'], ['1 Timóteo', '1tm'],
  ['2 Timóteo', '2tm'], ['Tito', 'tt'], ['Filemom', 'fm'], ['Hebreus', 'hb'],
  ['Tiago', 'tg'], ['1 Pedro', '1pe'], ['2 Pedro', '2pe'], ['1 João', '1jo'],
  ['2 João', '2jo'], ['3 João', '3jo'], ['Judas', 'jd'], ['Apocalipse', 'ap'],
]);

/** Mapa nome-do-livro -> abbrev (contrato público). */
export const BOOK_ABBREV = Object.freeze(
  LIVROS.reduce((acc, [nome, abbrev]) => { acc[nome] = abbrev; return acc; }, {})
);

/** Mapa abbrev -> nome-do-livro. */
export const ABBREV_NOME = Object.freeze(
  LIVROS.reduce((acc, [nome, abbrev]) => { acc[abbrev] = nome; return acc; }, {})
);

/** Abreviações usuais aceitas na referência digitada pelo pregador. */
const ALIASES = Object.freeze({
  gn: 'gn', genesis: 'gn', ex: 'ex', exodo: 'ex', lv: 'lv', levitico: 'lv',
  nm: 'nm', numeros: 'nm', dt: 'dt', deuteronomio: 'dt', js: 'js', josue: 'js',
  jz: 'jz', juizes: 'jz', rt: 'rt', rute: 'rt',
  '1sm': '1sm', '1samuel': '1sm', '2sm': '2sm', '2samuel': '2sm',
  '1rs': '1rs', '1reis': '1rs', '2rs': '2rs', '2reis': '2rs',
  '1cr': '1cr', '1cronicas': '1cr', '2cr': '2cr', '2cronicas': '2cr',
  esd: 'esd', esdras: 'esd', ne: 'ne', neemias: 'ne', est: 'est', ester: 'est',
  job: 'job', sl: 'sl', salmos: 'sl', prv: 'prv', proverbios: 'prv',
  ec: 'ec', eclesiastes: 'ec', ct: 'cts', cts: 'cts', cantico: 'cts', canticodoscanticos: 'cts',
  is: 'is', isaias: 'is', jr: 'jr', jeremias: 'jr', lm: 'lm', lamentacoes: 'lm',
  ez: 'ez', ezequiel: 'ez', dn: 'dn', daniel: 'dn', os: 'os', oseias: 'os',
  jl: 'jl', joel: 'jl', am: 'am', amos: 'am', ob: 'ob', obadias: 'ob',
  jn: 'jn', jonas: 'jn', mi: 'mi', miqueias: 'mi', na: 'na', naum: 'na',
  hc: 'hqc', hqc: 'hqc', habacuque: 'hqc', sf: 'sf', sofonias: 'sf', ag: 'ag', ageu: 'ag',
  zc: 'zc', zacarias: 'zc', ml: 'ml', malaquias: 'ml',
  mt: 'mt', mateus: 'mt', mc: 'mc', marcos: 'mc', lc: 'lc', lucas: 'lc',
  jo: 'jo', joao: 'jo', at: 'at', atos: 'at', rm: 'rm', romanos: 'rm',
  '1co': '1co', '1corintios': '1co', '2co': '2co', '2corintios': '2co',
  gl: 'gl', galatas: 'gl', ef: 'ef', efesios: 'ef', fp: 'fp', filipenses: 'fp',
  cl: 'cl', colossenses: 'cl',
  '1ts': '1ts', '1tessalonicenses': '1ts', '2ts': '2ts', '2tessalonicenses': '2ts',
  '1tm': '1tm', '1timoteo': '1tm', '2tm': '2tm', '2timoteo': '2tm',
  tt: 'tt', tito: 'tt', fm: 'fm', filemom: 'fm', hb: 'hb', hebreus: 'hb',
  tg: 'tg', tiago: 'tg', '1pe': '1pe', '1pedro': '1pe', '2pe': '2pe', '2pedro': '2pe',
  '1jo': '1jo', '1joao': '1jo', '2jo': '2jo', '2joao': '2jo', '3jo': '3jo', '3joao': '3jo',
  jd: 'jd', judas: 'jd', ap: 'ap', apocalipse: 'ap',
});

/** Remove acentos e normaliza para comparação. */
function chave(texto) {
  return String(texto)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normaliza para comparação exata, MANTENDO os acentos ("Jó" ≠ "Jo"). */
function exato(texto) {
  return String(texto)
    .toLowerCase()
    .replace(/[.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Índice exato (com acentos): o nome canônico vence qualquer abreviatura. */
const INDICE_EXATO = (() => {
  const mapa = {};
  for (const [nome, abbrev] of LIVROS) mapa[exato(nome)] = abbrev;
  return mapa;
})();

/** Índice interno: nome normalizado -> abbrev. */
const INDICE_NOME = (() => {
  const mapa = {};
  for (const [nome, abbrev] of LIVROS) mapa[chave(nome)] = abbrev;
  for (const alias of Object.keys(ALIASES)) mapa[chave(alias)] = ALIASES[alias];
  return mapa;
})();

/** Identificador único (uuid quando disponível). */
export function novoId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * Normaliza uma referência bíblica digitada livremente.
 * Aceita: "Marcos 4:38", "Mc 4:38", "marcos 4.38", "Marcos 4", "Marcos 4:35-41".
 * @param {string} referencia
 * @returns {{book:string, abbrev:string, chapter:number, verse:number|null,
 *            verseEnd:number|null}|null} null quando a referência não é válida.
 */
export function normalizeReference(referencia) {
  if (typeof referencia !== 'string') return null;
  const bruto = referencia
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/…/g, '-')
    .replace(/\s+/g, ' ');
  if (!bruto) return null;

  const m = bruto.match(/^(.+?)\s+(\d+)(?:\s*[:.]\s*(\d+(?:\s*[-–,]\s*\d+)*))?$/);
  if (!m) return null;

  /* Nome canônico com acentos primeiro: "Jó" é Jó, nunca João (KF-08). */
  const abbrev = INDICE_EXATO[exato(m[1])] ?? INDICE_NOME[chave(m[1])];
  if (!abbrev) return null;

  const chapter = Number.parseInt(m[2], 10);
  if (!Number.isFinite(chapter) || chapter < 1) return null;

  /* Listas com vírgula são rejeitadas, nunca alargadas a intervalo (KF-10). */
  if (m[3] && m[3].includes(',')) return null;

  let verse = null;
  let verseEnd = null;
  if (m[3]) {
    const numeros = m[3]
      .split(/[-–]/)
      .map((n) => Number.parseInt(n.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (numeros.length) {
      verse = numeros[0];
      if (numeros.length > 1) verseEnd = numeros[numeros.length - 1];
    }
  }
  if (verseEnd != null && verse != null && verseEnd < verse) return null;
  if (verseEnd === verse) verseEnd = null;

  return { book: ABBREV_NOME[abbrev], abbrev, chapter, verse, verseEnd };
}

/**
 * Explica em pt-BR por que uma referência foi rejeitada.
 * @param {string} referencia
 * @returns {string|null} null quando a referência é válida.
 */
export function erroDeReferencia(referencia) {
  if (typeof referencia !== 'string' || !referencia.trim()) {
    return 'Escreva uma referência, por exemplo "João 3:16".';
  }
  if (referencia.includes(',')) {
    return 'Listas com vírgula não são suportadas. Use um versículo ("João 3:16") '
      + 'ou um intervalo com hífen ("João 3:16-18").';
  }
  if (normalizeReference(referencia)) return null;
  return 'Referência não reconhecida. Confira o livro e use o formato '
    + '"Livro capítulo:versículo" (ex.: "Jó 1:1").';
}

/** Formata uma referência normalizada para exibição. */
export function formatReference(ref) {
  if (!ref) return '';
  let saida = `${ref.book} ${ref.chapter}`;
  if (ref.verse != null) saida += `:${ref.verse}`;
  if (ref.verseEnd != null) saida += `-${ref.verseEnd}`;
  return saida;
}

/**
 * Cria um sermão novo (sem etapas).
 * @param {{title?:string, baseReference?:string, targetAudience?:string,
 *          totalDurationMin?:number}} dados
 * @returns {Sermao}
 */
export function createSermao(dados = {}) {
  const agora = new Date().toISOString();
  return {
    id: novoId(),
    schemaVersion: SCHEMA_VERSION,
    title: dados.title ?? '',
    baseReference: dados.baseReference ?? '',
    targetAudience: dados.targetAudience ?? '',
    totalDurationMin: dados.totalDurationMin ?? 0,
    createdAt: agora,
    updatedAt: agora,
    steps: [],
    /* Versão curta opcional (<10 min). Fica no MESMO objeto para a
       alternância do Púlpito não perder o texto completo. */
    palavraRapida: null,
  };
}

/**
 * Cria uma etapa (bloco) do esboço.
 * @param {{order?:number, title?:string, durationMin?:number}} dados
 * @returns {Etapa}
 */
export function createStep(dados = {}) {
  return {
    id: novoId(),
    order: dados.order ?? 1,
    title: dados.title ?? '',
    durationMin: dados.durationMin ?? 0,
    verse: { ref: dados.verseRef ?? '', text: dados.verseText ?? '' },
    bullets: Array.isArray(dados.bullets) ? dados.bullets.slice() : [],
    illustration: {
      type: dados.illustration?.type ?? '',
      tag: dados.illustration?.tag ?? '',
      title: dados.illustration?.title ?? '',
      body: dados.illustration?.body ?? '',
      punchline: dados.illustration?.punchline ?? '',
      source: dados.illustration?.source ?? '',
    },
  };
}

/**
 * Valida um sermão inteiro.
 * @param {Sermao} sermao
 * @returns {{ok:boolean, errors:{path:string,msg:string}[]}}
 */
export function validateSermao(sermao) {
  const errors = [];
  const erro = (path, msg) => errors.push({ path, msg });

  if (!sermao || typeof sermao !== 'object' || Array.isArray(sermao)) {
    erro('sermao', 'O sermão precisa ser um objeto.');
    return { ok: false, errors };
  }

  if (typeof sermao.id !== 'string' || !sermao.id.trim()) {
    erro('id', 'O campo "id" é obrigatório.');
  }
  if (typeof sermao.title !== 'string' || !sermao.title.trim()) {
    erro('title', 'O campo "title" é obrigatório.');
  }
  if (typeof sermao.baseReference !== 'string' || !sermao.baseReference.trim()) {
    erro('baseReference', 'O campo "baseReference" é obrigatório.');
  }
  if (typeof sermao.targetAudience !== 'string' || !sermao.targetAudience.trim()) {
    erro('targetAudience', 'O campo "targetAudience" é obrigatório.');
  }
  if (typeof sermao.totalDurationMin !== 'number' || !Number.isFinite(sermao.totalDurationMin)
      || sermao.totalDurationMin < 0) {
    erro('totalDurationMin', 'O campo "totalDurationMin" deve ser um número maior ou igual a 0.');
  }
  if (typeof sermao.updatedAt !== 'string' || !sermao.updatedAt.trim()) {
    erro('updatedAt', 'O campo "updatedAt" é obrigatório.');
  }

  if (!Array.isArray(sermao.steps)) {
    erro('steps', 'O campo "steps" tem de ser uma lista.');
    return { ok: false, errors };
  }

  sermao.steps.forEach((etapa, indice) => {
    const base = `steps[${indice}]`;
    if (!etapa || typeof etapa !== 'object') {
      erro(base, 'Cada etapa precisa ser um objeto.');
      return;
    }
    if (typeof etapa.id !== 'string' || !etapa.id.trim()) {
      erro(`${base}.id`, 'O campo "id" da etapa é obrigatório.');
    }
    if (etapa.order !== indice + 1) {
      erro(`${base}.order`, `A ordem das etapas tem de ser consecutiva (esperado ${indice + 1}, recebido ${etapa.order}).`);
    }
    if (typeof etapa.title !== 'string' || !etapa.title.trim()) {
      erro(`${base}.title`, 'O campo "title" da etapa é obrigatório.');
    }
    if (typeof etapa.durationMin !== 'number' || !Number.isFinite(etapa.durationMin)
        || etapa.durationMin < 0) {
      erro(`${base}.durationMin`, 'O campo "durationMin" da etapa deve ser um número maior ou igual a 0.');
    }
    if (!Array.isArray(etapa.bullets)) {
      erro(`${base}.bullets`, 'O campo "bullets" da etapa tem de ser uma lista.');
    } else {
      etapa.bullets.forEach((item, i) => {
        if (typeof item !== 'string') {
          erro(`${base}.bullets[${i}]`, 'Cada gatilho tem de ser um texto.');
        }
      });
    }
    if (!etapa.verse || typeof etapa.verse !== 'object') {
      erro(`${base}.verse`, 'O campo "verse" da etapa é obrigatório.');
    } else {
      if (typeof etapa.verse.ref !== 'string') {
        erro(`${base}.verse.ref`, 'O campo "verse.ref" tem de ser um texto.');
      }
      if (typeof etapa.verse.text !== 'string') {
        erro(`${base}.verse.text`, 'O campo "verse.text" tem de ser um texto.');
      }
    }
    if (!etapa.illustration || typeof etapa.illustration !== 'object') {
      erro(`${base}.illustration`, 'O campo "illustration" da etapa é obrigatório.');
    } else {
      for (const campo of ['type', 'tag', 'title', 'body', 'punchline', 'source']) {
        if (typeof etapa.illustration[campo] !== 'string') {
          erro(`${base}.illustration.${campo}`, `O campo "${campo}" da ilustração tem de ser um texto.`);
        }
      }
    }
  });

  return { ok: errors.length === 0, errors };
}

/** Garante a forma canônica de um sermão importado (migração + defaults). */
export function migrarSermao(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;
  const sermao = createSermao({
    title: bruto.title,
    baseReference: bruto.baseReference,
    targetAudience: bruto.targetAudience,
    totalDurationMin: bruto.totalDurationMin,
  });
  sermao.id = typeof bruto.id === 'string' && bruto.id.trim() ? bruto.id : sermao.id;
  sermao.schemaVersion = Number.isFinite(bruto.schemaVersion) ? bruto.schemaVersion : SCHEMA_VERSION;
  sermao.createdAt = typeof bruto.createdAt === 'string' ? bruto.createdAt : sermao.createdAt;
  sermao.updatedAt = typeof bruto.updatedAt === 'string' ? bruto.updatedAt : sermao.updatedAt;
  sermao.steps = Array.isArray(bruto.steps)
    ? bruto.steps.map((etapa, indice) => migrarEtapa(etapa, indice))
    : [];

  /* D-08: quando o ficheiro traz totalDurationMin = 0 mas os passos têm
     duração, a soma manda. Quando nada tem duração, fica 0 e a interface
     mostra "duração a definir" em vez de "0min". */
  if (!(sermao.totalDurationMin > 0)) {
    const soma = somaDuracao(sermao.steps);
    if (soma > 0) sermao.totalDurationMin = soma;
  }

  /* D-02: a Palavra Rápida vinha no JSON e era descartada. */
  sermao.palavraRapida = migrarPalavraRapida(bruto.palavraRapida);
  return sermao;
}

/** Soma as durações (min) de uma lista de etapas. */
function somaDuracao(etapas) {
  return (Array.isArray(etapas) ? etapas : [])
    .reduce((total, etapa) => total + (Number(etapa?.durationMin) || 0), 0);
}

/** Normaliza UMA etapa do JSON importado (usada pelo sermão e pela versão curta). */
function migrarEtapa(etapa, indice) {
  const base = createStep({
    order: indice + 1,
    title: etapa?.title ?? '',
    durationMin: etapa?.durationMin ?? 0,
  });
  base.id = typeof etapa?.id === 'string' && etapa.id ? etapa.id : base.id;
  base.verse = {
    ref: typeof etapa?.verse?.ref === 'string' ? etapa.verse.ref : '',
    text: typeof etapa?.verse?.text === 'string' ? etapa.verse.text : '',
  };
  base.bullets = Array.isArray(etapa?.bullets)
    ? etapa.bullets.filter((b) => typeof b === 'string')
    : [];
  base.illustration = {
    type: etapa?.illustration?.type ?? '',
    tag: etapa?.illustration?.tag ?? '',
    title: etapa?.illustration?.title ?? '',
    body: etapa?.illustration?.body ?? '',
    punchline: etapa?.illustration?.punchline ?? '',
    source: etapa?.illustration?.source ?? '',
  };
  return base;
}

/**
 * Normaliza a versão curta ("palavraRapida") do JSON:
 * { title, totalDurationMin, steps[] }. Devolve null quando não há passos.
 */
export function migrarPalavraRapida(bruto) {
  if (!bruto || typeof bruto !== 'object' || !Array.isArray(bruto.steps) || !bruto.steps.length) {
    return null;
  }
  const etapas = bruto.steps.map((etapa, indice) => migrarEtapa(etapa, indice));
  let total = Number.isFinite(bruto.totalDurationMin) ? Math.max(0, bruto.totalDurationMin) : 0;
  if (!total) total = somaDuracao(etapas);
  return {
    title: typeof bruto.title === 'string' ? bruto.title : '',
    totalDurationMin: total,
    steps: etapas,
  };
}

/**
 * Um sermão só é importável se tiver conteúdo reconhecível.
 * @param {Sermao|null} sermao
 * @returns {boolean}
 */
function temConteudo(sermao) {
  if (!sermao || typeof sermao !== 'object') return false;
  if (typeof sermao.title === 'string' && sermao.title.trim()) return true;
  if (typeof sermao.baseReference === 'string' && sermao.baseReference.trim()) return true;
  if (typeof sermao.targetAudience === 'string' && sermao.targetAudience.trim()) return true;
  if (Number.isFinite(sermao.totalDurationMin) && sermao.totalDurationMin > 0) return true;
  if (!Array.isArray(sermao.steps)) return false;
  return sermao.steps.some((etapa) => {
    if (!etapa || typeof etapa !== 'object') return false;
    if (typeof etapa.title === 'string' && etapa.title.trim()) return true;
    if (etapa.verse && (String(etapa.verse.ref ?? '').trim() || String(etapa.verse.text ?? '').trim())) return true;
    if (Array.isArray(etapa.bullets) && etapa.bullets.some((b) => String(b ?? '').trim())) return true;
    const ilu = etapa.illustration || {};
    return ['type', 'tag', 'title', 'body', 'punchline', 'source']
      .some((campo) => typeof ilu[campo] === 'string' && ilu[campo].trim());
  });
}

/**
 * Normaliza uma exportação COLETIVA (envelope `{sermoes:[...]}`) OU um sermão
 * único. Os itens sem conteúdo reconhecível são descartados.
 * @param {Object} bruto  Envelope da exportação ou um único sermão.
 * @returns {Sermao[]} os sermões válidos, pela ordem do ficheiro.
 * @throws {Error} quando o ficheiro não tem nenhum sermão válido.
 */
export function migrarSermoes(bruto) {
  const itens = bruto && Array.isArray(bruto.sermoes) ? bruto.sermoes : [bruto];
  const validos = [];
  for (const item of itens) {
    const sermao = migrarSermao(item);
    if (temConteudo(sermao)) validos.push(sermao);
  }
  if (!validos.length) {
    throw new Error('O ficheiro não contém sermões válidos.');
  }
  return validos;
}
