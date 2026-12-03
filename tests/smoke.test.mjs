/**
 * @file tests/smoke.test.mjs
 * @brief Teste de fumaça do Púlpito OS (sem dependências).
 *
 * Importa um sermão de exemplo, guarda-o e ABRE O PÚLPITO num DOM mínimo.
 * Corre com: `node --test tests/`
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { instalarDom } from './dom-minimo.mjs';

const { localStorageFalso } = instalarDom();

const { migrarSermoes, migrarSermao } = await import('../src/store/schema.js');
const { putSermao, getSermao, listSermoes } = await import('../src/store/db.js');
const { serializarSermao } = await import('../src/services/partilha.js');
const { gerarHtmlSermao } = await import('../src/services/htmlPartilhado.js');
const { definirSermaoAtual } = await import('../src/store/estado.js');
const { renderPulpito } = await import('../src/components/pulpito.js');

const bruto = JSON.parse(fs.readFileSync(new URL('./fixtures/equilibrio.json', import.meta.url), 'utf8'));

test('importa o sermão de exemplo e preserva a Palavra Rápida', () => {
  const [sermao] = migrarSermoes(bruto);
  assert.equal(sermao.title, 'Equilíbrio, a Zona de Conforto dos Mornos');
  assert.equal(sermao.steps.length, 6);
  assert.ok(sermao.palavraRapida, 'palavraRapida foi descartada');
  assert.equal(sermao.palavraRapida.steps.length, 3);
  assert.equal(sermao.palavraRapida.totalDurationMin, 8);
});

test('abre o Púlpito, avança de passo e alterna para a Palavra Rápida', async () => {
  const [sermao] = migrarSermoes(bruto);
  await putSermao(sermao);
  await definirSermaoAtual(sermao.id);

  const conteudo = document.createElement('main');
  const api = await renderPulpito(conteudo, { navegar() {} });
  assert.ok(api, 'renderPulpito devolveu null');

  assert.ok(
    conteudo.textContent.includes(sermao.steps[0].title),
    'o primeiro passo não apareceu no Púlpito',
  );
  assert.equal(document.getElementById('pulpito-posicao').textContent, '1 de 6');

  const botoes = conteudo.querySelectorAll('button');
  const proximo = botoes.find((b) => b.textContent.includes('Próximo Passo'));
  assert.ok(proximo, 'botão Próximo Passo não encontrado');
  proximo.click();
  assert.equal(document.getElementById('pulpito-posicao').textContent, '2 de 6');

  const rapida = botoes.find((b) => b.textContent.includes('Palavra Rápida'));
  assert.ok(rapida, 'alternância da Palavra Rápida não apareceu');
  rapida.click();
  assert.equal(document.getElementById('pulpito-posicao').textContent, '1 de 3');
  assert.match(document.getElementById('pulpito-total').textContent, /\/ 08:00$/);

  await api.aoSair();
});

test('sermão sem passos oferece saída (não prende o pregador)', async () => {
  const semPassos = migrarSermoes({
    title: 'Sermão sem passos',
    baseReference: 'João 3:16',
    targetAudience: 'Teste',
    totalDurationMin: 0,
    steps: [],
  })[0];
  await putSermao(semPassos);
  await definirSermaoAtual(semPassos.id);

  const conteudo = document.createElement('main');
  const api = await renderPulpito(conteudo, { navegar() {} });
  assert.equal(api, null);
  assert.ok(conteudo.textContent.includes('Sermão sem passos'));
  const textos = conteudo.querySelectorAll('button').map((b) => b.textContent);
  assert.ok(textos.includes('Ir para Sermões'), 'falta o botão Ir para Sermões');
  assert.ok(textos.includes('Abrir no Estúdio'), 'falta o botão Abrir no Estúdio');
});

test('falha de cota no modo de recurso é visível e a versão volátil é lida', async () => {
  const sermao = migrarSermoes({
    id: 'teste-cota',
    title: 'Teste de cota',
    steps: [{ title: 'Passo', durationMin: 1 }],
  })[0];
  /* Garante o modo localStorage (sem IndexedDB no Node). */
  await putSermao(sermao);
  localStorageFalso.__cheio = true;
  try {
    const gravado = await putSermao({ ...sermao, title: 'Teste de cota (cheio)' });
    assert.equal(gravado.persistencia, 'volatil');
    const nomes = (await listSermoes()).map((s) => s.title);
    assert.ok(nomes.includes('Teste de cota (cheio)'), 'a versão volátil não apareceu na lista');
    const lido = await getSermao(sermao.id);
    assert.equal(lido?.title, 'Teste de cota (cheio)', 'a leitura devolveu a versão antiga');
  } finally {
    localStorageFalso.__cheio = false;
  }
});

test('link partilhado leva a Palavra Rápida', () => {
  const [sermao] = migrarSermoes(bruto);
  const payload = JSON.parse(serializarSermao(sermao));
  assert.ok(payload.s.palavraRapida, 'o link perdeu a palavraRapida');
  assert.equal(payload.s.palavraRapida.steps.length, 3);
  assert.equal(payload.s.palavraRapida.totalDurationMin, 8);
  /* O recetor reconstrói a versão curta a partir do link. */
  const recebido = migrarSermao(payload.s);
  assert.equal(recebido.palavraRapida?.steps.length, 3);
});

test('sermão só com Palavra Rápida abre pregável (não cai em "sem passos")', async () => {
  const rapido = migrarSermoes({
    id: 'teste-so-rapida',
    title: 'Só Palavra Rápida',
    steps: [],
    palavraRapida: {
      title: 'Versão curta',
      totalDurationMin: 4,
      steps: [{ title: 'Abertura curta', durationMin: 2 }, { title: 'Fecho curto', durationMin: 2 }],
    },
  })[0];
  await putSermao(rapido);
  await definirSermaoAtual(rapido.id);

  const conteudo = document.createElement('main');
  const api = await renderPulpito(conteudo, { navegar() {} });
  assert.ok(api, 'o Púlpito recusou um sermão que só tem Palavra Rápida');
  assert.ok(conteudo.textContent.includes('Abertura curta'));
  assert.equal(document.getElementById('pulpito-posicao').textContent, '1 de 2');
  const seletor = conteudo.querySelector('.pulpito-modo');
  assert.equal(seletor, null, 'o seletor apareceu com uma única versão');
  await api.aoSair();
});

test('mini barra não aparece no arranque quando o passo não tem duração', async () => {
  const semDuracao = migrarSermoes({
    id: 'teste-sem-duracao',
    title: 'Sem duração',
    steps: [{ title: 'Passo sem tempo' }],
  })[0];
  await putSermao(semDuracao);
  await definirSermaoAtual(semDuracao.id);

  const conteudo = document.createElement('main');
  const api = await renderPulpito(conteudo, { navegar() {} });
  const mini = document.getElementById('pulpito-mini-barra');
  assert.ok(mini, 'mini barra não encontrada');
  assert.ok(!mini.classList.contains('visivel'), 'a mini barra cobriu o cabeçalho sem rolagem');
  await api.aoSair();
});

test('aplicar a Palavra Rápida depois de uma falha de cota preserva o texto novo', async () => {
  localStorageFalso.__cheio = true;
  try {
    const [sermao] = migrarSermoes({
      id: 'teste-volatil-ordem',
      title: 'Volátil',
      steps: [{ title: 'Versão 1', durationMin: 1 }],
    });
    await putSermao(sermao);
    await putSermao({ ...sermao, title: 'Volátil V2' });
    const outro = migrarSermoes({
      id: 'teste-outro',
      title: 'Outro sermão',
      steps: [{ title: 'Outro', durationMin: 1 }],
    })[0];
    await putSermao(outro);
    const nomes = (await listSermoes()).map((s) => s.title);
    assert.ok(nomes.includes('Volátil V2'));
    assert.ok(nomes.includes('Outro sermão'));
    assert.equal((await getSermao('teste-volatil-ordem'))?.title, 'Volátil V2');
  } finally {
    localStorageFalso.__cheio = false;
  }
});

test('primeira leitura cai para localStorage quando o IndexedDB falha', async () => {
  const sermao = migrarSermao({
    id: 'teste-fallback',
    title: 'Fallback',
    steps: [{ title: 'Passo', durationMin: 1 }],
  });
  localStorageFalso.setItem('kerygma:sermoes', JSON.stringify([sermao]));
  globalThis.indexedDB = {
    open() {
      const requisicao = {};
      setTimeout(() => requisicao.onerror?.({ target: requisicao }), 0);
      return requisicao;
    },
  };
  try {
    /* Módulo novo para voltar ao modo inicial 'indexeddb'. */
    const db = await import('../src/store/db.js?fallback=1');
    const lido = await db.getSermao('teste-fallback');
    assert.equal(lido?.title, 'Fallback', 'a primeira leitura devolveu null');
    assert.equal(db.storageMode(), 'localstorage');
  } finally {
    delete globalThis.indexedDB;
    localStorageFalso.removeItem('kerygma:sermoes');
  }
});

test('HTML partilhado de um sermão só com Palavra Rápida abre com os passos curtos', () => {
  const sermao = migrarSermao({
    id: 'teste-html-rapida',
    title: 'Só rápida no ficheiro',
    steps: [],
    palavraRapida: {
      title: 'Curta',
      totalDurationMin: 4,
      steps: [{ title: 'Abertura curta', durationMin: 2 }],
    },
  });
  const html = gerarHtmlSermao(sermao);
  assert.ok(html.includes('1 passo'), 'o cabeçalho diz que não tem passos');
  assert.ok(html.includes('4 min'), 'o cabeçalho perdeu o total da versão curta');
  const bruto = html.match(/id="dados-verificacao"[^>]*>([^<]+)</)?.[1];
  assert.ok(bruto, 'payload não encontrado no HTML');
  const dados = JSON.parse(bruto);
  const texto = Buffer.from(dados.payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  const payload = JSON.parse(texto).s;
  assert.equal(payload.palavraRapida?.steps.length, 1);
});
