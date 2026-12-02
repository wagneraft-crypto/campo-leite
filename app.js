/* App de campo — WM e TR - Paquetá (mesma área, rebanhos separados). Telas estáticas; dados vão para a caixa postal no Google do Wagner.
   Sem sinal: guarda no celular (fila) e envia depois, sem duplicar (cada lançamento tem um código único). */
"use strict";
const VERSAO = "1.11.0";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const app = $("#app");
const TEMAS = [
  ["auto", "Automático (segue o celular)", ["#f4f1e8", "#24402f", "#141a16", "#8fc79e"]],
  ["verde-branco", "Verde e branco", ["#ffffff", "#f6f8f5", "#24402f", "#2f6b45"]],
  ["azul-branco", "Azul França e branco", ["#ffffff", "#f4f7fc", "#0055a4", "#d63a2f"]],
  ["terra", "Sertão (terra e creme)", ["#fffdf8", "#f7f1e6", "#6e3b17", "#8a4b1f"]],
  ["verde-escuro", "Noite verde (escuro)", ["#141a16", "#1e2621", "#1b2a20", "#8fc79e"]],
  ["azul-marinho", "Azul-marinho (escuro)", ["#0f1a2b", "#16243a", "#0b1422", "#2f6fd6"]],
  ["grafite", "Grafite (escuro)", ["#1f1f1f", "#2a2a2a", "#191919", "#1a73e8"]],
  ["contraste", "Alto contraste (sol forte)", ["#ffffff", "#000000", "#ffffff", "#0000c8"]],
];
const CORES_TOPO = { "verde-branco": "#24402f", "azul-branco": "#0055a4", terra: "#6e3b17", "verde-escuro": "#1b2a20", "azul-marinho": "#0b1422", grafite: "#191919", contraste: "#000000" };
function aplicarTema(t) {
  if (!TEMAS.some(x => x[0] === t)) t = "auto";
  if (t === "auto") document.documentElement.removeAttribute("data-tema"); else document.documentElement.setAttribute("data-tema", t);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", CORES_TOPO[t] || "#24402f");
}

/* ---------------------------------------------------------------- armazenamento local (sempre com try/catch) */
const guarda = {
  ler(k, padrao) { try { const v = localStorage.getItem("campo_" + k); return v == null ? padrao : JSON.parse(v); } catch { return padrao; } },
  gravar(k, v) { try { localStorage.setItem("campo_" + k, JSON.stringify(v)); return true; } catch { return false; } },
  tirar(k) { try { localStorage.removeItem("campo_" + k); } catch { } },
};

aplicarTema(guarda.ler("tema", "auto"));

/* ---------------------------------------------------------------- utilidades */
const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const agoraLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const brData = iso => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
const numero = s => { let t = String(s ?? "").trim().replace(/\s/g, ""); if (!t) return null; t = t.replace(",", "."); const v = Number(t); return isNaN(v) ? null : v; };
const virgula = v => String(v).replace(".", ",");
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
function aviso(t, ms = 3200) { const el = $("#aviso"); el.textContent = t; el.style.display = "block"; clearTimeout(aviso.t); aviso.t = setTimeout(() => el.style.display = "none", ms); }
function exigir(c, m) { if (!c) throw new Error(m); }

/* ---------------------------------------------------------------- caixa postal */
function endereco() {
  /* só para teste no próprio notebook (127.0.0.1): caixa postal simulada */
  if (["127.0.0.1", "localhost"].includes(location.hostname) && guarda.ler("endpoint_url", "")) return guarda.ler("endpoint_url", "");
  const id = guarda.ler("endpoint", ""); return id ? `https://script.google.com/macros/s/${id}/exec` : "";
}
async function api(acao, corpo = {}) {
  const url = endereco();
  if (!url) throw new Error("App sem endereço da fazenda. Abra o link de convite que o Wagner mandou.");
  let r;
  try {
    r = await fetch(url, { method: "POST", body: JSON.stringify({ acao, ...corpo }), redirect: "follow" });
  } catch { const e = new Error("Sem conexão com a internet."); e.semRede = true; throw e; }
  let j;
  try { j = await r.json(); } catch { const e = new Error("A caixa postal não respondeu direito. Tente de novo em instantes."); e.semRede = true; throw e; }
  if (!j.ok) {
    if (j.codigo === "sessao") { sair(false); }
    throw new Error(j.erro || "Erro na caixa postal.");
  }
  return j;
}

/* ---------------------------------------------------------------- sessão */
const sessao = () => guarda.ler("sessao", null);
/* v1.6: o dono pode ver o app exatamente como o funcionário vê (só neste celular; nada muda na fazenda) */
const visaoFunc = () => !!guarda.ler("visao_func", false);
const ehDono = () => { const s = sessao(); return !!s && s.papel === "dono" && !visaoFunc(); };
function sair(perguntar = true) {
  if (perguntar && fila().length && !confirm(`Ainda há ${fila().length} lançamento(s) esperando sinal neste celular. Se sair, eles continuam guardados e vão quando você entrar de novo. Sair?`)) return;
  guarda.tirar("sessao"); guarda.tirar("resumo");
  ir("entrar");
}

/* ---------------------------------------------------------------- fila (offline) */
const fila = () => guarda.ler("fila", []);
function enfileirar(tipo, dados) {
  const f = fila();
  if (TIPOS_COM_PROP.includes(tipo)) { exigir(prop(), "Escolha a propriedade (WM ou TR - Paquetá) no Início."); dados = { ...dados, propriedade: prop() }; }
  f.push({ id: uid(), tipo, dados, criado_em: new Date().toISOString(), versao: VERSAO });
  if (!guarda.gravar("fila", f)) throw new Error("Memória do celular cheia: não consegui guardar. Envie o que está pendente com sinal.");
  atualizarEstado();
  enviarFila();
}
let enviando = false;
async function enviarFila() {
  const s = sessao();
  if (enviando || !s || !navigator.onLine) { atualizarEstado(); return; }
  const f = fila();
  if (!f.length) { atualizarEstado(); return; }
  enviando = true; atualizarEstado();
  try {
    const lote = f.slice(0, 20);
    const r = await api("enviar", { token: s.token, itens: lote });
    const certos = new Set(r.resultados.filter(x => x.ok).map(x => x.id));
    /* "tipo inválido" = caixa postal ainda antiga: o lançamento NÃO se perde, fica guardado até ela ser atualizada */
    const antigos = r.resultados.filter(x => !x.ok && x.erro === "tipo inválido");
    const ruins = r.resultados.filter(x => !x.ok && x.erro !== "tipo inválido");
    guarda.gravar("fila", fila().filter(x => !certos.has(x.id) && !ruins.some(y => y.id === x.id)));
    if (antigos.length) { aviso(`${antigos.length} lançamento(s) guardado(s) no celular (dinheiro ou foto): a caixa postal precisa ser atualizada (peça ao Claude).`, 7000); enviando = false; atualizarEstado(); return; }
    if (ruins.length) aviso(`${ruins.length} lançamento(s) recusado(s) pela caixa postal: ${ruins.map(x => x.erro).join(", ")}`, 6000);
    else aviso(`Enviado${certos.size > 1 ? "s" : ""} ✔ (${certos.size})`);
    if ((location.hash.slice(1) || "inicio") === "inicio") mostrar("inicio");
    if (fila().length) setTimeout(enviarFila, 500);
  } catch (e) {
    if (!e.semRede) aviso(e.message, 6000);
  } finally { enviando = false; atualizarEstado(); }
}
function atualizarEstado() {
  const n = fila().length, el = $("#estado-rede");
  el.innerHTML = !navigator.onLine ? `<span class="off">sem sinal</span>${n ? ` <span class="pend">${n} guardado${n > 1 ? "s" : ""}</span>` : ""}`
    : n ? `<span class="pend">${enviando ? "enviando…" : n + " a enviar"}</span>` : "";
  const s = sessao(); $("#quem").textContent = s ? `${s.nome}${s.papel === "dono" ? (visaoFunc() ? " · visão do funcionário" : " · dono") : ""}` : "Fazenda WM";
}
addEventListener("online", enviarFila);
addEventListener("offline", atualizarEstado);
setInterval(enviarFila, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { enviarFila(); } });

/* ---------------------------------------------------------------- resumo (publicado pelo notebook) */
async function carregarResumo(forcar = false) {
  const s = sessao();
  if (!s) return null;
  const cache = guarda.ler("resumo", null);
  if (!forcar && cache && Date.now() - (cache._lido || 0) < 5 * 60000) return cache;
  try {
    const r = await api("resumo", { token: s.token });
    const res = r.resumo || { vazio: true };
    res._lido = Date.now();
    guarda.gravar("resumo", res);
    return res;
  } catch (e) {
    if (cache) return cache;
    if (e.semRede) return { vazio: true, semRede: true };
    throw e;
  }
}
/* propriedade: WM (confinado) ou TR (TR - Paquetá, a pasto). Escolhida no Início. */
const PROPS = { WM: { nome: "WM", titulo: "WM (confinado)", cor: "#1f6f43" }, TR: { nome: "TR - Paquetá", titulo: "TR - Paquetá (a pasto)", cor: "#9a4f12" } };
const prop = () => { const p = guarda.ler("prop", ""); return PROPS[p] ? p : ""; };
const TIPOS_COM_PROP = ["leite", "trato", "ocorrencia", "financeiro", "foto"];
const animais = r => { const p = prop(); if (!r || !p) return []; const pp = r.propriedades && r.propriedades[p]; return pp ? (pp.animais || []) : (p === "WM" ? (r.animais || []) : []); };
/* Números da propriedade escolhida. Sem "propriedades" (caixa postal antiga), só a WM tem números — nunca mostrar
   os da WM quando a escolhida é a TR. */
const dadosProp = r => {
  const p = prop(); if (!r || !p) return null;
  if (r.propriedades && r.propriedades[p] && "producao" in r.propriedades[p]) return r.propriedades[p];
  return p === "WM" ? { animais: r.animais || [], producao: r.producao || [], alertas: r.alertas || [], financeiro: r.financeiro || null } : { animais: animais(r), producao: [], alertas: [], financeiro: null, antigo: true };
};
const rotAnimal = a => (a.codigo || a.brinco) + (a.nome ? " — " + a.nome : "");
const lactantes = r => animais(r).filter(a => a.categoria === "vaca" && a.estado !== "seca");

/* ---------------------------------------------------------------- navegação */
const TELAS = {};
function ir(tela, extra) { history.pushState({ tela }, "", "#" + tela); mostrar(tela, extra); }
async function mostrar(tela, extra) {
  window.scrollTo(0, 0);
  if (!guarda.ler("endpoint", "") && tela !== "convite") tela = "semconvite";
  else if (!sessao() && !["convite", "entrar", "semconvite"].includes(tela)) tela = "entrar";
  app.innerHTML = `<div class="carregando">Carregando…</div>`;
  try { await (TELAS[tela] || TELAS.inicio)(extra); }
  catch (e) { app.innerHTML = `<div class="erro">${esc(e.message)}</div><button class="btn larga" id="tentar">Tentar de novo</button>`; $("#tentar").onclick = () => mostrar(tela, extra); }
  atualizarEstado();
}
addEventListener("popstate", e => mostrar((e.state && e.state.tela) || "inicio"));
const voltar = () => `<button class="voltar" id="voltar">‹ Voltar</button>`;
function ligarVoltar() { const b = $("#voltar"); if (b) b.onclick = () => ir("inicio"); }

/* ---------------------------------------------------------------- telas: acesso */
TELAS.semconvite = async () => {
  app.innerHTML = `<h1>Bem-vindo</h1><div class="cartao"><p>Para usar o app, abra o <b>link de convite</b> que o Wagner mandou (WhatsApp).</p>
    <p class="sub">O link já traz o endereço da fazenda e o seu código de acesso.</p></div>`;
};

TELAS.convite = async ({ codigo } = {}) => {
  let info;
  try { info = await api("convite_info", { codigo }); }
  catch (e) { app.innerHTML = `<h1>Convite</h1><div class="erro">${esc(e.message)}</div><button class="btn larga" id="ja">Já tenho cadastro: entrar</button>`; $("#ja").onclick = () => ir("entrar"); return; }
  app.innerHTML = `<h1>Olá, ${esc(info.nome)}!</h1>
    <p class="sub">Crie seu acesso ao app de campo (WM e TR - Paquetá). Você vai entrar com o seu CPF e a senha que criar agora.</p>
    <form id="f" class="cartao" autocomplete="on">
      <label for="cpf">Seu CPF</label><input id="cpf" name="cpf" inputmode="numeric" autocomplete="username" placeholder="000.000.000-00" required>
      <label for="s1">Crie uma senha</label><input id="s1" type="password" autocomplete="new-password" minlength="6" required>
      <p class="nota">Pelo menos 6 letras ou números. Não use a mesma senha do banco.</p>
      <label for="s2">Repita a senha</label><input id="s2" type="password" autocomplete="new-password" minlength="6" required>
      <button class="btn prim larga">Criar meu acesso</button><div id="msg"></div></form>`;
  mascaraCpf($("#cpf"));
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const msg = $("#msg"); msg.innerHTML = "";
    try {
      exigir($("#s1").value === $("#s2").value, "As duas senhas não são iguais.");
      exigir($("#s1").value.length >= 6, "A senha precisa ter pelo menos 6 caracteres.");
      const r = await api("cadastrar", { codigo, cpf: $("#cpf").value, senha: $("#s1").value });
      guarda.gravar("sessao", { token: r.token, nome: r.nome, papel: r.papel });
      aviso("Acesso criado ✔"); ir("inicio");
    } catch (er) { msg.innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
  };
};

TELAS.entrar = async () => {
  app.innerHTML = `<h1>Entrar</h1>
    <form id="f" class="cartao" autocomplete="on">
      <label for="cpf">CPF</label><input id="cpf" inputmode="numeric" autocomplete="username" placeholder="000.000.000-00" required>
      <label for="senha">Senha</label><input id="senha" type="password" autocomplete="current-password" required>
      <button class="btn prim larga">Entrar</button><div id="msg"></div></form>
    <p class="sub">Esqueceu a senha? Peça ao Wagner um novo convite.</p>`;
  mascaraCpf($("#cpf"));
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const msg = $("#msg"); msg.innerHTML = "";
    try {
      const r = await api("entrar", { cpf: $("#cpf").value, senha: $("#senha").value });
      guarda.gravar("sessao", { token: r.token, nome: r.nome, papel: r.papel });
      ir("inicio"); enviarFila();
    } catch (er) { msg.innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
  };
};
function mascaraCpf(inp) {
  inp.addEventListener("input", () => {
    const d = inp.value.replace(/\D/g, "").slice(0, 11);
    inp.value = d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  });
}

/* ---------------------------------------------------------------- tela: início */
TELAS.inicio = async () => {
  const s = sessao();
  const r = await carregarResumo();
  const dono = ehDono(), previa = s.papel === "dono" && visaoFunc();
  const feitas = new Set(guarda.ler("tarefas_feitas", []));
  const semAc = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  /* na visão do funcionário, só as tarefas "para todos" (as de cada funcionário ficam com ele) */
  const tarefas = (r.tarefas || []).filter(t => t.situacao !== "feita" && (!previa || ["todos", semAc(s.nome)].includes(semAc(t.para))));
  const dp = dadosProp(r) || { producao: [], alertas: [] };
  const alertas = (previa ? dp.alertas_campo : null) || dp.alertas || [];
  const prod = (dp.producao || []).slice(-5).reverse();
  const nomeP = prop() ? PROPS[prop()].nome : "";
  app.innerHTML = `
    ${previa ? `<div class="faixa-previa">👁 Você está vendo o app <b>como o funcionário vê</b>. Os lançamentos feitos aqui são de verdade. <button type="button" class="link" id="sair-previa">Voltar à visão do dono</button></div>` : ""}
    <h1>${saudacao()}, ${esc(s.nome.split(" ")[0])}</h1>
    <div class="prop-sel">${Object.entries(PROPS).map(([k, p]) => `<button data-prop="${k}" class="${prop() === k ? "on" : ""}" style="${prop() === k ? `background:${p.cor};border-color:${p.cor};color:#fff` : `border-color:${p.cor}`}">${esc(p.nome)}</button>`).join("")}</div>
    <p class="sub">${prop() ? "Lançamentos vão para <b>" + esc(PROPS[prop()].titulo) + "</b>." : "<b>Escolha acima para qual propriedade vai lançar.</b>"}</p>
    <p class="sub">${r.gerado_em ? "Dados da fazenda atualizados em " + esc(r.gerado_em) : r.semRede ? "Sem sinal: os lançamentos ficam guardados e vão depois." : "O resumo da fazenda aparece depois que o notebook sincronizar."}</p>
    <div class="grade">
      <button class="botao-grande" data-ir="leite"><span class="ic">🥛</span><b>Leite</b><small>medição do dia</small></button>
      <button class="botao-grande" data-ir="trato"><span class="ic">🌵</span><b>Trato</b><small>palma, ração, bagaço</small></button>
      <button class="botao-grande" data-ir="ocorrencia"><span class="ic">🐄</span><b>Ocorrência</b><small>cio, parto, doente, remédio</small></button>
      <button class="botao-grande" data-ir="chuva"><span class="ic">🌧️</span><b>Chuva</b><small>pluviômetro</small></button>
      <button class="botao-grande" data-ir="batida"><span class="ic">🥣</span><b>Ração (batida)</b><small>lista de pesagem</small></button>
      <button class="botao-grande" data-animais="1"><span class="ic">📷</span><b>Animais</b><small>fotos e nomes</small></button>
    </div>
    ${dono ? `<h2>Gestão${nomeP ? " — " + esc(nomeP) : ""}</h2><div class="grade">
      <button class="botao-grande" data-aba-c="rebanho"><span class="ic">🐮</span><b>Rebanho</b><small>animais e fichas</small></button>
      <button class="botao-grande" data-aba-c="leite"><span class="ic">📈</span><b>Leite</b><small>gráficos e qualidade</small></button>
      <button class="botao-grande" data-aba-c="dinheiro"><span class="ic">💰</span><b>Financeiro</b><small>mês, contas, gráficos</small></button>
      <button class="botao-grande" data-ir="dinheiro"><span class="ic">✍️</span><b>Lançar dinheiro</b><small>gasto ou venda, sem sinal também</small></button>
      <button class="botao-grande" data-aba-c="resumo"><span class="ic">📊</span><b>Painel</b><small>resumo, avisos, índices</small></button>
      <button class="botao-grande" data-ir="comprovante"><span class="ic">🧾</span><b>Comprovante</b><small>foto ou PDF de pagamento</small></button>
      <button class="botao-grande" data-ir="ajustes"><span class="ic">⚙️</span><b>Avisos</b><small>e-mail e Telegram</small></button>
    </div>` : ""}
    ${fila().length ? `<div class="cartao" style="margin-top:12px"><b>${fila().length} lançamento(s) guardado(s) neste celular</b><p class="sub">Vão sozinhos quando tiver sinal.</p><button class="btn peq" id="enviar-ja">Enviar agora</button></div>` : ""}
    <h2>Minhas tarefas</h2>
    <div class="cartao">${tarefas.length ? tarefas.map(t => `<div class="tarefa ${feitas.has(t.id) ? "feita" : ""}"><div><b>${esc(t.texto)}</b><small class="sub">${t.prazo ? "até " + esc(t.prazo) : ""}${dono && t.para ? " · " + esc(t.para) : ""}</small></div>
      ${feitas.has(t.id) ? `<small class="sub">feita ✔</small>` : `<button class="btn peq" data-concluir="${esc(t.id)}">Concluir</button>`}</div>`).join("") : `<p class="sub">Nenhuma tarefa.</p>`}</div>
    <h2>Avisos${nomeP ? " — " + esc(nomeP) : ""}</h2>
    <div class="cartao">${alertas.length ? alertas.map(a => `<div class="alerta"><span class="ponto p-${esc(a.nivel || "azul")}"></span><div><b>${esc(a.titulo)}</b><small>${esc(a.detalhe || "")}</small></div></div>`).join("") : `<p class="sub">Nada para avisar.</p>`}</div>
    ${prod.length ? `<h2>Leite dos últimos dias${nomeP ? " — " + esc(nomeP) : ""}</h2><div class="cartao"><table class="tab">${prod.map(p => `<tr><td>${esc(p.data)}</td><td class="n"><b>${p.litros != null ? esc(virgula(p.litros)) + " L" : esc(virgula(p.kg)) + " kg (leiteiro)"}</b></td></tr>`).join("")}</table></div>` : ""}
    ${dono && dp.financeiro ? `<h2>Dinheiro — ${esc(nomeP)} (${esc(dp.financeiro.mes || "")})</h2><div class="cartao">${(dp.financeiro.linhas || []).map(l => `<div class="resumo-linha"><span>${esc(l[0])}</span><b>${esc(l[1])}</b></div>`).join("")}</div>` : ""}
    ${dono && dp.antigo ? `<p class="sub">Os números da ${esc(nomeP)} aparecem depois que a caixa postal for atualizada (versão 1.3).</p>` : ""}
    <div class="rodape"><button id="atualizar">Atualizar</button> · <button id="aparencia">Aparência</button> · <button id="sair">Sair</button>${s.papel === "dono" ? `<br><button id="previa">${previa ? "Voltar à visão do dono" : "👁 Ver como funcionário"}</button>` : ""}<br>versão ${VERSAO}</div>`;
  $$("[data-ir]").forEach(b => b.onclick = () => ir(b.dataset.ir));
  $$("[data-animais]").forEach(b => b.onclick = () => { if (!prop()) return aviso("Escolha a propriedade acima."); guarda.gravar("fotos_volta", "animais"); ir("animais"); });
  $$("[data-aba-c]").forEach(b => b.onclick = () => { if (!prop()) return aviso("Escolha a propriedade acima."); guarda.gravar("consulta_aba", b.dataset.abaC); ir("consulta"); });
  const trocaPrevia = () => { guarda.gravar("visao_func", !visaoFunc()); aviso(visaoFunc() ? "Agora você vê o app como o funcionário." : "De volta à visão do dono."); mostrar("inicio"); };
  const bp = $("#previa"); if (bp) bp.onclick = trocaPrevia;
  const sp = $("#sair-previa"); if (sp) sp.onclick = trocaPrevia;
  $$("[data-prop]").forEach(b => b.onclick = () => { guarda.gravar("prop", b.dataset.prop); mostrar("inicio"); });
  $$("[data-concluir]").forEach(b => b.onclick = () => {
    const t = tarefas.find(x => x.id === b.dataset.concluir);
    if (!confirm(`Marcar como feita: "${t.texto}"?`)) return;
    enfileirar("tarefa_concluida", { tarefa_id: t.id, texto: t.texto, data: hoje() });
    guarda.gravar("tarefas_feitas", [...feitas, t.id]); mostrar("inicio");
  });
  const ej = $("#enviar-ja"); if (ej) ej.onclick = () => { enviarFila(); aviso(navigator.onLine ? "Enviando…" : "Ainda sem sinal."); };
  $("#atualizar").onclick = async () => { await carregarResumo(true); mostrar("inicio"); };
  $("#sair").onclick = () => sair(true);
  $("#aparencia").onclick = () => ir("aparencia");
};
/* ---------------------------------------------------------------- consulta do dono (só leitura) */
const GRUPOS_C = { lactacao: "Em lactação", seca: "Secas", indefinida: "Vacas sem situação", novilhas: "Novilhas", bezerras: "Bezerras", bezerros: "Bezerros", garrotes: "Garrotes", touros: "Touros", bois: "Bois", machos: "Touro e garrotes", outros: "Outros", planejada: "A chegar" };
const MARCAS_C = { preparto: "Pré-parto", prenhes: "Prenhes", cobertas: "Cobertas", vazias: "Vazias", abertas: "Paridas sem serviço", descarte: "Descarte" };
const noFiltroC = (a, f) => f === "todos" || a.grupo === f || (a.tags || []).includes(f);
const prazoC = n => n == null ? "" : n === 0 ? " (hoje)" : n > 0 ? ` (em ${n} d)` : ` (há ${-n} d)`;
/* WhatsApp só para celular (11 dígitos com 9 na 3ª posição, depois de tirar o 55) */
function zapC(t) { let d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d.length === 11 && d[2] === "9" ? "https://wa.me/55" + d : ""; }
const real = v => v == null || v === "" ? "—" : "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num1 = (v, d = 1) => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d });
const linhaR = (k, v) => `<div class="resumo-linha"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
const tabC = (linhas, cols, vazio = "Nada registrado.") => !linhas || !linhas.length ? `<p class="sub">${vazio}</p>` :
  `<div class="rolagem"><table class="tab"><tr>${cols.map(c => `<th>${esc(c[1])}</th>`).join("")}</tr>${linhas.map(l => `<tr>${cols.map(c => `<td>${esc(l[c[0]] ?? "")}</td>`).join("")}</tr>`).join("")}</table></div>`;
const barras = (pts, unid, maxFixo = 0) => { const max = Math.max(...pts.map(p => p.v || 0), maxFixo, 1); return `<div class="barras">${pts.map(p => `<div class="barra-l"><span>${esc(p.r)}</span><i style="width:${Math.round((p.v || 0) / max * 100)}%"></i><b>${p.v == null ? "—" : esc(num1(p.v)) + unid}</b></div>`).join("")}</div>`; };
function blocoQualidadeC(q) {
  if (!q || !(q.meses || []).length) return "";
  const v = (m, k, d) => m[k] == null ? "—" : num1(m[k], d) + ((m.fora || []).includes(k) ? " ✖" : "");
  return `<h2>Qualidade do leite (laticínio)</h2><div class="cartao">${tabC(q.meses.slice(0, 6).map(m => ({ mes: m.mes, ccs: v(m, "ccs_mil", 0), cbt: v(m, "cbt_mil", 0), gord: v(m, "gordura_pct", 2), prot: v(m, "proteina_pct", 2), geo: m.geo_ccs != null ? num1(m.geo_ccs, 0) : "—" })), [["mes", "Mês"], ["ccs", "CCS mil"], ["cbt", "CBT mil"], ["gord", "Gord. %"], ["prot", "Prot. %"], ["geo", "CCS 3 m"]])}
    <p class="nota">✖ = fora da meta (IN 76/77). "CCS 3 m" = média geométrica de 3 meses, a conta da norma.</p>
    ${(q.ccs_altas || []).length ? `<b>Vacas com CCS acima de ${esc(num1(q.meta_ccs_vaca, 0))} mil</b>${q.ccs_altas.map(x => linhaR(x.codigo, num1(x.ccs_mil, 0) + " mil · " + x.data_br)).join("")}<p class="nota">Provável mastite subclínica: CMT e veterinário.</p>` : ""}</div>`;
}
function blocoConcentradoC(k) {
  if (!k || !(k.vacas || []).length) return "";
  const lo = k.lote || {};
  return `<h2>Ração na ordenha (${esc(k.ini)} a ${esc(k.fim)})</h2><div class="cartao">${linhaR("Lote", `${num1(lo.kg_dia)} kg/dia · ${num1(lo.kg_vaca_dia)} kg/vaca`)}${linhaR("Leite por kg de ração", lo.litros_por_kg != null ? num1(lo.litros_por_kg, 2) + " L" : "—")}
    ${tabC(k.vacas.map(x => ({ v: x.codigo, l: num1(x.litros_dia), k: num1(x.kg_dia), r: x.litros_por_kg != null ? num1(x.litros_por_kg, 2) : "—" })), [["v", "Vaca"], ["l", "L/dia"], ["k", "kg/dia"], ["r", "L por kg"]])}</div>`;
}
/* v1.8.0: leite dia a dia em escadinha (total do dia → manhã/tarde → cada vaca). Números do notebook
   (leite.py leite_dias_detalhe); aqui só se mostra. Vaca não medida fica com "—". */
const litrosC = v => v == null ? "—" : num1(v, Number.isInteger(+v) ? 0 : 1) + " L";
const SEMANA_C = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const semanaC = iso => SEMANA_C[new Date(iso + "T12:00:00").getDay()];
function detalheDiaC(x) {
  const varios = x.ordenhas.length > 1, lotes = x.ordenhas.some(o => o.lotes.length > 1);
  const obs = x.ordenhas.flatMap(o => o.lotes.flatMap(l => l.obs.map(t => `${o.nome}${lotes ? " · " + l.lote_nome : ""}: ${t}`)));
  const parc = x.ordenhas.flatMap(o => o.lotes.filter(l => l.total && Math.abs(l.total - l.soma_vacas) >= 0.05).map(l => `${o.nome}: ${litrosC(l.total)} no total${l.vacas_medidas ? `, ${litrosC(l.soma_vacas)} medidos por vaca` : ", sem medir por vaca"}`));
  const dest = x.ordenhas.flatMap(o => o.lotes.filter(l => l.descartado_l || l.bezerras_l).map(l => `${o.nome}: ${[l.descartado_l ? "descartado " + litrosC(l.descartado_l) : "", l.bezerras_l ? "bezerras " + litrosC(l.bezerras_l) : ""].filter(Boolean).join(" · ")}`));
  return `<div class="dia-total"><span>Total do dia</span><b>${litrosC(x.total)}</b></div>
    ${x.parcial ? `<p class="atrasado">Parcial: falta ${esc(x.faltam.join(" e "))}</p>` : ""}
    ${x.ordenhas.map(o => linhaR(o.nome + (o.lotes.length > 1 ? " (" + o.lotes.map(l => l.lote_nome + " " + litrosC(l.total)).join(" · ") + ")" : ""), litrosC(o.total))).join("")}
    ${linhaR("Média por vaca", x.media_vaca != null ? litrosC(x.media_vaca) + " (" + x.vacas_dia + " vacas)" : x.parcial ? "sai com o dia completo" : "—")}
    ${x.individual ? `<b class="dia-sub">Por vaca</b><div class="rolagem"><table class="tab tab-dia"><tr><th>Vaca</th>${x.cods.map(c => `<th class="n">${esc(x.nomes_ordenha[c])}</th>`).join("")}${varios ? `<th class="n">Dia</th>` : ""}</tr>${x.vacas.map(v => `<tr data-ficha="${esc(v.brinco)}"><td><b>${esc(v.codigo)}</b>${v.nome ? " " + esc(v.nome) : ""}${v.situacoes.length ? `<small class="sub" style="display:block">${esc(v.situacoes.join(" · "))}</small>` : ""}</td>${x.cods.map(c => `<td class="n">${v.por_ordenha[c] != null ? litrosC(v.por_ordenha[c]) : "—"}</td>`).join("")}${varios ? `<td class="n"><b>${litrosC(v.total)}</b></td>` : ""}</tr>`).join("")}</table></div>` : `<p class="sub">Neste dia o leite foi lançado só no total (sem medir vaca por vaca).</p>`}
    ${parc.length ? `<p class="nota">Nem todas as vacas medidas — ${esc(parc.join(" · "))}.</p>` : ""}
    ${dest.length ? `<p class="nota">Destino: ${esc(dest.join(" · "))}</p>` : ""}
    ${obs.length ? `<p class="nota"><b>Obs.:</b> ${esc(obs.join(" · "))}</p>` : ""}`;
}
function blocoDiaC(dias) {
  if (!dias.length) return "";
  const pedido = guarda.ler("leite_dia", "");
  const sel = dias.find(x => x.d === pedido) || dias[0], i = dias.indexOf(sel);
  const ant = dias[i + 1], prox = dias[i - 1];
  const resumoO = x => x.ordenhas.map(o => o.nome.slice(0, 1) + " " + litrosC(o.total)).join(" · ");
  return `<h2>Leite do dia</h2><div class="cartao">
    <div class="dia-nav"><button class="btn peq" ${ant ? `data-dia="${ant.d}"` : "disabled"}>‹</button><input type="date" id="dia-c" value="${sel.d}" min="${dias[dias.length - 1].d}" max="${dias[0].d}"><button class="btn peq" ${prox ? `data-dia="${prox.d}"` : "disabled"}>›</button></div>
    <p class="sub" style="text-align:center">${esc(semanaC(sel.d))}, ${brData(sel.d)}${pedido && pedido !== sel.d ? ` · sem leite em ${brData(pedido)}` : ""}</p>
    ${detalheDiaC(sel)}</div>
    <h2>Outros dias</h2><div class="cartao">${dias.slice(0, guarda.ler("leite_dias_n", 15)).filter(x => x.d !== sel.d).map(x => `<details class="dia"><summary><span>${esc(semanaC(x.d))} ${brData(x.d).slice(0, 5)}</span><b>${litrosC(x.total)}</b><small>${esc(resumoO(x))}${x.parcial ? " · parcial" : ""}</small></summary>${detalheDiaC(x)}</details>`).join("")}
    ${dias.length > guarda.ler("leite_dias_n", 15) ? `<button class="btn peq" id="dias-mais">Ver mais dias</button>` : ""}
    <p class="nota">Toque num dia para abrir manhã, tarde e cada vaca.</p></div>`;
}
function ligarDiaC(dias) {
  const di = $("#dia-c"); if (di) di.onchange = () => { if (di.value) { guarda.gravar("leite_dia", di.value); TELAS.consulta(); } };
  $$("[data-dia]").forEach(b => b.onclick = () => { guarda.gravar("leite_dia", b.dataset.dia); TELAS.consulta(); });
  const dm = $("#dias-mais"); if (dm) dm.onclick = () => { guarda.gravar("leite_dias_n", guarda.ler("leite_dias_n", 15) + 30); TELAS.consulta(); };
}
/* v1.9.0: prestação do leite (só dono). Leite da WM e do Bob vendidos juntos ao queijeiro, nota única.
   A conta é a mesma do notebook (prestacao_leite.py): coleta do dia X = tarde de X-1 + manhã de X; WM exata
   (medido − o que não foi); Bob = nota − WM; WM recebe litros × preço e o Bob o resto. O notebook refaz ao registrar.
   Vai pela fila como "financeiro" (lado "prestacao"): só o dono, sem mudar a caixa postal. */
const difC = v => v == null || v === "" ? "—" : Math.abs(+v) < 0.05 ? "igual" : `${+v > 0 ? "+" : "−"}${num1(Math.abs(+v))} L ${+v > 0 ? "a maior" : "a menor"}`;
const isoMais = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
function calcPrest(pz, col, nao, preco, valorNota) {
  const dias = Object.keys(col).filter(d => col[d] != null).sort().map(d => {
    const k = (pz.coletas || {})[d] || { wm_medido: 0, wm_desconto: 0, wm_partes: [], tr_informado: null };
    const desc = nao[d] != null ? nao[d] : k.wm_desconto;
    const wm = Math.round((k.wm_medido - desc) * 100) / 100, bob = Math.round((col[d] - wm) * 100) / 100;
    const dif = k.tr_informado != null ? Math.round((bob - k.tr_informado) * 100) / 100 : null;
    const av = [wm < 0 ? "desconto maior que o medido" : "", bob < 0 ? "queijeiro considerou MENOS que o leite da WM — conferir" : "", k.tr_informado == null ? "sem medição da TR" : ""].filter(Boolean).join("; ");
    return { d, col: col[d], medido: k.wm_medido, desc, partes: k.wm_partes, wm, bob, inf: k.tr_informado, dif, av };
  });
  const tot = dias.reduce((a, x) => a + x.col, 0), wmT = dias.reduce((a, x) => a + x.wm, 0);
  const com = dias.filter(x => x.inf != null);
  const valorCalc = Math.round(tot * preco * 100) / 100, valor = valorNota != null ? valorNota : valorCalc;
  const vWm = Math.round(wmT * preco * 100) / 100;
  return { dias, tot, wmT, bobT: tot - wmT, infT: com.length ? com.reduce((a, x) => a + x.inf, 0) : null,
    difT: com.length ? com.reduce((a, x) => a + x.dif, 0) : null, nCom: com.length, valorCalc, valor, vWm, vBob: Math.round((valor - vWm) * 100) / 100,
    ruim: dias.some(x => x.wm < 0 || x.bob < 0), avNota: valorNota != null && Math.abs(valorNota - valorCalc) >= 0.05 };
}
TELAS.prestacao = async () => {
  if (!ehDono()) return ir("inicio");
  if (!prop()) return escolherProp(() => mostrar("prestacao"));
  const { c } = await dadosConsulta();
  const pz = c.prestacao || {};
  if (pz.erro) throw new Error(pz.erro);
  const st = guarda.ler("prest_rascunho", null) || { inicio: pz.proximo_inicio || isoMais(hoje(), -7), n: 7, col: {}, nao: {}, preco: pz.preco != null ? String(pz.preco).replace(".", ",") : "", valor: "", comprador: (pz.compradores[0] || {}).id || "", receb: "eliesio", pag: "", obs: "" };
  const datas = Array.from({ length: st.n }, (_, i) => isoMais(st.inicio, i)).filter(x => x <= hoje());
  const ocupado = d => (pz.ocupados || []).some(([a, b]) => d >= a && d <= b);
  app.innerHTML = `${voltar()}<h1>Prestação do leite</h1>
    <p class="sub">Nota única do queijeiro com o leite da <b>WM</b> e do <b>Bob</b>. Digite o que ele considerou em cada dia.</p>
    <form id="pf" class="cartao" novalidate>
      <label>Comprador</label><select name="comprador">${(pz.compradores || []).map(x => `<option value="${esc(x.id)}" ${st.comprador === x.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select>
      <label>Preço por litro (R$)</label><input name="preco" inputmode="decimal" value="${esc(st.preco)}">
      <div class="linha-2"><div><label>1º dia da nota</label><input type="date" name="inicio" value="${st.inicio}" max="${hoje()}"></div><div><label>Dias</label><select name="n">${[7, 8, 14, 15].map(n => `<option ${st.n === n ? "selected" : ""}>${n}</option>`).join("")}</select></div></div>
      <table class="tab tab-dia"><tr><th>Dia</th><th class="n">Queijeiro (L)</th><th class="n">WM não foi (L)</th></tr>
        ${datas.map(d => `<tr><td>${esc(semanaC(d))} ${brData(d).slice(0, 5)}${ocupado(d) ? ` <small class="atrasado">já prestado</small>` : ""}</td><td class="n"><input name="c_${d}" inputmode="decimal" style="width:80px;text-align:right;margin:0" value="${esc(st.col[d] ?? "")}"></td><td class="n"><input name="n_${d}" inputmode="decimal" style="width:80px;text-align:right;margin:0" placeholder="${num1(((pz.coletas || {})[d] || {}).wm_desconto || 0)}" value="${esc(st.nao[d] ?? "")}"></td></tr>`).join("")}</table>
      <p class="nota">"WM não foi": leite da WM para bezerros, casa, Eliésio ou descarte. Em branco = o que já está lançado (número cinza). A coleta de um dia leva a tarde do dia anterior + a manhã do dia.</p>
      <label>Valor total da nota (R$)</label><input name="valor" inputmode="decimal" value="${esc(st.valor)}" placeholder="em branco = litros × preço">
      <label>Quem recebeu o dinheiro</label>${radios("receb", Object.entries(pz.receb || {}), st.receb)}
      <label>Data do pagamento</label><input type="date" name="pag" value="${esc(st.pag)}" max="${hoje()}">
      <label>Observação</label><input name="obs" value="${esc(st.obs)}">
      <button class="btn prim larga" id="p-conf">Conferir a divisão</button><button type="button" class="btn larga" id="p-limpar" style="margin-top:8px">Limpar</button>
    </form><div id="p-res"></div>`;
  ligarVoltar();
  const f = $("#pf");
  const nume = t => { const x = String(t || "").trim().replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."); return x === "" ? null : Number(x); };
  const ler = () => {
    st.comprador = val(f, "comprador"); st.preco = val(f, "preco"); st.valor = val(f, "valor"); st.receb = marcado(f, "receb") || st.receb; st.pag = val(f, "pag"); st.obs = val(f, "obs");
    datas.forEach(d => { st.col[d] = val(f, "c_" + d); st.nao[d] = val(f, "n_" + d); });
    guarda.gravar("prest_rascunho", st);
  };
  f.inicio.onchange = () => { ler(); if (f.inicio.value) { st.inicio = f.inicio.value; guarda.gravar("prest_rascunho", st); } TELAS.prestacao(); };
  f.n.onchange = () => { ler(); st.n = +f.n.value; guarda.gravar("prest_rascunho", st); TELAS.prestacao(); };
  $("#p-limpar").onclick = () => { guarda.gravar("prest_rascunho", null); TELAS.prestacao(); };
  f.onsubmit = e => {
    e.preventDefault(); ler();
    const res = $("#p-res");
    try {
      const preco = nume(st.preco); exigir(preco > 0, "Informe o preço por litro.");
      const col = {}, nao = {};
      datas.forEach(d => { const v = nume(st.col[d]); if (v != null) { exigir(v >= 0 && v < 5000, `Litros inválidos em ${brData(d)}.`); exigir(!ocupado(d), `${brData(d)} já está numa prestação registrada.`); col[d] = v; } const z = nume(st.nao[d]); if (z != null) nao[d] = z; });
      exigir(Object.keys(col).length, "Digite o leite que o queijeiro considerou em pelo menos um dia.");
      exigir(st.receb, "Diga quem recebeu o dinheiro.");
      const valorNota = nume(st.valor);
      const r = calcPrest(pz, col, nao, preco, valorNota);
      const recebeuTxt = st.receb === "wagner" ? `você fica devendo ${real(r.vBob)} ao Bob` : r.vWm > 0 ? `o Bob fica devendo ${real(r.vWm)} a você` : "";
      res.innerHTML = `<h2>Divisão</h2><div class="cartao">
        <div class="dia-total"><span>Total da nota</span><b>${real(r.valor)}</b></div><p class="sub">${num1(r.tot)} L × ${real(preco)}</p>
        ${linhaR("WM — Wagner (" + num1(r.wmT) + " L)", real(r.vWm))}${linhaR("TR — Dr. Bob (" + num1(r.bobT) + " L)", real(r.vBob))}
        ${linhaR("Bob: queijeiro × Eliésio", r.difT == null ? "sem medição" : difC(r.difT))}
        ${r.avNota ? `<p class="atrasado">A nota diz ${real(valorNota)}, mas ${num1(r.tot)} L × preço = ${real(r.valorCalc)}. A divisão usa o valor da nota.</p>` : ""}
        <b class="dia-sub">Dia a dia</b>${tabC(r.dias.map(x => ({ d: semanaC(x.d) + " " + brData(x.d).slice(0, 5), c: num1(x.col), w: num1(x.wm), b: num1(x.bob), e: x.inf == null ? "—" : num1(x.inf), f: difC(x.dif) })), [["d", "Dia"], ["c", "Queij."], ["w", "WM"], ["b", "Bob"], ["e", "Eliésio"], ["f", "Dif. Bob"]])}
        ${r.dias.filter(x => x.partes.length || x.av).map(x => `<p class="nota">${brData(x.d).slice(0, 5)}: ${esc([x.partes.join(" · "), x.desc ? "não foi " + num1(x.desc) + " L" : "", x.av].filter(Boolean).join(" — "))}</p>`).join("")}
        <p class="nota">Ao registrar, o notebook lança a receita da WM e da TR${recebeuTxt ? " e, no acerto, " + recebeuTxt : ""}.</p>
        ${r.ruim ? `<div class="erro">Há dia com leite negativo. Confira a nota antes de enviar.</div>` : `<button class="btn prim larga" id="p-env">Confirmar e enviar</button>`}</div>`;
      res.scrollIntoView({ behavior: "smooth" });
      const b = $("#p-env");
      if (b) b.onclick = () => {
        const br2 = d => brData(d);
        const dados = { lado: "prestacao", data: st.pag || datas.filter(d => col[d] != null).slice(-1)[0], dias: Object.keys(col).sort().map(d => `${br2(d)}=${col[d]}`).join(";"),
          nao_foi: Object.keys(nao).sort().map(d => `${br2(d)}=${nao[d]}`).join(";"), preco: String(preco), valor: valorNota != null ? String(valorNota) : "",
          comprador: st.comprador, recebido_por: st.receb, obs: st.obs, valor_wm: String(r.vWm), valor_tr: String(r.vBob), categoria_nome: "prestação do leite" };
        try { enfileirar("financeiro", dados); } catch (er) { aviso(er.message, 6000); return; }
        guarda.gravar("prest_rascunho", null);
        app.innerHTML = `<div class="ok"><b>${navigator.onLine ? "Enviando…" : "Guardado no celular."}</b><p>O notebook registra a prestação quando sincronizar (e lança as receitas e o acerto). Ela aparece em Consulta → Prestação depois disso.</p></div>
          <div class="linha-botoes"><button class="btn prim" id="inicio">Início</button></div>`;
        $("#inicio").onclick = () => ir("inicio");
      };
    } catch (er) { res.innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
  };
};
async function dadosConsulta() {
  if (!ehDono()) throw new Error(visaoFunc() ? "Na visão do funcionário a consulta não aparece. Volte à visão do dono no Início." : "A consulta é só para o dono.");
  if (!prop()) throw new Error("Escolha a propriedade no Início.");
  const r = await carregarResumo();
  const dp = dadosProp(r);
  if (!dp || !dp.consulta) throw new Error(dp && dp.antigo ? "A caixa postal ainda é a versão antiga. Peça ao Claude para atualizar a caixa postal (1.3)." : "A consulta aparece depois que o notebook sincronizar.");
  return { r, c: dp.consulta };
}
TELAS.consulta = async () => {
  const { r, c } = await dadosConsulta();
  const aba = guarda.ler("consulta_aba", "resumo");
  const ABAS = [["resumo", "Resumo"], ["rebanho", "Rebanho"], ["leite", "Leite"], ["dinheiro", "Dinheiro"], c.estoque ? ["estoque", "Estoque"] : ["gestao", "Acerto"], ...(c.prestacao ? [["prestacao", "Prestação"]] : []), ...(c.contatos ? [["contatos", "Contatos"]] : [])];
  const p = PROPS[prop()];
  let corpo = "";
  if (aba === "resumo") {
    const k = c.kpis || {};
    corpo = `<div class="cartao">${linhaR("Animais", k.animais ?? "—")}${linhaR("Vacas em lactação", k.lactacao ?? "—")}${linhaR("Último leite", k.ultimo_dia ? k.ultimo_dia + " — " + num1(k.ultimo_litros) + " L" : "—")}${linhaR("Média 7 dias", k.media7 != null ? num1(k.media7) + " L/dia" : "—")}${linhaR("Receita do mês", real(k.receita_mes))}${linhaR("Custo operacional do mês", real(k.coe_mes))}</div>
      <h2>Avisos</h2><div class="cartao">${(c.alertas || []).length ? c.alertas.map(a => `<div class="alerta"><span class="ponto p-${esc(a.nivel || "azul")}"></span><div><b>${esc(a.titulo)}${a.data ? " · " + esc(a.data) : ""}</b><small>${esc(a.detalhe || "")}</small></div></div>`).join("") : `<p class="sub">Nada para avisar.</p>`}</div>
      ${(c.indices_lista || []).length ? [...new Set(c.indices_lista.map(x => x.grupo))].map(g => `<h2>Índices — ${esc(g)}</h2><div class="cartao">${c.indices_lista.filter(x => x.grupo === g).map(x => `<div class="resumo-linha"><span>${esc(x.nome)}<small class="sub" style="display:block">${esc(x.base)}${x.pequena ? " · base pequena" : ""}</small></span><b>${x.valor == null ? "—" : esc(num1(x.valor, ["%", "dias"].includes(x.unidade) ? 0 : 1)) + (x.unidade === "%" ? "%" : x.unidade ? " " + esc(x.unidade) : "")}</b></div>`).join("")}</div>`).join("") + `<p class="nota">A conta de cada índice está na Central (Rebanho). Com poucos animais, os números mudam muito a cada evento.</p>` : c.indices ? `<h2>Índices reprodutivos</h2><div class="cartao">${linhaR("Intervalo entre partos", c.indices.iep_dias ? num1(c.indices.iep_dias, 0) + " dias" : "—")}${linhaR("Prenhez nos diagnósticos", c.indices.taxa_prenhez != null ? num1(c.indices.taxa_prenhez, 0) + "%" : "—")}${linhaR("Idade ao 1º parto", c.indices.idade_1parto_meses ? num1(c.indices.idade_1parto_meses) + " meses" : "—")}</div>` : ""}`;
  } else if (aba === "rebanho") {
    const f = guarda.ler("consulta_grupo", "todos"), b = guarda.ler("consulta_busca", "");
    const cont = {}; (c.rebanho || []).forEach(a => { cont[a.grupo] = (cont[a.grupo] || 0) + 1; (a.tags || []).forEach(t => cont[t] = (cont[t] || 0) + 1); });
    const sa = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const lista = (c.rebanho || []).filter(a => noFiltroC(a, f) && (!b || sa(`${a.brinco} ${a.codigo} ${a.nome} ${a.mae || ""}`).includes(sa(b))));
    corpo = `<input id="busca-c" placeholder="Brinco, nome ou mãe" value="${esc(b)}">
      <div class="chips"><button data-g="todos" class="${f === "todos" ? "on" : ""}">Todos ${(c.rebanho || []).length}</button>${Object.entries(GRUPOS_C).filter(([g]) => cont[g]).map(([g, n]) => `<button data-g="${g}" class="${f === g ? "on" : ""}">${n} ${cont[g]}</button>`).join("")}</div>
      ${Object.keys(MARCAS_C).some(g => cont[g]) ? `<div class="chips"><span class="sub">Reprodução:</span>${Object.entries(MARCAS_C).filter(([g]) => cont[g]).map(([g, n]) => `<button data-g="${g}" class="${f === g ? "on" : ""}">${n} ${cont[g]}</button>`).join("")}</div>` : ""}
      <div class="cartao">${lista.length ? lista.map(a => `<button class="item-animal" data-ficha="${esc(a.brinco)}">${miniCapa(a)}<div><b>${esc(a.codigo)}${a.nome ? " " + esc(a.nome) : ""}</b><small>${esc([a.fisico ? "brinco " + a.fisico : "sem brinco", a.categoria, GRUPOS_C[a.grupo] && a.grupo !== "novilhas" && a.grupo !== "bezerras" && a.grupo !== "bezerros" ? GRUPOS_C[a.grupo] : "", a.n_lact ? a.n_lact + "ª lact." : "", a.del != null ? "DEL " + a.del : "", a.dea != null ? "DEA " + a.dea + (c.meta_dea && a.dea > c.meta_dea ? " ●" : "") : "", a.mae ? "mãe " + a.mae : ""].filter(Boolean).join(" · "))}</small>${a.repro === "prenhe" ? `<small>Prenhe${a.dias_gestacao != null ? " há " + a.dias_gestacao + " d" : ""}${a.parto_previsto ? " · parto " + esc(a.parto_previsto) + esc(prazoC(a.dias_parto)) : ""}</small>` : a.repro === "coberta" ? `<small>Coberta — aguardando diagnóstico</small>` : a.repro === "vazia" ? `<small>Vazia</small>` : ""}${a.proximo ? `<small class="${a.proximo.atrasado ? "atrasado" : ""}">${esc(a.proximo.data)} · ${esc(a.proximo.tipo)}${esc(prazoC(a.dias_prox))}</small>` : ""}${a.carencia_ate ? `<small class="atrasado">Leite em carência até ${esc(a.carencia_ate)}</small>` : ""}${a.descarte_previsto ? `<small class="atrasado">Descarte previsto ${esc(a.descarte_previsto)}${a.descarte_motivo ? " — " + esc(a.descarte_motivo) : ""}</small>` : ""}${a.meta_peso != null ? `<small class="${a.abaixo_meta ? "atrasado" : ""}">${a.peso != null ? esc(num1(a.peso, 0)) + " kg · " : ""}meta ${esc(num1(a.meta_peso, 0))} kg (${a.pct_meta}%)</small>` : ""}</div><span class="lado">${a.media7 != null ? esc(num1(a.media7)) + " L" : a.idade_meses != null ? a.idade_meses + " m" : ""} ›</span></button>`).join("") : `<p class="sub">Nenhum animal.</p>`}</div>`;
  } else if (aba === "leite") {
    const d = (c.leite && c.leite.diario) || [];
    const per = guarda.ler("leite_periodo", 30);
    const pts = d.map(x => ({ d: x.d, v: x.litros != null ? x.litros : x.kg })).filter(x => x.v != null).slice(-per);
    const ini = pts.length ? pts[0].d : "";
    const mcs = ((c.leite && c.leite.marcos) || []).filter(m => m.d >= ini);
    const vals = pts.map(x => x.v), med = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    corpo = `${blocoDiaC((c.leite && c.leite.dias) || [])}<h2>Leite por dia</h2><div class="cartao"><div class="chips">${[[15, "15 dias"], [30, "30 dias"], [60, "60 dias"], [90, "90 dias"]].map(([n, t]) => `<button data-per="${n}" class="${per === n ? "on" : ""}">${t}</button>`).join("")}</div>
      ${pts.length ? graficoLinha(pts, mcs) + `<div class="resumo-linha"><span>Média no período</span><b>${num1(med)} por dia</b></div><div class="resumo-linha"><span>Maior · menor dia</span><b>${num1(Math.max(...vals))} · ${num1(Math.min(...vals))}</b></div>
      <p class="nota">Linha cheia: litros do dia (quando só há a pesagem do leiteiro, os kg). Tracejada: média de 7 dias.${mcs.length ? " Números no gráfico = marcos de manejo (lista abaixo)." : ""}</p>` : `<p class="sub">Sem leite lançado.</p>`}</div>
      ${blocoTurnosC((c.leite && c.leite.dias) || [], pts.length ? pts[0].d : "", pts.length ? pts[pts.length - 1].d : "")}
      ${mcs.length ? `<h2>Marcos de manejo no período</h2><div class="cartao">${mcs.map((m, i) => linhaR(`${i + 1}. ${brData(m.d)}`, m.txt)).join("")}</div>` : ""}
      <h2>Por mês</h2>${((c.leite && c.leite.mensal) || []).length > 1 ? `<div class="cartao">${barras(c.leite.mensal.slice(-12).map(m => ({ r: mesCurto(m.mes), v: m.media })), "")}<p class="nota">Média por dia em cada mês.</p></div>` : ""}<div class="cartao">${tabC(((c.leite && c.leite.mensal) || []).slice().reverse().map(m => ({ ...m, litros: num1(m.litros, 0), media: num1(m.media), kg: m.kg ? num1(m.kg, 0) : "—" })), [["mes", "Mês"], ["litros", "Litros"], ["media", "Média/dia"], ["kg", "Kg leiteiro"]])}</div>
      ${blocoQualidadeC(c.leite && c.leite.qualidade)}${blocoConcentradoC(c.leite && c.leite.concentrado)}
      `;
  } else if (aba === "dinheiro") {
    const fz = c.financeiro || {};
    const pend = fila().filter(x => x.tipo === "financeiro" && x.dados.propriedade === prop());
    const serie = (fz.serie || []).filter(x => x.receita || x.coe);
    corpo = `<button class="btn prim larga" id="lancar-din">✍️ Lançar gasto ou venda</button>
      ${pend.length ? `<div class="cartao" style="margin-top:10px"><b>${pend.length} lançamento(s) guardado(s) neste celular</b><p class="sub">Ainda não estão nos números abaixo: entram quando tiver sinal e o notebook sincronizar.</p>${pend.map(x => x.dados.lado === "prestacao" ? linhaR(`${brData(x.dados.data)} · prestação do leite`, "WM R$ " + x.dados.valor_wm + " · Bob R$ " + x.dados.valor_tr) : linhaR(`${brData(x.dados.data)} · ${x.dados.lado === "receita" ? "venda" : "gasto"} ${x.dados.categoria_nome || x.dados.categoria}`, "R$ " + x.dados.valor)).join("")}</div>` : ""}
      <h2>Mês ${esc(fz.rotulo || "")}</h2><div class="cartao">${fz.rotulo ? `<p class="sub">${esc(fz.rotulo)}</p>` : ""}${linhaR("Receitas", real(fz.receita))}${linhaR("Custo operacional (COE)", real(fz.coe))}${linhaR("Investimentos", real(fz.inv))}${linhaR("Resultado", real(fz.resultado))}${fz.custo_litro != null ? linhaR("Custo por litro", real(fz.custo_litro)) : ""}${fz.margem_litro != null ? linhaR("Margem por litro", real(fz.margem_litro)) : ""}${fz.custo_litro_vendido != null ? linhaR("Custo por litro vendido", real(fz.custo_litro_vendido)) : ""}${fz.ponto_equilibrio_l != null ? linhaR("Ponto de equilíbrio", num1(fz.ponto_equilibrio_l, 0) + " L (vendeu " + num1(fz.litros_vend, 0) + " L)") : ""}${fz.margem_vaca_mes != null ? linhaR("Margem do leite por vaca/mês", real(fz.margem_vaca_mes)) : ""}</div>
      ${fz.destino && (fz.destino.medido_l || fz.destino.vendido_l) ? `<h2>Destino do leite</h2><div class="cartao">${linhaR("Medido nas vacas", num1(fz.destino.medido_l, 0) + " L")}${linhaR("Vendido", num1(fz.destino.vendido_l, 0) + " L")}${linhaR("Casa", num1(fz.destino.casa_l, 0) + " L" + (fz.destino.casa_kg ? " + " + num1(fz.destino.casa_kg, 0) + " kg" : ""))}${linhaR("Bezerros", num1(fz.destino.bezerros_l, 0) + " L")}${fz.destino.sem_registro_l != null ? linhaR("Sem registro", num1(fz.destino.sem_registro_l, 0) + " L") : ""}</div>` : ""}
      ${serie.length > 1 ? `<h2>Receita × custo por mês (${esc(String(serie[0].mes).slice(-4))})</h2><div class="cartao">${graficoBarras2(serie)}<p class="nota"><span class="leg l-rec"></span> receitas &nbsp; <span class="leg l-coe"></span> custo operacional (sem investimentos)</p></div>` : ""}
      ${(fz.por_cat || []).length ? `<h2>Gastos do mês por categoria</h2><div class="cartao">${barrasR(fz.por_cat.map(x => ({ r: (((c.fin_opcoes || {}).despesa || []).find(o => o[0] === x.cat) || [0, x.nome])[1], v: x.valor })))}</div>` : ""}
      ${(fz.lancamentos || []).length ? `<h2>Lançamentos do mês</h2><div class="cartao">${fz.lancamentos.slice(0, guarda.ler("fin_todos", false) ? 200 : 10).map(x => `<div class="resumo-linha"><span>${esc(x.data_br.slice(0, 5))} · ${esc(x.descricao || x.cat)}<small class="sub" style="display:block">${esc([x.lado === "receita" ? "receita" : "despesa", x.cat, x.quem].filter(Boolean).join(" · "))}</small></span><b class="${x.lado === "receita" ? "pos" : ""}">${x.lado === "receita" ? "+" : "−"} ${esc(real(x.valor))}</b></div>`).join("")}${fz.lancamentos.length > 10 ? `<button class="btn peq" id="fin-todos">${guarda.ler("fin_todos", false) ? "Mostrar só os 10 últimos" : "Ver todos (" + fz.lancamentos.length + ")"}</button>` : ""}</div>` : ""}
      <h2>Por centro de custo</h2><div class="cartao">${(fz.por_centro || []).map(x => linhaR(x.nome || x.centro, "desp. " + real(x.desp) + (x.rec ? " · rec. " + real(x.rec) : ""))).join("") || `<p class="sub">Nada no período.</p>`}</div>
      <h2>Contas em aberto</h2><div class="cartao">${(fz.contas || []).filter(x => x.situacao !== "paga").map(x => `<div class="alerta"><span class="ponto p-${x.dias != null && x.dias < 0 ? "vermelho" : x.dias != null && x.dias <= 7 ? "amarelo" : "azul"}"></span><div><b>${x.tipo === "receber" ? "A receber" : "A pagar"} ${esc(real(x.saldo))}</b><small>${esc(x.descricao || "")}${x.pessoa ? " · " + esc(x.pessoa) : ""} · vence ${esc(x.vencimento)}</small></div></div>`).join("") || `<p class="sub">Nenhuma.</p>`}</div>
      ${(fz.fluxo || []).length ? `<h2>Fluxo de caixa</h2><div class="cartao">${tabC(fz.fluxo.slice().reverse().map(x => ({ mes: x.mes, e: real(x.entradas), s: real(x.saidas), a: real(x.acumulado) })), [["mes", "Mês"], ["e", "Entradas"], ["s", "Saídas"], ["a", "Acumulado"]])}</div>` : ""}`;
  } else if (aba === "prestacao") {
    const pz = c.prestacao || {};
    corpo = pz.erro ? `<div class="erro">${esc(pz.erro)}</div>` : `<button class="btn prim larga" id="nova-prest">✍️ Nova prestação (nota do queijeiro)</button>
      <h2>Prestações registradas</h2>${(pz.lista || []).length ? pz.lista.map(x => `<details class="dia"><summary><span>${esc(x.id)} · ${brData(x.inicio).slice(0, 5)} a ${brData(x.fim).slice(0, 5)}</span><b>${real(+(x.valor_nota || x.valor_calc))}</b><small>WM ${num1(+x.wm_l)} L ${real(+x.valor_wm)} · Bob ${num1(+x.tr_l)} L ${real(+x.valor_tr)} · Bob ${esc(difC(x.diferenca_tr_l))}</small></summary>
        ${tabC(x.dias.map(y => ({ d: brData(y.data).slice(0, 5), c: num1(+y.coletado_l), w: num1(+y.wm_l), b: num1(+y.tr_l), e: y.tr_informado_l === "" ? "—" : num1(+y.tr_informado_l), f: difC(y.diferenca_tr_l) })), [["d", "Dia"], ["c", "Queij."], ["w", "WM"], ["b", "Bob"], ["e", "Eliésio"], ["f", "Dif. Bob"]])}
        <p class="nota">Recebeu: ${esc((pz.receb || {})[x.recebido_por] || x.recebido_por)}${x.data_pagamento ? " em " + brData(x.data_pagamento) : ""}</p></details>`).join("") : `<p class="sub">Nenhuma ainda.</p>`}`;
  } else if (aba === "contatos") {
    const b = guarda.ler("contato_busca", "");
    const sa = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const lst = (c.contatos || []).filter(x => !b || sa(`${x.nome} ${x.empresa} ${x.cidade} ${x.categoria} ${x.observacao}`).includes(sa(b)));
    const fone = t => { const z = zapC(t); return `<a href="tel:${esc(String(t).replace(/[^\d+]/g, ""))}">${esc(t)}</a>${z ? ` · <a href="${z}" target="_blank" rel="noopener">WhatsApp</a>` : ""}`; };
    corpo = `<input id="busca-ct" placeholder="Nome, loja, cidade…" value="${esc(b)}">
      <div class="cartao">${lst.length ? lst.map(x => `<div class="contato"><b>${esc(x.empresa || x.nome)}</b>${x.empresa && x.nome ? `<small>${esc(x.nome)}</small>` : ""}<small>${esc([x.categoria_nome || x.categoria, x.cidade, x.propriedade && x.propriedade !== "ambas" ? x.propriedade : ""].filter(Boolean).join(" · "))}</small>
        ${x.telefone ? `<div>${fone(x.telefone)}</div>` : ""}${x.telefone2 ? `<div>${fone(x.telefone2)}</div>` : ""}${x.email ? `<div><a href="mailto:${esc(x.email)}">${esc(x.email)}</a></div>` : ""}${x.observacao ? `<small>${esc(x.observacao)}</small>` : ""}</div>`).join("") : `<p class="sub">${(c.contatos || []).length ? "Nada nesta busca." : "Nenhum contato cadastrado (cadastre na Central)."}</p>`}</div>`;
  } else if (aba === "estoque") {
    const e = c.estoque || {};
    corpo = `<div class="cartao">${(e.itens || []).map(i => `<div class="alerta"><span class="ponto p-${i.situacao === "pedir agora" ? "vermelho" : i.situacao === "pedir em breve" ? "amarelo" : "azul"}"></span><div><b>${esc(i.insumo)}</b><small>${i.saldo != null ? esc(num1(i.saldo, 0)) + " kg" : "sem saldo"}${i.dias != null ? " · dá para " + esc(num1(i.dias, 0)) + " dias" : ""} · ${esc(i.situacao)}</small></div></div>`).join("") || `<p class="sub">Sem insumos.</p>`}</div>
      ${e.pedido && e.pedido.itens && e.pedido.itens.length ? `<h2>Pedido sugerido</h2><div class="cartao">${e.pedido.itens.map(x => linhaR(x.insumo, (x.embalagens || x.qtd || "") + " " + (x.embalagem || "kg"))).join("")}${linhaR("Total", real(e.pedido.total))}</div>` : ""}`;
  } else {
    const g = c.gestao || {};
    corpo = `<h2>Acerto com o Bob</h2><div class="cartao"><p>${esc((g.acerto && g.acerto.texto) || "—")}</p></div>
      <h2>Partos recentes</h2><div class="cartao">${tabC((g.partos || []).slice().reverse(), [["data_br", "Data"], ["vaca", "Vaca"], ["detalhe", "Cria"]])}</div>
      <h2>Movimentações</h2><div class="cartao">${tabC((g.movs || []).slice().reverse(), [["data_br", "Data"], ["codigo", "Animal"], ["tipo", "Tipo"], ["observacao", "Obs."]])}</div>`;
  }
  app.innerHTML = `${voltar()}<div class="faixa-prop" style="background:${p.cor}">Consulta: <b>${esc(p.titulo)}</b></div>
    <p class="sub">Só leitura · dados de ${esc(r.gerado_em || "—")} (do notebook). Para lançar, use os botões do Início.</p>
    <div class="chips abas">${ABAS.map(([k, n]) => `<button data-aba="${k}" class="${aba === k ? "on" : ""}">${n}</button>`).join("")}</div>${corpo}`;
  ligarVoltar();
  $$("[data-aba]").forEach(x => x.onclick = () => { guarda.gravar("consulta_aba", x.dataset.aba); TELAS.consulta(); });
  $$("[data-g]").forEach(x => x.onclick = () => { guarda.gravar("consulta_grupo", x.dataset.g); TELAS.consulta(); });
  $$("[data-per]").forEach(x => x.onclick = () => { guarda.gravar("leite_periodo", Number(x.dataset.per)); TELAS.consulta(); });
  ligarDiaC((c.leite && c.leite.dias) || []);
  const ld = $("#lancar-din"); if (ld) ld.onclick = () => ir("dinheiro");
  const np = $("#nova-prest"); if (np) np.onclick = () => ir("prestacao");
  const ft = $("#fin-todos"); if (ft) ft.onclick = () => { guarda.gravar("fin_todos", !guarda.ler("fin_todos", false)); TELAS.consulta(); };
  $$("[data-ficha]").forEach(x => x.onclick = () => ir("ficha", { brinco: x.dataset.ficha }));
  limparPend(r); encherFotos(app);
  const bc = $("#busca-c"); if (bc) bc.onchange = () => { guarda.gravar("consulta_busca", bc.value.trim()); TELAS.consulta(); };
  const bt = $("#busca-ct"); if (bt) bt.onchange = () => { guarda.gravar("contato_busca", bt.value.trim()); TELAS.consulta(); };
};
/* v1.7.1: mãe e crias na ficha; tocar abre a ficha delas (só animais que estão no rebanho têm ficha) */
const idadeC = m => m == null ? "" : m < 1 ? "menos de 1 mês" : m < 24 ? m + (m === 1 ? " mês" : " meses") : Math.floor(m / 12) + " anos" + (m % 12 ? " e " + m % 12 + (m % 12 === 1 ? " mês" : " meses") : "");
function blocoFamilia(a, c) {
  if (a.mae_brinco === undefined && !a.crias_lista) return "";
  const fichas = c.fichas || {}, reb = c.rebanho || [];
  const item = (b, cod, nome, linhas) => {
    const r = reb.find(x => x.brinco === b) || { brinco: b, fotos: [] };
    const tem = !!fichas[b];
    return `<button class="item-animal" ${tem ? `data-ficha-f="${esc(b)}"` : "disabled"}>${miniCapa(r)}<div><b>${esc(cod)}${nome ? " " + esc(nome) : ""}</b>${linhas.filter(Boolean).map(l => `<small>${esc(l)}</small>`).join("")}</div><span class="lado">${tem ? "›" : ""}</span></button>`;
  };
  const mae = a.mae_brinco ? item(a.mae_brinco, a.mae || a.mae_brinco, "", [fichas[a.mae_brinco] ? "" : "fora do rebanho (sem ficha)"]) : "";
  const crias = (a.crias_lista || []).map(x => item(x.brinco, x.codigo, x.nome, [[x.categoria, x.sexo === "F" ? "fêmea" : x.sexo === "M" ? "macho" : "", x.fisico ? "brinco " + x.fisico : ""].filter(Boolean).join(" · "), [x.nascimento ? "nasceu " + x.nascimento : "", idadeC(x.idade_meses)].filter(Boolean).join(" · "), x.situacao ? "saiu: " + x.situacao : ""]));
  return `${mae ? `<h2>Mãe</h2><div class="cartao">${mae}</div>` : ""}${a.crias_lista && (a.crias_lista.length || ["vaca", "novilha", "touro"].includes(a.categoria)) ? `<h2>Crias (${a.crias_lista.length})</h2><div class="cartao">${crias.join("") || `<p class="sub">Nenhuma cria cadastrada.</p>`}</div>` : ""}`;
}
TELAS.ficha = async ({ brinco } = {}) => {
  if (fotosPend().length) await resumoFotos();
  const { r, c } = await dadosConsulta();
  brinco = brinco || guarda.ler("consulta_ficha", "");
  guarda.gravar("consulta_ficha", brinco);
  const f = (c.fichas || {})[brinco];
  if (!f) throw new Error("Ficha não encontrada nesta propriedade.");
  const a = f.cadastro || {};
  const cad = [["Código", a.codigo], ["Brinco físico", a.brinco_fisico], ["Categoria", a.categoria], ["Sexo", a.sexo === "F" ? "Fêmea" : a.sexo === "M" ? "Macho" : a.sexo], ["Raça", [a.raca, a.grau_sangue].filter(Boolean).join(" ")], ["Pelagem", a.pelagem], ["Nascimento", a.nascimento ? a.nascimento + (a.nasc_estimado ? " (estimada)" : "") : ""], ["Idade estimada", a.idade_estimada], ["Mãe", a.mae_brinco !== undefined ? "" : a.mae], ["Pai", a.pai], ["Crias", a.crias_lista ? "" : a.crias], ["Registro", a.registro], ["Origem", a.origem], ["Entrada", a.data_entrada], ["Peso", a.peso_kg && a.peso_kg + " kg"], ["ECC", a.ecc]].filter(x => x[1]);
  const anR = animais(r).find(x => x.brinco === brinco) || { brinco, fotos: f.fotos || [] };
  const fsF = fotosDoAnimal(anR);
  app.innerHTML = `<button class="voltar" id="voltar-c">‹ Consulta</button><h1>${esc(a.codigo)} ${esc(a.nome || "")}</h1>
    <p class="sub">${esc([f.estado, ...(f.linhas || [])].filter(Boolean).join(" · "))}</p>
    <button class="faixa-fotos" id="ver-fotos">${fsF.length ? fsF.map((x, i) => x.mini ? `<img class="${i ? "" : "capa"} tem" src="${esc(x.mini)}" alt="">` : `<img class="${i ? "" : "capa"}" data-foto="${esc(x.id)}_p" alt="">`).join("") : `<span class="mini-foto vazia">📷</span>`}<span>${fsF.length ? fsF.length + " de " + MAX_FOTOS + " fotos ›" : "Colocar foto ›"}</span></button>
    ${f.carne_ate ? `<div class="erro">Carência da carne até ${esc(f.carne_ate)}</div>` : ""}
    ${(f.alertas || []).length ? `<h2>Próximos passos</h2><div class="cartao">${f.alertas.map(x => `<div class="alerta"><span class="ponto p-${x.atrasado ? "vermelho" : "azul"}"></span><div><b>${esc(x.tipo)} · ${esc(x.data)}</b><small>${esc(x.texto)}</small></div></div>`).join("")}</div>` : ""}
    ${(f.leite30 || []).length ? `<h2>Leite (30 dias)</h2><div class="cartao">${barras(f.leite30.slice().reverse().map(x => ({ r: x.curta || x.data, v: x.litros })), " L")}</div>${turnosVaca(f.leite30)}` : ""}
    ${f.extrato && (f.extrato.linhas || []).length ? `<h2>Extrato do leite</h2><div class="cartao" id="ext-vaca"></div>` : ""}
    <h2>Cadastro</h2><div class="cartao">${cad.map(([k, v]) => linhaR(k, v)).join("")}${a.observacoes ? `<p class="sub">${esc(a.observacoes)}</p>` : ""}</div>
    ${blocoFamilia(a, c)}
    ${(f.lactacoes || []).length ? `<h2>Lactações</h2><div class="cartao">${tabC(f.lactacoes.map(l => ({ ...l, pl: l.pl305 != null ? num1(l.pl305, 0) + (l.pl305_tipo === "parcial" ? " parc." : "") : (l.pl305_tipo === "faltam lançamentos" ? "falta dado" : "—"), ps: l.persist != null ? l.persist + "%" : "—" })), [["n", "Nº"], ["inicio", "Início"], ["del", "DEL"], ["litros", "Litros"], ["media", "Média"], ["pl", "305 d"], ["ps", "Persist."]])}</div>` : ""}
    <h2>Reprodução</h2><div class="cartao">${tabC((f.repro || []).slice().reverse(), [["data_br", "Data"], ["evento", "Evento"], ["detalhe", "Detalhe"], ["resultado", "Resultado"]])}</div>
    <h2>Sanidade</h2><div class="cartao">${tabC((f.sanidade || []).slice().reverse(), [["data_br", "Data"], ["tipo", "Tipo"], ["produto", "Produto"], ["liberacao_leite_br", "Leite liberado"]])}</div>
    ${(f.ccs || []).length ? `<h2>CCS individual</h2><div class="cartao">${tabC(f.ccs.map(x => ({ d: x.data_br, v: num1(x.ccs, 0) + " mil" + (x.alta ? " ✖" : "") })), [["d", "Data"], ["v", "CCS"]])}</div>` : ""}
    ${(f.pesagens || []).length ? `<h2>Pesagens</h2><div class="cartao">${tabC(f.pesagens.slice().reverse(), [["data_br", "Data"], ["peso", "Kg"], ["metodo", "Método"]])}</div>` : ""}
    ${f.memoria ? `<h2>Ficha (contexto)</h2><div class="cartao pre">${esc(f.memoria.replace(/^#.*\n/, "").trim())}</div>` : ""}`;
  if ($("#ext-vaca")) extratoVaca($("#ext-vaca"), f.extrato);
  $("#voltar-c").onclick = () => ir("consulta");
  $("#ver-fotos").onclick = () => { guarda.gravar("fotos_volta", "ficha"); ir("fotos", { brinco }); };
  $$("[data-ficha-f]").forEach(x => x.onclick = () => ir("ficha", { brinco: x.dataset.fichaF }));
  encherFotos(app);
};

/* Cada ordenha da vaca (v1.11.0): manhã e tarde, mesma escala nas duas, para comparar. Só aparece se a vaca tem
   tarde lançada (lote de 1 ordenha não tem turnos). Dia "dia inteiro" fica só no total. Dados: fichas[b].leite30. */
function turnosVaca(l30) {
  if (!l30.some(x => x.tarde != null)) return "";
  const ls = l30.slice().reverse(), maxT = Math.max(...ls.map(x => Math.max(x.manha || 0, x.tarde || 0)), 1);
  const um = (k, nome) => `<h3 class="turno-tit">${nome}</h3>${barras(ls.map(x => ({ r: x.curta || x.data, v: x[k] })), " L", maxT)}`;
  return `<h2>Cada ordenha</h2><div class="cartao">${um("manha", "Manhã")}${um("tarde", "Tarde")}
    <p class="nota">Mesma escala nas duas, para comparar. "—" = sem lançamento nessa ordenha${ls.some(x => x.dia_inteiro) ? "; dia lançado como \"dia inteiro\" aparece só no total" : ""}.</p></div>`;
}

/* Extrato do leite da vaca (v1.10.0): dia a dia, só o que foi lançado; filtro 7/15/30 dias, tudo ou outro período.
   Números de leite.py extrato_leite_vaca() (último ano no resumo). */
function extratoVaca(box, ex) {
  const per = guarda.ler("extrato_per", "30");
  const menos = n => { const t = new Date(hoje() + "T12:00:00"); t.setDate(t.getDate() - (n - 1)); return t.toISOString().slice(0, 10); };
  const maisAntigo = ex.linhas[ex.linhas.length - 1].d;
  const ini = per === "outro" ? (box._ini || menos(30)) : per === "tudo" ? maisAntigo : menos(+per);
  const fim = per === "outro" ? (box._fim || hoje()) : hoje();
  const ls = ex.linhas.filter(l => l.d >= ini && l.d <= fim);
  const med = ls.filter(l => l.total != null), tot = med.reduce((s, l) => s + l.total, 0);
  const rac = ls.filter(l => l.racao_kg != null);
  const br_ = iso => iso.split("-").reverse().join("/");
  box.innerHTML = `<div class="chips">${[["7", "7 dias"], ["15", "15 dias"], ["30", "30 dias"], ["tudo", "Tudo"], ["outro", "Outro"]].map(([k, t]) => `<button data-ep="${k}" class="${per === k ? "on" : ""}">${t}</button>`).join("")}</div>
    ${per === "outro" ? `<div class="linha-2"><div><label>De</label><input type="date" id="ext-ini" value="${ini}" min="${maisAntigo}" max="${hoje()}"></div><div><label>Até</label><input type="date" id="ext-fim" value="${fim}" min="${maisAntigo}" max="${hoje()}"></div></div>` : ""}
    <p class="sub">${br_(ini)} a ${br_(fim)}</p>
    ${linhaR("Dias com leite medido", String(med.length))}
    ${med.length ? linhaR("Total no período", num1(tot) + " L") + linhaR("Média por dia", num1(tot / med.length) + " L") + linhaR("Maior · menor dia", num1(Math.max(...med.map(l => l.total))) + " · " + num1(Math.min(...med.map(l => l.total))) + " L") : ""}
    ${rac.length ? linhaR("Ração na ordenha", num1(rac.reduce((s, l) => s + l.racao_kg, 0)) + " kg") : ""}
    ${ls.length ? `<div class="ext-lista">${ls.map(l => `<div class="ext-dia"><div class="ext-l1"><span>${esc(l.data.slice(0, 5))}</span><span class="ext-ord">${ex.colunas.map(([c, n]) => `${esc(n.slice(0, 1))} ${num1(l.por_ordenha[c])}`).join(" · ")}${l.racao_kg != null ? ` · ração ${num1(l.racao_kg)} kg` : ""}</span><b>${l.total == null ? "—" : num1(l.total) + " L"}</b></div>${l.situacoes.length || l.obs.length ? `<small>${esc([...l.situacoes, ...l.obs].join(" · "))}</small>` : ""}</div>`).join("")}</div>`
      : `<p class="sub">Nada lançado para esta vaca nesse período.</p>`}
    <p class="nota">Só aparecem os dias com lançamento. ${ex.colunas.map(([, n]) => esc(n.slice(0, 1)) + " = " + esc(n.toLowerCase())).join(", ")}. "—" = sem medição desta vaca.</p>`;
  $$("[data-ep]", box).forEach(b => b.onclick = () => { guarda.gravar("extrato_per", b.dataset.ep); extratoVaca(box, ex); });
  const fi = $("#ext-ini", box), ff = $("#ext-fim", box);
  if (fi) fi.onchange = ff.onchange = () => { box._ini = fi.value || menos(30); box._fim = ff.value || hoje(); if (box._ini > box._fim) [box._ini, box._fim] = [box._fim, box._ini]; extratoVaca(box, ex); };
}

/* ---------------------------------------------------------------- gráficos (SVG simples, sem biblioteca; v1.6) */
const mesCurto = m => { const [mm, aa] = String(m).split("/"); return (["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1] || mm) + "/" + String(aa || "").slice(-2); };
const diaN = iso => Math.round(new Date(iso.slice(0, 10) + "T12:00:00").getTime() / 864e5);
const kR = v => v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : Math.round(v).toLocaleString("pt-BR");
function escalaY(max) { const bruto = max / 4, p = Math.pow(10, Math.floor(Math.log10(bruto || 1))); const passo = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= bruto) || bruto; return { passo, topo: passo * 4 }; }
/* linha do leite por dia + média de 7 dias + marcos de manejo numerados. Tocar no gráfico mostra o dia mais próximo. */
function graficoLinha(pts, marcos = [], { maxFixo = 0, altura = 200, dataIni = "", dataFim = "", rotulo = "Leite por dia" } = {}) {
  const W = 340, H = altura, E = 34, D = 8, T = 18, B = 24, w = W - E - D, h = H - T - B;
  const d0 = diaN(dataIni || pts[0].d), d1 = Math.max(diaN(dataFim || pts[pts.length - 1].d), d0 + 1);
  const { passo, topo } = escalaY(Math.max(...pts.map(p => p.v), maxFixo, 1));
  const x = d => E + (diaN(d) - d0) / (d1 - d0) * w, y = v => T + h - v / topo * h;
  const grade = [0, 1, 2, 3, 4].map(i => `<line class="g-grade" x1="${E}" x2="${W - D}" y1="${y(i * passo)}" y2="${y(i * passo)}"/><text class="g-txt" x="${E - 4}" y="${y(i * passo) + 4}" text-anchor="end">${num1(i * passo, 1)}</text>`).join("");
  /* buraco de mais de 7 dias sem lançamento: a linha para e recomeça (não inventa os dias do meio) */
  const caminho = lst => lst.map((p, i) => `${i && diaN(p.d) - diaN(lst[i - 1].d) <= 7 ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const mm = pts.map((p, i) => { const j = pts.slice(Math.max(0, i - 6), i + 1); return { d: p.d, v: j.reduce((a, b) => a + b.v, 0) / j.length }; });
  const rot = [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]].map((p, i) => `<text class="g-txt" x="${x(p.d)}" y="${H - 6}" text-anchor="${["start", "middle", "end"][i]}">${brData(p.d).slice(0, 5)}</text>`).join("");
  const mc = marcos.map((m, i) => `<line class="g-marco" x1="${x(m.d)}" x2="${x(m.d)}" y1="${T}" y2="${T + h}"/><circle class="g-marco-c" cx="${x(m.d)}" cy="${T - 8}" r="7"/><text class="g-marco-t" x="${x(m.d)}" y="${T - 4.5}" text-anchor="middle">${i + 1}</text>`).join("");
  const pontos = pts.length <= 31 ? pts.map(p => `<circle class="g-ponto" cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6"/>`).join("") : "";
  const dados = esc(JSON.stringify(pts.map(p => [p.d, p.v, x(p.d) / W])));
  return `<div class="grafico" data-pts="${dados}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(rotulo)}">${grade}${mc}
    <path class="g-media" d="${caminho(mm)}"/><path class="g-linha" d="${caminho(pts)}"/>${pontos}${rot}<line class="g-cursor" x1="-9" x2="-9" y1="${T}" y2="${T + h}"/></svg>
    <div class="g-leitura">Toque no gráfico para ver o dia.</div></div>`;
}
document.addEventListener("click", e => {
  const g = e.target.closest && e.target.closest(".grafico"); if (!g) return;
  const pts = JSON.parse(g.dataset.pts || "[]"); if (!pts.length) return;
  const r = g.querySelector("svg").getBoundingClientRect(), fr = (e.clientX - r.left) / r.width;
  const p = pts.reduce((a, b) => Math.abs(b[2] - fr) < Math.abs(a[2] - fr) ? b : a);
  const c = g.querySelector(".g-cursor"); c.setAttribute("x1", p[2] * 340); c.setAttribute("x2", p[2] * 340);
  g.querySelector(".g-leitura").innerHTML = `<b>${brData(p[0])}</b>: ${num1(p[1])}`;
});
/* complementares do leite por dia: cada ordenha (manhã e tarde), mesma escala nos dois. Dia lançado como
   "dia inteiro" não entra (não dá para separar). Dados de consulta.leite.dias (60 dias). */
function blocoTurnosC(dias, ini, fim) {
  const sel = dias.filter(x => (!ini || x.d >= ini) && (!fim || x.d <= fim)).slice().reverse();
  const val = (x, cod) => { const o = (x.ordenhas || []).find(o => o.cod === cod); return o ? o.total : null; };
  const serie = cod => sel.map(x => ({ d: x.d, v: val(x, cod) })).filter(p => p.v != null);
  const man = serie("1"), tar = serie("2");
  if (!tar.length) return "";  /* uma ordenha por dia: não há turnos para separar */
  const maxT = Math.max(...man.map(p => p.v), ...tar.map(p => p.v), 1);
  const ini_ = sel.length ? sel[0].d : "", fim_ = sel.length ? sel[sel.length - 1].d : "";
  const um = (pts, nome) => `<h3 class="turno-tit">${nome}</h3>${pts.length ? graficoLinha(pts, [], { maxFixo: maxT, altura: 160, dataIni: ini_, dataFim: fim_, rotulo: "Leite da " + nome.toLowerCase() })
    + `<div class="resumo-linha"><span>Média no período</span><b>${num1(pts.reduce((a, b) => a + b.v, 0) / pts.length)} por ordenha</b></div>` : `<p class="sub">Sem lançamento da ${nome.toLowerCase()} no período.</p>`}`;
  const inteiro = sel.some(x => (x.cods || []).includes("D"));
  return `<h2>Cada ordenha</h2><div class="cartao">${um(man, "Manhã")}${um(tar, "Tarde")}
    <p class="nota">Mesma escala nos dois, para comparar.${inteiro ? " Dia lançado como \"dia inteiro\" aparece só no total." : ""}</p></div>`;
}
/* receita × custo operacional por mês (barras lado a lado) */
function graficoBarras2(serie) {
  const W = 340, H = 190, E = 40, D = 4, T = 10, B = 22, w = W - E - D, h = H - T - B;
  const { passo, topo } = escalaY(Math.max(...serie.map(s => Math.max(s.receita || 0, s.coe || 0)), 1));
  const y = v => T + h - v / topo * h, n = serie.length, lg = w / n, bw = Math.min(14, lg / 2 - 2);
  const grade = [0, 1, 2, 3, 4].map(i => `<line class="g-grade" x1="${E}" x2="${W - D}" y1="${y(i * passo)}" y2="${y(i * passo)}"/><text class="g-txt" x="${E - 4}" y="${y(i * passo) + 4}" text-anchor="end">${kR(i * passo)}</text>`).join("");
  const barras_ = serie.map((s, i) => { const cx = E + lg * i + lg / 2; return `<rect class="g-rec" x="${cx - bw - 1}" y="${y(s.receita || 0)}" width="${bw}" height="${T + h - y(s.receita || 0)}" rx="2"><title>${esc(s.mes)} receitas ${real(s.receita)}</title></rect><rect class="g-coe" x="${cx + 1}" y="${y(s.coe || 0)}" width="${bw}" height="${T + h - y(s.coe || 0)}" rx="2"><title>${esc(s.mes)} custo ${real(s.coe)}</title></rect><text class="g-txt" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(s.curta || String(s.mes).slice(0, 2))}</text>`; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Receita e custo por mês">${grade}${barras_}</svg>
    ${tabC(serie.slice().reverse().map(s => ({ mes: s.mes, rec: real(s.receita), coe: real(s.coe), res: real((s.receita || 0) - (s.coe || 0)) })), [["mes", "Mês"], ["rec", "Receitas"], ["coe", "Custo op."], ["res", "Sobra"]])}`;
}
/* barras deitadas com rótulo em cima (nomes longos) e valor em reais */
const barrasR = pts => { const max = Math.max(...pts.map(p => p.v || 0), 1); return `<div class="barras-r">${pts.map(p => `<div><span>${esc(p.r)}</span><b>${esc(real(p.v))}</b><i style="width:${Math.max(1, Math.round((p.v || 0) / max * 100))}%"></i></div>`).join("")}</div>`; };

/* ---------------------------------------------------------------- lançar dinheiro (dono; vai pela fila, funciona sem sinal) */
const FIN_PADRAO = {
  despesa: [["alimentacao", "Alimentação", "concentrado, volumoso, núcleo/mineral, sal"], ["mao_de_obra", "Mão de obra", "diaristas, vaqueiro, encargos"], ["sanidade", "Sanidade", "vacinas, remédios, veterinário"], ["reproducao", "Reprodução", "sêmen, inseminação"], ["palmal", "Palmal", "adubo, calcário, mudas, capina"], ["energia", "Energia", "luz, gerador"], ["combustivel", "Combustível", "diesel, gasolina"], ["manutencao", "Manutenção", "consertos, peças, cercas"], ["frete", "Frete", "transporte"], ["impostos_taxas", "Impostos e taxas", "ITR, ADAB, GTA"], ["ordenha_higiene", "Higiene da ordenha", "detergente, dipping, filtros"], ["outros", "Outros", ""]],
  receita: [["leite", "Leite", "venda de leite"], ["vaca_descarte", "Vaca de descarte", ""], ["bezerro", "Bezerro", ""], ["bezerra", "Bezerra", ""], ["novilha", "Novilha", ""], ["palma", "Palma", ""], ["esterco", "Esterco", ""], ["outros", "Outros", ""]],
};
TELAS.dinheiro = async () => {
  if (!ehDono()) return ir("inicio");
  if (!prop()) return escolherProp(() => mostrar("dinheiro"));
  const r = await carregarResumo();
  const dp = dadosProp(r) || {};
  const op = (dp.consulta && dp.consulta.fin_opcoes) || FIN_PADRAO;
  const nomeCat = (lado, k) => ((op[lado] || []).find(x => x[0] === k) || [k, k])[1];
  const optCat = lado => `<option value="">Escolha…</option>` + (op[lado] || []).map(([k, n, dsc]) => `<option value="${esc(k)}">${esc(n)}${dsc ? " — " + esc(dsc) : ""}</option>`).join("");
  const outra = prop() === "TR" ? "WM" : "TR";
  formulario("Lançar dinheiro", `
    <label>É um</label>${radios("lado", [["despesa", "Gasto (despesa)"], ["receita", "Venda / receita"]], "despesa")}
    ${campoData()}
    <label>Valor (R$)</label><input name="valor" inputmode="decimal" placeholder="ex.: 350,00" required>
    <div data-lado="despesa"><label>Categoria</label><select name="cat_d">${optCat("despesa")}</select></div>
    <div data-lado="receita"><label>O que foi vendido</label><select name="cat_r">${optCat("receita")}</select></div>
    <label>Descrição</label><input name="descricao" placeholder="ex.: diária do Coroa, 10 sacos de milho">
    <div data-lado="despesa">
      <label>Pago a (quem recebeu)</label><input name="pago_a" placeholder="opcional">
      <label>Forma de pagamento</label>${radios("forma", [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["boleto", "Boleto"], ["transferencia", "Transferência"]])}
      <label>De quem é o gasto?</label>${radios("dividir", [["nao", "Só da " + PROPS[prop()].nome], ["sim", "Dividir com a " + PROPS[outra].nome]], "nao")}
      <div data-div="sim"><label>Parte da ${esc(PROPS[prop()].nome)} (%)</label><input name="pct" inputmode="numeric" placeholder="ex.: 50"><p class="nota">O resto fica com a ${esc(PROPS[outra].nome)}. Salário e encargos do Eliésio são 100% da TR (não se dividem).</p></div>
      <div data-pagou><label>Quem pagou?</label>${radios("pago_por", [["wagner", "Wagner"], ["bob", "Dr. Bob"]])}<p class="nota">Na TR - Paquetá, o que o Wagner paga entra sozinho no acerto com o Bob.</p></div>
    </div>
    <div data-lado="receita">
      <label>Comprador</label><input name="comprador" placeholder="opcional">
      <label>Animal vendido (se for venda de animal)</label><select name="brinco">${optAnimais(animais(r), "Nenhum")}</select>
    </div>
    <label>Quantidade e unidade (opcional)</label><div class="linha-2"><input name="qtd" inputmode="decimal" placeholder="ex.: 10"><input name="unidade" placeholder="ex.: sacos, L, cab"></div>
    <label>Observação</label><input name="obs" placeholder="opcional">
    <p class="nota">Sem sinal, fica guardado no celular e vai depois. Entra nas planilhas quando o notebook sincronizar.</p>`,
    f => {
      const lado = marcado(f, "lado"); exigir(lado, "Diga se é gasto ou venda.");
      const v = numero(val(f, "valor").replace(/\./g, (m, i, s) => /,/.test(s) ? "" : m));
      exigir(v != null && v > 0 && v < 1e7, "Informe o valor em reais.");
      const d = { lado, data: dataOk(val(f, "data")), valor: String(Math.round(v * 100) / 100), descricao: val(f, "descricao"), qtd: val(f, "qtd"), unidade: val(f, "unidade"), obs: val(f, "obs") };
      if (d.qtd) exigir(numero(d.qtd) != null, "Quantidade deve ser um número.");
      if (lado === "despesa") {
        d.cat_d = val(f, "cat_d"); exigir(d.cat_d, "Escolha a categoria do gasto."); d.categoria = d.cat_d;
        d.pago_a = val(f, "pago_a"); d.forma = marcado(f, "forma"); d.dividir = marcado(f, "dividir") || "nao";
        if (d.dividir === "sim") {
          const pct = numero(val(f, "pct")); exigir(pct != null && pct > 0 && pct < 100, "Informe a parte desta propriedade (entre 1 e 99%).");
          d.pct = String(pct); d.rateio = `${prop()}=${pct},${outra}=${Math.round((100 - pct) * 100) / 100}`;
        }
        if (prop() === "TR" || d.dividir === "sim") { d.pago_por = marcado(f, "pago_por"); exigir(d.pago_por, "Diga quem pagou (Wagner ou Dr. Bob)."); }
      } else {
        d.cat_r = val(f, "cat_r"); exigir(d.cat_r, "Escolha o que foi vendido."); d.categoria = d.cat_r;
        d.comprador = val(f, "comprador"); d.brinco = val(f, "brinco");
      }
      d.categoria_nome = nomeCat(lado, d.categoria);
      return d;
    },
    d => {
      const rv = "R$ " + Number(d.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
      let t = `${d.lado === "receita" ? "VENDA / RECEITA" : "GASTO (DESPESA)"}\nData: ${brData(d.data)}\nValor: ${rv}\nCategoria: ${d.categoria_nome}${d.descricao ? "\nDescrição: " + d.descricao : ""}${d.qtd ? "\nQuantidade: " + d.qtd + " " + d.unidade : ""}`;
      if (d.lado === "despesa") t += `${d.pago_a ? "\nPago a: " + d.pago_a : ""}${d.forma ? "\nForma: " + d.forma : ""}${d.rateio ? "\nDividido: " + d.rateio.replace(/=/g, " ").replace(",", "% · ") + "%" : ""}${d.pago_por ? "\nQuem pagou: " + (d.pago_por === "bob" ? "Dr. Bob" : "Wagner") : ""}`;
      else t += `${d.comprador ? "\nComprador: " + d.comprador : ""}${d.brinco ? "\nAnimal: " + d.brinco + " (depois registrar a saída dele)" : ""}`;
      return t + (d.obs ? "\nObs.: " + d.obs : "");
    },
    "financeiro",
    f => {
      const atual = () => {
        const lado = marcado(f, "lado") || "despesa", div = marcado(f, "dividir") === "sim";
        $$("[data-lado]", f).forEach(b => b.style.display = b.dataset.lado === lado ? "" : "none");
        $$("[data-div]", f).forEach(b => b.style.display = div ? "" : "none");
        $$("[data-pagou]", f).forEach(b => b.style.display = prop() === "TR" || div ? "" : "none");
      };
      $$("[name=lado],[name=dividir]", f).forEach(x => x.onchange = atual); atual();
    });
};

function saudacao() { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; }

/* ---------------------------------------------------------------- aparência (temas) */
TELAS.aparencia = async () => {
  const atual = guarda.ler("tema", "auto");
  app.innerHTML = `${voltar()}<h1>Aparência</h1><p class="sub">Escolha as cores do app neste celular.</p>
    <div class="temas">${TEMAS.map(([id, nome, cores]) => `<button class="tema-op ${atual === id ? "on" : ""}" data-tema="${id}"><span class="amostra">${cores.map(c => `<span style="background:${c}"></span>`).join("")}</span><span><b>${esc(nome)}</b>${atual === id ? "<br><small class='sub'>em uso</small>" : ""}</span></button>`).join("")}</div>`;
  ligarVoltar();
  $$("[data-tema]").forEach(b => b.onclick = () => { guarda.gravar("tema", b.dataset.tema); aplicarTema(b.dataset.tema); TELAS.aparencia(); });
};
TELAS.semconvite_aparencia = TELAS.aparencia;

/* ---------------------------------------------------------------- formulário genérico */
function faixaProp() { const p = PROPS[prop()]; return p ? `<div class="faixa-prop" style="background:${p.cor}">Lançando para: <b>${esc(p.titulo)}</b> <button type="button" class="link" id="trocar-prop">trocar</button></div>` : ""; }
function escolherProp(depois) {
  app.innerHTML = `<h1>Para qual propriedade?</h1><p class="sub">Os dados de uma nunca entram na outra. Dá para trocar depois no Início.</p>
    <div class="grade">${Object.entries(PROPS).map(([k, p]) => `<button class="botao-grande" data-p="${k}" style="border-color:${p.cor}"><span class="ic" style="color:${p.cor}">■</span><b>${esc(p.nome)}</b><small>${k === "TR" ? "gado a pasto" : "gado confinado"}</small></button>`).join("")}</div>`;
  $$("[data-p]").forEach(b => b.onclick = () => { guarda.gravar("prop", b.dataset.p); aviso("Agora: " + PROPS[b.dataset.p].titulo); depois(); });
}
function formulario(titulo, corpoHtml, coletar, resumoTxt, tipo, depois) {
  if (TIPOS_COM_PROP.includes(tipo) && !prop()) return escolherProp(() => mostrar(location.hash.slice(1) || "inicio"));
  const comProp = TIPOS_COM_PROP.includes(tipo);
  app.innerHTML = `${voltar()}${comProp ? faixaProp() : ""}<h1>${titulo}</h1><form id="f" class="cartao" novalidate>${corpoHtml}<button class="btn prim larga">Revisar</button><div id="msg"></div></form>`;
  ligarVoltar();
  const tp = $("#trocar-prop"); if (tp) tp.onclick = () => escolherProp(() => mostrar(location.hash.slice(1) || "inicio"));
  const f = $("#f");
  f.onsubmit = e => {
    e.preventDefault();
    $("#msg").innerHTML = "";
    let dados;
    try { dados = coletar(f); } catch (er) { $("#msg").innerHTML = `<div class="erro">${esc(er.message)}</div>`; return; }
    app.innerHTML = `${comProp ? faixaProp() : ""}<h1>Confira</h1><div class="cartao pre">${comProp ? "PROPRIEDADE: " + esc(PROPS[prop()].titulo) + "\n\n" : ""}${esc(resumoTxt(dados))}</div>
      <div class="linha-botoes"><button class="btn" id="corrigir">Corrigir</button><button class="btn prim" id="confirmar">Confirmar e enviar</button></div>`;
    $("#corrigir").onclick = () => { formulario(titulo, corpoHtml, coletar, resumoTxt, tipo, depois); preencher($("#f"), dados); if (depois) depois($("#f")); };
    $("#confirmar").onclick = () => {
      try { enfileirar(tipo, dados); } catch (er) { aviso(er.message, 6000); return; }
      app.innerHTML = `<div class="ok"><b>${navigator.onLine ? "Enviando…" : "Guardado no celular."}</b><p>${navigator.onLine ? "Você recebe a confirmação em instantes." : "Vai sozinho quando tiver sinal. Pode continuar lançando."}</p></div>
        <div class="linha-botoes"><button class="btn" id="outro">Lançar outro</button><button class="btn prim" id="inicio">Início</button></div>`;
      $("#outro").onclick = () => mostrar(location.hash.slice(1) || "inicio");
      $("#inicio").onclick = () => ir("inicio");
    };
  };
  if (depois) depois(f);
}
function preencher(f, dados) {
  Object.entries(dados).forEach(([k, v]) => {
    if (k === "vacas" || k === "concentrado") { Object.entries(v).forEach(([b, l]) => { const i = f.querySelector(`[name="${k === "vacas" ? "v" : "c"}_${b}"]`); if (i) i.value = l; }); return; }
    if (Array.isArray(v)) { v.forEach(x => { const c = f.querySelector(`[name="${k}"][value="${x}"]`); if (c) c.checked = true; }); return; }
    const el = f.querySelector(`[name="${k}"]`);
    if (!el) return;
    if (el.type === "radio") { const c = f.querySelector(`[name="${k}"][value="${v}"]`); if (c) c.checked = true; }
    else el.value = v;
  });
}
const val = (f, n) => (f.querySelector(`[name="${n}"]`)?.value || "").trim();
const marcado = (f, n) => (f.querySelector(`[name="${n}"]:checked`) || {}).value || "";
const marcados = (f, n) => $$(`[name="${n}"]:checked`, f).map(c => c.value);
const campoData = (rot = "Data") => `<label>${rot}</label><input type="date" name="data" value="${hoje()}" max="${hoje()}" required>`;
const radios = (nome, ops, sel = "") => `<div class="opcoes">${ops.map(([v, n]) => `<label><input type="radio" name="${nome}" value="${esc(v)}" ${v === sel ? "checked" : ""}>${esc(n)}</label>`).join("")}</div>`;
const checks = (nome, ops) => `<div class="opcoes">${ops.map(([v, n]) => `<label><input type="checkbox" name="${nome}" value="${esc(v)}">${esc(n)}</label>`).join("")}</div>`;
const optAnimais = (lista, rot = "Escolha o animal") => `<option value="">${rot}…</option>` + lista.map(a => `<option value="${esc(a.brinco)}">${esc(rotAnimal(a))}${a.categoria !== "vaca" ? " (" + esc(a.categoria) + ")" : ""}</option>`).join("");
function dataOk(d) { exigir(/^\d{4}-\d{2}-\d{2}$/.test(d), "Informe a data."); exigir(d <= hoje(), "A data não pode ser no futuro."); return d; }

/* ---------------------------------------------------------------- leite (v2: lote, ordenha, modos A/B/C, situação por vaca) */
/* Dados do notebook (vão pelo canal "lotes" do resumo): lotes que ordenham, vacas em lactação de cada lote, médias,
   lançamentos recentes (para avisar duplicado), motivos e limites. Sem isso, funciona no modo total com brinco digitado. */
const MOTIVOS_PADRAO = { mastite: "mastite (clínica)", carencia: "em tratamento / carência de medicamento", colostro: "recém-parida — colostro", leite_alterado: "leite com sangue / alteração no leite", doente: "doente / mancando / sem condições", secagem: "em secagem / seca nesta data", agitada: "agitada / não deixou ordenhar", equipamento: "falha na ordenhadeira / falta de energia", saiu: "vaca saiu do lote (vendida, morta, transferida)", outro: "outro" };
function infoOrdenha(r) {
  const p = prop(), o = r && r.lotes && r.lotes.ordenha && r.lotes.ordenha[p];
  if (o && (o.lotes_leite || []).length) return o;
  const n = Math.max(1, Number(r && r.ordenhas_por_dia) || 1);
  const vs = lactantes(r).map(a => ({ brinco: a.brinco, codigo: a.codigo || a.brinco, nome: a.nome || "", media: {} }));
  const ords = {}; for (let i = 1; i <= n; i++) ords[String(i)] = n === 1 ? "Ordenha do dia" : ["Manhã", "Tarde", "3ª ordenha"][i - 1]; if (n > 1) ords.D = "Dia inteiro";
  return { lotes_leite: [{ id: "", nome: "Todas as vacas", ordenhas_por_dia: n, horarios: [], ordenhas: ords, vacas: vs, media_total: {} }], ordenhas_recentes: [], motivos: MOTIVOS_PADRAO, motivos_aviso: ["secagem", "saiu", "colostro"], limites: { litros_vaca_ordenha: 25, variacao_pct: 30, dif_tanque_pct: 5 }, racao: p === "WM", sem_lista: !vs.length };
}
const SIT = { ordenhada: "Ordenhada", nao_ordenhada: "Não ordenhada", descartado: "Ordenhada – leite descartado" };
const PER = { ambas: "Nas duas", manha: "Só de manhã", tarde: "Só à tarde", nao: "Não ordenhada" };
const num1v = v => (Math.round(v * 10) / 10).toLocaleString("pt-BR");
TELAS.leite = async () => {
  if (!prop()) return escolherProp(() => mostrar("leite"));
  const r = await carregarResumo();
  const info = infoOrdenha(r);
  const L = info.lotes_leite;
  const chaveR = `rasc_leite_${prop()}`;
  let st = guarda.ler(chaveR, null);
  const rasc = !!st;
  if (!st) {
    const lote = L[0].id, n = L[0].ordenhas_por_dia;
    st = { data: hoje(), lote, ordenha: n > 1 ? (new Date().getHours() < 12 ? "1" : "2") : "1", modo: guarda.ler("modo_lote_" + prop() + "_" + lote, "B"), medir: false, vacas: {}, extras: [], total: "", tanque_medido: "", bezerras: "", concentrado_total: "", obs: "", acao: "novo" };
  }
  const salvar = () => guarda.gravar(chaveR, st);
  const lt = () => L.find(x => x.id === st.lote) || L[0];
  const lista = () => [...lt().vacas, ...st.extras.map(b => ({ brinco: b, codigo: b, nome: "(digitada)", media: {} }))];
  const vst = b => st.vacas[b] || (st.vacas[b] = { situacao: "ordenhada", litros: "", racao: "", motivo: "", motivo_txt: "", periodo: "ambas" });
  const desenhar = () => {
    const l = lt(), n = l.ordenhas_por_dia, ehD = st.ordenha === "D";
    if (ehD) st.modo = "C"; else if (st.modo === "C") st.modo = "B";
    const modo = st.modo, vs = lista();
    const k = `${st.data}|${l.id}|${st.ordenha}`;
    const ja = (info.ordenhas_recentes || []).find(x => `${x.data}|${x.lote}|${x.ordenha}` === k) ||
      fila().filter(f => f.tipo === "leite" && f.dados.versao === 2 && f.dados.propriedade === prop()).map(f => f.dados).find(d => `${d.data}|${d.lote}|${d.ordenha}` === k);
    const conflitoD = n > 1 && (info.ordenhas_recentes || []).some(x => x.data === st.data && x.lote === l.id && (ehD ? x.ordenha !== "D" : x.ordenha === "D"));
    const linhaVaca = a => {
      const v = vst(a.brinco), b = esc(a.brinco), med = a.media || {};
      const ref = med[st.ordenha] ?? null;
      const sit = modo === "C" ? `<select data-k="periodo" data-b="${b}">${Object.entries(PER).map(([x, t]) => `<option value="${x}" ${(v.situacao === "nao_ordenhada" ? "nao" : v.periodo) === x ? "selected" : ""}>${t}</option>`).join("")}</select>`
        : `<select data-k="situacao" data-b="${b}">${Object.entries(SIT).map(([x, t]) => `<option value="${x}" ${v.situacao === x ? "selected" : ""}>${t}</option>`).join("")}</select>`;
      const precisaMot = v.situacao !== "ordenhada";
      const litrosOn = modo === "A" || st.medir;
      return `<div class="vaca-l ${v.situacao === "nao_ordenhada" ? "fora" : ""}">
        <div class="vaca-t"><b>${esc(a.codigo || a.brinco)}</b> ${esc(a.nome || "")}${ref != null ? `<small>média ${num1v(ref)} L nesta ordenha</small>` : ""}</div>
        ${sit}
        <div class="vaca-n">${litrosOn && v.situacao !== "nao_ordenhada" ? `<div><span class="rot-c">Litros</span><input data-k="litros" data-b="${b}" inputmode="decimal" placeholder="${modo === "A" ? "litros" : "se mediu"}" value="${esc(v.litros)}"></div>` : ""}
        ${info.racao && v.situacao !== "nao_ordenhada" ? `<div><span class="rot-c">Ração (kg)</span><input data-k="racao" data-b="${b}" inputmode="decimal" placeholder="opcional" value="${esc(v.racao)}"></div>` : ""}</div>
        ${precisaMot ? `<select data-k="motivo" data-b="${b}" class="${v.motivo ? "" : "falta"}"><option value="">Motivo… (obrigatório)</option>${Object.entries(info.motivos || MOTIVOS_PADRAO).map(([x, t]) => `<option value="${x}" ${v.motivo === x ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>${v.motivo === "outro" ? `<input data-k="motivo_txt" data-b="${b}" placeholder="descreva o motivo" value="${esc(v.motivo_txt)}">` : ""}` : ""}
      </div>`;
    };
    app.innerHTML = `${voltar()}${faixaProp()}<h1>Leite do dia</h1>
      ${rasc ? `<div class="aviso-r">Rascunho recuperado. <button class="link" id="desc-rasc">Descartar e começar de novo</button></div>` : ""}
      <p class="sub">${info.sem_lista || !lt().vacas.length ? "Lista de vacas ainda não veio do notebook: use o total e, se quiser, digite os brincos." : `Lista de vacas atualizada em ${esc(r.gerado_em || "—")}.`}</p>
      <div class="cartao">
        ${L.length > 1 ? `<label>Lote</label><div class="botoes-g">${L.map(x => `<button type="button" data-lote="${esc(x.id)}" class="${x.id === l.id ? "on" : ""}">${esc(x.nome)}<small>${x.vacas.length} vaca(s)</small></button>`).join("")}</div>` : `<p class="sub">Lote: <b>${esc(l.nome)}</b></p>`}
        <label>Data da ordenha</label><input type="date" id="f-data" value="${esc(st.data)}" max="${hoje()}">
        ${n > 1 ? `<label>Ordenha</label><div class="botoes-g">${Object.entries(l.ordenhas).map(([c, t]) => `<button type="button" data-ord="${c}" class="${st.ordenha === c ? "on" : ""}">${esc(t)}${l.horarios && l.horarios[Number(c) - 1] ? `<small>~${esc(l.horarios[Number(c) - 1])}</small>` : ""}</button>`).join("")}</div>` : ""}
        ${ja || conflitoD ? `<div class="aviso-r">${conflitoD ? (ehD ? "Já há ordenha separada (manhã/tarde) neste dia: lance ou corrija as ordenhas, não o dia inteiro." : "Este dia já foi lançado como 'Dia inteiro': corrija aquele lançamento.") : `<b>Já existe</b> lançamento desta ordenha${ja.total ? ` (total ${esc(String(ja.total).replace(".", ","))} L)` : ""}. O que fazer?
          <div class="linha-botoes"><button type="button" class="btn peq ${st.acao === "corrigir" ? "prim" : ""}" data-acao="corrigir">Abrir e corrigir</button><button type="button" class="btn peq ${st.acao === "complementar" ? "prim" : ""}" data-acao="complementar">Complementar</button></div>
          <small>${st.acao === "corrigir" ? "Corrigir: o que você enviar SUBSTITUI o lançamento anterior." : st.acao === "complementar" ? "Complementar: acrescenta vacas que faltam ou a medida de vaca ainda não medida." : "Escolha uma opção para continuar."}</small>`}</div>` : ""}
        ${!ehD ? `<label>Como vai lançar</label><div class="botoes-g">${[["A", "Por vaca"], ["B", "Total da ordenha"]].map(([m, t]) => `<button type="button" data-modo="${m}" class="${modo === m ? "on" : ""}">${t}</button>`).join("")}</div>` : `<p class="sub">Dia inteiro: lance o <b>total do dia</b> e marque quando cada vaca foi ordenhada.</p>`}
      </div>
      ${modo !== "A" ? `<div class="cartao"><label>${modo === "C" ? "Total do dia (litros)" : "Total da ordenha (litros)"}</label><input id="f-total" inputmode="decimal" placeholder="litros" value="${esc(st.total)}">
        ${modo === "B" ? `<label class="chk"><input type="checkbox" id="f-medir" ${st.medir ? "checked" : ""}> Informar litros de algumas vacas</label>` : ""}</div>` : ""}
      <div class="cartao"><b>${modo === "A" ? "Vacas — litros de cada uma" : "Vacas desta ordenha"}</b>${modo !== "A" ? `<p class="nota">Todas vêm marcadas como ordenhadas: mude só quem não foi ordenhada (com o motivo).</p>` : ""}
        ${vs.map(linhaVaca).join("") || `<p class="sub">Nenhuma vaca na lista.</p>`}
        <div class="add-vaca"><input id="f-brinco" inputmode="numeric" placeholder="brinco de outra vaca"><button type="button" class="btn peq" id="add-b">+ Vaca</button></div></div>
      <div class="cartao">
        ${modo === "A" ? `<label>Total medido no tanque (opcional)</label><input id="f-tanque" inputmode="decimal" placeholder="para conferir com a soma" value="${esc(st.tanque_medido)}">` : ""}
        <label>Leite para bezerras (litros)</label><input id="f-bez" inputmode="decimal" placeholder="0" value="${esc(st.bezerras)}">
        ${info.racao && modo !== "A" ? `<label>Concentrado total nesta ordenha (kg)</label><input id="f-conc" inputmode="decimal" placeholder="se não informou por vaca" value="${esc(st.concentrado_total)}">` : ""}
        <label>Observação</label><input id="f-obs" placeholder="opcional" value="${esc(st.obs)}">
        <div class="rodape-l" id="rodape-l"></div>
      </div>
      <button class="btn prim larga" id="revisar">Revisar</button><div id="msg"></div>`;
    ligarVoltar();
    const tp = $("#trocar-prop"); if (tp) tp.onclick = () => escolherProp(() => mostrar("leite"));
    const dr = $("#desc-rasc"); if (dr) dr.onclick = () => { guarda.tirar(chaveR); mostrar("leite"); };
    $$("[data-lote]").forEach(x => x.onclick = () => { st.lote = x.dataset.lote; st.vacas = {}; st.extras = []; st.acao = "novo"; const nn = lt().ordenhas_por_dia; if (nn === 1) st.ordenha = "1"; st.modo = guarda.ler("modo_lote_" + prop() + "_" + st.lote, st.modo); salvar(); desenhar(); });
    $$("[data-ord]").forEach(x => x.onclick = () => { st.ordenha = x.dataset.ord; st.acao = "novo"; salvar(); desenhar(); });
    $$("[data-modo]").forEach(x => x.onclick = () => { st.modo = x.dataset.modo; guarda.gravar("modo_lote_" + prop() + "_" + st.lote, st.modo); salvar(); desenhar(); });
    $$("[data-acao]").forEach(x => x.onclick = () => { st.acao = x.dataset.acao; if (st.acao === "corrigir" && ja && ja.total && !st.total) st.total = String(ja.total).replace(".", ","); salvar(); desenhar(); });
    $("#f-data").onchange = e => { st.data = e.target.value; st.acao = "novo"; salvar(); desenhar(); };
    const m = $("#f-medir"); if (m) m.onchange = () => { st.medir = m.checked; salvar(); desenhar(); };
    $$("[data-b]").forEach(x => {
      const ev = x.tagName === "SELECT" ? "change" : "input";
      x.addEventListener(ev, () => {
        const v = vst(x.dataset.b);
        if (x.dataset.k === "periodo") { if (x.value === "nao") v.situacao = "nao_ordenhada"; else { v.situacao = "ordenhada"; v.periodo = x.value; } }
        else v[x.dataset.k] = x.value;
        salvar();
        if (x.tagName === "SELECT") desenhar(); else calcular();
      });
    });
    [["f-total", "total"], ["f-tanque", "tanque_medido"], ["f-bez", "bezerras"], ["f-conc", "concentrado_total"], ["f-obs", "obs"]].forEach(([id, k]) => { const e = $("#" + id); if (e) e.oninput = () => { st[k] = e.value; salvar(); calcular(); }; });
    $("#add-b").onclick = () => { const b = $("#f-brinco").value.replace(/\D/g, ""); if (!b) return; if (!lista().some(a => a.brinco === b)) st.extras.push(b); salvar(); desenhar(); };
    $("#revisar").onclick = revisar;
    calcular();
  };
  const somas = () => {
    let med = 0, desc = 0, nMed = 0, ord = 0, nao = 0, racao = 0;
    for (const a of lista()) {
      const v = vst(a.brinco);
      if (v.situacao === "nao_ordenhada") { nao++; continue; }
      ord++;
      const l = numero(v.litros);
      if ((st.modo === "A" || st.medir) && l != null && v.litros !== "") { med += l; nMed++; if (v.situacao === "descartado") desc += l; }
      const rc = numero(v.racao); if (rc != null && v.racao !== "") racao += rc;
    }
    return { med, desc, nMed, ord, nao, racao };
  };
  const calcular = () => {
    const s = somas(), tot = st.modo === "A" ? s.med : numero(st.total);
    const bez = numero(st.bezerras) || 0, tanque = tot != null ? tot - s.desc - bez : null;
    const ro = $("#rodape-l"); if (!ro) return;
    ro.innerHTML = `${st.modo === "A" ? `Total (soma das vacas): <b>${num1v(s.med)} L</b>` : `Medidas: ${num1v(s.med)} L em ${s.nMed} vaca(s)${tot != null ? ` · <b>Não individualizado: ${num1v(tot - s.med)} L</b>` : ""}`}
      <br>Ordenhadas: ${s.ord} de ${s.ord + s.nao}${s.desc ? ` · descartado ${num1v(s.desc)} L` : ""}${tanque != null ? ` · <b>para o tanque: ${num1v(tanque)} L</b>` : ""}
      ${tot != null && tot + 0.001 < s.med ? `<div class="erro">O total não pode ser menor que a soma das vacas medidas (${num1v(s.med)} L).</div>` : ""}`;
  };
  const revisar = () => {
    $("#msg").innerHTML = "";
    const l = lt(), n = l.ordenhas_por_dia, s = somas(), lim = info.limites || {};
    try {
      dataOk(st.data);
      if (st.acao === "novo" && ((info.ordenhas_recentes || []).some(x => `${x.data}|${x.lote}|${x.ordenha}` === `${st.data}|${l.id}|${st.ordenha}`)))
        throw new Error("Esta ordenha já foi lançada: escolha 'Abrir e corrigir' ou 'Complementar'.");
      const vs = [], avisos = [];
      for (const a of lista()) {
        const v = vst(a.brinco), cod = a.codigo || a.brinco;
        if (v.situacao !== "ordenhada") { exigir(v.motivo, `${cod}: escolha o MOTIVO.`); if (v.motivo === "outro") exigir((v.motivo_txt || "").trim(), `${cod}: descreva o motivo.`); }
        const lit = (st.modo === "A" || st.medir) && v.situacao !== "nao_ordenhada" && v.litros !== "" ? numero(v.litros) : null;
        if (st.modo === "A" && v.situacao !== "nao_ordenhada") exigir(lit != null, `${cod}: informe os litros (ou marque como não ordenhada).`);
        if (lit != null) {
          exigir(lit >= 0 && lit <= 80, `${cod}: litros não parecem certos (${v.litros}).`);
          if (lit > (lim.litros_vaca_ordenha || 25)) avisos.push(`${cod}: ${num1v(lit)} L numa ordenha (acima de ${lim.litros_vaca_ordenha || 25} L).`);
          if (lit === 0 && v.situacao === "ordenhada") avisos.push(`${cod}: 0 L, mas marcada como ordenhada.`);
          const ref = (a.media || {})[st.ordenha];
          if (ref && Math.abs(lit - ref) / ref * 100 > (lim.variacao_pct || 30)) avisos.push(`${cod}: ${num1v(lit)} L, média de ${num1v(ref)} L nos últimos 7 dias (${Math.round((lit - ref) / ref * 100)}%).`);
        }
        const rc = v.racao !== "" && v.situacao !== "nao_ordenhada" ? numero(v.racao) : null;
        if (rc != null) exigir(rc >= 0 && rc <= 30, `${cod}: ração não parece certa (${v.racao}).`);
        vs.push({ brinco: a.brinco, situacao: v.situacao, litros: lit != null ? virgula(lit) : "", racao_kg: rc != null ? virgula(rc) : "", motivo: v.situacao !== "ordenhada" ? v.motivo : "", motivo_txt: v.motivo === "outro" ? v.motivo_txt : "", periodo: st.modo === "C" ? v.periodo : "" });
      }
      let total = st.modo === "A" ? s.med : numero(st.total);
      if (st.modo !== "A") { exigir(total != null && total > 0 && total <= 5000, "Informe o total em litros."); exigir(total + 0.001 >= s.med, `O total (${num1v(total)} L) não pode ser menor que a soma das vacas medidas (${num1v(s.med)} L).`); }
      else exigir(vs.length && s.med > 0, "Informe os litros das vacas.");
      const bez = st.bezerras ? numero(st.bezerras) : 0; exigir(bez != null && bez >= 0 && bez + s.desc <= total + 0.001, "Leite das bezerras não parece certo.");
      const tm = st.tanque_medido ? numero(st.tanque_medido) : null; const tanque = total - s.desc - bez;
      if (tm != null && tanque > 0 && Math.abs(tm - tanque) / tanque * 100 > (lim.dif_tanque_pct || 5)) avisos.push(`Tanque medido ${num1v(tm)} L × calculado ${num1v(tanque)} L (diferença de ${Math.round(Math.abs(tm - tanque) / tanque * 100)}%).`);
      const refT = (l.media_total || {})[st.ordenha];
      if (refT && Math.abs(total - refT) / refT * 100 > (lim.variacao_pct || 30)) avisos.push(`Total ${num1v(total)} L × média do lote de ${num1v(refT)} L nesta ordenha (${Math.round((total - refT) / refT * 100)}%).`);
      if (avisos.length && !confirm("Confira antes de seguir:\n\n" + avisos.join("\n") + "\n\nEstá certo assim?")) return;
      const ct = st.concentrado_total ? numero(st.concentrado_total) : null; if (ct != null) exigir(ct >= 0 && ct <= 2000, "Concentrado total inválido.");
      const dados = { versao: 2, data: st.data, lote: l.id, lote_nome: l.nome, ordenha: st.ordenha, ordenha_nome: l.ordenhas[st.ordenha] || "", modo: st.modo === "B" && st.medir && s.nMed ? "M" : st.modo, acao: st.acao, vacas: vs, total: st.modo === "A" ? "" : virgula(total), tanque_medido: tm != null ? virgula(tm) : "", bezerras: bez ? virgula(bez) : "", concentrado_total: ct != null ? virgula(ct) : "", obs: st.obs, enviado_em: new Date().toISOString() };
      const codDe = b => (lista().find(a => a.brinco === b) || {}).codigo || b;
      const nao = vs.filter(v => v.situacao === "nao_ordenhada"), desc = vs.filter(v => v.situacao === "descartado");
      const nomeMot = v => v.motivo === "outro" ? v.motivo_txt : (info.motivos || MOTIVOS_PADRAO)[v.motivo];
      const txt = `${PROPS[prop()].nome} – ${l.nome} – ${brData(st.data)} – ${(l.ordenhas[st.ordenha] || "").toUpperCase()} – ${{ A: "por vaca", B: "total da ordenha", M: `total + ${s.nMed} vaca(s) medida(s)`, C: "total do dia" }[dados.modo]}${st.acao !== "novo" ? ` (${st.acao.toUpperCase()})` : ""}
Total: ${num1v(total)} L | Tanque: ${num1v(tanque)} L | Descartado: ${num1v(s.desc)} L${desc.length ? " (" + desc.map(v => `${codDe(v.brinco)} – ${nomeMot(v)}`).join("; ") + ")" : ""}${bez ? ` | Bezerras: ${num1v(bez)} L` : ""}
Ordenhadas: ${s.ord} de ${s.ord + s.nao}${nao.length ? " | Não ordenhada: " + nao.map(v => `${codDe(v.brinco)} – ${nomeMot(v)}`).join("; ") : ""}${(ct || s.racao) ? `\nConcentrado: ${num1v(ct || s.racao)} kg` : ""}${st.modo === "A" ? "\n" + vs.filter(v => v.litros).map(v => `  ${codDe(v.brinco)}: ${v.litros} L${v.racao_kg ? " · ração " + v.racao_kg + " kg" : ""}`).join("\n") : ""}${st.obs ? "\nObs.: " + st.obs : ""}`;
      app.innerHTML = `${faixaProp()}<h1>Confira</h1><div class="cartao pre">${esc(txt)}</div>
        <div class="linha-botoes"><button class="btn" id="corrigir">Corrigir</button><button class="btn prim" id="confirmar">Enviar</button></div>`;
      $("#corrigir").onclick = () => desenhar();
      $("#confirmar").onclick = () => {
        try { enfileirar("leite", dados); } catch (er) { aviso(er.message, 6000); return; }
        guarda.tirar(chaveR);
        app.innerHTML = `<div class="ok"><b>${navigator.onLine ? "Enviando…" : "Guardado no celular."}</b><p>${navigator.onLine ? "O notebook lança quando sincronizar." : "Vai sozinho quando tiver sinal. Pode continuar lançando."}</p></div>
          <div class="linha-botoes"><button class="btn" id="outro">Lançar outra ordenha</button><button class="btn prim" id="inicio">Início</button></div>`;
        $("#outro").onclick = () => mostrar("leite"); $("#inicio").onclick = () => ir("inicio");
      };
    } catch (er) { $("#msg").innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
  };
  desenhar();
};

/* ---------------------------------------------------------------- lista de pesagem do concentrado (só leitura) */
TELAS.batida = async () => {
  if (!prop()) return escolherProp(() => mostrar("batida"));
  const r = await carregarResumo();
  const ls = (r.lotes && r.lotes.batida && r.lotes.batida[prop()]) || [];
  const kg = Number(guarda.ler("batida_kg", 500)) || 500;
  app.innerHTML = `${voltar()}${faixaProp()}<h1>Ração — batida</h1>
    <p class="sub">Lista de pesagem do concentrado em uso (calculada no notebook${r.gerado_em ? " em " + esc(r.gerado_em) : ""}).</p>
    <div class="cartao"><label>Tamanho da batida (kg)</label><input id="bt-kg" inputmode="decimal" value="${kg}">
      <p class="nota">Em 500 kg a lista já vem arredondada para sacos inteiros quando dá. Em outro tamanho é só a conta proporcional (pese na balança).</p></div>
    ${ls.length ? ls.map(c => {
      const f = kg / c.kg;
      return `<div class="cartao"><b>${esc(c.codigo)} — ${esc(c.nome)}</b><small class="sub" style="display:block">versão ${esc(c.versao)}</small>
        <table class="tab">${c.linhas.map(x => `<tr><td>${esc(x.alimento)}</td><td class="n"><b>${num1v(f === 1 ? x.kg : x.pct * kg / 100)} kg</b>${f === 1 ? `<small class="sub" style="display:block">${esc(x.como)}</small>` : ""}</td></tr>`).join("")}
        <tr><td><b>Total</b></td><td class="n"><b>${num1v(f === 1 ? c.total : kg)} kg</b></td></tr></table></div>`; }).join("")
      : `<p class="sub">Nenhum concentrado em uso cadastrado no notebook${prop() === "TR" ? " para a TR" : ""}.</p>`}`;
  ligarVoltar();
  const tp = $("#trocar-prop"); if (tp) tp.onclick = () => escolherProp(() => mostrar("batida"));
  $("#bt-kg").onchange = e => { const v = numero(e.target.value); if (v && v >= 10 && v <= 20000) { guarda.gravar("batida_kg", v); TELAS.batida(); } };
};

/* ---------------------------------------------------------------- trato */
TELAS.trato = async () => {
  const r = await carregarResumo();
  const lp = r.lotes && !Array.isArray(r.lotes) ? ((r.lotes.trato_prop || {})[prop()] || r.lotes.trato) : r.lotes;
  const lotes = (lp && lp.length ? lp : ["Vacas em lactação", "Vacas secas", "Bezerras", "Novilhas"]);
  const produtos = r.produtos_trato && r.produtos_trato.length ? r.produtos_trato : ["palma forrageira", "bagaço de cana", "ração (mistura)"];
  formulario("Trato", `<label>Data e hora</label><input type="datetime-local" name="quando" value="${agoraLocal()}" max="${agoraLocal()}" required>
    <label>Lote</label>${radios("lote", lotes.map(l => [l, l]), lotes[0])}
    <label>Produto</label><select name="produto" required><option value="">Escolha…</option>${produtos.map(p => `<option>${esc(p)}</option>`).join("")}<option value="outro">Outro (escrever)</option></select>
    <div id="bl-outro" style="display:none"><label>Qual produto</label><input name="produto_outro"></div>
    <label>Quantidade</label><input name="quantidade" inputmode="decimal" required placeholder="ex.: 350">
    <label>Unidade</label>${radios("unidade", [["kg", "kg"], ["saco", "saco"], ["carrinho", "carrinho de mão"], ["balde", "balde"]], "kg")}
    <label>Observação</label><input name="obs" placeholder="opcional">`,
    f => {
      const q = val(f, "quando"); exigir(q && q.slice(0, 10) <= hoje(), "Data/hora inválida.");
      const prod = val(f, "produto") === "outro" ? val(f, "produto_outro") : val(f, "produto");
      exigir(prod, "Escolha o produto.");
      const n = numero(val(f, "quantidade")); exigir(n != null && n > 0 && n < 100000, "Quantidade inválida.");
      return { data: q.slice(0, 10), hora: q.slice(11, 16), lote: marcado(f, "lote"), produto: prod, quantidade: virgula(n), unidade: marcado(f, "unidade") || "kg", obs: val(f, "obs") };
    },
    d => `Data: ${brData(d.data)} às ${d.hora}\nLote: ${d.lote}\nProduto: ${d.produto}\nQuantidade: ${d.quantidade} ${d.unidade}${d.obs ? "\nObs.: " + d.obs : ""}`,
    "trato",
    f => { const s = f.querySelector("[name=produto]"); s.onchange = () => { $("#bl-outro").style.display = s.value === "outro" ? "" : "none"; }; s.onchange(); });
};

/* ---------------------------------------------------------------- ocorrência */
const OCORRENCIAS = [["cio", "Cio"], ["parto", "Parto"], ["doente", "Vaca doente"], ["remedio", "Remédio aplicado"]];
TELAS.ocorrencia = async () => {
  const r = await carregarResumo();
  const lista = animais(r);
  formulario("Ocorrência", `<label>O que aconteceu</label>${radios("ocorrencia", OCORRENCIAS)}
    ${campoData()}
    <label>Animal</label>${lista.length ? `<select name="brinco" required>${optAnimais(lista)}</select>` : `<input name="brinco" inputmode="numeric" placeholder="número do brinco" required>`}
    <div data-oc="cio"><label>Quando viu</label>${radios("periodo", [["manha", "Manhã"], ["tarde", "Tarde"], ["noite", "Noite"]])}
      <label>O que viu</label>${checks("sinais_cio", [["parada", "Parada para montar"], ["montando", "Montando nas outras"], ["muco", "Muco claro"], ["inquieta", "Inquieta / berrando"]])}</div>
    <div data-oc="parto"><label>Nasceu</label>${radios("cria", [["bezerra", "Bezerra"], ["bezerro", "Bezerro"], ["gemeos", "Gêmeos"], ["morto", "Nasceu morto"]])}
      <label>Como foi</label>${radios("ajuda", [["sozinha", "Sozinha"], ["ajuda", "Precisou de ajuda"]])}
      <label>Placenta saiu?</label>${radios("placenta", [["sim", "Sim"], ["nao", "Ainda não"]])}
      <label>Cria mamou o colostro?</label>${radios("colostro", [["sim", "Sim"], ["nao", "Ainda não"]])}</div>
    <div data-oc="doente"><label>O que tem</label>${checks("sinais", [["nao_come", "Não come"], ["febre", "Febre / quente"], ["manca", "Mancando"], ["leite_alterado", "Leite com grumo"], ["diarreia", "Diarreia"], ["caida", "Caída / fraca"]])}</div>
    <div data-oc="remedio"><label>Remédio (nome da caixa)</label><input name="produto">
      <label>Quanto aplicou</label><input name="dose" placeholder="ex.: 10 ml">
      <label>Como aplicou</label><select name="via"><option value="">Escolha…</option><option>Injeção no músculo</option><option>Injeção na veia</option><option>Injeção debaixo do couro</option><option>Dentro do úbere (bisnaga)</option><option>Pela boca</option><option>Derramado no lombo</option><option>Na pele / ferida</option></select>
      <label>Carência do LEITE (dias, da bula)</label><input name="carencia" inputmode="numeric" placeholder="ex.: 4">
      <label>Carência da CARNE (dias, da bula)</label><input name="carencia_carne" inputmode="numeric" placeholder="ex.: 30">
      <p class="nota">Não sabe a carência? Deixe em branco: o Wagner confere antes de lançar. Leite dessa vaca fora do tanque até lá.</p></div>
    <label>Observação</label><textarea name="obs" placeholder="detalhes"></textarea>`,
    f => {
      const oc = marcado(f, "ocorrencia"); exigir(oc, "Escolha o que aconteceu.");
      const d = { ocorrencia: oc, data: dataOk(val(f, "data")), brinco: val(f, "brinco"), obs: val(f, "obs") };
      exigir(d.brinco, "Escolha o animal.");
      if (oc === "cio") { d.periodo = marcado(f, "periodo"); d.sinais_cio = marcados(f, "sinais_cio"); }
      if (oc === "parto") { d.cria = marcado(f, "cria"); exigir(d.cria, "Diga o que nasceu."); d.ajuda = marcado(f, "ajuda"); d.placenta = marcado(f, "placenta"); d.colostro = marcado(f, "colostro"); }
      if (oc === "doente") { d.sinais = marcados(f, "sinais"); exigir(d.sinais.length || d.obs, "Diga o que a vaca tem."); }
      if (oc === "remedio") {
        d.produto = val(f, "produto"); exigir(d.produto, "Informe o nome do remédio.");
        d.dose = val(f, "dose"); d.via = val(f, "via"); d.carencia = val(f, "carencia"); d.carencia_carne = val(f, "carencia_carne");
        if (d.carencia) exigir(/^\d{1,3}$/.test(d.carencia), "Carência do leite em dias (número)."); if (d.carencia_carne) exigir(/^\d{1,3}$/.test(d.carencia_carne), "Carência da carne em dias (número).");
      }
      return d;
    },
    d => {
      const nome = Object.fromEntries(OCORRENCIAS)[d.ocorrencia];
      let t = `${nome} — animal ${d.brinco}\nData: ${brData(d.data)}`;
      if (d.ocorrencia === "cio") t += `${d.periodo ? "\nQuando: " + d.periodo : ""}${d.sinais_cio.length ? "\nSinais: " + d.sinais_cio.join(", ") : ""}`;
      if (d.ocorrencia === "parto") t += `\nNasceu: ${d.cria}${d.ajuda ? "\nParto: " + d.ajuda : ""}${d.placenta ? "\nPlacenta saiu: " + d.placenta : ""}${d.colostro ? "\nMamou colostro: " + d.colostro : ""}`;
      if (d.ocorrencia === "doente") t += `\nSinais: ${d.sinais.join(", ")}`;
      if (d.ocorrencia === "remedio") t += `\nRemédio: ${d.produto}${d.dose ? " — " + d.dose : ""}${d.via ? "\nVia: " + d.via : ""}\nCarência leite: ${d.carencia ? d.carencia + " dias" : "não informada (Wagner confere)"}${d.carencia_carne ? "\nCarência carne: " + d.carencia_carne + " dias" : ""}`;
      return t + (d.obs ? "\nObs.: " + d.obs : "");
    },
    "ocorrencia",
    f => { const atual = () => { const oc = marcado(f, "ocorrencia"); $$("[data-oc]", f).forEach(b => b.style.display = b.dataset.oc === oc ? "" : "none"); }; $$("[name=ocorrencia]", f).forEach(x => x.onchange = atual); atual(); });
};

/* ---------------------------------------------------------------- chuva */
TELAS.chuva = async () => {
  formulario("Chuva", `${campoData("Data da leitura")}<label>Milímetros no pluviômetro</label><input name="mm" inputmode="decimal" required placeholder="ex.: 12">
    <p class="nota">Leia e esvazie o pluviômetro sempre no mesmo horário.</p><label>Observação</label><input name="obs" placeholder="opcional">`,
    f => { const n = numero(val(f, "mm")); exigir(n != null && n >= 0 && n <= 400, "Milímetros inválidos."); return { data: dataOk(val(f, "data")), mm: virgula(n), obs: val(f, "obs") }; },
    d => `Data: ${brData(d.data)}\nChuva: ${d.mm} mm${d.obs ? "\nObs.: " + d.obs : ""}`, "chuva");
};

/* ---------------------------------------------------------------- fotos dos animais (v1.7)
   Até 4 por animal; a 1ª é a CAPA (aparece no rebanho). Só o dono coloca, troca a capa e tira; todos veem.
   Foto nova vai direto (precisa de sinal); trocar capa/tirar vai pela fila (sem sinal também). O notebook guarda
   na pasta do animal e publica miniatura (_p) e média (_m); o app pede essas cópias à caixa postal e guarda no celular. */
const MAX_FOTOS = 4;
const CACHE_FOTOS = "campo-fotos";
const idFoto = () => { const b = new Uint8Array(6); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, "0")).join(""); };
const fotosMem = {};
async function urlsFotos(nomes) {
  const out = {}, faltam = [];
  let cx = null; try { cx = await caches.open(CACHE_FOTOS); } catch { }
  for (const n of [...new Set(nomes)]) {
    if (fotosMem[n]) { out[n] = fotosMem[n]; continue; }
    const r = cx && await cx.match("/_fotos/" + n + ".jpg");
    if (r) { out[n] = fotosMem[n] = URL.createObjectURL(await r.blob()); continue; }
    faltam.push(n);
  }
  const s = sessao();
  if (faltam.length && s && navigator.onLine) {
    for (let i = 0; i < faltam.length; i += 20) {
      let j; try { j = await api("fotos", { token: s.token, nomes: faltam.slice(i, i + 20) }); } catch { break; }
      for (const [n, b64] of Object.entries(j.fotos || {})) {
        if (!b64) continue;
        const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        const blob = new Blob([u8], { type: "image/jpeg" });
        try { if (cx) await cx.put("/_fotos/" + n + ".jpg", new Response(blob, { headers: { "Content-Type": "image/jpeg" } })); } catch { }
        out[n] = fotosMem[n] = URL.createObjectURL(blob);
      }
    }
  }
  return out;
}
/* depois de montar a tela: troca cada <img data-foto="id_p"> pela foto (do celular ou da caixa postal) */
async function encherFotos(raiz = document) {
  const imgs = $$("img[data-foto]", raiz).filter(i => !i.src);
  if (!imgs.length) return;
  const u = await urlsFotos(imgs.map(i => i.dataset.foto));
  imgs.forEach(i => { if (u[i.dataset.foto]) { i.src = u[i.dataset.foto]; i.classList.add("tem"); } });
}
/* mudanças feitas neste celular que o notebook ainda não processou */
const fotosPend = () => guarda.ler("fotos_pend", []);
function limparPend(r) {
  const lim = Date.now() - 4 * 864e5;
  const manter = fotosPend().filter(p => {
    if (p.quando < lim) return false;
    const pp = r && r.propriedades && r.propriedades[p.prop]; if (!pp) return true;
    const a = (pp.animais || []).find(x => x.brinco === p.brinco); if (!a || !a.fotos) return true;
    if (p.acao === "nova") return !a.fotos.includes(p.foto);
    if (p.acao === "remover") return a.fotos.includes(p.foto) || Date.now() - p.quando < 30 * 60000;
    return a.fotos[0] !== p.foto;
  });
  guarda.gravar("fotos_pend", manter);
}
/* lista final de fotos de um animal: a do notebook + o que foi mudado aqui e ainda não entrou */
function fotosDoAnimal(a) {
  let l = (a.fotos || []).map(id => ({ id }));
  for (const p of fotosPend().filter(x => x.prop === prop() && x.brinco === a.brinco)) {
    if (p.acao === "nova" && !l.some(x => x.id === p.foto)) { const n = { id: p.foto, mini: p.mini, pend: "chegando" }; l = p.capa ? [n, ...l] : [...l, n]; }
    if (p.acao === "remover") l = l.filter(x => x.id !== p.foto);
    if (p.acao === "capa") { const x = l.find(y => y.id === p.foto); if (x) { l = [x, ...l.filter(y => y !== x)]; x.pend = x.pend || "nova capa"; } }
  }
  return l;
}
const capaDe = a => { const f = fotosDoAnimal(a)[0]; return f ? f : null; };
/* miniatura da capa (lista do rebanho); sem foto: marcador vazio */
const miniCapa = a => { const f = capaDe(a); return f ? (f.mini ? `<img class="mini-foto tem" src="${esc(f.mini)}" alt="">` : `<img class="mini-foto" data-foto="${esc(f.id)}_p" alt="">`) : `<span class="mini-foto vazia">🐄</span>`; };
function miniDe(blobOuImg) { /* prévia 480 px para mostrar já, antes de o notebook publicar */
  return new Promise(ok => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"), m = Math.min(img.width, img.height); c.width = c.height = 480; c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 3, m, m, 0, 0, 480, 480); ok(c.toDataURL("image/jpeg", 0.72)); }; img.onerror = () => ok(""); img.src = URL.createObjectURL(blobOuImg); });
}
/* v1.7.3: com foto "chegando", o app busca sozinho o resumo novo (no máximo a cada 30 s) e confere de novo a cada
   1 min enquanto a tela de fotos/animais estiver aberta — sem precisar tocar em Atualizar */
let fotoEnviando = false, timerFotos = null;
function resumoFotos() {
  const c = guarda.ler("resumo", null);
  const velho = !c || Date.now() - (c._lido || 0) > 30000;
  return carregarResumo(fotosPend().length > 0 && velho && navigator.onLine);
}
function vigiarFotos(tela, extra) {
  clearTimeout(timerFotos);
  if (!fotosPend().length) return;
  timerFotos = setTimeout(() => {
    if ((location.hash.slice(1) || "inicio") !== tela || fotoEnviando || document.hidden) return vigiarFotos(tela, extra);
    TELAS[tela](extra).catch(() => { });
  }, 60000);
}
/* rebanho de qualquer um: nome, brinco e capa; toque abre as fotos */
TELAS.animais = async () => {
  const r = await resumoFotos();
  limparPend(r);
  if (!prop()) throw new Error("Escolha a propriedade no Início.");
  const lista = animais(r), b = guarda.ler("animais_busca", "");
  const sa = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const vis = lista.filter(a => !b || sa(`${a.brinco} ${a.codigo} ${a.nome} ${a.fisico}`).includes(sa(b)));
  const ordemCat = ["vaca", "novilha", "bezerra", "bezerro", "garrote", "touro", "boi"];
  const cats = [...new Set(vis.map(a => a.categoria))].sort((x, y) => (ordemCat.indexOf(x) + 99) % 99 - (ordemCat.indexOf(y) + 99) % 99);
  app.innerHTML = `${voltar()}<h1>Animais — ${esc(PROPS[prop()].nome)}</h1>
    <p class="sub">${ehDono() ? "Toque no animal para ver, colocar ou trocar as fotos (até 4; a 1ª é a capa)." : "Toque no animal para ver as fotos."}</p>
    <input id="busca-an" value="${esc(b)}" placeholder="Buscar por brinco ou nome" inputmode="search">
    ${cats.map(cat => `<h2>${esc(cat || "outros")} (${vis.filter(a => a.categoria === cat).length})</h2><div class="cartao">${vis.filter(a => a.categoria === cat).map(a => `<button class="item-animal" data-fotos="${esc(a.brinco)}">${miniCapa(a)}<div><b>${esc(a.codigo || a.brinco)}${a.nome ? " " + esc(a.nome) : ""}</b><small>${esc([a.fisico ? "brinco " + a.fisico : "", a.estado].filter(Boolean).join(" · "))}</small><small>${fotosDoAnimal(a).length ? fotosDoAnimal(a).length + " foto(s)" : "sem foto"}</small></div><span class="lado">›</span></button>`).join("")}</div>`).join("") || `<p class="sub">Nenhum animal.</p>`}`;
  ligarVoltar();
  $("#busca-an").onchange = e => { guarda.gravar("animais_busca", e.target.value.trim()); TELAS.animais(); };
  $$("[data-fotos]").forEach(x => x.onclick = () => ir("fotos", { brinco: x.dataset.fotos }));
  encherFotos(app);
  vigiarFotos("animais");
};
TELAS.fotos = async ({ brinco } = {}) => {
  const r = await resumoFotos();
  limparPend(r);
  brinco = brinco || guarda.ler("fotos_brinco", "");
  guarda.gravar("fotos_brinco", brinco);
  const a = animais(r).find(x => x.brinco === brinco);
  if (!a) throw new Error("Animal não encontrado nesta propriedade.");
  const dono = ehDono(), fs = fotosDoAnimal(a);
  const veio = guarda.ler("fotos_volta", "animais");
  const imgF = (f, cls) => f.mini && f.pend === "chegando" ? `<img class="${cls} tem" src="${esc(f.mini)}" alt="">` : `<img class="${cls}" data-foto="${esc(f.id)}_m" alt="">`;
  app.innerHTML = `<button class="voltar" id="voltar-f">‹ Voltar</button><h1>${esc(a.codigo || a.brinco)} ${esc(a.nome || "")}</h1>
    <p class="sub">${esc([a.fisico ? "brinco " + a.fisico : "", a.categoria, a.estado].filter(Boolean).join(" · "))}</p>
    ${fs.length ? `<div class="galeria">${fs.map((f, i) => `<figure class="${i === 0 ? "capa" : ""}">${imgF(f, "foto-g")}<figcaption>${i === 0 ? "<b>Capa</b>" : "Foto " + (i + 1)}${f.pend ? ` · ⏳ ${esc(f.pend)}` : ""}</figcaption>
      ${dono ? `<div class="acoes-foto">${i && !f.pend ? `<button class="btn peq" data-capa="${esc(f.id)}">Tornar capa</button>` : ""}<button class="btn peq excluir" data-tirar="${esc(f.id)}">🗑️ Excluir</button></div>` : ""}</figure>`).join("")}</div>`
      : `<div class="cartao"><p class="sub">Este animal ainda não tem foto.</p></div>`}
    ${fs.some(f => f.pend) ? `<p class="nota">⏳ = mudança feita neste celular; entra na fazenda quando o notebook sincronizar (a cada 10 min com ele ligado).</p>` : ""}
    ${dono ? (fs.length < MAX_FOTOS ? `<h2>Colocar foto (${fs.length} de ${MAX_FOTOS})</h2><form id="f" class="cartao">
      <label class="btn larga">📷 Tirar foto agora<input type="file" name="cam" accept="image/*" capture="environment" hidden></label>
      <label class="btn larga">🖼️ Escolher da galeria<input type="file" name="gal" accept="image/*" hidden></label>
      <label class="chk-capa"><input type="checkbox" name="capa" ${fs.length ? "" : "checked disabled"}> Usar como capa</label>
      <p class="nota">Dica: o animal inteiro, de lado, com o brinco aparecendo. A foto vai com sinal de internet.</p><div id="msg"></div></form>`
      : `<p class="nota">Já tem ${MAX_FOTOS} fotos (o máximo). Para colocar outra, exclua uma.</p>`) : ""}`;
  $("#voltar-f").onclick = () => { if (veio === "ficha") ir("ficha", { brinco }); else ir("animais"); };
  $$(".foto-g").forEach(im => im.onclick = () => { if (im.src) { const v = document.createElement("div"); v.className = "visor"; v.innerHTML = `<img src="${im.src}" alt="">`; v.onclick = () => v.remove(); document.body.append(v); } });
  const pend = (acao, foto, extra = {}) => { const l = fotosPend(); l.push({ prop: prop(), brinco, acao, foto, quando: Date.now(), ...extra }); guarda.gravar("fotos_pend", l); };
  $$("[data-capa]").forEach(b => b.onclick = () => { enfileirar("foto", { acao: "capa", foto: b.dataset.capa, brinco }); pend("capa", b.dataset.capa); aviso("Nova capa marcada ✔"); TELAS.fotos({ brinco }); });
  $$("[data-tirar]").forEach(b => b.onclick = () => { if (!confirm("Excluir esta foto do animal? (no notebook ela vai para a lixeira e pode ser recuperada)")) return; enfileirar("foto", { acao: "remover", foto: b.dataset.tirar, brinco }); guarda.gravar("fotos_pend", fotosPend().filter(x => !(x.acao === "nova" && x.foto === b.dataset.tirar))); pend("remover", b.dataset.tirar); aviso("Foto excluída ✔"); TELAS.fotos({ brinco }); });
  const f = $("#f");
  if (f) $$("input[type=file]", f).forEach(inp => inp.onchange = async () => {
    const arq = inp.files[0], msg = $("#msg"); if (!arq) return;
    msg.innerHTML = `<p class="sub">Preparando a foto…</p>`;
    try {
      exigir(arq.type.startsWith("image/"), "Escolha uma foto.");
      exigir(navigator.onLine, "Sem sinal: a foto só vai com internet. Tente quando tiver sinal.");
      const { mime, b64 } = await reduzirImagem(arq, 1600);
      const mini = await miniDe(arq);
      const id = idFoto(), capa = !fs.length || $("[name=capa]", f).checked;
      fotoEnviando = true;
      msg.innerHTML = `<p class="sub">Enviando…</p>`;
      try { await api("foto_nova", { token: sessao().token, id, mime, base64: b64, dados: { propriedade: prop(), brinco, capa, enviado_em: new Date().toISOString() } }); }
      catch (e) { throw new Error(/desconhecida/i.test(e.message) ? "A caixa postal ainda não recebe fotos: ela precisa ser atualizada (peça ao Claude)." : e.message); }
      pend("nova", id, { mini, capa });
      aviso("Foto enviada ✔");
      TELAS.fotos({ brinco });
    } catch (er) { msg.innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
    finally { fotoEnviando = false; }
  });
  encherFotos(app);
  vigiarFotos("fotos", { brinco });
};

/* ---------------------------------------------------------------- comprovante (dono) */
TELAS.comprovante = async () => {
  if (!ehDono()) return ir("inicio");
  app.innerHTML = `${voltar()}<h1>Comprovante</h1><form id="f" class="cartao">
    <label>Foto ou PDF</label><input type="file" name="arq" accept="image/*,application/pdf" required>
    <label>Pago com</label>${radios("pago_com", [["caixa", "Dinheiro da fazenda"], ["meu", "Meu dinheiro (vira aporte)"]], "caixa")}
    <label>Observação</label><input name="obs" placeholder="ex.: diária do Coroa, frete do bagaço">
    <p class="nota">O comprovante é lido no notebook (valor, data, quem recebeu). O que não ficar claro vai para "A conferir".</p>
    <button class="btn prim larga">Enviar</button><div id="msg"></div></form>`;
  ligarVoltar();
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const msg = $("#msg"); msg.innerHTML = `<p class="sub">Preparando…</p>`;
    try {
      const arq = $("[name=arq]").files[0]; exigir(arq, "Escolha a foto ou o PDF.");
      let mime = arq.type, b64;
      if (mime.startsWith("image/")) { ({ mime, b64 } = await reduzirImagem(arq)); }
      else { exigir(mime === "application/pdf", "Envie foto ou PDF."); exigir(arq.size <= 8e6, "PDF maior que 8 MB."); b64 = await paraBase64(arq); }
      exigir(navigator.onLine, "Sem sinal: comprovante só vai com internet. Tente quando tiver sinal.");
      msg.innerHTML = `<p class="sub">Enviando…</p>`;
      await api("comprovante", { token: sessao().token, id: uid(), mime, base64: b64, dados: { pago_com: marcado($("#f"), "pago_com"), obs: val($("#f"), "obs"), enviado_em: new Date().toISOString() } });
      app.innerHTML = `<div class="ok"><b>Comprovante enviado ✔</b><p>Será lido quando o notebook sincronizar.</p></div><button class="btn prim larga" id="inicio">Início</button>`;
      $("#inicio").onclick = () => ir("inicio");
    } catch (er) { msg.innerHTML = `<div class="erro">${esc(er.message)}</div>`; }
  };
};
function paraBase64(blob) { return new Promise((ok, falha) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = falha; fr.readAsDataURL(blob); }); }
async function reduzirImagem(arq, max = 1800) {
  const url = URL.createObjectURL(arq);
  try {
    const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error("Não consegui abrir a foto.")); i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.8));
    return { mime: "image/jpeg", b64: await paraBase64(blob) };
  } finally { URL.revokeObjectURL(url); }
}

/* ---------------------------------------------------------------- ajustes (dono): Telegram */
TELAS.ajustes = async () => {
  if (!ehDono()) return ir("inicio");
  const r = await carregarResumo(true);
  app.innerHTML = `${voltar()}<h1>Avisos</h1>
    <div class="cartao"><b>E-mail</b><p class="sub">Ligado: cada envio do app gera um e-mail para você.</p></div>
    <div class="cartao"><b>Telegram ${r.telegram ? "— ligado ✔" : ""}</b>
      <p class="sub">1) No Telegram, procure <b>@BotFather</b>, mande <b>/newbot</b>, escolha um nome (ex.: Fazenda WM Avisos) e um usuário terminado em "bot".<br>
      2) Copie o <b>token</b> que ele mandar (números, dois-pontos e letras) e cole aqui.</p>
      <label>Token do robô</label><input id="tok" autocomplete="off" placeholder="123456789:AA…">
      <button class="btn prim larga" id="salvar">Salvar token</button>
      <p class="sub" style="margin-top:14px">3) Abra o seu robô no Telegram, toque em <b>Iniciar</b> e depois:</p>
      <button class="btn larga" id="vincular">Ligar avisos neste Telegram</button><div id="msg"></div></div>`;
  ligarVoltar();
  const msg = $("#msg");
  $("#salvar").onclick = async () => { msg.innerHTML = ""; try { const j = await api("telegram_config", { token: sessao().token, bot_token: $("#tok").value }); $("#tok").value = ""; msg.innerHTML = `<div class="ok">Token aceito: robô ${esc(j.robo)}. Agora faça o passo 3.</div>`; } catch (e) { msg.innerHTML = `<div class="erro">${esc(e.message)}</div>`; } };
  $("#vincular").onclick = async () => { msg.innerHTML = ""; try { await api("telegram_vincular", { token: sessao().token }); msg.innerHTML = `<div class="ok">Pronto! Você deve ter recebido uma mensagem de teste no Telegram.</div>`; guarda.tirar("resumo"); } catch (e) { msg.innerHTML = `<div class="erro">${esc(e.message)}</div>`; } };
};

/* ---------------------------------------------------------------- início do app */
(function iniciar() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("c")) {
    const id = h.get("c").replace(/[^A-Za-z0-9_-]/g, "");
    guarda.gravar("endpoint", id);
    const codigo = (h.get("k") || "").replace(/[^A-Za-z0-9]/g, "");
    history.replaceState({ tela: codigo ? "convite" : "entrar" }, "", codigo ? "#convite" : "#entrar");
    if (codigo) { mostrar("convite", { codigo }); } else mostrar("entrar");
  } else {
    const t = location.hash.slice(1) || "inicio";
    history.replaceState({ tela: t }, "", "#" + t);
    mostrar(t === "convite" ? "entrar" : t);
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
  enviarFila();
})();
