/**
 * @file src/components/biblioteca.js
 * @brief Tela "Sermões": lista dos sermões guardados e criação de novos.
 */

import { el, icone, limpar, formatarData, formatarDuracaoPlanejada, descarregarTexto } from './dom.js';
import { listSermoes, putSermao, deleteSermao } from '../store/db.js';
import { createSermao } from '../store/schema.js';
import { definirSermaoAtual } from '../store/estado.js';
import { abrirPartilhamento } from './partilhamento.js';
import {
  sincronizarComDrive,
  obterConfiguracaoDrive,
  obterUltimaSincronizacao,
  obterConflitos,
  resolverConflito,
} from '../services/driveSync.js';

/**
 * Desenha a tela da Biblioteca.
 * @param {HTMLElement} conteudo
 * @param {{navegar:(rota:string, params?:object)=>void, aoMudar?:()=>void}} ctx
 */
export async function renderBiblioteca(conteudo, ctx = {}) {
  limpar(conteudo);

  const aviso = el('p', { className: 'aviso', attrs: { hidden: true, role: 'status' } });
  const avisoOk = el('p', { className: 'aviso aviso-ok', attrs: { hidden: true, role: 'status' } });
  const lista = el('div', { className: 'lista-sermoes' });
  const areaConflitos = el('div', { className: 'lista-conflitos', attrs: { id: 'bib-conflitos' } });
  const infoSync = el('p', { className: 'nota nota-sync', attrs: { id: 'bib-sync-info' } });

  const mostrarAviso = (texto) => {
    aviso.textContent = texto;
    aviso.hidden = !texto;
    avisoOk.hidden = true;
  };
  const mostrarOk = (texto) => {
    avisoOk.textContent = texto;
    avisoOk.hidden = !texto;
    aviso.hidden = true;
  };

  /* KF-09: barra "Sermão excluído — Desfazer" (restaura o objeto guardado).
     Fica visível até ao próximo ecrã; sem temporizadores pendurados. */
  function mostrarDesfazer(copia) {
    aviso.hidden = true;
    avisoOk.hidden = true;
    const barra = el('div', { className: 'aviso aviso-desfazer', attrs: { role: 'status' } }, [
      el('span', { text: `Sermão "${copia.title || 'Sem título'}" excluído.` }),
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button', id: 'bib-desfazer-exclusao' },
        text: 'Desfazer',
        on: {
          click: async () => {
            try {
              await putSermao(copia);
              barra.hidden = true;
              await desenharLista();
              /* Também sem ctx.aoMudar(): manter a mensagem "Sermão recuperado.". */
              mostrarOk('Sermão recuperado.');
            } catch (erro) {
              mostrarAviso(`Não foi possível recuperar: ${erro?.message || erro}`);
            }
          },
        },
      }),
    ]);
    conteudo.appendChild(barra);
  }

  /* ------------------------- Sincronização Drive ------------------------- */

  const cfgDrive = await obterConfiguracaoDrive();

  const botaoSync = el('button', {
    className: 'botao botao-contorno',
    attrs: { type: 'button', id: 'bib-sincronizar' },
    on: {
      click: async () => {
        if (!cfgDrive.url || !cfgDrive.token) {
          mostrarAviso('Configure a URL e o token do Google Drive nas Configurações.');
          return;
        }
        botaoSync.disabled = true;
        botaoSync.textContent = 'A sincronizar…';
        const resultado = await sincronizarComDrive({ forcar: true });
        botaoSync.disabled = false;
        botaoSync.textContent = 'Sincronizar';
        if (resultado.ok) {
          mostrarOk(resultado.mensagem);
          if (resultado.erros?.length) {
            const nomes = resultado.erros.map((e) => e.fileName || '(sem nome)').join(', ');
            mostrarAviso(`${resultado.mensagem} Ficheiros com problema: ${nomes}.`);
          }
          await desenharLista();
        } else {
          mostrarAviso(resultado.mensagem);
        }
      },
    },
  }, [icone('atualizar', 18), el('span', { text: 'Sincronizar' })]);

  async function atualizarInfoSync() {
    const ultima = await obterUltimaSincronizacao();
    if (ultima) {
      infoSync.textContent = `Sincronizado em ${new Date(ultima).toLocaleString('pt-BR')}`;
    } else if (cfgDrive.url) {
      infoSync.textContent = 'O Google Drive ainda não sincronizou.';
    } else {
      infoSync.textContent = 'Sincronização com o Google Drive não configurada.';
    }
  }

  async function desenharConflitos() {
    limpar(areaConflitos);
    const conflitos = await obterConflitos();
    if (!conflitos.length) return;
    areaConflitos.appendChild(el('h2', { className: 'tela-subtitulo', text: 'Sermões com duas versões' }));
    for (const conflito of conflitos) {
      areaConflitos.appendChild(el('div', { className: 'cartao cartao-conflito', attrs: { 'data-conflito': conflito.id } }, [
        el('h3', { className: 'cartao-titulo', text: conflito.title || '(sem título)' }),
        el('p', {
          className: 'cartao-meta',
          text: `Editado neste aparelho: ${formatarData(conflito.localUpdatedAt)} · no Drive: ${formatarData(conflito.driveUpdatedAt)}`,
        }),
        el('div', { className: 'cartao-acoes' }, [
          el('button', {
            className: 'botao botao-ouro',
            attrs: { type: 'button' },
            text: 'Atualizar com versão do Drive',
            on: {
              click: async () => {
                const r = await resolverConflito(conflito.id, 'drive');
                mostrarOk(r.mensagem);
                await desenharConflitos();
                await desenharLista();
              },
            },
          }),
          el('button', {
            className: 'botao botao-contorno',
            attrs: { type: 'button' },
            text: 'Manter versão local',
            on: {
              click: async () => {
                const r = await resolverConflito(conflito.id, 'local');
                mostrarOk(r.mensagem);
                await desenharConflitos();
                await desenharLista();
              },
            },
          }),
        ]),
      ]));
    }
  }

  const cabecalho = el('div', { className: 'tela-cabecalho' }, [
    el('div', {}, [
      el('h1', { className: 'tela-titulo', text: 'Sermões' }),
      el('p', { className: 'tela-subtitulo', text: 'Tudo fica neste aparelho. Offline.' }),
      infoSync,
    ]),
    el('div', { className: 'acoes-linha' }, [
      botaoSync,
      el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button' },
        on: {
          click: async () => {
            aviso.hidden = true;
            /* KF-03: um sermão NOVO, em branco — nunca uma cópia do exemplo. */
            const sermao = createSermao({
              title: 'Novo sermão',
              baseReference: '',
              targetAudience: '',
              totalDurationMin: 30,
            });
            sermao.origem = 'local';
            sermao.localDirty = true;
            try {
              /* Rascunho: grava já, sem exigir os campos de partilha. */
              await putSermao(sermao);
              await definirSermaoAtual(sermao.id);
              /* D-04: nada de redesenhar a Biblioteca por cima do Estudio.
                 navegar() desenha a rota nova e limpa a tela antiga. */
              ctx.navegar?.('estudio');
            } catch (erro) {
              mostrarAviso(`Não foi possível criar o sermão: ${erro?.message || erro}`);
            }
          },
        },
      }, [icone('mais', 20), el('span', { text: 'Novo sermão' })]),
    ]),
  ]);

  conteudo.appendChild(cabecalho);
  conteudo.appendChild(aviso);
  conteudo.appendChild(avisoOk);
  conteudo.appendChild(areaConflitos);
  conteudo.appendChild(lista);

  await atualizarInfoSync();
  await desenharConflitos();
  await desenharLista();

  async function desenharLista() {
    limpar(lista);
    const sermoes = await listSermoes();

    if (!sermoes.length) {
      lista.appendChild(el('div', { className: 'estado-vazio' }, [
        el('h2', { text: 'Nenhum sermão ainda' }),
        el('p', { text: 'Toque em "Novo sermão" para criar um sermão em branco, com o teu título, referência e passos.' }),
      ]));
      return;
    }

    for (const sermao of sermoes) {
      const selo = sermao.origem === 'drive'
        ? el('span', { className: 'selo-origem selo-origem-drive', attrs: { 'data-origem': 'drive' }, text: 'Drive' })
        : sermao.origem === 'partilhado'
          ? el('span', { className: 'selo-origem selo-origem-partilhado', attrs: { 'data-origem': 'partilhado' }, text: 'Partilhado' })
          : el('span', { className: 'selo-origem selo-origem-local', attrs: { 'data-origem': 'local' }, text: 'Local' });
      const card = el('article', { className: 'cartao cartao-sermao' }, [
        el('div', { className: 'cartao-principal' }, [
          el('div', { className: 'cartao-titulo-linha' }, [
            el('h2', { className: 'cartao-titulo', text: sermao.title || 'Sem título' }),
            selo,
          ]),
          el('p', { className: 'cartao-meta', text: `${sermao.targetAudience || 'Sem público'} · ${formatarDuracaoPlanejada(sermao.totalDurationMin)} · ${(sermao.steps || []).length} passos` }),
          el('p', { className: 'cartao-meta cartao-meta-fraca', text: `Base: ${sermao.baseReference || '—'} · Atualizado em ${formatarData(sermao.updatedAt)}` }),
        ]),
        el('div', { className: 'cartao-acoes' }, [
          el('button', {
            className: 'botao botao-ouro',
            attrs: { type: 'button' },
            text: 'Abrir no Estúdio',
            on: {
              click: async () => {
                await definirSermaoAtual(sermao.id);
                ctx.navegar?.('estudio');
              },
            },
          }),
          el('button', {
            className: 'botao botao-contorno',
            attrs: { type: 'button' },
            text: 'Abrir no Púlpito',
            on: {
              click: async () => {
                await definirSermaoAtual(sermao.id);
                ctx.navegar?.('pulpito');
              },
            },
          }),
          /* KF-17: 2 ações principais visíveis; o resto fica em "Mais ações". */
          el('details', { className: 'menu-acoes' }, [
            el('summary', { className: 'botao botao-contorno', text: 'Mais ações' }),
          el('button', {
            className: 'botao botao-contorno',
            attrs: { type: 'button', title: 'Partilhar este sermão (só o proprietário)' },
            text: 'Compartilhar',
            on: {
              click: async () => {
                await abrirPartilhamento(sermao, ctx);
              },
            },
          }),
          el('button', {
            className: 'botao botao-sutil',
            attrs: { type: 'button', title: 'Exportar este sermão em JSON' },
            text: 'Exportar',
            on: {
              click: () => {
                descarregarTexto(
                  `${(sermao.title || 'sermao').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.json`,
                  JSON.stringify(sermao, null, 2),
                );
              },
            },
          }),
          ...((sermao.origem === 'drive' || Boolean(sermao.driveFileId)) ? [] : [el('button', {
            className: 'botao botao-perigo',
            attrs: { type: 'button', title: 'Apagar este sermão' },
            text: 'Excluir',
            on: {
              click: async () => {
                /* KF-09: confirmação com o título + possibilidade de desfazer. */
                if (typeof globalThis.confirm === 'function') {
                  const sim = globalThis.confirm(
                    `Excluir o sermão "${sermao.title || 'Sem título'}"?\n\n`
                    + 'Logo depois podes tocar em "Desfazer" para o recuperar.',
                  );
                  if (!sim) return;
                }
                const copia = JSON.parse(JSON.stringify(sermao));
                try {
                  await deleteSermao(sermao.id);
                } catch (erro) {
                  mostrarAviso(`Não foi possível excluir: ${erro?.message || erro}`);
                  return;
                }
                await desenharLista();
                /* NÃO chamar ctx.aoMudar() aqui: ele redesenha a rota inteira
                   (aoMudar = desenharRota) e a barra de "Desfazer" ficava fora
                   do ecrã no instante em que aparecia — bug visto no browser
                   em 26/11. A lista já foi atualizada por desenharLista(). */
                mostrarDesfazer(copia);
              },
            },
          })]),
          ]),
        ]),
      ]);
      lista.appendChild(card);
    }
  }

  return { desenharLista };
}
