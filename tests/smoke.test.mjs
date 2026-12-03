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

const { migrarSermoes } = await import('../src/store/schema.js');
const { putSermao, listSermoes } = await import('../src/store/db.js');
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

test('falha de cota no modo de recurso é visível (não finge que gravou)', async () => {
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
    assert.ok(!nomes.includes('Teste de cota (cheio)'), 'a lista fingiu que gravou');
  } finally {
    localStorageFalso.__cheio = false;
  }
});
