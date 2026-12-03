/**
 * @file src/components/configuracoes.js
 * @brief Tela "Configurações": preferências do Púlpito, IA BYOK e backup.
 *
 * A chave da IA NUNCA entra na exportação do sermão — a exportação de sermões e a
 * de configuração de IA são operações separadas.
 */

import { el, limpar, descarregarTexto, lerFicheiroJson } from './dom.js';
import { listSermoes, putSermao } from '../store/db.js';
import { migrarSermoes } from '../store/schema.js';
import { obterPreferencia, guardarPreferencia } from '../store/estado.js';
import { PRESETS_IA, saveAiConfig, getAiConfig, testConnection, clearAiConfigSaved } from '../services/ia.js';
import {
  obterConfiguracaoDrive,
  guardarConfiguracaoDrive,
  limparConfiguracaoDrive,
  sincronizarComDrive,
  obterUltimaSincronizacao,
} from '../services/driveSync.js';
import { CHAVE_ESCALA, CHAVE_VIBRACAO, ESCALAS } from './pulpito.js';
import { NOME_AUTOR, WHATSAPP_AUTOR, LINK_WHATSAPP_AUTOR } from '../services/autor.js';
import {
  obterChavePrivada,
  guardarChavePrivada,
  limparChavePrivada,
  exportarChavePrivada,
  chaveEdoDono,
  obterUrlApp,
  guardarUrlApp,
  URL_APP_PADRAO,
} from '../services/partilha.js';

/**
 * Desenha a tela de Configurações.
 * @param {HTMLElement} conteudo
 * @param {{navegar?:(rota:string)=>void, aoMudar?:()=>void}} ctx
 */
export async function renderConfiguracoes(conteudo, ctx = {}) {
  limpar(conteudo);

  const escala = await obterPreferencia(CHAVE_ESCALA, 100);
  const vibracao = await obterPreferencia(CHAVE_VIBRACAO, false);
  const cfgIa = await getAiConfig();

  const aviso = el('p', { className: 'aviso', attrs: { hidden: true, role: 'status' } });
  const avisoOk = el('p', { className: 'aviso aviso-ok', attrs: { hidden: true, role: 'status' } });

  const mostrarAviso = (texto) => {
    aviso.textContent = texto;
    aviso.hidden = false;
    avisoOk.hidden = true;
  };
  const mostrarOk = (texto) => {
    avisoOk.textContent = texto;
    avisoOk.hidden = false;
    aviso.hidden = true;
  };

  /* ------------------------- Púlpito ------------------------- */

  const seletorEscala = el('select', {
    className: 'campo',
    attrs: { id: 'conf-escala', 'aria-label': 'Escala de texto do Modo Púlpito' },
    on: {
      change: async (evento) => {
        const valor = Number.parseInt(evento.target.value, 10);
        await guardarPreferencia(CHAVE_ESCALA, Number.isFinite(valor) ? valor : 100);
        mostrarOk('Escala de texto do Púlpito guardada.');
      },
    },
  }, ESCALAS.map((valor) => el('option', {
    text: `${valor}%`,
    attrs: { value: String(valor), selected: valor === Number(escala) },
  })));

  const opcaoVibracao = el('input', {
    attrs: { type: 'checkbox', id: 'conf-vibracao', checked: !!vibracao },
    on: {
      change: async (evento) => {
        await guardarPreferencia(CHAVE_VIBRACAO, !!evento.target.checked);
        mostrarOk(evento.target.checked
          ? 'Vibração ligada. O alerta de estouro passa a vibrar.'
          : 'Vibração desligada. O alerta continua só visual.');
      },
    },
  });

  const secaoPulpito = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Modo Púlpito' }),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-escala' }, text: 'Escala de texto' }),
      seletorEscala,
    ]),
    el('label', { className: 'campo-linha campo-linha-check' }, [
      opcaoVibracao,
      el('span', { text: 'Vibrar no estouro do tempo (desligado por padrão)' }),
    ]),
    el('p', { className: 'nota', text: 'O alerta de tempo é VISUAL: o MM:SS pisca devagar quando o bloco termina. Sem som.' }),
  ]);

  /* ------------------------- IA ------------------------- */

  const seletorPreset = el('select', {
    className: 'campo',
    attrs: { id: 'conf-preset', 'aria-label': 'Provedor de IA' },
    on: {
      change: (evento) => {
        const preset = PRESETS_IA[evento.target.value];
        if (!preset) return;
        campoUrl.value = preset.baseUrl || '';
        campoModelo.value = preset.modelo || '';
        notaPreset.textContent = preset.observacao || '';
      },
    },
  }, Object.values(PRESETS_IA).map((preset) => el('option', {
    text: preset.nome,
    attrs: { value: preset.id, selected: cfgIa?.preset === preset.id },
  })));

  const campoUrl = el('input', {
    className: 'campo',
    attrs: { type: 'url', id: 'conf-url', placeholder: 'https://api.exemplo.com/v1', 'aria-label': 'URL base da API', value: cfgIa?.baseUrl || '' },
  });
  const campoChave = el('input', {
    className: 'campo',
    attrs: { type: 'password', id: 'conf-chave', placeholder: 'A sua chave', 'aria-label': 'Chave da API', value: cfgIa?.apiKey || '' },
  });
  const campoModelo = el('input', {
    className: 'campo',
    attrs: { type: 'text', id: 'conf-modelo', placeholder: 'nome-do-modelo', 'aria-label': 'Modelo', value: cfgIa?.model || '' },
  });
  const notaPreset = el('p', {
    className: 'nota',
    text: cfgIa?.preset ? (PRESETS_IA[cfgIa.preset]?.observacao || '') : '',
  });

  const estadoConexao = el('p', { className: 'nota', text: '' });

  const botaoTestar = el('button', {
    className: 'botao botao-contorno',
    attrs: { type: 'button', id: 'conf-testar' },
    text: 'Testar conexão',
    on: {
      click: async () => {
        estadoConexao.textContent = 'A testar...';
        const resultado = await testConnection({
          preset: seletorPreset.value,
          baseUrl: campoUrl.value,
          apiKey: campoChave.value,
          model: campoModelo.value,
        });
        if (resultado.ok) {
          estadoConexao.textContent = resultado.detalhe || 'Ligação OK.';
          estadoConexao.classList.add('nota-ok');
        } else {
          estadoConexao.textContent = `${resultado.error}${resultado.detalhe ? ` (${resultado.detalhe})` : ''}`;
          estadoConexao.classList.add('nota-erro');
        }
      },
    },
  });

  const botaoSalvarIa = el('button', {
    className: 'botao botao-ouro',
    attrs: { type: 'button', id: 'conf-salvar-ia' },
    text: 'Salvar',
    on: {
      click: async () => {
        await saveAiConfig({
          preset: seletorPreset.value,
          baseUrl: campoUrl.value,
          apiKey: campoChave.value,
          model: campoModelo.value,
        });
        mostrarOk('Configuração de IA guardada neste aparelho.');
      },
    },
  });

  const secaoIa = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Assistente de IA (BYOK)' }),
    el('p', {
      className: 'nota nota-destaque',
      text: 'A chave fica apenas neste dispositivo e nunca é incluída na exportação do sermão.',
    }),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-preset' }, text: 'Provedor' }),
      seletorPreset,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-url' }, text: 'URL base' }),
      campoUrl,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-modelo' }, text: 'Modelo' }),
      campoModelo,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-chave' }, text: 'Chave' }),
      campoChave,
    ]),
    notaPreset,
    el('div', { className: 'acoes-linha' }, [botaoTestar, botaoSalvarIa]),
    estadoConexao,
    el('div', { className: 'acoes-linha' }, [
      el('button', {
        className: 'botao botao-sutil',
        attrs: { type: 'button' },
        text: 'Exportar config de IA',
        on: {
          click: async () => {
            const atual = await getAiConfig();
            if (!atual) {
              mostrarAviso('Não há configuração de IA para exportar.');
              return;
            }
            descarregarTexto('kerygma-config-ia.json', JSON.stringify(atual, null, 2));
            mostrarOk('Configuração de IA exportada (inclui a chave — guarde-a com cuidado).');
          },
        },
      }),
      el('button', {
        className: 'botao botao-perigo',
        attrs: { type: 'button' },
        text: 'Limpar config de IA',
        on: {
          click: async () => {
            await clearAiConfigSaved();
            campoChave.value = '';
            mostrarOk('Configuração de IA apagada deste aparelho.');
          },
        },
      }),
    ]),
  ]);

  /* ------------------------- Sincronização Google Drive ------------------------- */

  const cfgDrive = await obterConfiguracaoDrive();
  const ultimaSync = await obterUltimaSincronizacao();

  const campoUrlDrive = el('input', {
    className: 'campo',
    attrs: {
      type: 'url',
      id: 'conf-drive-url',
      placeholder: 'https://script.google.com/macros/s/.../exec',
      'aria-label': 'URL do Web App do Google Apps Script',
      value: cfgDrive.url || '',
    },
  });

  const campoTokenDrive = el('input', {
    className: 'campo',
    attrs: {
      type: 'password',
      id: 'conf-drive-token',
      placeholder: 'O token de sincronização',
      'aria-label': 'Token de sincronização',
      value: cfgDrive.token || '',
    },
  });

  const botaoMostrarToken = el('button', {
    className: 'botao botao-sutil',
    attrs: { type: 'button', id: 'conf-drive-mostrar-token', 'aria-label': 'Mostrar ou ocultar o token' },
    text: 'Mostrar',
    on: {
      click: () => {
        const visivel = campoTokenDrive.getAttribute('type') === 'text';
        campoTokenDrive.setAttribute('type', visivel ? 'password' : 'text');
        botaoMostrarToken.textContent = visivel ? 'Mostrar' : 'Ocultar';
      },
    },
  });

  const campoAutomatico = el('input', {
    className: 'campo',
    attrs: {
      type: 'checkbox',
      id: 'conf-drive-automatico',
      checked: cfgDrive.automatico,
    },
  });

  const estadoDrive = el('p', { className: 'nota', attrs: { id: 'conf-drive-estado', role: 'status' } });
  if (ultimaSync) {
    estadoDrive.textContent = `Última sincronização: ${new Date(ultimaSync).toLocaleString('pt-BR')}`;
  } else {
    estadoDrive.textContent = 'Ainda nunca sincronizou.';
  }

  const secaoDrive = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Sincronização Google Drive' }),
    el('p', {
      className: 'nota nota-destaque',
      text: 'A URL e o token ficam apenas neste aparelho e nunca são incluídos na exportação dos sermões.',
    }),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-drive-url' }, text: 'URL do Web App' }),
      campoUrlDrive,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-drive-token' }, text: 'Token' }),
      campoTokenDrive,
      botaoMostrarToken,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-drive-automatico' }, text: 'Sincronizar ao abrir o app' }),
      campoAutomatico,
    ]),
    el('p', { className: 'nota', text: 'Durante a pregação (Modo Púlpito), a sincronização fica sempre bloqueada.' }),
    el('div', { className: 'acoes-linha' }, [
      el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button', id: 'conf-drive-salvar' },
        text: 'Guardar',
        on: {
          click: async () => {
            await guardarConfiguracaoDrive({
              url: campoUrlDrive.value,
              token: campoTokenDrive.value,
              automatico: campoAutomatico.checked,
            });
            mostrarOk('Configuração do Google Drive guardada neste aparelho.');
          },
        },
      }),
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button', id: 'conf-drive-testar' },
        text: 'Testar e Sincronizar Agora',
        on: {
          click: async () => {
            await guardarConfiguracaoDrive({
              url: campoUrlDrive.value,
              token: campoTokenDrive.value,
              automatico: campoAutomatico.checked,
            });
            estadoDrive.textContent = 'A sincronizar…';
            const resultado = await sincronizarComDrive({ forcar: true });
            if (resultado.ok) {
              estadoDrive.textContent = `Última sincronização: ${new Date(resultado.ultimaSync).toLocaleString('pt-BR')}`;
              /* KF-15: sincronizou mas houve documentos com erro? Mostrar
                 como AVISO, com o motivo, em vez de um "ok" escondido. */
              if (resultado.erros?.length) mostrarAviso(resultado.mensagem);
              else mostrarOk(resultado.mensagem);
              ctx.aoMudar?.();
            } else {
              estadoDrive.textContent = resultado.mensagem;
              mostrarAviso(resultado.mensagem);
            }
          },
        },
      }),
      el('button', {
        className: 'botao botao-perigo',
        attrs: { type: 'button', id: 'conf-drive-limpar' },
        text: 'Limpar',
        on: {
          click: async () => {
            await limparConfiguracaoDrive();
            campoUrlDrive.value = '';
            campoTokenDrive.value = '';
            estadoDrive.textContent = 'Configuração do Drive apagada deste aparelho.';
            mostrarOk('Configuração do Google Drive apagada.');
          },
        },
      }),
    ]),
    estadoDrive,
  ]);

  /* ------------------------- Partilha de sermões ------------------------- */

  const chavePrivada = obterChavePrivada();
  const chaveEhDoDono = chavePrivada ? chaveEdoDono(chavePrivada) : false;

  const campoChavePartilha = el('input', {
    className: 'campo',
    attrs: {
      type: 'password',
      id: 'conf-partilha-chave',
      placeholder: 'KF1.…',
      'aria-label': 'Chave privada do proprietário',
      value: '',
    },
  });

  const botaoMostrarChave = el('button', {
    className: 'botao botao-sutil',
    attrs: { type: 'button', id: 'conf-partilha-mostrar', 'aria-label': 'Mostrar ou ocultar a chave' },
    text: 'Mostrar',
    on: {
      click: () => {
        const visivel = campoChavePartilha.getAttribute('type') === 'text';
        campoChavePartilha.setAttribute('type', visivel ? 'password' : 'text');
        botaoMostrarChave.textContent = visivel ? 'Mostrar' : 'Ocultar';
      },
    },
  });

  const campoUrlPartilha = el('input', {
    className: 'campo',
    attrs: {
      type: 'url',
      id: 'conf-partilha-url',
      placeholder: URL_APP_PADRAO,
      'aria-label': 'URL pública do app',
      value: obterUrlApp(),
    },
  });

  const estadoPartilha = el('p', { className: 'nota', attrs: { id: 'conf-partilha-estado', role: 'status' } });
  if (!chavePrivada) {
    estadoPartilha.textContent = 'Sem chave de proprietário: o botão "Compartilhar" fica bloqueado.';
  } else if (chaveEhDoDono) {
    estadoPartilha.textContent = 'Chave do proprietário configurada neste aparelho. Pode partilhar sermões.';
    estadoPartilha.classList.add('nota-ok');
  } else {
    estadoPartilha.textContent = 'A chave guardada NÃO é a chave do proprietário desta versão do app. Os links gerados não serão aceites.';
    estadoPartilha.classList.add('nota-erro');
  }

  const secaoAutor = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Sobre o autor' }),
    el('div', { className: 'sobre-autor' }, [
      el('img', {
        className: 'sobre-autor-logo',
        attrs: { src: './src/icons/logo-320.png', alt: '', width: '56', height: '56' },
      }),
      el('div', { className: 'sobre-autor-info' }, [
        el('strong', { className: 'sobre-autor-nome', text: NOME_AUTOR }),
        el('p', { className: 'nota', text: 'Autor e proprietário do Púlpito OS.' }),
      ]),
    ]),
    el('div', { className: 'acoes-linha' }, [
      el('a', {
        className: 'botao botao-ouro',
        attrs: { href: LINK_WHATSAPP_AUTOR, target: '_blank', rel: 'noopener noreferrer' },
        text: `Falar no WhatsApp ${WHATSAPP_AUTOR}`,
      }),
    ]),
  ]);

  const secaoPartilha = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Partilha de sermões' }),
    el('p', {
      className: 'nota nota-destaque',
      text: 'Só o proprietário gera ligações. A chave privada fica apenas neste aparelho e nunca é incluída na exportação do sermão.',
    }),
    el('p', {
      className: 'nota',
      text: 'A ligação leva o sermão dentro do próprio endereço (após o #) e uma assinatura. Quem abrir entra direto no Modo Púlpito. Sem tokens, sem chaves.',
    }),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-partilha-chave' }, text: 'Chave do proprietário' }),
      campoChavePartilha,
      botaoMostrarChave,
    ]),
    el('div', { className: 'campo-linha' }, [
      el('label', { className: 'rotulo', attrs: { for: 'conf-partilha-url' }, text: 'URL pública do app' }),
      campoUrlPartilha,
    ]),
    el('div', { className: 'acoes-linha' }, [
      el('button', {
        className: 'botao botao-ouro',
        attrs: { type: 'button', id: 'conf-partilha-salvar' },
        text: 'Guardar chave',
        on: {
          click: async () => {
            guardarUrlApp(campoUrlPartilha.value);
            const resultado = guardarChavePrivada(campoChavePartilha.value);
            if (!resultado.ok) {
              mostrarAviso(resultado.mensagem);
              return;
            }
            campoChavePartilha.value = '';
            mostrarAviso(resultado.mensagem);
            if (resultado.doDono) mostrarOk(resultado.mensagem);
            ctx.aoMudar?.();
          },
        },
      }),
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button', id: 'conf-partilha-exportar' },
        text: 'Exportar chave',
        on: {
          click: () => {
            const chave = exportarChavePrivada();
            if (!chave) {
              mostrarAviso('Não há chave de proprietário para exportar.');
              return;
            }
            descarregarTexto('kerygma-chave-proprietario.txt', chave);
            mostrarOk('Chave exportada. Guarde-a num sítio seguro (é uma credencial).');
          },
        },
      }),
      el('button', {
        className: 'botao botao-perigo',
        attrs: { type: 'button', id: 'conf-partilha-limpar' },
        text: 'Apagar chave',
        on: {
          click: async () => {
            limparChavePrivada();
            campoChavePartilha.value = '';
            mostrarOk('Chave do proprietário apagada deste aparelho.');
            ctx.aoMudar?.();
          },
        },
      }),
    ]),
    estadoPartilha,
  ]);

  /* ------------------------- Backup ------------------------- */

  const campoImportar = el('input', {
    className: 'campo oculto',
    attrs: { type: 'file', accept: 'application/json,.json', id: 'conf-importar' },
    on: {
      change: async (evento) => {
        try {
          const bruto = await lerFicheiroJson(evento.target);
          const sermoes = migrarSermoes(bruto);
          let volatil = false;
          for (const sermao of sermoes) {
            const gravado = await putSermao(sermao);
            if (gravado?.persistencia === 'volatil' || gravado?.persistencia === 'degradada') volatil = true;
          }
          const quantidade = sermoes.length;
          const titulos = sermoes.map((sermao) => sermao.title || 'Sem título').join(', ');
          const frase = quantidade === 1 ? 'sermão restaurado' : 'sermões restaurados';
          /* D-05: a confirmacao tem de sobreviver. Nao redesenhar a tela
             depois de a mostrar (o <p role="status"> novo nasce vazio). */
          mostrarOk(`${quantidade} ${frase}: ${titulos}`
            + (volatil ? ' — atenção: ficou só no armazenamento de recurso deste separador.' : ''));
        } catch (erro) {
          mostrarAviso(erro.message);
        } finally {
          evento.target.value = '';
        }
      },
    },
  });

  const secaoBackup = el('section', { className: 'cartao' }, [
    el('h2', { className: 'cartao-titulo', text: 'Backup dos sermões' }),
    el('p', { className: 'nota', text: 'A exportação de sermões NUNCA inclui a chave da IA nem as preferências.' }),
    el('div', { className: 'acoes-linha' }, [
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button' },
        text: 'Exportar sermões (.json)',
        on: {
          click: async () => {
            const sermoes = await listSermoes();
            if (!sermoes.length) {
              mostrarAviso('Não há sermões para exportar.');
              return;
            }
            descarregarTexto('kerygma-sermoes.json', JSON.stringify({
              schemaVersion: 1,
              exportadoEm: new Date().toISOString(),
              sermoes,
            }, null, 2));
            mostrarOk(`${sermoes.length} sermão(s) exportado(s).`);
          },
        },
      }),
      el('button', {
        className: 'botao botao-contorno',
        attrs: { type: 'button' },
        text: 'Importar sermão (.json)',
        on: { click: () => campoImportar.click() },
      }),
      campoImportar,
    ]),
  ]);

  conteudo.appendChild(el('h1', { className: 'tela-titulo', text: 'Configurações' }));
  conteudo.appendChild(aviso);
  conteudo.appendChild(avisoOk);
  conteudo.appendChild(secaoPulpito);
  conteudo.appendChild(secaoIa);
  conteudo.appendChild(secaoDrive);
  conteudo.appendChild(secaoPartilha);
  conteudo.appendChild(secaoBackup);
  conteudo.appendChild(secaoAutor);

  return { mostrarAviso, mostrarOk };
}
