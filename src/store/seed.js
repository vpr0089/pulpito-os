/**
 * @file src/store/seed.js
 * @brief Cria o sermão de exemplo "A Crise da Espera" na primeira execução.
 *
 * O exemplo nasce com os valores por omissão e 4 passos, com os versículos de
 * Marcos 4 preenchidos a partir da base bíblica local.
 */

import { createSermao, createStep } from './schema.js';
import { listSermoes, putSermao } from './db.js';
import { getVerse, getVerseRange } from '../services/bible.js';

/** Valores por omissão do sermão de exemplo. */
export const EXEMPLO_PADRAO = Object.freeze({
  title: 'A Crise da Espera',
  baseReference: 'Marcos 4:35-41',
  targetAudience: 'Culto de Domingo',
  totalDurationMin: 40,
});

/** Definição dos 4 passos de exemplo. */
export const EXEMPLO_PASSOS = Object.freeze([
  {
    order: 1,
    title: 'Introdução: A Travessia',
    durationMin: 5,
    ref: 'Marcos 4:35',
    bullets: [
      'De onde vem o texto: Mc 4:35-41',
      'Onde a narrativa começa: o barco atravessa o mar',
      'Pergunta para o ouvinte: quando foi a sua última travessia?',
    ],
    illustration: {
      type: 'cena',
      tag: 'Cena',
      title: 'O barco deixa a margem',
      body: 'A multicação fica para trás. Jesus sobe para o barco e a travessia começa com o povo ainda a falar da leitura.',
      punchline: 'A crise não começa no barco — começa na travessia.',
      source: 'Marcos 4:35-36',
    },
  },
  {
    order: 2,
    title: 'O Silêncio no Barco',
    durationMin: 15,
    ref: 'Marcos 4:37-39',
    bullets: [
      'A tempestade aparece e o barco começa a ser jogado',
      'Jesus dorme na almofada — o detalhe mais estranho de toda a passagem',
      'Os discípulos acordam o mestre em desespero',
    ],
    illustration: {
      type: 'analogia',
      tag: 'Analogia',
      title: 'O alarme que ninguém ouve',
      body: 'Um alarme de incêndio toca numa sala cheia de gente cansada. O som existe, mas ninguém reage até o fumo ficar visível.',
      punchline: 'O perigo não avisa — avisa quem acorda.',
      source: 'Reflexão sobre Marcos 4:38',
    },
  },
  {
    order: 3,
    title: 'A Tempestade e a Fé',
    durationMin: 10,
    ref: 'Marcos 4:39-40',
    bullets: [
      'Calma-te: o mesmo poder que criou o mar governa o vento',
      'Por que tínhamos fé? — o escândalo da pequena fé',
      'A fé que o texto provoca não é certeza, é confiança obediente',
    ],
    illustration: {
      type: 'pontos',
      tag: 'Pontos',
      title: 'Do mesmo poder',
      body: 'O mesmo poder que fez o mar se calar é o poder que mantém a casa em pé, o salário no fim do mês e a vida do filho em casa.',
      punchline: 'Se Ele governa o mar, Ele governa a sua tempestade.',
      source: 'Marcos 4:39',
    },
  },
  {
    order: 4,
    title: 'Aplicação Prática',
    durationMin: 10,
    ref: 'Marcos 4:41',
    bullets: [
      'Qual tempestade está a bater no barco da sua casa?',
      'O que muda quando Jesus deixa de dormir no barco?',
      'Convite: uma decisão concreta até o próximo culto',
    ],
    illustration: {
      type: 'chamada',
      tag: 'Chamada',
      title: 'Acorde o mestre',
      body: 'Não espere a tempestade passar para chamar. Chamar Jesus no meio do temporal é o primeiro ato de fé do texto.',
      punchline: 'Acorde o mestre antes que a água suba.',
      source: 'Marcos 4:38-39',
    },
  },
]);

/**
 * Cria o sermão de exemplo completo (com versículos da base bíblica).
 * @returns {Promise<Object>} Sermão pronto a guardar.
 */
export async function criarSermaoExemplo() {
  const sermao = createSermao({ ...EXEMPLO_PADRAO });

  for (const modelo of EXEMPLO_PASSOS) {
    const etapa = createStep({
      order: modelo.order,
      title: modelo.title,
      durationMin: modelo.durationMin,
      bullets: modelo.bullets,
      illustration: modelo.illustration,
    });
    const versiculo = await getVerseRange(modelo.ref);
    if (versiculo) {
      etapa.verse.ref = versiculo.ref;
      etapa.verse.text = versiculo.text;
    } else {
      etapa.verse.ref = modelo.ref;
    }
    sermao.steps.push(etapa);
  }

  return sermao;
}

/**
 * Garante que existe pelo menos um sermão (cria o exemplo na 1.ª execução).
 * @returns {Promise<{sermao:Object, criado:boolean}>}
 */
export async function semearSeVazio() {
  const existentes = await listSermoes();
  if (existentes && existentes.length) {
    return { sermao: existentes[0], criado: false };
  }
  const exemplo = await criarSermaoExemplo();
  await putSermao(exemplo);
  return { sermao: exemplo, criado: true };
}
