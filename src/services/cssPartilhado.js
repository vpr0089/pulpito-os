/**
 * @file src/services/cssPartilhado.js
 * @brief CSS do HTML partilhado, EXTRAÍDO de `app/styles.css`.
 *
 * ⚠ FICHEIRO GERADO — NÃO EDITAR À MÃO.
 *   Para alterar o aspecto do HTML partilhado, alterar `app/styles.css` e
 *   correr:  node scripts/gerar-css-partilhado.mjs
 *
 * Existe para que o HTML partilhado tenha EXACTAMENTE o mesmo aspecto do
 * Modo Púlpito do app: se o CSS do app muda, o artefacto muda com ele.
 *
 * @generated
 */

/** CSS do Modo Púlpito extraído do `styles.css` do app. */
export const CSS_PARTILHADO = `
:root { --bg: #050505;
  --surface: #141414;
  --surface-2: #1C1C1E;
  --gold: #E5A93C;
  --gold-light: #F4C56A;
  --gold-dark: #B87E1E;
  --danger: #EF4444;
  --warn: #F59E0B;

  --texto: #F5F5F7;
  --texto-fraco: #A1A1A6;
  /* KF-12: #6E6E73 dava 3,36–4,02:1 nas superfícies do app (abaixo do AA 4,5:1
   para texto pequeno). #9A9AA0 fica acima de 6:1 em --bg, --surface e --surface-2. */
  --texto-fraco-2: #9A9AA0;
  --borda: #262626;
  --borda-forte: #3A3A3C;

  --raio: 14px;
  --raio-pequeno: 10px;
  --raio-grande: 22px;

  --fonte-ui: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
  --fonte-titulo: "Newsreader", Georgia, "Times New Roman", serif;

  --sombra: 0 10px 30px rgba(0, 0, 0, .55);
  --transicao: 180ms ease;

  --largura-lateral: 220px;
  --altura-nav: 68px; }
.botao { display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .45rem;
  padding: .62rem 1rem;
  border-radius: var(--raio-pequeno);
  border: 1px solid var(--borda-forte);
  background: var(--surface-2);
  color: var(--texto);
  cursor: pointer;
  font-weight: 600;
  font-size: .92rem;
  transition: var(--transicao); }
.botao:hover:not(:disabled) { border-color: var(--gold-dark);
  transform: translateY(-1px); }
.botao:active:not(:disabled) { transform: translateY(0); }
.botao:disabled { opacity: .42;
  cursor: not-allowed; }
.botao-ouro { background: linear-gradient(140deg, var(--gold-light), var(--gold));
  border-color: var(--gold-dark);
  color: #141414; }
.botao-contorno { background: transparent;
  border-color: var(--gold-dark);
  color: var(--gold-light); }
.botao-largo { width: 100%; }
.botao-pequeno { padding: .35rem .7rem;
  font-size: .82rem; }
.pulpito-ecra { --escala-pulpito: 1;
  min-height: calc(100vh - 120px);
  border-radius: var(--raio);
  border: 2px solid transparent;
  background: var(--surface);
  padding: 1rem .95rem 1.3rem;
  transition: border-color var(--transicao); }
.pulpito-ecra.estado-atencao { border-color: var(--warn); }
.pulpito-ecra.estado-estouro { border-color: var(--danger); }
.pulpito-barra { height: 5px;
  border-radius: 999px;
  background: var(--surface-2);
  margin-bottom: .9rem;
  overflow: hidden; }
.pulpito-barra.estado-normal { background: linear-gradient(90deg, var(--gold), var(--gold-light)); }
.pulpito-barra.estado-atencao { background: linear-gradient(90deg, var(--gold-dark), var(--warn)); }
.pulpito-barra.estado-estouro { background: linear-gradient(90deg, var(--warn), var(--danger)); }
.pulpito-cabecalho { display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: .5rem; }
.pulpito-contagem { display: flex;
  flex-direction: column; }
.pulpito-etiqueta { color: var(--texto-fraco-2);
  font-size: .74rem;
  text-transform: uppercase;
  letter-spacing: .09em; }
.pulpito-total,
.pulpito-posicao { font-family: var(--fonte-titulo);
  font-size: calc(1.05rem * var(--escala-pulpito));
  color: var(--gold-light); }
.pulpito-crono { display: flex;
  flex-direction: column;
  align-items: center;
  margin: .6rem 0 .7rem; }
.pulpito-crono-valor { font-family: var(--fonte-titulo);
  font-size: calc(4.2rem * var(--escala-pulpito));
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--gold); }
.pulpito-crono-valor.piscando { animation: piscar-lento 1.2s ease-in-out infinite; }
@keyframes piscar-lento { 0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: .35;
  } }
@media (prefers-reduced-motion: reduce) {
.pulpito-crono-valor.piscando { animation: none;
    opacity: 1; }
}
.pulpito-crono-plan { color: var(--texto-fraco-2);
  font-size: .82rem; }
.pulpito-progresso { height: 8px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
  margin-bottom: 1.1rem; }
.pulpito-progresso-preenchimento { height: 100%;
  width: 0;
  border-radius: 999px;
  background: var(--gold);
  transition: width 400ms linear; }
.pulpito-progresso-preenchimento.estado-atencao { background: var(--warn); }
.pulpito-progresso-preenchimento.estado-estouro { background: var(--danger); }
.pulpito-titulo { font-size: calc(1.55rem * var(--escala-pulpito));
  margin-bottom: .8rem; }
.pulpito-versiculo { margin: 0 0 1rem;
  padding: .85rem .95rem;
  border-left: 3px solid var(--gold-dark);
  background: rgba(229, 169, 60, .07);
  border-radius: 0 var(--raio-pequeno) var(--raio-pequeno) 0;
  font-family: var(--fonte-titulo);
  font-style: italic;
  font-size: calc(1.12rem * var(--escala-pulpito));
  line-height: 1.55; }
.pulpito-versiculo-ref { display: block;
  font-style: normal;
  font-family: var(--fonte-ui);
  font-size: .78rem;
  color: var(--gold);
  letter-spacing: .08em;
  text-transform: uppercase;
  margin-bottom: .3rem; }
.pulpito-versiculo-fraca { font-style: normal;
  color: var(--texto-fraco-2);
  font-family: var(--fonte-ui);
  font-size: .9rem; }
.pulpito-gatilhos { list-style: none;
  margin: 0 0 1.1rem;
  padding: 0;
  display: grid;
  gap: .5rem; }
.pulpito-gatilho { position: relative;
  padding: .55rem .75rem .55rem 1.6rem;
  border-radius: var(--raio-pequeno);
  background: var(--surface-2);
  border: 1px solid var(--borda);
  font-size: calc(1rem * var(--escala-pulpito)); }
.pulpito-gatilho::before { content: "";
  position: absolute;
  left: .68rem;
  top: 50%;
  width: .5rem;
  height: .5rem;
  margin-top: -.25rem;
  border-radius: 50%;
  background: var(--gold); }
.pulpito-gatilho-vazio { color: var(--texto-fraco-2);
  border-style: dashed; }
.pulpito-gatilho-vazio::before { background: var(--texto-fraco-2); }
.pulpito-ilustracao { border: 1px solid var(--borda-forte);
  border-radius: var(--raio-pequeno);
  background: var(--surface-2);
  padding: .85rem .95rem;
  margin-bottom: 1.1rem;
  font-size: calc(.98rem * var(--escala-pulpito)); }
.pulpito-ilustracao[hidden] { display: none; }
.pulpito-ilustracao-titulo { font-size: calc(1.12rem * var(--escala-pulpito));
  color: var(--gold-light); }
.pulpito-ilustracao-fecho { font-family: var(--fonte-titulo);
  font-style: italic;
  color: var(--gold-light); }
.pulpito-ilustracao-fonte { color: var(--texto-fraco-2);
  font-size: .8rem;
  margin: 0; }
.pulpito-acoes { display: grid;
  grid-template-columns: 1fr 1fr;
  gap: .6rem;
  margin-top: 1.2rem; }
.pulpito-acoes .botao { padding: .8rem .6rem;
  font-size: calc(.95rem * var(--escala-pulpito)); }
@media (max-width: 420px) {
.pulpito-acoes { grid-template-columns: 1fr; }
}
@media (max-height: 560px) and (min-width: 700px) {
.pulpito-ecra { min-height: 0;
    padding: 1rem 1.1rem;
    display: grid;
    grid-template-columns: minmax(12rem, 20rem) 1fr;
    grid-template-rows: auto 1fr;
    gap: .4rem 1.4rem;
    align-items: start; }
.pulpito-barra { grid-column: 1 / -1; margin-bottom: .2rem; }
.pulpito-cabecalho { grid-column: 1; grid-row: 2; }
.pulpito-crono { grid-column: 1; grid-row: 2; align-self: start; margin: 1.6rem 0 0; }
.pulpito-progresso { grid-column: 1; grid-row: 2; align-self: end; margin-bottom: 0; }
.pulpito-painel { grid-column: 2; grid-row: 2; align-self: start; }
.pulpito-cabecalho { position: absolute; }
.pulpito-ecra { position: relative; padding-top: 3.4rem; }
.pulpito-crono-valor { font-size: calc(3.4rem * var(--escala-pulpito)); }
.pulpito-crono { margin: .3rem 0 .5rem; }
.pulpito-crono-plan { font-size: .78rem; }
.pulpito-progresso { margin-bottom: .5rem; }
.pulpito-titulo { font-size: calc(1.25rem * var(--escala-pulpito)); margin-bottom: .45rem; }
.pulpito-versiculo { margin: 0 0 .6rem; padding: .55rem .75rem; }
.pulpito-versiculo-fraca, .pulpito-versiculo-texto { font-size: .86rem; }
.pulpito-gatilhos { margin-bottom: .6rem; gap: .3rem; }
.pulpito-gatilho { padding: .35rem .55rem .35rem 1.35rem; font-size: .92rem; }
.pulpito-acoes { margin-top: .6rem; }
.pulpito-acoes .botao { padding: .55rem .5rem; }
}
.pulpito-vista-controles { display: flex; align-items: center; justify-content: flex-end;
  flex-wrap: wrap; gap: .35rem; }
.pulpito-escala-valor { min-width: 3ch; text-align: center; color: var(--texto-fraco); font-size: .85rem; }
`;
