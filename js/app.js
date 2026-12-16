/*
 * Portal do Integrador THP — login, configurador de kits (aba Novo pedido) e folha do pedido em PDF.
 * A montagem do kit está em kit.js (mesma lógica da planilha WEG). O acompanhamento está em acompanhamento.js.
 */
'use strict';

// ── Utilitários (também usados por acompanhamento.js) ──
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => n == null || isNaN(n) ? '–' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fData = d => !d ? '–' : String(d).startsWith('9999') ? 'indeterminada' : String(d).slice(0, 10).split('-').reverse().join('/');
const titulo = s => String(s || '').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
const digitos = t => String(t || '').replace(/\D/g, '');
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const brl = v => 'R$ ' + fmt(v, 2);
const fQtd = v => fmt(v, Number.isInteger(+v) ? 0 : 2);
let ABA = 'pedido';

// Sessão do login com senha: guardada no navegador e enviada no cabeçalho X-THP-Sessao (além do cookie)
const SESSAO = 'thp_portal_sessao';
const lerSessao = () => { try { return localStorage.getItem(SESSAO) || ''; } catch (e) { return ''; } };
const gravarSessao = v => { try { v ? localStorage.setItem(SESSAO, v) : localStorage.removeItem(SESSAO); } catch (e) { /* sem armazenamento */ } };
async function api(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const sess = lerSessao(); if (sess) headers['X-THP-Sessao'] = sess;
  const r = await fetch(url, { credentials: 'same-origin', ...opts, headers });
  if (r.status === 401) { mostrarLogin(); throw new Error('login'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || ('Erro ' + r.status));
  return d;
}

// ── Estado ──
let CAT = null, ME = null, LISTAS = [];
const UFS_REGIAO = {
  Norte: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'], Nordeste: ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'],
  'Centro Oeste': ['DF', 'GO', 'MS', 'MT'], Sudeste: ['ES', 'MG', 'RJ', 'SP'], Sul: ['PR', 'RS', 'SC'],
};
const st = {
  sistema: 'string', inversores: [{ nome: '', qtd: 1 }], baterias: [], extras: [], ajustes: {}, arranjos: [],
};
const RASCUNHO = 'thp_portal_rascunho_v1';

// ── Login ──
function mostrarLogin() { $('app').hidden = true; $('login').hidden = false; $('lEmail').focus(); }
$('fLogin').onsubmit = async e => {
  e.preventDefault();
  $('bEntrar').disabled = true; $('lMsg').textContent = '';
  try {
    const d = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ email: $('lEmail').value.trim(), senha: $('lSenha').value }) });
    const j = await d.json().catch(() => ({}));
    if (!d.ok) throw new Error(j.detail || 'E-mail ou senha inválidos.');
    gravarSessao(j.sessao || '');
    $('lSenha').value = '';
    await iniciar();
    if ($('app').hidden) $('lMsg').textContent = 'Senha aceita, mas a sessão não abriu. Avise a THP.';
  } catch (err) { $('lMsg').textContent = err.message === 'login' ? 'Não foi possível abrir a sessão. Tente de novo.' : err.message; }
  finally { $('bEntrar').disabled = false; }
};
$('bSair').onclick = async () => {
  gravarSessao('');
  await fetch('/api/sair', { method: 'POST' });
  if (ME && ME.ms) location.href = '/.auth/logout?post_logout_redirect_uri=/';  // sai também da conta Microsoft
  else location.reload();
};

async function iniciar() {
  try { ME = await api('/api/me'); }
  catch (e) { if (e.message !== 'login') { mostrarLogin(); $('lMsg').textContent = e.message; } return; }
  $('login').hidden = true; $('app').hidden = false;
  $('uNome').textContent = ME.nome + (ME.integrador && ME.integrador !== ME.nome ? ` · ${ME.integrador}` : '');
  if (ME.thp && ME.simulacoes.length) {
    $('simulaBox').hidden = false;
    $('simula').innerHTML = '<option value="">— meu login —</option>' + ME.simulacoes.map(s => `<option value="${s.chave}">${esc(s.nome)}</option>`).join('');
    $('simula').onchange = async e => { ME = await api('/api/me' + (e.target.value ? '?como=' + e.target.value : '')); verComo(); };
  }
  if (!CAT) {
    try {
      LISTAS = (await api('/api/listas')).listas || [];
      let pref = ''; try { pref = (JSON.parse(localStorage.getItem(RASCUNHO) || '{}') || {}).lista || ''; } catch (e) { /* sem rascunho */ }
      const id = LISTAS.some(l => l.id === pref) ? pref : (LISTAS[0] || {}).id;
      CAT = await api('/api/catalogo?est=1' + (id ? '&lista=' + encodeURIComponent(id) : ''));
    } catch (e) { if (e.message !== 'login') alert('Não foi possível carregar a lista de preços: ' + e.message); return; }
    montarFormulario();
  }
  calcular();
  try { PD_CFG = await api('/api/pedidos/config'); } catch (e) { PD_CFG = { ativo: false }; }
  $('abaAcomp').hidden = !PD_CFG.ativo;
  carregarVerba();
}

// ── Equipe THP: "Ver como integrador" — desconto, verba, propostas BESS, acompanhamento e verba como o integrador vê ──
let COMO_ID = '';
function verComo() {
  COMO_ID = ME.simulando && ME.comoId ? String(ME.comoId) : '';
  $('uNome').textContent = ME.nome + (ME.simulando ? ` · vendo como ${ME.simulando}` : (ME.integrador && ME.integrador !== ME.nome ? ` · ${ME.integrador}` : ''));
  if (CAT) descontoPadrao();
  pdComo = COMO_ID; PEDIDOS = null;
  vbComo = COMO_ID;
  PROPOSTAS = null; if ($('bComo').options.length) $('bComo').value = COMO_ID;
  carregarVerba();   // recalcula o pedido com o saldo do integrador
  if (ABA === 'acomp') renderPedidos();
  if (ABA === 'verba') abrirVerba();
  if (ABA === 'perf') abrirPerformance();
  if (ABA === 'bess') carregarPropostas();
  LEADS_DE = null; if (ABA === 'leads') abrirLeads();
}

// ── Leads: a página de leads do weg-leads abre aqui dentro, já autenticada (login único) ──
let LEADS_DE = null;  // de quem é o token carregado (integrador ou "ver como")
async function abrirLeads() {
  const quem = COMO_ID || 'eu';
  if (LEADS_DE === quem) return;
  const f = $('ldFrame'), nota = $('ldNota');
  if (ME.thp && !COMO_ID) {  // equipe THP: aqui são os leads de um integrador; a base completa fica no weg-leads
    f.hidden = true; nota.hidden = false; LEADS_DE = null;
    nota.innerHTML = `Esta aba mostra os leads repassados a <b>um integrador</b>: escolha o integrador em <b>Ver como</b> (no alto da página).<br>
      Para a base completa da THP (Potencial BESS, outorgas, GD), abra o weg-leads com a mesma conta Microsoft:
      <a class="lnk" href="https://weg-leads.onrender.com/bess" target="_blank" rel="noopener">Potencial BESS</a> ·
      <a class="lnk" href="https://weg-leads.onrender.com/outorgas" target="_blank" rel="noopener">Outorgas</a>`;
    return;
  }
  f.hidden = true; nota.hidden = false; nota.textContent = 'Carregando seus leads… (na primeira entrada do dia pode levar até 1 minuto)';
  try {
    const nome = COMO_ID ? ((ME.simulacoes || []).find(s => String(s.crmId) === String(COMO_ID)) || {}).nome || '' : '';
    const d = await api('/api/leads_token' + (COMO_ID ? `?como=${encodeURIComponent(COMO_ID)}&nome=${encodeURIComponent(nome)}` : ''));
    // parâmetro novo a cada troca: se só o "#t=" mudasse, o navegador não recarregaria a página e ficaria o integrador anterior
    f.src = d.url.replace('#', (d.url.split('#')[0].includes('?') ? '&' : '?') + 'v=' + Date.now() + '#'); f.hidden = false; nota.hidden = true; LEADS_DE = quem;
  } catch (e) { if (e.message !== 'login') nota.textContent = e.message; }
}

// ── Abas ──
document.querySelectorAll('.aba').forEach(b => b.onclick = () => {
  ABA = b.dataset.aba;
  document.querySelectorAll('.aba').forEach(x => x.classList.toggle('on', x === b));
  if (ABA === 'pedido' || ABA === 'bess' || ABA === 'proposta') modoPedido(ABA === 'bess' ? 'bess' : ABA === 'proposta' ? 'proposta' : 'solar');
  $('vPedido').hidden = ABA !== 'pedido' && ABA !== 'bess' && ABA !== 'proposta';
  $('vAcomp').hidden = ABA !== 'acomp';
  $('vVerba').hidden = ABA !== 'verba';
  $('vPerf').hidden = ABA !== 'perf';
  $('vLeads').hidden = ABA !== 'leads';
  $('vRecarga').hidden = ABA !== 'recarga';
  if (ABA === 'recarga' && !$('rcFrame').src) $('rcFrame').src = 'https://emobility.thprep.com.br/?modo=integrador';
  if (ABA === 'leads') abrirLeads();
  if (ABA === 'verba') abrirVerba();
  if (ABA === 'perf') abrirPerformance();
  if (ABA === 'acomp') { if (!pdDe && PEDIDOS === null) pdDe = diasAtras(30); renderPedidos(); }
});
$('busca').oninput = () => { if (ABA === 'acomp') renderPedidos(); };

// ── Formulário ──
const itensDe = f => CAT.itens.filter(f);
const opt = (v, t, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(t)}</option>`;
const campo = k => document.querySelector(`[data-c="${k}"]`);

function montarFormulario() {
  const ufs = Object.keys(CAT.ufs).sort();
  const ufOpts = '<option value="">—</option>' + ufs.map(u => opt(u, `${u} - ${CAT.ufs[u]}`)).join('');
  $('cUf').innerHTML = ufOpts; $('cUfInst').innerHTML = ufOpts;
  listaUi();
  opcoesDaLista();
  $('sMicro').value = Kit.MICRO_M024;
  // Nordeste aparece em duas opções: de Itajaí (lista WEG, 8,5%) e faturado pelo CD Pernambuco (6,5%)
  $('pFrete').innerHTML = CAT.frete.map(f => {
    const pct = f.fator !== 1 ? ` (+${fmt((f.fator - 1) * 100, 1)}%)` : '';
    return ehNordesteCif(f.nome)
      ? opt(f.nome, `${f.nome} - CD Itajaí${pct}`) + opt(FRETE_CD_PE_NOME, `${f.nome} - CD Pernambuco (+${fmt((FRETE_CD_PE - 1) * 100, 1)}%)`)
      : opt(f.nome, f.nome + pct);
  }).join('');
  { const ne = CAT.frete.find(f => ehNordesteCif(f.nome)); if (ne) $('pFrete').value = ne.nome; }   // padrão: Nordeste (região da THP)
  condicoes();

  document.querySelectorAll('input[name=tipoCli]').forEach(r => r.onchange = () => { if (r.value === 'PF') { $('cFatInt').checked = false; $('fatIntMsg').textContent = ''; } tipoCliente(); condicoes(); calcular(); });
  document.querySelectorAll('input[name=sistema]').forEach(r => r.onchange = () => { st.sistema = r.value; st.ajustes = {}; sistemaUi(); calcular(); });
  $('cUf').onchange = () => { cidadesUf($('cUf').value, 'cCidade'); freteAuto(); calcular(); };
  $('cUfInst').onchange = () => { cidadesUf($('cUfInst').value, 'cCidadeInst'); freteAuto(); calcular(); };
  $('cCep').addEventListener('input', () => { if (digitos($('cCep').value).length === 8) consultarCep(); else { CEP_INFO = null; $('cepMsg').textContent = ''; } });
  $('cCep').addEventListener('blur', consultarCep);
  ['cRua', 'cBairro'].forEach(id => $(id).addEventListener('input', cepPorEndereco));
  ['cUf', 'cCidade'].forEach(id => $(id).addEventListener('change', cepPorEndereco));
  $('cCep').addEventListener('input', () => { if (digitos($('cCep').value).length !== 8) $('cepSug').hidden = true; });
  $('cCnpj').addEventListener('input', () => { if (digitos($('cCnpj').value).length === 14) consultarCnpj(); else { CNPJ_INFO = null; $('cnpjMsg').textContent = ''; } });
  $('cCnpj').addEventListener('blur', consultarCnpj);
  $('cCpf').addEventListener('input', conferirCpf); $('cCpf').addEventListener('blur', conferirCpf);
  $('cFatInt').onchange = () => { if ($('cFatInt').checked) faturarIntegrador(); else $('fatIntMsg').textContent = ''; };
  $('cOutroLocal').onchange = () => { document.querySelectorAll('.loc2').forEach(x => x.hidden = !$('cOutroLocal').checked); freteAuto(); calcular(); };
  ['cCidade', 'cCidadeInst'].forEach(id => $(id).onchange = () => calcular());
  $('sModulo').onchange = () => { st.ajustes = {}; kwpParaQtd(); calcular(); };
  $('sQtd').oninput = () => { $('sKwp').value = ''; calcular(); };
  $('sKwp').oninput = () => { kwpParaQtd(); calcular(); };
  $('sMicro').onchange = calcular;
  $('sStringBox').onchange = calcular; $('sGarantia').onchange = calcular;
  $('bAddInv').onclick = () => { st.inversores.push({ nome: '', qtd: 1 }); listaInversores(); calcular(); };
  $('bAddBat').onclick = () => { st.baterias.push({ nome: '', qtd: 1 }); listaBaterias(); calcular(); };
  ['eTipo', 'eFixacao', 'eRegiao', 'ePerfil', 'eFileiras', 'eVagas'].forEach(id => $(id).oninput = () => { estruturaUi(); calcular(); });
  $('soObs').addEventListener('input', salvarRascunho);
  $('bAddArr').onclick = () => { st.arranjos.push({ mesas: '', mod: '' }); listaArranjos(); };
  ['dDesc', 'dEspPct', 'dEspJust'].forEach(id => $(id).oninput = () => { $(id).classList.remove('erro'); descontoUi(); calcular(); });
  $('dEsp').onchange = () => { descontoUi(); calcular(); };
  descontoPadrao();
  $('pFrete').onchange = calcular; $('pCond').onchange = () => { condNota(); calcular(); };
  $('cEntrega').addEventListener('change', entregaUi);
  $('finCarta').onchange = lerCartaFin; ['finBanco', 'finTexto', 'finEnd'].forEach(id => $(id).addEventListener('input', salvarRascunho));
  $('finCep').addEventListener('input', () => { const d = digitos($('finCep').value); if (d.length === 8) $('finCep').value = fCep(d); finCcUi(); salvarRascunho(); });
  $('cCep').addEventListener('input', finCcUi); $('pCond').addEventListener('change', finCcUi);
  $('bAddExtra').onclick = addExtra;
  $('xBusca').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addExtra(); } };
  $('bRestaurar').onclick = () => { st.ajustes = {}; calcular(); };
  $('rListaSel').onchange = e => trocarLista(e.target.value);
  $('bFolha').onclick = gerarFolha;
  $('bEmail').onclick = abrirEmail;
  $('bNovo').onclick = () => { if (confirm('Limpar todos os campos deste pedido?')) { try { localStorage.removeItem(RASCUNHO); } catch (e) {} location.reload(); } };
  document.querySelectorAll('#cCliente [data-c], #pObs').forEach(el => el.addEventListener('input', () => { el.classList.remove('erro'); salvarRascunho(); }));

  // Padrão: Teresina - PI (o rascunho do integrador, se houver, prevalece)
  $('cUf').value = 'PI'; cidadesUf('PI', 'cCidade'); $('cCidade').value = 'TERESINA'; cidadesUf('', 'cCidadeInst');
  sistemaUi();            // cria as opções de estrutura antes de restaurar o rascunho
  restaurarRascunho();
  tipoCliente(); sistemaUi(); estruturaUi(); condNota();
}

// Cidades da UF escolhida (lista da WEG, com isopleta). Mantém a cidade se ela existir na nova UF.
// ── Tabela de preços: a vigente (mais nova) ou uma anterior ──
const listaAtual = () => LISTAS.find(l => l.id === CAT.id) || { id: CAT.id, lista: CAT.lista, vigente: true };
function listaUi() {
  const sel = $('rListaSel');
  sel.innerHTML = (LISTAS.length ? LISTAS : [{ id: CAT.id || '', lista: CAT.lista, vigente: true }])
    .map(l => opt(l.id, `${l.lista}${l.vigente ? ' — vigente' : ' — anterior'}`)).join('');
  sel.value = CAT.id || '';
  sel.disabled = LISTAS.length < 2;
  const ant = !listaAtual().vigente;
  $('rListaAviso').hidden = !ant;
  $('rListaAviso').textContent = ant ? 'Atenção: pedido calculado com lista anterior à vigente. A THP confirma se a lista ainda pode ser usada.' : '';
}
// Opções que mudam com a lista: módulos, microinversores, itens adicionais
// ── Estoque WEG (informativo semanal, api/dados/estoque.json): pronta entrega ou previsão de chegada ──
const estoque = sap => (CAT && CAT.estoque && CAT.estoque.itens || {})[String(sap || '')] || null;
const estPrev = e => e.previsao ? 'previsão ' + e.previsao : (e.obs || 'sem previsão');
// Texto curto para as listas de escolha (só marca o que está sem estoque)
const estOpt = sap => { const e = estoque(sap); return e && !e.ok ? ` · ⚠ sem estoque (${estPrev(e)})` : ''; };
function estTag(sap) {
  const e = estoque(sap);
  if (!e) return '';
  return e.ok ? `<span class="est ok" title="${esc(e.obs || 'Em estoque na WEG')}">Pronta entrega${e.obs && !/^também/.test(e.obs) ? ' · ' + esc(e.obs.replace(/^Estoque /, '')) : ''}</span>`
    : `<span class="est no" title="${esc(e.obs || '')}">Sem estoque · ${esc(estPrev(e))}</span>`;
}
function estInfo() {
  const E = CAT && CAT.estoque;
  ['estInfo', 'estInfoSis'].forEach(id => { if ($(id)) $(id).hidden = !E; });
  if (!E) return;
  const ind = Object.entries(E.itens).filter(([, e]) => !e.ok);
  const lista = ind.map(([s, e]) => `<li><b>${esc(s)}</b> ${esc(e.nome)} — ${esc(estPrev(e))}</li>`).join('');
  $('estInfoSis').innerHTML = `Estoque WEG de <b>${esc(E.data)}</b>: itens sem estoque podem atrasar o faturamento até a previsão de chegada. `
    + `Ao escolher módulo e inversores, prefira os de pronta entrega.`
    + (ind.length ? `<details><summary>Ver os ${ind.length} itens sem estoque</summary><ul>${lista}</ul></details>` : '');
}
function opcoesDaLista() {
  $('sModulo').innerHTML = itensDe(i => i.sec === 'modulo').map(m => opt(m.nome, `${m.nome} · SAP ${m.sap}${estOpt(m.sap)}`)).join('');
  estInfo();
  $('sMicro').innerHTML = itensDe(i => i.sec === 'inversor' && /micro/i.test(i.tipo)).map(m => opt(m.nome, `${m.nome} · ${fmt(m.kw, 1)} kW · ${m.entradas} módulos${estOpt(m.sap)}`)).join('');
  // Itens adicionais: tudo que não é módulo nem estrutura de solo/carport (essas vêm pela etapa Estrutura)
  $('dlItens').innerHTML = itensDe(i => i.sec !== 'modulo' && i.tipo !== 'Estrutura para solo fixo' && i.sap && i.sap !== '-')
    .map(i => `<option value="${esc(i.nome)}">${esc(i.tipo)} · SAP ${esc(i.sap)}${esc(estOpt(i.sap))}</option>`).join('');
}
async function trocarLista(id) {
  const antes = { modulo: $('sModulo').value, micro: $('sMicro').value };
  let novo;
  try { novo = await api('/api/catalogo?est=1&lista=' + encodeURIComponent(id)); }
  catch (e) { if (e.message !== 'login') alert('Não foi possível carregar a lista: ' + e.message); listaUi(); return; }
  CAT = novo;
  opcoesDaLista();
  const tem = n => CAT.itens.some(i => i.nome === n);
  const faltam = [];
  if (tem(antes.modulo)) $('sModulo').value = antes.modulo; else faltam.push(antes.modulo);
  if (tem(antes.micro)) $('sMicro').value = antes.micro;
  st.inversores.forEach(x => { if (x.nome && !tem(x.nome)) { faltam.push(x.nome); x.nome = ''; } });
  st.baterias.forEach(x => { if (x.nome && !tem(x.nome)) { faltam.push(x.nome); x.nome = ''; } });
  st.extras = st.extras.filter(x => tem(x.nome) || (faltam.push(x.nome), false));
  st.ajustes = {};
  listaInversores(); listaBaterias(); listaExtras(); listaUi(); calcular();
  if (faltam.length) alert(`Itens que não existem na ${CAT.lista} e foram retirados ou trocados:\n• ${[...new Set(faltam)].join('\n• ')}`);
}

function cidadesUf(uf, sel) {
  const el = $(sel), atual = el.value;
  const lista = CAT.cidades.filter(c => c[0] === uf).map(c => c[1]).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  el.innerHTML = '<option value="">' + (uf ? '— escolha a cidade —' : '— escolha a UF —') + '</option>' + lista.map(n => `<option value="${esc(n)}">${esc(titulo(n))}</option>`).join('');
  el.value = lista.includes(atual) ? atual : '';
}
const normCidade = n => semAcento(n).toUpperCase().replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();

// ── CEP: consulta a base dos Correios (ViaCEP) e preenche UF, cidade e endereço ──
// ── CNPJ na Receita Federal (dados públicos do CNPJ: BrasilAPI e, se falhar, minhareceita.org — mesma base) ──
let CNPJ_INFO = null;  // { cnpj, ok, situacao, razao } — ok=null: consulta indisponível (não bloqueia)
async function consultarCnpj() {
  const d = digitos($('cCnpj').value), msg = $('cnpjMsg');
  if (d.length !== 14) { CNPJ_INFO = null; msg.textContent = ''; return; }
  $('cCnpj').value = fDoc(d, false);
  if (!cnpjOk(d)) { CNPJ_INFO = { cnpj: d, ok: false, invalido: true }; $('cCnpj').classList.add('erro'); msg.textContent = 'CNPJ inválido (dígitos verificadores não conferem).'; msg.className = 'cep-msg ruim'; return; }
  if (CNPJ_INFO && CNPJ_INFO.cnpj === d) return;
  msg.textContent = 'Consultando CNPJ na Receita Federal…'; msg.className = 'cep-msg';
  let j = null, naoExiste = false;
  for (const url of [`https://brasilapi.com.br/api/cnpj/v1/${d}`, `https://minhareceita.org/${d}`]) {
    try {
      const r = await fetch(url);
      if (r.status === 404) { naoExiste = true; break; }
      if (r.ok) { j = await r.json(); break; }
    } catch (e) { /* tenta a próxima fonte */ }
  }
  if (digitos($('cCnpj').value) !== d) return;  // mudou o CNPJ durante a consulta
  if (naoExiste) {
    CNPJ_INFO = { cnpj: d, ok: false };
    $('cCnpj').classList.add('erro'); msg.textContent = 'CNPJ não encontrado na base da Receita Federal.'; msg.className = 'cep-msg ruim'; return;
  }
  if (!j) { CNPJ_INFO = { cnpj: d, ok: null }; msg.textContent = 'Não foi possível consultar a Receita agora; a THP confere no cadastro.'; msg.className = 'cep-msg'; return; }
  const situacao = String(j.descricao_situacao_cadastral || '').toUpperCase();
  CNPJ_INFO = { cnpj: d, ok: true, situacao, razao: j.razao_social || '' };
  if (j.razao_social && !campo('razao').value.trim()) campo('razao').value = j.razao_social;
  // Endereço do cadastro da Receita (a entrega de PJ é no endereço do CNPJ): preenche o que estiver vazio
  if (j.cep && !digitos($('cCep').value)) { $('cCep').value = String(j.cep); consultarCep(); }
  if (j.numero && !$('cNum').value.trim()) $('cNum').value = j.numero;
  if (situacao !== 'ATIVA') { $('cCnpj').classList.add('erro'); msg.textContent = `CNPJ com situação ${situacao || 'desconhecida'} na Receita Federal: só é possível faturar para CNPJ ATIVO.`; msg.className = 'cep-msg ruim'; }
  else { $('cCnpj').classList.remove('erro'); msg.textContent = `✓ ${j.razao_social}${j.municipio ? ' · ' + titulo(j.municipio) + ' - ' + j.uf : ''} · ATIVA`; msg.className = 'cep-msg bom'; }
  salvarRascunho();
}
// Pedido faturado para o próprio integrador: preenche o cliente com o cadastro do integrador no CRM e com os dados
// do último pedido que ele mandou no próprio CNPJ (IE, contribuinte, e-mails, telefone, endereço); o que faltar vem
// da Receita Federal (consultarCnpj) e dos Correios (consultarCep).
async function faturarIntegrador() {
  const msg = $('fatIntMsg');
  msg.textContent = 'Buscando os dados da sua empresa…'; msg.className = 'cep-msg fat-int-msg';
  let d;
  try { d = await api('/api/integrador_dados' + (COMO_ID ? '?como=' + encodeURIComponent(COMO_ID) : '')); }
  catch (e) { msg.textContent = 'Não foi possível buscar os dados da empresa: ' + e.message; msg.className = 'cep-msg fat-int-msg ruim'; $('cFatInt').checked = false; return; }
  if (!$('cFatInt').checked) return;
  if (!d.cnpj) { msg.textContent = 'O CNPJ da sua empresa não está no cadastro da THP. Preencha os dados abaixo (e avise a THP para completar o cadastro).'; msg.className = 'cep-msg fat-int-msg ruim'; }
  document.querySelector('input[name=tipoCli][value=PJ]').checked = true;
  tipoCliente(); condicoes();
  const u = d.ultimo || {};
  const por = (k, v) => { if (v != null && String(v).trim() !== '') campo(k).value = String(v).trim(); };
  por('razao', u.razao || d.nome);
  por('ie', u.ie);
  if (u.contribuinte) campo('contribuinte').value = u.contribuinte;
  por('email', u.email || d.email);
  por('emailXml', u.emailXml || u.email || d.email);
  por('telefone', u.telefone || d.telefone);
  por('maps', u.maps);
  if (d.cnpj) {
    campo('cnpj').value = d.cnpj; CNPJ_INFO = null;
    if (u.cep) { $('cCep').value = u.cep; CEP_INFO = null; await consultarCep(); }
    await consultarCnpj();   // Receita: situação do CNPJ e, se ainda vazio, CEP e número
  }
  if (u.uf) { $('cUf').value = u.uf; cidadesUf(u.uf, 'cCidade'); if (u.cidade) $('cCidade').value = u.cidade; }
  por('rua', u.rua); por('numero', u.numero); por('bairro', u.bairro);
  freteAuto(); calcular(); salvarRascunho();
  if (d.cnpj) {
    msg.textContent = u.razao
      ? '✓ Dados da sua empresa preenchidos com o cadastro da THP e o último pedido faturado no seu CNPJ. Confira antes de enviar.'
      : '✓ Dados da sua empresa preenchidos com o cadastro da THP e a Receita Federal. Confira a inscrição estadual, o contribuinte de ICMS e o telefone de entrega.';
    msg.className = 'cep-msg fat-int-msg bom';
  }
}
// CPF: a Receita não tem consulta pública aberta (só com data de nascimento e captcha, ou serviço pago do Serpro).
// Aqui conferimos os dígitos verificadores; a situação cadastral é conferida pela WEG no cadastro do cliente.
function conferirCpf() {
  const d = digitos($('cCpf').value), msg = $('cpfMsg');
  if (d.length !== 11) { msg.textContent = ''; return; }
  $('cCpf').value = fDoc(d, true);
  if (cpfOk(d)) { $('cCpf').classList.remove('erro'); msg.textContent = '✓ CPF válido'; msg.className = 'cep-msg bom'; }
  else { $('cCpf').classList.add('erro'); msg.textContent = 'CPF inválido (dígitos verificadores não conferem). Confira o número.'; msg.className = 'cep-msg ruim'; }
}

let CEP_INFO = null;   // { cep, uf, cidade, ok } do último CEP consultado
async function consultarCep() {
  const d = digitos($('cCep').value);
  $('cCep').classList.remove('erro');
  if (d.length !== 8) { CEP_INFO = null; $('cepMsg').textContent = ''; return; }
  $('cCep').value = d.replace(/^(\d{5})(\d{3})$/, '$1-$2');
  if (CEP_INFO && CEP_INFO.cep === d) return;
  $('cepMsg').textContent = 'Consultando CEP…'; $('cepMsg').className = 'cep-msg';
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    const j = await r.json();
    if (j.erro) {
      CEP_INFO = { cep: d, ok: false };
      $('cCep').classList.add('erro'); $('cepMsg').textContent = 'CEP não encontrado nos Correios. Preencha UF, cidade, rua, número e bairro: buscamos o CEP certo pelo endereço.'; $('cepMsg').className = 'cep-msg ruim';
      cepPorEndereco();
      return;
    }
    $('cepSug').hidden = true;
    const cidade = normCidade(j.localidade);
    const cidadeAntes = normCidade($('cCidade').value), ufAntes = $('cUf').value;
    CEP_INFO = { cep: d, ok: true, uf: j.uf, cidade };
    $('cUf').value = j.uf; cidadesUf(j.uf, 'cCidade');
    if ([...$('cCidade').options].some(o => o.value === cidade)) $('cCidade').value = cidade;
    // Rua e bairro vêm do CEP; o número fica com o integrador
    if (j.logradouro) {
      $('cRua').value = j.logradouro; $('cBairro').value = j.bairro || '';
      ['cRua', 'cBairro'].forEach(id => $(id).classList.remove('erro'));
      if (!$('cNum').value.trim()) $('cNum').focus();
    } else if (cidadeAntes !== cidade || ufAntes !== j.uf) {
      $('cRua').value = ''; $('cBairro').value = '';   // CEP geral de outra cidade: o endereço antigo não vale mais
    }
    $('cepMsg').textContent = `✓ ${j.logradouro ? j.logradouro + ' · ' : ''}${j.bairro ? j.bairro + ' · ' : ''}${j.localidade} - ${j.uf}${j.logradouro ? '' : ' (CEP geral da cidade: digite rua, número e bairro)'}`; $('cepMsg').className = 'cep-msg bom';
    freteAuto(); calcular(); salvarRascunho();
  } catch (e) {
    CEP_INFO = { cep: d, ok: null };   // sem resposta: não bloqueia, a THP confere
    $('cepMsg').textContent = 'Não foi possível consultar o CEP agora. Confira UF e cidade.'; $('cepMsg').className = 'cep-msg ruim';
  }
}
// CEP inexistente: busca nos Correios (ViaCEP) pelo endereço digitado e sugere o CEP certo
let CEP_SUG_T = null, CEP_SUG_Q = '';
function cepPorEndereco() {
  clearTimeout(CEP_SUG_T);
  const box = $('cepSug');
  if (!(CEP_INFO && CEP_INFO.ok === false && CEP_INFO.cep === digitos($('cCep').value))) { box.hidden = true; return; }
  const uf = $('cUf').value, cid = $('cCidade').value;
  const rua = semAcento($('cRua').value).replace(/^\s*(rua|r\.|avenida|av\.?|travessa|tv\.?|rodovia|rod\.?|estrada|est\.?|praca|pca\.?)\s+/i, '').replace(/[^\w\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
  box.hidden = false;
  if (!uf || !cid || rua.length < 3) { box.innerHTML = '<span class="cep-msg">Preencha UF, cidade e rua (e o bairro) para buscarmos o CEP correto nos Correios.</span>'; return; }
  CEP_SUG_T = setTimeout(async () => {
    const q = `${uf}/${encodeURIComponent(semAcento(titulo(cid)))}/${encodeURIComponent(rua)}`;
    CEP_SUG_Q = q;
    box.innerHTML = '<span class="cep-msg">Buscando CEP pelo endereço nos Correios…</span>';
    let lista = null;
    try { const r = await fetch(`https://viacep.com.br/ws/${q}/json/`); lista = await r.json(); } catch (e) { lista = null; }
    if (CEP_SUG_Q !== q) return;   // o integrador já mudou o endereço
    if (!Array.isArray(lista)) { box.innerHTML = '<span class="cep-msg ruim">Não foi possível consultar os Correios agora. Confira o CEP com o cliente.</span>'; return; }
    if (!lista.length) { box.innerHTML = '<span class="cep-msg ruim">Nenhum CEP encontrado para essa rua nessa cidade. Confira o nome da rua (sem abreviar) ou o CEP com o cliente.</span>'; return; }
    const bai = normCidade($('cBairro').value);
    const nota = x => (bai && normCidade(x.bairro) === bai ? 0 : bai && normCidade(x.bairro).includes(bai) ? 1 : 2);
    lista.sort((a, b) => nota(a) - nota(b));
    box.innerHTML = '<span class="cep-msg">CEPs dos Correios para esse endereço — clique para usar:</span>' + lista.slice(0, 6).map(x =>
      `<button type="button" class="cep-op" data-cep="${esc(digitos(x.cep))}"><b>${esc(x.cep)}</b> · ${esc(x.logradouro)}${x.complemento ? ' (' + esc(x.complemento) + ')' : ''}${x.bairro ? ' · ' + esc(x.bairro) : ''}</button>`).join('') +
      (lista.length > 6 ? `<span class="cep-msg">+${lista.length - 6} CEPs: informe o bairro para filtrar.</span>` : '');
    box.querySelectorAll('.cep-op').forEach(b => b.onclick = () => {
      const num = $('cNum').value;
      $('cCep').value = b.dataset.cep; CEP_INFO = null; box.hidden = true;
      consultarCep().then(() => { if (num && !$('cNum').value) $('cNum').value = num; });
    });
  }, 600);
}

// Entrega fora do endereço de faturamento (galpão do integrador ou outro local): endereço + imagem do Maps com a distância
const entregaDiversa = () => $('cEntrega').value !== 'cliente';
function entregaUi() { $('entBox').hidden = !entregaDiversa(); }
function entregaTxt(c) {
  if (c.entrega === 'cliente' || !c.entrega) return 'No endereço do cliente';
  const onde = c.entrega === 'integrador' ? 'No galpão do integrador' : 'Em outro local';
  return `${onde}: ${c.entEnd || ''}${c.entCidade ? ' – ' + c.entCidade : ''} (distância: imagem do Google Maps anexa)`;
}
function tipoCliente() {
  const pf = document.querySelector('input[name=tipoCli]:checked').value === 'PF';
  document.querySelectorAll('#cCliente .pf').forEach(x => x.hidden = !pf);
  document.querySelectorAll('#cCliente .pj').forEach(x => x.hidden = pf);
}
function condicoes() {
  const pf = document.querySelector('input[name=tipoCli]:checked')?.value === 'PF';
  const atual = $('pCond').value;
  const ops = [['V000', 'À vista – depósito/transferência (V000)'], ['VB00', 'À vista – boleto (VB00)']];
  ops.push(['V0SL', 'Financiamento bancário – agente financeiro (V0SL)']);
  if (!pf) CAT.cartao.forEach(c => ops.push([c.codigo, `Cartão de crédito ${c.prazo} (${c.codigo})`]));
  if (!pf) ops.push(['OUTRA', 'Outra condição (descrever nas observações)']);
  $('pCond').innerHTML = ops.map(([v, t]) => opt(v, t)).join('');
  if (ops.some(o => o[0] === atual)) $('pCond').value = atual;
  condNota();
}
function condNota() {
  const c = CAT && CAT.cartao.find(x => x.codigo === $('pCond').value);
  const pf = document.querySelector('input[name=tipoCli]:checked')?.value === 'PF';
  $('finBox').hidden = $('pCond').value !== 'V0SL';
  $('pNota').textContent = c ? `Pagamento em cartão tem custo financeiro de ${fmt(c.custo * 100, 2)}% na WEG — a THP confirma o valor final antes de implantar.`
    : pf ? 'Pessoa física: à vista (depósito ou boleto) ou financiamento bancário.' : '';
}
// Financiamento: se o CEP da carta do banco não é o do cadastro (CEP da carta inexistente nos Correios etc.),
// depois do faturamento a THP sempre pede carta de correção do endereço da NF para o endereço da carta
const finCorrecao = () => {
  if ($('pCond').value !== 'V0SL') return null;
  const cc = digitos($('finCep').value), cad = digitos($('cCep').value);
  return cc.length === 8 && cad.length === 8 && cc !== cad ? { cep: fCep(cc), endereco: $('finEnd').value.trim() } : null;
};
function finCcUi() {
  const x = finCorrecao();
  $('finCc').hidden = !x;
  if (x) $('finCc').innerHTML = `⚠ O CEP da carta do banco (<b>${esc(x.cep)}</b>) é diferente do CEP do cadastro (<b>${esc(fCep($('cCep').value))}</b>). O pedido é implantado com o CEP do cadastro e, <b>depois do faturamento, a THP solicita carta de correção da NF</b> para o endereço da carta. Confira o endereço da carta acima.`;
}
// Carta de autorização do banco → texto das observações da NF (lido no servidor; o integrador confere)
async function lerCartaFin() {
  const f = $('finCarta').files[0];
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { $('finNota').textContent = 'Arquivo grande demais (máx. 8 MB).'; return; }
  $('finNota').textContent = 'Lendo a carta do banco…';
  try {
    const r = await api('/api/financiamento_ler', { method: 'POST', body: JSON.stringify({ nome: f.name, tipo: f.type, base64: await lerBase64(f) }) });
    if (r.banco && !$('finBanco').value.trim()) $('finBanco').value = r.banco;
    if (r.texto) { $('finTexto').value = r.texto; $('finTexto').classList.remove('erro'); }
    if (r.cep) $('finCep').value = fCep(r.cep);
    if (r.endereco) $('finEnd').value = r.endereco;
    finCcUi();
    $('finNota').textContent = r.texto ? 'Texto preenchido a partir da carta — confira com a carta antes de enviar.'
      : 'Não encontrei o texto na carta. Digite o texto ou envie assim mesmo: a carta vai anexa e a THP transcreve.';
  } catch (e) {
    if (e.message !== 'login') $('finNota').textContent = 'Não consegui ler a carta agora. Digite o texto ou envie assim mesmo: a carta vai anexa e a THP transcreve.';
  }
  salvarRascunho();
}
function freteAuto() {
  const uf = localUf();
  if (!uf || !CAT) return;
  const reg = Object.keys(UFS_REGIAO).find(r => UFS_REGIAO[r].includes(uf));
  const f = CAT.frete.find(x => x.nome.endsWith('Região ' + reg));
  if (f && !(ehNordesteCif(f.nome) && $('pFrete').value === FRETE_CD_PE_NOME)) $('pFrete').value = f.nome;
}
const localUf = () => $('cOutroLocal').checked && $('cUfInst').value ? $('cUfInst').value : $('cUf').value;
const localCidade = () => $('cOutroLocal').checked && $('cCidadeInst').value ? $('cCidadeInst').value : $('cCidade').value;

function kwpParaQtd() {
  const kwp = parseFloat(String($('sKwp').value).replace(',', '.'));
  const m = CAT.itens.find(i => i.nome === $('sModulo').value);
  if (kwp > 0 && m) $('sQtd').value = Math.ceil(kwp * 1000 / m.wp);
}

function sistemaUi() {
  const s = st.sistema;
  document.querySelector(`input[name=sistema][value=${s}]`).checked = true;
  $('boxMicro').hidden = s !== 'micro';
  $('boxInv').hidden = s === 'micro';
  $('boxBat').hidden = s !== 'hibrido';
  if (s === 'hibrido' && !st.baterias.length) st.baterias.push({ nome: 'SBW200 CB115 W00', qtd: 1 });
  st.inversores = st.inversores.filter(x => !x.nome || invOpcoes().some(i => i.nome === x.nome));
  if (!st.inversores.length) st.inversores.push({ nome: '', qtd: 1 });
  listaInversores(); listaBaterias();
  const tipos = s === 'micro' ? Kit.ESTRUTURAS_MICRO : Object.keys(Kit.ESTRUTURAS);
  const atual = $('eTipo').value;
  $('eTipo').innerHTML = tipos.map(k => opt(k, Kit.ESTRUTURAS[k])).join('');
  $('eTipo').value = tipos.includes(atual) ? atual : 'nenhuma';
  estruturaUi();
}
function invOpcoes() {
  const hib = /^SIW(200|400)H /;
  return itensDe(i => i.sec === 'inversor' && /^Inversor/.test(i.tipo) && !/micro/i.test(i.tipo) && i.kw)
    .filter(i => st.sistema === 'hibrido' ? hib.test(i.nome) : true);
}
function listaInversores() {
  const ops = invOpcoes();
  $('listaInv').innerHTML = st.inversores.map((x, k) => `
    <div class="linha-inv">
      <select class="inp" data-inv="${k}"><option value="">— escolha o inversor —</option>${ops.map(i => opt(i.nome, `${i.nome} · ${fmt(i.kw, 1)} kW · ${i.tipo.replace('Inversor ', '')}${estOpt(i.sap)}`, i.nome === x.nome)).join('')}</select>
      <input class="inp" type="number" min="1" step="1" value="${x.qtd}" data-invq="${k}" aria-label="Quantidade">
      <button class="x" type="button" data-invx="${k}" title="Remover">✕</button>
    </div>`).join('');
  $('listaInv').querySelectorAll('[data-inv]').forEach(s => s.onchange = () => { st.inversores[s.dataset.inv].nome = s.value; calcular(); });
  $('listaInv').querySelectorAll('[data-invq]').forEach(s => s.oninput = () => { st.inversores[s.dataset.invq].qtd = s.value; calcular(); });
  $('listaInv').querySelectorAll('[data-invx]').forEach(b => b.onclick = () => { st.inversores.splice(+b.dataset.invx, 1); if (!st.inversores.length) st.inversores.push({ nome: '', qtd: 1 }); listaInversores(); calcular(); });
}
function listaBaterias() {
  const ops = itensDe(i => i.sec === 'bateria');
  $('listaBat').innerHTML = st.baterias.map((x, k) => `
    <div class="linha-inv">
      <select class="inp" data-bat="${k}"><option value="">— escolha —</option>${ops.map(i => opt(i.nome, `${i.nome} · ${i.tipo}${estOpt(i.sap)}`, i.nome === x.nome)).join('')}</select>
      <input class="inp" type="number" min="1" step="1" value="${x.qtd}" data-batq="${k}" aria-label="Quantidade">
      <button class="x" type="button" data-batx="${k}" title="Remover">✕</button>
    </div>`).join('') || '<p class="nota">Nenhuma bateria adicionada.</p>';
  $('listaBat').querySelectorAll('[data-bat]').forEach(s => s.onchange = () => { st.baterias[s.dataset.bat].nome = s.value; calcular(); });
  $('listaBat').querySelectorAll('[data-batq]').forEach(s => s.oninput = () => { st.baterias[s.dataset.batq].qtd = s.value; calcular(); });
  $('listaBat').querySelectorAll('[data-batx]').forEach(b => b.onclick = () => { st.baterias.splice(+b.dataset.batx, 1); listaBaterias(); calcular(); });
}
function estruturaUi() {
  const t = $('eTipo').value;
  document.querySelectorAll('.eFibro').forEach(x => x.hidden = t !== 'fibrocimento');
  document.querySelectorAll('.eMetal').forEach(x => x.hidden = !(t === 'metalico' && st.sistema !== 'micro'));
  document.querySelectorAll('.eCarport').forEach(x => x.hidden = t !== 'carport');
  document.querySelectorAll('.eSolo').forEach(x => x.hidden = t !== 'solo');
  if (t === 'solo') listaArranjos();
  $('eNota').textContent = t === 'fibrocimento' ? 'Região do telhado = onde os módulos ficam no telhado (padrão: H ou I, área central).'
    : t === 'carport' ? 'Carport GSFW-40 V2: cada 2 vagas = 15 módulos; compatível só com módulos de 2,701 m².'
    : t === 'solo' ? 'Estrutura fixa de solo dimensionada pela isopleta (vento) da cidade da instalação, como na planilha WEG.' : '';
  if (['ceramico', 'fibrocimento'].includes(t)) $('eNota').textContent += ' O kit é escolhido pela isopleta (vento) da cidade da instalação e pela largura do módulo, como na planilha WEG.';
}
// Estrutura de solo: arranjos "Número de Mesas × Número de Módulos por Mesa", iguais aos do configurador WEG
function listaArranjos() {
  if (!st.arranjos || !st.arranjos.length) st.arranjos = [{ mesas: '', mod: '' }];
  $('soArranjos').innerHTML = st.arranjos.map((x, k) => `
    <div class="arr-linha">
      <label>Número de mesas *<input class="inp" type="number" min="1" step="1" value="${esc(x.mesas)}" data-arm="${k}" placeholder="ex.: 2"></label>
      <span>×</span>
      <label>Número de módulos por mesa *<input class="inp" type="number" min="1" step="1" value="${esc(x.mod)}" data-arq="${k}" placeholder="ex.: 20"></label>
      <span class="arr-tot">${(+x.mesas || 0) * (+x.mod || 0) || ''}${(+x.mesas && +x.mod) ? ' módulos' : ''}</span>
      ${st.arranjos.length > 1 ? `<button class="x" type="button" data-arx="${k}" title="Remover arranjo">✕</button>` : ''}
    </div>`).join('') + '<p class="nota" id="soConf"></p>';
  const upd = () => { soloConf(); salvarRascunho(); };
  $('soArranjos').querySelectorAll('[data-arm]').forEach(i => i.oninput = () => { st.arranjos[i.dataset.arm].mesas = i.value; i.classList.remove('erro'); tot(i); upd(); });
  $('soArranjos').querySelectorAll('[data-arq]').forEach(i => i.oninput = () => { st.arranjos[i.dataset.arq].mod = i.value; i.classList.remove('erro'); tot(i); upd(); });
  $('soArranjos').querySelectorAll('[data-arx]').forEach(b => b.onclick = () => { st.arranjos.splice(+b.dataset.arx, 1); listaArranjos(); upd(); });
  function tot(i) { const k = i.dataset.arm ?? i.dataset.arq, x = st.arranjos[k], t = (+x.mesas || 0) * (+x.mod || 0); i.closest('.arr-linha').querySelector('.arr-tot').textContent = t ? t + ' módulos' : ''; }
  soloConf();
}
function soloLayout() {
  const arr = (st.arranjos || []).map(x => ({ mesas: +x.mesas || 0, mod: +x.mod || 0 })).filter(x => x.mesas || x.mod);
  return { arr, total: arr.reduce((t, x) => t + x.mesas * x.mod, 0), obs: $('soObs').value.trim() };
}
function soloConf() {
  if (!$('soConf') || $('eTipo').value !== 'solo') return;
  const l = soloLayout(), n = +$('sQtd').value || 0;
  $('soConf').textContent = !l.arr.length ? `Informe o número de mesas e de módulos por mesa (o kit tem ${n} módulos).`
    : l.total === n ? `✓ Arranjos somam ${l.total} módulos, igual ao kit.`
    : `⚠ Arranjos somam ${l.total} módulos, mas o kit tem ${n}.`;
}
function addExtra() {
  const v = $('xBusca').value.trim();
  const it = CAT.itens.find(i => i.nome === v) || CAT.itens.find(i => i.sap === v && i.sec !== 'modulo');
  if (!it) { $('xBusca').classList.add('erro'); return; }
  $('xBusca').classList.remove('erro');
  st.extras.push({ nome: it.nome, qtd: Math.max(1, +$('xQtd').value || 1) });
  $('xBusca').value = ''; $('xQtd').value = 1;
  listaExtras(); calcular();
}
function listaExtras() {
  $('listaExtras').innerHTML = st.extras.map((x, k) => `
    <div class="linha-inv"><div>${esc(x.nome)}</div>
      <input class="inp" type="number" min="1" step="1" value="${x.qtd}" data-xq="${k}" aria-label="Quantidade">
      <button class="x" type="button" data-xx="${k}" title="Remover">✕</button></div>`).join('');
  $('listaExtras').querySelectorAll('[data-xq]').forEach(s => s.oninput = () => { st.extras[s.dataset.xq].qtd = s.value; calcular(); });
  $('listaExtras').querySelectorAll('[data-xx]').forEach(b => b.onclick = () => { st.extras.splice(+b.dataset.xx, 1); listaExtras(); calcular(); });
}

// ── Desconto: A (fixo) + desconto do integrador (editável) + negociação especial (% e justificativa) ──
const ICMS_ISENTO = 0.93;
const AJUSTE_THP = 1.000039;   // ajuste da planilha 'Descontos Clientes Solar PI-MA' (fator × 1,000039)
function descontoAtual() {
  const pct = Math.max(0, parseFloat(String($('dDesc').value).replace(',', '.')) || 0);
  const esp = $('dEsp').checked;
  const extra = esp ? Math.max(0, parseFloat(String($('dEspPct').value).replace(',', '.')) || 0) : 0;
  const just = esp ? $('dEspJust').value.trim() : '';
  // Todo kit configurado sai como gerador fotovoltaico, com isenção de ICMS: tira os 7% embutidos na lista (× 0,93)
  const fator = ME.fatorA * ICMS_ISENTO * (1 - pct / 100) * (1 - extra / 100) * AJUSTE_THP;
  const rotulo = `A+${fmt(pct, pct % 1 ? 1 : 0)}%` + (extra ? ` + ${fmt(extra, extra % 1 ? 1 : 0)}% (negociação especial)` : '');
  const cadastro = ME.desconto;
  return { pct, extra, just, esp, fator, rotulo, cadastro, difere: cadastro != null && pct !== +cadastro };
}
const DESCONTO_INICIAL = 24;   // todo pedido começa em A+24%; o integrador ajusta se tiver outra condição
function descontoPadrao() {
  $('dDesc').value = DESCONTO_INICIAL;
  $('dEsp').checked = false;
  $('dEspPct').value = '';
  $('dEspJust').value = '';
  descontoUi();
}
function descontoUi() {
  document.querySelectorAll('.dEsp').forEach(x => x.hidden = !$('dEsp').checked);
  const d = descontoAtual();
  $('dNota').textContent = (ME.desconto != null ? `Desconto do seu cadastro: A+${fmt(ME.desconto, ME.desconto % 1 ? 1 : 0)}%. ` : 'Desconto do seu cadastro ainda não informado. ')
    + (ME.thp && ME.obs ? `[THP: ${ME.obs}] ` : '')
    + (d.difere ? 'O desconto informado é diferente do cadastro e será conferido pela THP.' : '')
    + (d.esp ? ' Negociação especial sujeita à aprovação da THP.' : '');
}

// ── Frete: CIF Nordeste com item [CD Nordeste] é faturado pelo CD Pernambuco (6,5%); de Itajaí, 8,5% (lista WEG) ──
const FRETE_CD_PE = 1.065;
const ehNordesteCif = nome => /^CIF.*Nordeste/i.test(nome || '');
const temCdNordeste = linhas => linhas.some(l => /\[CD Nordeste\]/i.test(l.nome) && (l.qtd > 0));
const FRETE_CD_PE_NOME = 'CD_PE';
// Regra de CD: item [CD Nordeste] sai do CD Pernambuco (CIF, frete 6,5%); os demais módulos saem do CD Itajaí
// (FOB Itajaí ou CIF pela lista; Nordeste 8,5%). Os acessórios do kit acompanham o CD dos módulos.
// Não pode misturar no mesmo pedido módulos/estruturas de CDs diferentes.
const ehDoCd = l => /\[CD Nordeste\]/i.test(l.nome);
const ehDeItajai = l => !ehDoCd(l) && (l.grupo === 'modulo' || /^Módulo/i.test(l.tipo || '') || l.tipo === 'Estrutura para solo fixo');
function cdsDoKit(linhas) {
  const ativas = linhas.filter(l => l.qtd > 0);
  const pe = ativas.filter(ehDoCd), itj = ativas.filter(ehDeItajai);
  return { pe: pe.length > 0, itj: itj.length > 0, misturado: pe.length > 0 && itj.length > 0,
           nomesPe: pe.map(l => l.nome), nomesItj: itj.map(l => l.nome) };
}
function freteDe(linhas) {
  const ne = CAT.frete.find(f => ehNordesteCif(f.nome));
  const cd = cdsDoKit(linhas);
  const sel = $('pFrete');
  // Trava as opções: kit do CD Pernambuco só tem CIF 6,5%; kit de Itajaí não tem a opção CD Pernambuco
  [...sel.options].forEach(o => { o.disabled = cd.pe && !cd.misturado ? o.value !== FRETE_CD_PE_NOME : o.value === FRETE_CD_PE_NOME; });
  if (cd.pe && !cd.misturado) sel.value = FRETE_CD_PE_NOME;
  else if (sel.value === FRETE_CD_PE_NOME && ne) sel.value = ne.nome;
  freteNota(cd);
  if (sel.value === FRETE_CD_PE_NOME)
    return { nome: `${ne ? ne.nome : 'CIF - Região Nordeste'} · saída do CD Pernambuco (frete 6,5%)`, fator: FRETE_CD_PE, cdPe: true, cd };
  const f = CAT.frete.find(x => x.nome === sel.value) || { nome: sel.value, fator: 1 };
  return { nome: f.nome + (/^FOB/.test(f.nome) ? '' : ' · saída do CD Itajaí' + (ehNordesteCif(f.nome) ? ' (frete 8,5%)' : '')), fator: f.fator, cdPe: false, cd };
}
function freteNota(cd) {
  $('fNota').textContent = cd.misturado
    ? '⚠ Itens de CDs diferentes no mesmo pedido (CD Pernambuco e CD Itajaí). Separe em pedidos diferentes.'
    : cd.pe ? 'Kit com item [CD Nordeste]: sai do CD Pernambuco, frete CIF 6,5% (sem outra opção de frete).'
    : 'Kit do CD Itajaí: frete pela lista WEG (Nordeste 8,5%). O frete 6,5% vale só para itens [CD Nordeste].';
}
const nomeFrete = n => n.replace(/^CIF - Sem descarga - /, 'CIF · ').replace(/^FOB - .*/, 'FOB (retira em Itajaí)');

// ── Cálculo ──
let ULTIMO = null;
function config() {
  return {
    sistema: st.sistema === 'micro' ? 'micro' : 'string',
    modulo: $('sModulo').value, qtdModulos: +$('sQtd').value || 0,
    micro: $('sMicro').value,
    inversores: st.inversores.filter(x => x.nome),
    stringBox: $('sStringBox').checked, garantiaEstendida: $('sGarantia').checked,
    uf: localUf(), cidade: semAcento(localCidade()).toUpperCase().trim(),
    isopleta: null,   // sempre pela cidade (Cadastro cidades da planilha WEG)
    estrutura: { tipo: $('eTipo').value, fixacao: $('eFixacao').value, regiao: $('eRegiao').value, perfil: $('ePerfil').value,
                 fileiras: +$('eFileiras').value || 1, vagas: +$('eVagas').value || 0 },
    extras: [...(st.sistema === 'hibrido' ? st.baterias.filter(x => x.nome) : []), ...st.extras],
  };
}
function calcular() {
  if (!CAT || !ME) return;
  const cfg = config();
  const kit = Kit.montarKit(CAT, cfg);
  // Ajustes manuais de quantidade na tabela (0 = item retirado)
  const linhas = kit.linhas.map(l => {
    const k = l.nome;
    if (k in st.ajustes) return { ...l, sugerido: l.qtd, qtd: st.ajustes[k], alterado: st.ajustes[k] !== l.qtd };
    return { ...l, sugerido: l.qtd };
  });
  const fr = freteDe(kit.linhas);
  const frete = fr.fator;
  const desc = descontoAtual();
  const preco = Kit.precificar(linhas.filter(l => l.qtd > 0), frete, desc.fator);
  const porNome = Object.fromEntries(preco.linhas.map(l => [l.nome, l]));
  const verba = verbaValor();
  ULTIMO = { desc, fr, cfg, kit, linhas: linhas.map(l => porNome[l.nome] ? { ...l, ...porNome[l.nome] } : { ...l, unit: 0, total: 0 }), preco, frete,
    verba, totalFinal: Math.round((preco.total - verba) * 100) / 100 };
  renderComp(); renderResumo(); salvarRascunho();
}

function renderComp() {
  const { linhas } = ULTIMO;
  const mod = linhas.filter(l => l.grupo === 'modulo'), dem = linhas.filter(l => l.grupo !== 'modulo');
  const modulos = itensDe(i => i.sec === 'modulo');
  const micros = itensDe(i => i.sec === 'inversor' && /micro/i.test(i.tipo));
  const invs = invOpcoes();
  const ehInv = l => st.sistema !== 'micro' && st.inversores.some(x => x.nome === l.nome) && !l.manual;
  const ehMicro = l => st.sistema === 'micro' && l.nome === $('sMicro').value;
  // Descrição: módulo e inversores têm o modelo trocável aqui mesmo (sincroniza com a etapa 2)
  const desc = l => {
    let sel = '';
    if (l.grupo === 'modulo') sel = `<select class="sel-comp" data-tmod>${modulos.map(m => opt(m.nome, m.nome + estOpt(m.sap), m.nome === l.nome)).join('')}</select>`;
    else if (ehInv(l)) sel = `<select class="sel-comp" data-tinv="${esc(l.nome)}">${invs.map(i => opt(i.nome, `${i.nome} · ${fmt(i.kw, 1)} kW${estOpt(i.sap)}`, i.nome === l.nome)).join('')}</select>`;
    else if (ehMicro(l)) sel = `<select class="sel-comp" data-tmicro>${micros.map(i => opt(i.nome, i.nome + estOpt(i.sap), i.nome === l.nome)).join('')}</select>`;
    return `${sel || esc(l.nome)}<small>${esc(l.tipo)}${detalheItem(l) ? ' · ' + esc(detalheItem(l)) : ''}${l.alterado ? ` · sugerido ${fQtd(l.sugerido)}` : ''}</small>${l.qtd > 0 ? estTag(l.sap) : ''}`;
  };
  const qtd = l => {
    if (l.grupo === 'modulo') return `<input type="number" min="1" step="1" value="${l.qtd}" data-tqmod>`;
    if (ehInv(l)) return `<input type="number" min="1" step="1" value="${l.qtd}" data-tqinv="${esc(l.nome)}">`;
    return `<input type="number" min="0" step="1" value="${l.qtd}" data-aj="${esc(l.nome)}" ${l.precoFixo ? 'disabled' : ''} title="${l.alterado ? 'Sugerido: ' + fQtd(l.sugerido) : ''}">`;
  };
  const linha = l => `
    <tr class="${l.alterado ? 'alt' : ''} ${l.qtd <= 0 ? 'fora' : ''}">
      <td class="q">${qtd(l)}</td>
      <td>${desc(l)}</td>
      <td>${esc(l.sap)}</td>
      <td class="v">${l.qtd > 0 ? brl(l.unit) : '–'}</td>
      <td class="v">${l.qtd > 0 ? brl(l.total) : '–'}</td>
      <td>${l.grupo === 'modulo' || l.precoFixo || l.manual || ehInv(l) ? '' : `<button class="x" type="button" data-rm="${esc(l.nome)}" title="${l.qtd > 0 ? 'Retirar do kit' : 'Voltar ao kit'}">${l.qtd > 0 ? '✕' : '↺'}</button>`}</td>
    </tr>`;
  $('tComp').innerHTML = !linhas.length ? '<tr><td colspan="6" class="nota">Escolha o módulo e a quantidade.</td></tr>'
    : `<tr class="grupo"><td colspan="6">Módulos</td></tr>${mod.map(linha).join('')}<tr class="grupo"><td colspan="6">Demais equipamentos</td></tr>${dem.map(linha).join('')}`
      + (ULTIMO.kit.avisos.some(a => /^Informe a cidade/.test(a))
        ? `<tr class="falta"><td></td><td colspan="5">⚠ <b>${esc(Kit.ESTRUTURAS[$('eTipo').value] || 'Estrutura')}</b>: escolha a UF e a cidade da instalação (etapa 1). O kit de estrutura é definido pela isopleta (vento) da cidade.</td></tr>` : '');
  const T = q => $('tComp').querySelectorAll(q);
  T('[data-aj]').forEach(i => i.onchange = () => { st.ajustes[i.dataset.aj] = Math.max(0, +i.value || 0); calcular(); });
  T('[data-rm]').forEach(b => b.onclick = () => {
    const l = ULTIMO.linhas.find(x => x.nome === b.dataset.rm);
    if (l.qtd > 0) st.ajustes[l.nome] = 0; else delete st.ajustes[l.nome];
    calcular();
  });
  T('[data-tmod]').forEach(s => s.onchange = () => { $('sModulo').value = s.value; st.ajustes = {}; calcular(); });
  T('[data-tqmod]').forEach(i => i.onchange = () => { $('sQtd').value = Math.max(1, Math.floor(+i.value || 1)); $('sKwp').value = ''; calcular(); });
  T('[data-tmicro]').forEach(s => s.onchange = () => { $('sMicro').value = s.value; st.ajustes = {}; calcular(); });
  T('[data-tinv]').forEach(s => s.onchange = () => {
    st.inversores.forEach(x => { if (x.nome === s.dataset.tinv) x.nome = s.value; });
    delete st.ajustes[s.dataset.tinv];
    listaInversores(); calcular();
  });
  T('[data-tqinv]').forEach(i => i.onchange = () => {
    // mesmo modelo em mais de uma linha da etapa 2: a diferença vai para a primeira
    const iguais = st.inversores.filter(x => x.nome === i.dataset.tqinv);
    const outros = iguais.slice(1).reduce((t, x) => t + (+x.qtd || 0), 0);
    iguais[0].qtd = Math.max(1, Math.floor(+i.value || 1) - outros);
    listaInversores(); calcular();
  });
  $('bRestaurar').hidden = !Object.keys(st.ajustes).length;
  const sem = linhas.filter(l => l.qtd > 0 && estoque(l.sap) && !estoque(l.sap).ok);
  if (CAT.estoque) {
    $('estInfo').className = 'nota est-info' + (sem.length ? ' alerta' : '');
    $('estInfo').innerHTML = sem.length
      ? `⚠ <b>${sem.length} ${sem.length > 1 ? 'itens' : 'item'} sem estoque na WEG</b> (informativo de ${esc(CAT.estoque.data)}): `
        + sem.map(l => `${esc(l.nome)} (${esc(estPrev(estoque(l.sap)))})`).join('; ')
        + '. O faturamento do pedido pode aguardar a chegada. Se possível, troque por um modelo em pronta entrega.'
      : `Todos os itens com informação de estoque estão em pronta entrega (informativo WEG de ${esc(CAT.estoque.data)}).`;
  }
}

function renderResumo() {
  soloConf();
  const { kit, preco } = ULTIMO;
  $('rKwp').textContent = kit.kwp ? fmt(kit.kwp, 2) + ' kWp' : '–';
  $('rMod').textContent = fmt(+$('sQtd').value || 0);
  $('rSobreL').textContent = kit.sobredim != null && kit.sobredim <= 1 ? 'Subdimens.' : 'Sobredimens.';
  $('rSobre').textContent = kit.sobredim != null ? fmt(kit.sobredim * 100, 1) + '%' : '–';
  $('rArea').textContent = kit.area ? fmt(kit.area, 2) + ' m²' : '–';
  $('rVMod').textContent = brl(preco.modulos);
  $('rVDem').textContent = brl(preco.demais);
  $('rTotal').textContent = brl(ULTIMO.totalFinal);
  $('rVerbaL1').hidden = $('rVerbaL2').hidden = !(ULTIMO.verba > 0);
  $('rBruto').textContent = brl(preco.total);
  $('rVerba').textContent = '− ' + brl(ULTIMO.verba);
  verbaUi(preco.total);
  // Fator com frete = o multiplicador único sobre o preço de lista WEG (desconto + frete da modalidade)
  const fcf = ULTIMO.desc.fator * ULTIMO.frete;
  $('rFcf').textContent = fmt(fcf, 6);
  $('rFcfDesc').textContent = `= ${fmt(fcf * 100, 2)}% da lista WEG · desconto equivalente de ${fmt((1 - fcf) * 100, 2)}%`;
  const casos = [];
  CAT.frete.forEach(f => {
    const ne = ehNordesteCif(f.nome);
    casos.push({ nome: nomeFrete(f.nome) + (ne ? ' · CD Itajaí (8,5%)' : ''), fator: f.fator, on: f.nome === $('pFrete').value && !ULTIMO.fr.cdPe });
    if (ne) casos.push({ nome: 'CIF · Região Nordeste · CD Pernambuco (6,5%)', fator: FRETE_CD_PE, on: ULTIMO.fr.cdPe });
  });
  $('rFcfTab').innerHTML = '<tr><th>Frete</th><th>Fator c/ frete</th><th>Desc. s/ lista</th></tr>' + casos.map(c => {
    const v = ULTIMO.desc.fator * c.fator;
    return `<tr class="${c.on ? 'on' : ''}"><td>${esc(c.nome)}</td><td>${fmt(v, 6)}</td><td>${fmt((1 - v) * 100, 2)}%</td></tr>`;
  }).join('');
  $('rFator').textContent = `Fator ${fmt(ULTIMO.desc.fator, 6)} · ${ULTIMO.desc.rotulo} · isenção ICMS ×0,93${ME.simulando ? ' (simulação: ' + ME.simulando + ')' : ''} · frete ×${fmt(ULTIMO.frete, 3)}${ULTIMO.fr.cdPe ? ' (CD Pernambuco)' : ''}`;
  const av = [...kit.avisos];
  if (kit.isopleta) av.push(`Isopleta da instalação: ${kit.isopleta} m/s.`);
  if (ULTIMO.fr.cd.misturado) av.unshift('Itens de CDs diferentes (CD Pernambuco e CD Itajaí) no mesmo pedido: separe em pedidos diferentes.');
  $('rAvisos').innerHTML = av.map(a => `<div class="${/^Isopleta|^A quantidade|^A montagem/.test(a) ? 'inf' : ''}">${esc(a)}</div>`).join('');
}

// ── Validação ──
function cpfOk(c) {
  c = digitos(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
function cnpjOk(c) {
  c = digitos(c); if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += +c[i] * p[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
function cliente() {
  const v = k => { const el = campo(k); return el.type === 'checkbox' ? el.checked : el.value.trim(); };
  const pf = document.querySelector('input[name=tipoCli]:checked').value === 'PF';
  return { pf, razao: v('razao'), cnpj: v('cnpj'), ie: v('ie'), contribuinte: v('contribuinte'), nome: v('nome'), cpf: v('cpf'),
    nascimento: v('nascimento'), rua: v('rua'), numero: v('numero'), bairro: v('bairro'),
    endereco: [v('rua'), v('numero'), v('bairro')].filter(Boolean).join(', '), cep: v('cep'), uf: v('uf'), cidade: semAcento(v('cidade')).toUpperCase(),
    maps: v('maps'), email: v('email'), emailXml: v('emailXml'), telefone: v('telefone'), entrega: v('entrega'), entEnd: v('entEnd'), entCidade: v('entCidade'), rural: v('rural'),
    outroLocal: v('outroLocal'), ufInst: v('ufInst'), cidadeInst: semAcento(v('cidadeInst')).toUpperCase() };
}
function validar() {
  const c = cliente(), erros = [];
  document.querySelectorAll('.inp.erro').forEach(x => x.classList.remove('erro'));
  const falta = (k, msg) => { campo(k).classList.add('erro'); erros.push(msg); };
  if (c.pf) {
    if (!c.nome) falta('nome', 'Nome completo do cliente.');
    if (!cpfOk(c.cpf)) falta('cpf', 'CPF inválido: os dígitos verificadores não conferem.');
    if (!c.nascimento) falta('nascimento', 'Data de nascimento (pessoa física).');
    if (TIPO === 'solar' && !['V000', 'VB00', 'V0SL'].includes($('pCond').value)) erros.push('Pessoa física: pagamento à vista ou financiamento bancário.');
  } else {
    if (!c.razao) falta('razao', 'Razão social do cliente.');
    if (!cnpjOk(c.cnpj)) falta('cnpj', 'CNPJ inválido.');
    else if (!CNPJ_INFO || CNPJ_INFO.cnpj !== digitos(c.cnpj)) falta('cnpj', 'Aguarde a consulta do CNPJ na Receita Federal (saia do campo CNPJ).');
    else if (CNPJ_INFO.ok === false) falta('cnpj', 'CNPJ não encontrado na base da Receita Federal.');
    else if (CNPJ_INFO.ok && CNPJ_INFO.situacao !== 'ATIVA') falta('cnpj', `CNPJ com situação ${CNPJ_INFO.situacao || 'desconhecida'} na Receita Federal: precisa estar ATIVO.`);
    if (!c.contribuinte) falta('contribuinte', 'Informe se o cliente é contribuinte de ICMS.');
  }
  if (!c.rua) falta('rua', 'Rua / logradouro do endereço.');
  if (!c.numero) falta('numero', 'Número do endereço (sem número, use S/N).');
  if (!c.bairro) falta('bairro', 'Bairro do endereço.');
  if (!/^\d{5}-?\d{3}$/.test(c.cep)) falta('cep', 'CEP no formato 00000-000.');
  else if (CEP_INFO && CEP_INFO.cep === digitos(c.cep) && CEP_INFO.ok === false) falta('cep', 'CEP não encontrado na base dos Correios.');
  else if (!CEP_INFO || CEP_INFO.cep !== digitos(c.cep)) falta('cep', 'Aguarde a consulta do CEP nos Correios (saia do campo CEP).');
  else if (CEP_INFO.ok && (CEP_INFO.uf !== c.uf || CEP_INFO.cidade !== c.cidade)) falta('cidade', `O CEP ${fCep(c.cep)} é de ${titulo(CEP_INFO.cidade)} - ${CEP_INFO.uf}; ajuste a UF/cidade ou o CEP.`);
  if (!c.uf) falta('uf', 'UF do cliente.');
  if (!c.cidade) falta('cidade', 'Cidade do cliente.');
  else if (c.uf && !CAT.cidades.some(x => x[0] === c.uf && x[1] === c.cidade)) falta('cidade', `Escolha a cidade na lista de ${c.uf}.`);
  if (!emailOk(c.email)) falta('email', 'E-mail de contato inválido.');
  if (!emailOk(c.emailXml)) falta('emailXml', 'E-mail para XML inválido.');
  const tel = digitos(c.telefone);
  if (tel.length < 10 || tel.length > 11) falta('telefone', 'Telefone para agendamento com DDD.');
  if (c.outroLocal && (!c.ufInst || !c.cidadeInst)) falta('cidadeInst', 'Cidade da instalação.');
  if (TIPO === 'bess') {
    const marca = (id, msg) => { $(id).classList.add('erro'); erros.push(msg); };
    if (!$('bProposta').value) marca('bProposta', 'Escolha a proposta BESS aprovada (ou "não está na lista").');
    if (!$('bCotacao').value.trim()) marca('bCotacao', 'Número / descrição da cotação aprovada.');
    if (!(valorBr($('bValor').value) > 0)) marca('bValor', 'Valor aprovado do BESS.');
    if (!$('bCond').value.trim()) marca('bCond', 'Condição de pagamento aprovada.');
    if (!$('bResp').value.trim()) marca('bResp', 'Responsável pela aprovação no cliente.');
    justErros().forEach(e => erros.push(e));
    $('rErros').innerHTML = erros.length ? `<b>Antes de gerar a folha, corrija:</b><ul>${erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
    if (erros.length) { const p = document.querySelector('.inp.erro'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    return erros.length ? null : c;
  }
  if (!(+$('sQtd').value > 0)) erros.push('Quantidade de módulos.');
  if (st.sistema !== 'micro' && !st.inversores.some(x => x.nome && +x.qtd > 0)) erros.push('Escolha o(s) inversor(es).');
  if (st.sistema === 'hibrido' && !st.baterias.some(x => x.nome && +x.qtd > 0)) erros.push('Kit híbrido: inclua a(s) bateria(s).');
  if (TIPO === 'solar' && entregaDiversa()) {
    if (!c.entEnd) falta('entEnd', 'Endereço de entrega (local diferente do faturamento).');
    if (!c.entCidade) falta('entCidade', 'Cidade - UF da entrega.');
    if (!$('entMapa').files.length) { $('entMapa').classList.add('erro'); erros.push('Entrega em outro local: anexe a imagem do Google Maps com a distância entre os locais.'); }
  }
  if ($('pCond').value === 'OUTRA' && !$('pObs').value.trim()) erros.push('Descreva a condição de pagamento nas observações.');
  if ($('pCond').value === 'V0SL' && !$('finTexto').value.trim() && !$('finCarta').files.length) {
    $('finTexto').classList.add('erro'); erros.push('Financiamento: digite o texto de autorização do banco para a NF ou anexe a carta de autorização.');
  }
  if ($('eTipo').value === 'solo') {
    const l = soloLayout(), n = +$('sQtd').value || 0;
    (st.arranjos || []).forEach((x, k) => {
      if (!(+x.mesas > 0)) $('soArranjos').querySelector(`[data-arm="${k}"]`)?.classList.add('erro');
      if (!(+x.mod > 0)) $('soArranjos').querySelector(`[data-arq="${k}"]`)?.classList.add('erro');
    });
    if (!l.arr.length || (st.arranjos || []).some(x => !(+x.mesas > 0) || !(+x.mod > 0))) erros.push('Estrutura de solo: informe o número de mesas e de módulos por mesa de cada arranjo.');
    else if (l.total !== n) erros.push(`Estrutura de solo: os arranjos somam ${l.total} módulos, diferente dos ${n} módulos do kit.`);
  }
  if ($('dEsp').checked) {
    if (!(parseFloat(String($('dEspPct').value).replace(',', '.')) > 0)) { $('dEspPct').classList.add('erro'); erros.push('Negociação especial: informe o percentual.'); }
    if (!$('dEspJust').value.trim()) { $('dEspJust').classList.add('erro'); erros.push('Negociação especial: informe a justificativa.'); }
  }
  verbaErros(ULTIMO.preco.total).forEach(e => erros.push(e));
  justErros().forEach(e => erros.push(e));
  layoutErros().forEach(e => erros.push(e));
  const bloq = ULTIMO.kit.avisos.filter(a => /não há kit|não há estrutura|não está na lista|Informe a cidade/i.test(a));
  bloq.forEach(a => erros.push(a));
  if (ULTIMO.fr.cd.misturado) erros.push(`Não é possível misturar itens de CDs diferentes no mesmo pedido. CD Pernambuco: ${ULTIMO.fr.cd.nomesPe.join(', ')}. CD Itajaí: ${ULTIMO.fr.cd.nomesItj.join(', ')}. Faça um pedido para cada CD.`);
  $('rErros').innerHTML = erros.length ? `<b>Antes de gerar a folha, corrija:</b><ul>${erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
  if (erros.length) { const p = document.querySelector('.inp.erro'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  return erros.length ? null : c;
}

// ── Folha do pedido (PDF pelo "Salvar como PDF" do navegador) ──
const fDoc = (c, pf) => pf ? digitos(c).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : digitos(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const fTel = t => { const d = digitos(t); return d.length === 11 ? d.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3') : d.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3'); };
const fCep = c => digitos(c).replace(/^(\d{5})(\d{3})$/, '$1-$2');
const nomeCli = c => c.pf ? c.nome : c.razao;
function numeroPedido() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
function descricaoSistema() {
  if (st.sistema === 'micro') return 'Kit Microinversor';
  if (st.sistema === 'hibrido') return 'Kit Híbrido com Bateria';
  return 'Kit Inversor String';
}
// ── Pedido registrado na THP (CRM): número [#tag] e alterações ──
let ALT_TAG = null, ULTIMA_TAG = null, ALT_OV = '', ALT_JUST = '';
function marcarAlteracao(tag, rev, impl) {
  ALT_TAG = tag ? String(tag).replace(/\D/g, '') : null;
  ALT_OV = ALT_TAG && impl ? String(impl.ovs || 'implantada') : '';
  ALT_JUST = ALT_OV ? String(impl.just || '') : '';
  const box = $('altBox');
  if (!box) return;
  box.hidden = !ALT_TAG;
  box.innerHTML = !ALT_TAG ? '' : `<div class="alt-box">
      <p>✏️ <b>Alteração do pedido [#${ALT_TAG}]</b>${rev ? ` · última versão R${rev}` : ''}</p>
      ${ALT_OV
        ? `<p>Pedido já implantado (OV ${esc(ALT_OV)}): a THP vai cancelar a OV e implantar novamente.</p>
           <label class="alt-just">Justificativa da alteração *<textarea class="inp" id="altJust" rows="2">${esc(ALT_JUST)}</textarea></label>`
        : '<p>Ao enviar, a nova folha substitui a anterior (mesmo número).</p>'}
      <button class="lnk" id="bAltCancela" type="button">Não é alteração (pedido novo)</button></div>`;
  if (ALT_TAG) $('bAltCancela').onclick = () => { marcarAlteracao(null); salvarRascunho(); };
  if (ALT_OV) $('altJust').oninput = e => { ALT_JUST = e.target.value; e.target.classList.remove('erro'); salvarRascunho(); };
}
async function solicitarAlteracao(tag, impl) {
  try {
    const f = await api('/api/pedido_folha?tag=' + encodeURIComponent(tag));
    if (f.pedido && f.pedido.estado) restaurarRascunho(f.pedido.estado);
    marcarAlteracao(tag, f.revisao, impl);
  } catch (e) {
    if (e.message === 'login') return;
    if (!confirm(`Não encontrei a folha do pedido [#${tag}] no portal (${e.message}). Montar a alteração a partir do formulário atual?`)) return;
    marcarAlteracao(tag, null, impl);
  }
  document.querySelector('.aba[data-aba="pedido"]').click();
  calcular(); salvarRascunho();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function pedidoParaThp(c) {
  const { kit, preco, cfg } = ULTIMO;
  return {
    numero: numeroPedido(), sistema: st.sistema, descricao: descricaoSistema(), kwp: Math.round(kit.kwp * 100) / 100, modulos: cfg.qtdModulos,
    lista: CAT.lista, frete: ULTIMO.fr.nome, condicao: $('pCond').selectedOptions[0].textContent, desconto: ULTIMO.desc.rotulo,
    negociacaoEspecial: ULTIMO.desc.esp && ULTIMO.desc.extra ? `${fmt(ULTIMO.desc.extra, 1)}% — ${ULTIMO.desc.just}` : null,
    financiamento: $('pCond').value === 'V0SL' ? { banco: $('finBanco').value.trim(), textoNf: $('finTexto').value.trim(), carta: $('finCarta').files[0]?.name || null,
      cepCarta: digitos($('finCep').value).length === 8 ? fCep($('finCep').value) : undefined, enderecoCarta: $('finEnd').value.trim() || undefined,
      correcaoEndereco: !!finCorrecao() } : undefined,
    total: ULTIMO.totalFinal, totalBruto: Math.round(preco.total * 100) / 100, verba: ULTIMO.verba, obs: $('pObs').value.trim(), justificativa: ALT_OV ? ALT_JUST.trim() : undefined, estrutura: $('eTipo').selectedOptions[0]?.textContent || '',
    layoutSolo: $('eTipo').value === 'solo' ? (() => { const l = soloLayout(); return [...l.arr.map(x => `${x.mesas} mesa(s) × ${x.mod} módulos por mesa = ${x.mesas * x.mod} módulos`), ...(l.obs ? ['Obs.: ' + l.obs] : [])]; })() : undefined,
    cliente: { ...c, cnpj: c.pf ? undefined : fDoc(c.cnpj), cpf: c.pf ? fDoc(c.cpf, true) : undefined, cep: fCep(c.cep), telefone: fTel(c.telefone) },
    itens: ULTIMO.linhas.filter(l => l.qtd > 0).map(l => ({ sap: String(l.sap || ''), nome: l.nome, qtd: l.qtd, unit: l.unit, total: l.total })),
    estado: estadoRascunho(),
  };
}
let ULTIMO_REG = null;  // { chave, r }: mesmo pedido gerado de novo (folha e e-mail) não vira outro número
async function registrarNaThp(c) {
  const pedido = TIPO === 'bess' ? pedidoBess(c) : pedidoParaThp(c);
  const tagEnvio = TIPO === 'bess' && /^\d+$/.test($('bProposta').value) ? $('bProposta').value : ALT_TAG;
  const arqs = [...layoutAtivo(), ...$('finCarta').files, ...$('entMapa').files].map(f => f.name + f.size + f.lastModified).join('|');
  const chave = JSON.stringify({ ...pedido, numero: 0, estado: 0, alt: ALT_TAG, arqs });
  if (ULTIMO_REG && ULTIMO_REG.chave === chave) return ULTIMO_REG.r;
  try {
    const anexos = await anexosLayout();
    const r = await api('/api/pedido_folha', { method: 'POST', body: JSON.stringify({ tag: tagEnvio, pedido, anexos, comoNome: ME.simulando || ME.integrador || ME.nome }) });
    envioUi(r);
    if (r.teste) return { teste: true };
    ULTIMA_TAG = r.tag;
    ULTIMO_REG = { chave: JSON.stringify({ ...pedido, numero: 0, estado: 0, alt: null, arqs }), r };
    if (r.situacao === 'alteracao_pendente') alert(`Alteração registrada no pedido [#${r.tag}] (R${r.revisao}). Como o pedido já foi implantado na WEG, a THP vai conferir a alteração com a WEG e retorna para você.`);
    marcarAlteracao(null); salvarRascunho();
    if (pedido.verba > 0 || (VERBA && (VERBA.usos || []).some(u => String(u.tag) === String(r.tag)))) carregarVerba();
    return r;
  } catch (e) {
    if (e.message === 'login') return null;
    if (!confirm(`Não foi possível registrar o pedido na THP: ${e.message}\n\nGerar a folha mesmo assim (sem número de pedido)?`)) return null;
    return {};
  }
}
// ── Layout da estrutura de solo: arquivo anexado vai por e-mail à THP (pelo CRM) ao registrar a folha ──
const LAYOUT_MAX = 3 * 1024 * 1024;
const arqLayout = () => [...($('soLayout').files || [])];
function layoutNota(msg, cls) { const n = $('soLayoutNota'); n.innerHTML = msg; n.className = 'nota eSolo linha-cheia' + (cls ? ' ' + cls : ''); }
$('soLayout').onchange = () => {
  $('soLayout').classList.remove('erro');
  const fs = arqLayout(), tot = fs.reduce((t, f) => t + f.size, 0);
  if (!fs.length) return layoutNota('O layout vai anexado ao e-mail do pedido para a THP.');
  if (fs.some(f => !/\.pdf$/i.test(f.name))) { $('soLayout').value = ''; return layoutNota('O layout deve ser em PDF. Escolha um arquivo .pdf.', 'neg'); }
  if (fs.length > 3) return layoutNota('Anexe no máximo 3 arquivos.', 'neg');
  if (tot > LAYOUT_MAX) return layoutNota(`Os arquivos somam ${fmt(tot / 1048576, 1)} MB; o limite é 3 MB. Reduza (ex.: PDF ou imagem menor).`, 'neg');
  layoutNota(`📎 ${fs.map(f => esc(f.name)).join(', ')} (${fmt(tot / 1048576, 1)} MB) — vai anexado ao e-mail do pedido.`);
};
const lerBase64 = f => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = erro; r.readAsDataURL(f); });
const layoutAtivo = () => TIPO === 'solar' && $('eTipo').value === 'solo' ? arqLayout() : [];
// Capacidade das baterias pelo código SAP (descrição do material na WEG; a lista mensal não traz)
const INFO_SAP = {
  '17590879': 'Li-ion LFP 5,02 kWh',        // SBW CB050 W00
  '19310622': 'Li-ion LFP 11,52 kWh',       // SBW200 CB115 W00
  '18667149': 'módulo de bateria 16,07 kWh', // SBW400 B160 W00
  '18469613': 'módulo de bateria 6,9 kWh',  // LUNA2000-7-E1
  '18468435': 'controlador 10 kW',          // LUNA2000-10 KW
  '18666604': 'controlador da bateria LFP', // SBW400 C2400 W00
};
// Informação técnica do item, quando a lista WEG permite: corrente do disjuntor (pelo código), potência do
// inversor e, se a lista trouxer, potência/capacidade da bateria.
function detalheItem(l) {
  const extra = [];
  const n = String(l.nome || '').trim();
  let m = n.match(/^MDW[A-Z]?-([BCD])(\d+)-(\d)/i);
  if (m) extra.push(`${m[2]} A · curva ${m[1].toUpperCase()} · ${m[3]} polos`);
  else if ((m = n.match(/^DW[A-Z]?\d+[A-Z](\d+)-(\d)/i))) extra.push(`${m[1]} A · ${m[2]} polos`);
  const c = CAT && CAT.itens.find(x => x.nome === l.nome);
  const sap = String(l.sap || (c && c.sap) || '');
  if (INFO_SAP[sap]) extra.push(INFO_SAP[sap]);
  if (c && /inversor/i.test(c.tipo || '') && c.kw) extra.push(`${fmt(c.kw, c.kw % 1 ? 1 : 0)} kW`);
  if (c && /bateria/i.test(c.tipo || '')) {
    if (c.kw) extra.push(`${fmt(c.kw, 1)} kW`);
    if (c.kwh) extra.push(`${fmt(c.kwh, 1)} kWh`);
  }
  return [l.detalhe, ...extra].filter(Boolean).join(' · ');
}
function justErros() {
  if (!ALT_TAG || !ALT_OV || ALT_JUST.trim().length >= 5) return [];
  if ($('altJust')) $('altJust').classList.add('erro');
  return [`Pedido [#${ALT_TAG}] já implantado: informe a justificativa da alteração.`];
}
function layoutErros() {
  const fs = layoutAtivo(), tot = fs.reduce((t, f) => t + f.size, 0);
  if (TIPO === 'solar' && $('eTipo').value === 'solo' && !fs.length) { $('soLayout').classList.add('erro'); return ['Estrutura de solo: anexe o layout da estrutura (PDF).']; }
  if (fs.some(f => !/\.pdf$/i.test(f.name))) return ['Layout da estrutura de solo: somente PDF.'];
  if (fs.length > 3) return ['Layout da estrutura de solo: no máximo 3 arquivos.'];
  if (tot > LAYOUT_MAX) return ['Layout da estrutura de solo: até 3 MB no total.'];
  return [];
}
const anexosLayout = () => Promise.all([
  ...layoutAtivo().map(async f => ({ nome: f.name, base64: await lerBase64(f) })),
  // carta do banco (financiamento): imagem vai reduzida (limite do e-mail)
  ...(TIPO === 'solar' && $('pCond').value === 'V0SL' ? [...$('finCarta').files].map(f => fotoLeve(f)) : []),
  ...(TIPO === 'solar' && entregaDiversa() ? [...$('entMapa').files].map(f => fotoLeve(f)) : [])]);
function envioUi(r) {
  const b = $('rEnvio');
  if (!r) { b.hidden = true; $('bEmail').hidden = true; return; }
  b.hidden = false;
  if (r.teste) {
    b.className = 'envio aviso'; $('bEmail').hidden = true;
    b.innerHTML = r.email && r.email.ok
      ? `🧪 Login THP (teste): o pedido não foi registrado. E-mail de teste enviado só para <b>${esc((r.email.para || []).join(', '))}</b>.`
      : `🧪 Login THP (teste): o pedido não foi registrado e o e-mail de teste não saiu${r.email && r.email.erro ? ` (${esc(r.email.erro)})` : ''}.`;
    return;
  }
  if (r.email && r.email.ok) {
    b.className = 'envio ok';
    b.innerHTML = `✓ Pedido <b>[#${esc(String(r.tag))}]${r.revisao > 1 ? ' R' + r.revisao : ''}</b> enviado por e-mail para vendas@thprep.com.br e para você${ME.email ? ` (${esc(ME.email)})` : ''}, com cópia para a equipe THP.<br><b>Confira o e-mail e responda a todos validando o pedido.</b>`;
    $('bEmail').hidden = true;
  } else {
    b.className = 'envio neg';
    b.innerHTML = `Pedido <b>[#${esc(String(r.tag || ''))}]</b> registrado, mas o e-mail automático não saiu${r.email && r.email.erro ? ` (${esc(r.email.erro)})` : ''}. Use “Abrir e-mail para a THP” e anexe o PDF da folha.`;
    $('bEmail').hidden = false;
  }
}

// ── BESS: pedido a partir da proposta aprovada (sem configurador) ──
let TIPO = 'solar', PROPOSTAS = null, BESS_PROP_SALVA = '';
const valorBr = s => Number(String(s || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
function modoPedido(t) {
  TIPO = t;
  const bess = t === 'bess', prop = t === 'proposta';
  $('vPedido').classList.toggle('prop', prop);
  $('pgTit').textContent = prop ? 'Proposta' : bess ? 'Novo pedido BESS' : 'Novo pedido Solar';
  $('pgDesc').textContent = prop ? 'Simule o gerador fotovoltaico WEG e gere a proposta em PDF para o seu cliente. Nada é enviado para a THP.'
    : bess ? 'Informe a proposta BESS aprovada e envie o pedido para a THP.' : 'Monte o gerador fotovoltaico WEG e envie o pedido para a THP.';
  $('cliTit').textContent = prop ? 'Cliente da proposta' : 'Cliente (faturamento)';
  $('rErros').innerHTML = '';
  ['cSistema', 'cEstrutura', 'cExtras', 'cPagto', 'cComp'].forEach(id => { if ($(id)) $(id).hidden = bess; });
  document.querySelectorAll('.cfg-resumo .lista-vig, .cfg-resumo .lista-aviso, .cfg-resumo .kpis, .cfg-resumo .inv, .cfg-resumo .fcf, #rAvisos').forEach(x => x.style.display = bess ? 'none' : '');
  $('cBess').hidden = !bess;
  $('bFolha').textContent = prop ? 'Gerar proposta (PDF)' : bess ? 'Enviar pedido BESS e gerar folha (PDF)' : 'Enviar pedido e gerar folha (PDF)';
  envioUi(null);
  if (bess) carregarPropostas();
  salvarRascunho();
}
async function carregarPropostas() {
  // Equipe THP: escolher o integrador (mesma lista do "Ver como" do Acompanhamento); integrador vê só as dele
  const teste = !!(PD_CFG && PD_CFG.teste);
  $('bComoBox').hidden = !teste;
  if (teste && !$('bComo').options.length)
    $('bComo').innerHTML = opt('', '— todas as propostas —') + (PD_CFG.integradores || []).map(i => opt(String(i.id), i.nome, String(i.id) === COMO_ID)).join('');
  const como = teste ? $('bComo').value : '';
  if (PROPOSTAS === null) { try { PROPOSTAS = (await api('/api/propostas_bess' + (como ? '?como=' + encodeURIComponent(como) : ''))).propostas || []; } catch (e) { PROPOSTAS = []; } }
  const atual = $('bProposta').value || BESS_PROP_SALVA;
  $('bProposta').innerHTML = opt('', 'Selecione…') + PROPOSTAS.map(p => opt(String(p.id), `[#${p.id}] ${p.cliente || ''} · ${p.titulo || ''}${p.valor ? ' · ' + brl(p.valor) : ''}`)).join('')
    + opt('outra', 'A proposta não está na lista (informar o nº da cotação)');
  if ([...$('bProposta').options].some(o => o.value === atual)) $('bProposta').value = atual;
}
$('bComo').onchange = () => { PROPOSTAS = null; $('bProposta').value = ''; carregarPropostas(); };
$('bProposta').onchange = () => {
  const p = (PROPOSTAS || []).find(x => String(x.id) === $('bProposta').value);
  if (p && !$('bCotacao').value.trim()) $('bCotacao').value = p.titulo || '';  // valor aprovado: o integrador digita (não vem da proposta)
  salvarRascunho();
};
['bCotacao', 'bValor', 'bOC', 'bCond', 'bResp', 'bObs'].forEach(id => { $(id).oninput = () => { $(id).classList.remove('erro'); salvarRascunho(); }; });
function pedidoBess(c) {
  return {
    tipo: 'bess', numero: numeroPedido(), sistema: 'bess', descricao: 'BESS', cotacao: $('bCotacao').value.trim(), ordemCompra: $('bOC').value.trim(),
    responsavel: $('bResp').value.trim(), condicao: $('bCond').value.trim(), total: Math.round(valorBr($('bValor').value) * 100) / 100,
    obs: $('bObs').value.trim(), itens: [], estado: estadoRascunho(), justificativa: ALT_OV ? ALT_JUST.trim() : undefined,
    cliente: { ...c, cnpj: c.pf ? undefined : fDoc(c.cnpj), cpf: c.pf ? fDoc(c.cpf, true) : undefined, cep: fCep(c.cep), telefone: fTel(c.telefone) },
  };
}
function folhaBess(c, reg) {
  const hoje = new Date().toLocaleDateString('pt-BR');
  const nPed = reg.tag ? `[#${reg.tag}]${reg.revisao > 1 ? ' · R' + reg.revisao : ''}` : numeroPedido();
  const assunto = 'PEDIDO- ' + nomeCli(c).toUpperCase() + (reg.tag ? ` [#${reg.tag}]` : '');
  const dados = (c.pf ? [['Nome', c.nome], ['CPF', fDoc(c.cpf, true)], ['Data de nascimento', fData(c.nascimento)]]
    : [['Razão social', c.razao], ['CNPJ', fDoc(c.cnpj)], ['Inscrição estadual', c.ie || '–'], ['Contribuinte de ICMS', c.contribuinte]])
    .concat([['Endereço', c.endereco], ['CEP', fCep(c.cep)], ['Cidade - UF', `${c.cidade} - ${c.uf}`], ['Localização (Maps)', c.maps || '–'],
      ['E-mail de contato', c.email], ['E-mail para XML da NF', c.emailXml], ['Telefone para agendar a entrega', fTel(c.telefone)],
      ['Entrega', entregaTxt(c)], ['Zona rural', c.rural ? 'Sim — estrada de chão' : 'Não']]);
  if ($('pCond').value === 'V0SL') {
    if ($('finBanco').value.trim()) dados.push(['Agente financeiro', $('finBanco').value.trim()]);
    dados.push(['Observações da NF (financiamento)', $('finTexto').value.trim() || `Conforme carta de autorização do banco anexa (${$('finCarta').files[0]?.name || ''}) — a THP transcreve o texto.`]);
    const fc = finCorrecao();
    if (fc) dados.push(['Carta de correção após o faturamento', `Endereço da carta do banco: ${fc.endereco || '–'} · CEP ${fc.cep} (diferente do CEP do cadastro ${fCep(c.cep)}) — a THP solicita a carta de correção da NF depois do faturamento.`]);
  }
  if (c.outroLocal) dados.push(['Local da instalação', `${c.cidadeInst} - ${c.ufInst}`]);
  if (ALT_OV && ALT_JUST.trim()) dados.push(['Justificativa da alteração', ALT_JUST.trim()]);
  const prop = [['Cotação / proposta aprovada', $('bCotacao').value.trim()], ['Valor aprovado', brl(valorBr($('bValor').value))],
    ['Condição de pagamento aprovada', $('bCond').value.trim()], ['Ordem de compra / nº do pedido', $('bOC').value.trim() || '–'], ['Responsável pela aprovação', $('bResp').value.trim()]];
  const obs = $('bObs').value.trim();
  $('folha').innerHTML = `
    <div class="f-top">
      <div class="f-esq"><img class="f-logo" src="/img/logo_thp.jpg" alt="THP"><div><h1>PEDIDO DE COMPRA</h1><div class="f-sub">BESS · Sistema de armazenamento de energia WEG</div></div></div>
      <div class="f-dir"><b>Pedido ${esc(nPed)}</b>${esc(hoje)}<br>THP Representações · WEG</div>
    </div>
    <div class="f-blocos">
      <div><small>Cliente</small><span>${esc(nomeCli(c))}</span></div>
      <div><small>Integrador</small><span>${esc(ME.integrador || ME.nome)} · ${esc(ME.email)}</span></div>
    </div>
    <h3>Proposta aprovada</h3>
    <div class="f-dados">${prop.map(([k, v]) => `<div><small>${esc(k)}</small><span>${esc(v)}</span></div>`).join('')}</div>
    <div class="quebra"><h3>Dados para faturamento e entrega (${c.pf ? 'pessoa física' : 'pessoa jurídica'})</h3>
      <div class="f-dados">${dados.map(([k, v]) => `<div><small>${esc(k)}</small><span>${esc(v)}</span></div>`).join('')}
      ${obs ? `<div class="f-obs"><small>Observações</small><span>${esc(obs).replace(/\n/g, '<br>')}</span></div>` : ''}</div></div>
    <div class="f-rodape">Envie esta folha para a THP${ME.emailPedidos ? ` (<b>${esc(ME.emailPedidos)}</b>)` : ''} (com cópia para <b>bcc@thprep.com.br</b>) com o assunto <b>${esc(assunto)}</b> — ou use o botão "Abrir e-mail para a THP", que já preenche tudo${reg.teste ? ' <i>(login THP: folha de teste, não registrada)</i>' : ''}${reg.revisao > 1 ? ` — <b>esta revisão R${reg.revisao} substitui a folha anterior</b>` : ''}. Pedido sujeito à confirmação da THP e à reserva do equipamento no lote de produção WEG.</div>`;
  caberEmUmaPagina();
  const tituloAntes = document.title;
  document.title = `Pedido BESS ${nomeCli(c)} - ${reg.tag ? '#' + reg.tag : nPed}`.replace(/[\\/:*?"<>|]/g, '-');
  setTimeout(() => { window.print(); document.title = tituloAntes; }, 50);
}
// ── Proposta: só simulação + PDF para o cliente final; não registra nada na THP ──
function gerarProposta() {
  calcular();
  document.querySelectorAll('.inp.erro').forEach(x => x.classList.remove('erro'));
  const pf = document.querySelector('input[name=tipoCli]:checked').value === 'PF';
  const cNome = pf ? campo('nome') : campo('razao'), nome = cNome.value.trim(), erros = [];
  if (!nome) { cNome.classList.add('erro'); erros.push('Nome do cliente da proposta.'); }
  if (!$('cUf').value || !$('cCidade').value) { $('cCidade').classList.add('erro'); erros.push('UF e cidade da instalação (definem a estrutura e o frete).'); }
  if (!(+$('sQtd').value > 0)) erros.push('Quantidade de módulos.');
  if (st.sistema !== 'micro' && !st.inversores.some(x => x.nome && +x.qtd > 0)) erros.push('Escolha o(s) inversor(es).');
  if (st.sistema === 'hibrido' && !st.baterias.some(x => x.nome && +x.qtd > 0)) erros.push('Kit híbrido: inclua a(s) bateria(s).');
  ((ULTIMO && ULTIMO.kit && ULTIMO.kit.avisos) || []).filter(a => /não há kit|não há estrutura|não está na lista|Informe a cidade/i.test(a)).forEach(a => erros.push(a));
  const valorTxt = $('prValor').value.trim(), valorVenda = valorTxt ? valorBr(valorTxt) : 0;
  if (valorTxt && !(valorVenda > 0)) { $('prValor').classList.add('erro'); erros.push('Valor da proposta inválido.'); }
  $('rErros').innerHTML = erros.length ? `<b>Antes de gerar a proposta, corrija:</b><ul>${erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
  if (erros.length) { const p = document.querySelector('.inp.erro'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const { kit, cfg } = ULTIMO;
  const linhas = ULTIMO.linhas.filter(l => l.qtd > 0);
  const hoje = new Date(), dias = Math.max(1, parseInt($('prValidade').value, 10) || 7);
  const validade = new Date(hoje.getTime() + dias * 864e5).toLocaleDateString('pt-BR');
  const total = valorVenda || ULTIMO.totalFinal;
  const integ = ME.integrador || ME.nome, contato = $('prContato').value.trim();
  const obs = $('pObs').value.trim();
  $('folha').innerHTML = `
    <div class="f-top">
      <div class="f-esq"><img class="f-logo" src="/img/logo_thp.jpg" alt="THP"><div><h1>PROPOSTA COMERCIAL</h1><div class="f-sub">Gerador Fotovoltaico WEG · ${esc(descricaoSistema())}</div></div></div>
      <div class="f-dir"><b>${esc(integ)}</b>${esc(hoje.toLocaleDateString('pt-BR'))}<br>Válida até ${esc(validade)}</div>
    </div>
    <div class="f-blocos">
      <div><small>Cliente</small><span>${esc(nome)}${contato ? ' · A/C ' + esc(contato) : ''}</span></div>
      <div><small>Local da instalação</small><span>${esc(titulo(cfg.cidade))} - ${esc(cfg.uf)}</span></div>
      <div><small>Estrutura</small><span>${esc(Kit.ESTRUTURAS[cfg.estrutura.tipo] || '')}</span></div>
      <div><small>Proponente</small><span>${esc(integ)} · ${esc(ME.email)}</span></div>
    </div>
    <div class="f-kpis">
      <div><small>Potência CC</small><b>${fmt(kit.kwp, 2)} kWp</b></div>
      <div><small>Módulos</small><b>${fmt(cfg.qtdModulos)}</b></div>
      <div><small>Área estimada</small><b>${fmt(kit.area, 2)} m²</b></div>
    </div>
    <h3>Equipamentos</h3>
    <table><thead><tr><th class="q">Qtd.</th><th>Descrição</th></tr></thead>
      <tbody>${linhas.map(l => `<tr><td class="q">${fQtd(l.qtd)}</td><td>${esc(l.nome)}</td></tr>`).join('')}</tbody></table>
    <div class="f-inv quebra">
      <div class="f-total"><small>Investimento total</small><b>${brl(total)}</b><span>Condição de pagamento: ${esc(($('pCond').selectedOptions[0] || {}).textContent || '')}</span></div>
    </div>
    ${obs ? `<div class="f-dados"><div class="f-obs"><small>Observações</small><span>${esc(obs).replace(/\n/g, '<br>')}</span></div></div>` : ''}
    <div class="f-rodape">Proposta válida até ${esc(validade)}, sujeita à disponibilidade de estoque WEG e à confirmação dos valores no fechamento do pedido.</div>
    <div class="f-clausula"><b>CLÁUSULA TRIBUTÁRIA</b><br>Os preços serão alterados caso ocorra modificação no regime tributário aplicável, incluindo a criação, extinção ou alteração de tributos, em especial as decorrentes da Reforma Tributária (EC 132/2023 e LC 214/2025) e de sua regulamentação.</div>`;
  caberEmUmaPagina();
  const tituloAntes = document.title;
  document.title = `Proposta ${nome} - ${fmt(kit.kwp, 2)} kWp`.replace(/[\\/:*?"<>|]/g, '-');
  setTimeout(() => { window.print(); document.title = tituloAntes; }, 50);
}
async function gerarFolha() {
  if (TIPO === 'proposta') return gerarProposta();
  calcular();
  const c = validar();
  if (!c) return;
  const reg = await registrarNaThp(c);
  if (!reg) return;
  if (TIPO === 'bess') return folhaBess(c, reg);
  const { kit, preco, cfg } = ULTIMO;
  const linhas = ULTIMO.linhas.filter(l => l.qtd > 0);
  const nPed = reg.tag ? `[#${reg.tag}]${reg.revisao > 1 ? ' · R' + reg.revisao : ''}` : numeroPedido(), hoje = new Date().toLocaleDateString('pt-BR');
  const assunto = 'PEDIDO- ' + nomeCli(c).toUpperCase() + (reg.tag ? ` [#${reg.tag}]` : '');
  const cond = $('pCond').selectedOptions[0].textContent;
  const local = `${cfg.cidade} · ${cfg.uf} - ${CAT.ufs[cfg.uf] || ''}`;
  const dados = (c.pf ? [
    ['Nome', c.nome], ['CPF', fDoc(c.cpf, true)], ['Data de nascimento', fData(c.nascimento)],
  ] : [
    ['Razão social', c.razao], ['CNPJ', fDoc(c.cnpj)], ['Inscrição estadual', c.ie || '–'], ['Contribuinte de ICMS', c.contribuinte],
  ]).concat([
    ['Endereço', c.endereco], ['CEP', fCep(c.cep)], ['Cidade - UF', `${c.cidade} - ${c.uf}`],
    ['Localização (Maps)', c.maps || '–'], ['E-mail de contato', c.email], ['E-mail para XML da NF', c.emailXml],
    ['Telefone para agendar a entrega', fTel(c.telefone)],
    ['Entrega', entregaTxt(c)],
    ['Zona rural', c.rural ? 'Sim — estrada de chão' : 'Não'],
    ['Condição de pagamento', cond],
    ['ICMS', 'Isento (gerador fotovoltaico) — lista × 0,93'],
    ['Desconto', ULTIMO.desc.rotulo.replace(/ \+ .*$/, '') + (ULTIMO.desc.difere ? ` (cadastro: A+${fmt(ULTIMO.desc.cadastro, 1)}%)` : '')],
  ]);
  if (ULTIMO.desc.esp && ULTIMO.desc.extra) dados.push(['Negociação especial', `${fmt(ULTIMO.desc.extra, 1)}% — ${ULTIMO.desc.just}`]);
  if (ULTIMO.verba > 0) dados.push(['Verba de marketing (WEG)', `${brl(ULTIMO.verba)} — ${fmt(ULTIMO.verba / preco.total * 100, 2)}% do total de ${brl(preco.total)}`]);
  if (c.outroLocal) dados.push(['Local da instalação', `${c.cidadeInst} - ${c.ufInst}`]);
  if (ALT_OV && ALT_JUST.trim()) dados.push(['Justificativa da alteração', ALT_JUST.trim()]);
  const obs = $('pObs').value.trim();
  const avisos = kit.avisos.filter(a => !/^A montagem|^A quantidade de cabo/.test(a));
  $('folha').innerHTML = `
    <div class="f-top">
      <div class="f-esq"><img class="f-logo" src="/img/logo_thp.jpg" alt="THP"><div><h1>PEDIDO DE COMPRA</h1><div class="f-sub">Gerador Fotovoltaico · ${esc(descricaoSistema())}</div></div></div>
      <div class="f-dir"><b>Pedido ${esc(nPed)}</b>${esc(hoje)}<br>THP Representações · WEG</div>
    </div>
    <div class="f-blocos">
      <div><small>Cliente</small><span>${esc(nomeCli(c))}</span></div>
      <div><small>Tabela de preços</small><span>${esc(CAT.lista)}${listaAtual().vigente ? '' : ' (lista anterior)'}</span></div>
      <div><small>Modalidade de frete</small><span>${esc(ULTIMO.fr.nome)}</span></div>
      <div><small>Local da instalação</small><span>${esc(local)}</span></div>
      <div><small>Integrador</small><span>${esc(ME.integrador || ME.nome)} · ${esc(ME.email)}</span></div>
      <div><small>Estrutura</small><span>${esc(Kit.ESTRUTURAS[cfg.estrutura.tipo])}${kit.isopleta && ['ceramico', 'fibrocimento', 'solo'].includes(cfg.estrutura.tipo) ? ` · isopleta ${kit.isopleta} m/s` : ''}</span></div>
    </div>
    <div class="f-kpis">
      <div><small>Potência CC</small><b>${fmt(kit.kwp, 2)} kWp</b></div>
      <div><small>Módulos</small><b>${fmt(cfg.qtdModulos)}</b></div>
      <div><small>${kit.sobredim != null && kit.sobredim <= 1 ? 'Subdimens.' : 'Sobredimens.'}</small><b>${kit.sobredim != null ? fmt(kit.sobredim * 100, 1) + '%' : '–'}</b></div>
      <div><small>Área</small><b>${fmt(kit.area, 2)} m²</b></div>
    </div>
    ${layoutHtml(cfg, linhas)}
    <h3>Composição do kit</h3>
    <table><thead><tr><th class="q">Qtd.</th><th>Descrição</th><th class="s">SAP</th></tr></thead>
      <tbody>${linhas.map(l => `<tr><td class="q">${fQtd(l.qtd)}</td><td>${esc(l.nome)}${detalheItem(l) ? ` <span style="color:#64748b">(${esc(detalheItem(l))})</span>` : ''}</td><td class="s">${esc(l.sap)}</td></tr>`).join('')}</tbody></table>
    <div class="f-inv quebra">
      <table><thead><tr><th>Composição do investimento</th><th style="text-align:right">Valor</th></tr></thead>
        <tbody><tr><td>Módulos</td><td>${brl(preco.modulos)}</td></tr><tr><td>Demais equipamentos</td><td>${brl(preco.demais)}</td></tr>${ULTIMO.verba > 0 ? `<tr><td>Verba de marketing (aprovada WEG)</td><td>− ${brl(ULTIMO.verba)}</td></tr>` : ''}</tbody></table>
      <div class="f-total"><small>Investimento total</small><b>${brl(ULTIMO.totalFinal)}</b><span>Desconto ${esc(ULTIMO.desc.rotulo)} · isenção de ICMS 7% · fator ${fmt(ULTIMO.desc.fator, 6)}<br>Fator com frete ${fmt(ULTIMO.desc.fator * ULTIMO.frete, 6)} (${fmt(ULTIMO.desc.fator * ULTIMO.frete * 100, 2)}% da lista)</span></div>
    </div>
    <div class="quebra"><h3>Dados para faturamento e entrega (${c.pf ? 'pessoa física' : 'pessoa jurídica'})</h3>
      <div class="f-dados">${dados.map(([k, v]) => `<div><small>${esc(k)}</small><span>${esc(v)}</span></div>`).join('')}
      ${obs ? `<div class="f-obs"><small>Observações</small><span>${esc(obs).replace(/\n/g, '<br>')}</span></div>` : ''}</div></div>
    ${avisos.length ? `<div class="f-avisos">${avisos.map(a => '⚠ ' + esc(a)).join('<br>')}</div>` : ''}
    <div class="f-rodape">Envie esta folha para a THP${ME.emailPedidos ? ` (<b>${esc(ME.emailPedidos)}</b>)` : ''} (com cópia para <b>bcc@thprep.com.br</b>) com o assunto <b>${esc(assunto)}</b> — ou use o botão "Abrir e-mail para a THP", que já preenche tudo${reg.teste ? ' <i>(login THP: folha de teste, não registrada)</i>' : ''}${reg.revisao > 1 ? ` — <b>esta revisão R${reg.revisao} substitui a folha anterior</b>` : ''}. Valores sujeitos à conferência da THP e à disponibilidade de estoque WEG.</div>
    <div class="f-clausula"><b>CLÁUSULA TRIBUTÁRIA · PROPOSTAS COMERCIAIS</b><br>Sem prejuízo das demais disposições desta Proposta, os preços serão alterados caso ocorra modificação no regime tributário aplicável, incluindo, mas não se limitando, a criação, extinção ou alteração de tributos (impostos, taxas ou contribuições), empréstimos compulsórios, contribuições sociais, encargos e/ou outras obrigações legais que impactem direta ou indiretamente na formação do preço. Essa previsão abrange, em especial, as alterações decorrentes da Reforma Tributária (EC 132/2023 e LC 214/2025, entre outras) e de sua regulamentação, em todas as suas fases. A Proposta limita-se a refletir o recolhimento dos tributos incidentes sobre as operações regulares da WEG, não garantindo ou gerando expectativa de obtenção de quaisquer benefícios fiscais e/ou créditos tributários de qualquer natureza.</div>`;
  caberEmUmaPagina();
  const tituloAntes = document.title;
  document.title = `Pedido ${nomeCli(c)} - ${fmt(kit.kwp, 2)} kWp - ${reg.tag ? '#' + reg.tag + (reg.revisao > 1 ? ' R' + reg.revisao : '') : nPed}`.replace(/[\\/:*?"<>|]/g, '-');
  setTimeout(() => { window.print(); document.title = tituloAntes; }, 50);
}

// Reduz a folha (zoom) só o necessário para caber numa folha A4 (área útil 190 × 277 mm)
function caberEmUmaPagina() {
  const f = $('folha'), mm = 96 / 25.4, larg = 190 * mm, alt = 277 * mm - 4;
  // Assinatura da THP no pé de todas as folhas (pedido Solar, BESS e proposta)
  if (!f.querySelector('.f-marca')) f.insertAdjacentHTML('beforeend', `<div class="f-marca"><img src="/img/logo_thp.jpg" alt=""><span><b>THP Representações</b> · Representante WEG no Piauí e Maranhão</span><span>thprep.com.br</span></div>`);
  f.style.zoom = ''; f.style.width = '';
  f.classList.add('medir');
  const h = f.scrollHeight;
  f.classList.remove('medir');
  const z = Math.min(1, alt / h);
  if (z < 1) { f.style.zoom = z.toFixed(4); f.style.width = (larg / z) + 'px'; }
}

// Arranjo da estrutura para a THP montar o gerador no configurador WEG
function layoutHtml(cfg, linhas) {
  const t = cfg.estrutura.tipo, itens = [];
  if (['ceramico', 'fibrocimento', 'metalico', 'zipado', 'shingle', 'laje'].includes(t)) {
    const kits = linhas.filter(l => /Estrutura|Suporte/i.test(l.tipo) && !/^KIT SUPORTE/i.test(l.nome));
    kits.forEach(k => { const m = (k.nome.match(/(\d+)\s*m[óo]dulos/i) || [])[1]; itens.push(['Arranjo', `${fQtd(k.qtd)} × ${esc(k.nome)}${m ? ` → ${fQtd(k.qtd)} série(s) de ${m} módulos` : ''}`]); });
    if (t === 'fibrocimento') itens.push(['Fixação / região', `${esc(cfg.estrutura.fixacao)} · ${cfg.estrutura.regiao === 'FGJ' ? 'Região H, I, F, G ou J' : 'Região H ou I'}`]);
  } else if (t === 'solo') {
    const l = soloLayout();
    l.arr.forEach((x, k) => itens.push([`Arranjo ${l.arr.length > 1 ? k + 1 : ''}`.trim(), `${x.mesas} mesa(s) × ${x.mod} módulos por mesa = ${x.mesas * x.mod} módulos`]));
    if (l.obs) itens.push(['Observações do layout', esc(l.obs)]);
    const fs = [...($('soLayout').files || [])];
    if (fs.length) itens.push(['Arquivo do layout', `${fs.map(f => esc(f.name)).join(', ')} (anexado ao e-mail do pedido)`]);
  } else if (t === 'carport') {
    const pr = linhas.find(l => /Principal/.test(l.nome)), co = linhas.find(l => /Complementar/.test(l.nome));
    const fil = pr ? pr.qtd : 0, vagas = fil ? 2 * (1 + (co ? co.qtd : 0) / fil) : 0;
    itens.push(['Carport', `${fQtd(fil)} fileira(s) × ${fQtd(vagas)} vagas · 15 módulos a cada 2 vagas`]);
  }
  if (!itens.length) return '';
  return `<h3>Layout da estrutura</h3><div class="f-dados">${itens.map(([k, v]) => `<div class="${/^Arranjo|^Observações/.test(k) ? 'f-obs' : ''}"><small>${k}</small><span>${v}</span></div>`).join('')}</div>`;
}

async function abrirEmail() {
  calcular();
  const c = validar();
  if (!c) return;
  const reg = await registrarNaThp(c);
  if (!reg) return;
  const assuntoMail = encodeURIComponent('PEDIDO- ' + nomeCli(c).toUpperCase() + (reg.tag ? ` [#${reg.tag}]` : ''));
  if (TIPO === 'bess') {
    const corpoB = ['Olá, equipe THP!', '', 'Segue em anexo a folha do pedido BESS gerada no Portal do Integrador.', '',
      `Cliente: ${nomeCli(c)} (${c.pf ? 'CPF ' + fDoc(c.cpf, true) : 'CNPJ ' + fDoc(c.cnpj)})`,
      `Proposta aprovada: ${$('bCotacao').value.trim()}`, `Valor aprovado: ${brl(valorBr($('bValor').value))}`,
      `Condição de pagamento: ${$('bCond').value.trim()}`, `Responsável pela aprovação: ${$('bResp').value.trim()}`, '',
      '(Anexar o PDF da folha do pedido antes de enviar.)', '', `Integrador: ${ME.integrador || ME.nome}`].join('\n');
    location.href = `mailto:${encodeURIComponent(ME.emailPedidos || '')}?cc=bcc%40thprep.com.br&subject=${assuntoMail}&body=${encodeURIComponent(corpoB)}`;
    return;
  }
  const { kit, preco, cfg } = ULTIMO;
  const corpo = [
    'Olá, equipe THP!', '', 'Segue em anexo a folha do pedido gerada no Portal do Integrador.', '',
    `Cliente: ${nomeCli(c)} (${c.pf ? 'CPF ' + fDoc(c.cpf, true) : 'CNPJ ' + fDoc(c.cnpj)})`,
    `Gerador: ${fmt(kit.kwp, 2)} kWp · ${cfg.qtdModulos} × ${cfg.modulo} · ${descricaoSistema()}`,
    `Valor total: ${brl(ULTIMO.totalFinal)} (desconto ${ULTIMO.desc.rotulo})`,
    ...(ULTIMO.verba > 0 ? [`Verba de marketing: ${brl(ULTIMO.verba)} (total antes da verba ${brl(preco.total)})`] : []),
    ...(ULTIMO.desc.esp && ULTIMO.desc.extra ? [`Negociação especial: ${fmt(ULTIMO.desc.extra, 1)}% — ${ULTIMO.desc.just}`] : []),
    `Pagamento: ${$('pCond').selectedOptions[0].textContent}`,
    ...($('pCond').value === 'V0SL' ? [`Observações da NF (financiamento): ${$('finTexto').value.trim() || 'conforme carta do banco anexa'}`] : []),
    ...(finCorrecao() ? [`Carta de correção após o faturamento: endereço da carta do banco ${finCorrecao().endereco || ''} · CEP ${finCorrecao().cep}`] : []),
    `Frete: ${ULTIMO.fr.nome}`, '',
    '(Anexar o PDF da folha do pedido antes de enviar.)', '', `Integrador: ${ME.integrador || ME.nome}`,
  ].join('\n');
  location.href = `mailto:${encodeURIComponent(ME.emailPedidos || '')}?cc=bcc%40thprep.com.br&subject=${encodeURIComponent('PEDIDO- ' + nomeCli(c).toUpperCase() + (reg.tag ? ` [#${reg.tag}]` : ''))}&body=${encodeURIComponent(corpo)}`;
}

// ── Rascunho no navegador (só neste computador) ──
function estadoRascunho() {
  const campos = {};
  document.querySelectorAll('#cCliente [data-c]').forEach(el => campos[el.dataset.c] = el.type === 'checkbox' ? el.checked : el.value);
  return {
      campos, tipoCli: document.querySelector('input[name=tipoCli]:checked').value, st,
      modulo: $('sModulo').value, qtd: $('sQtd').value, micro: $('sMicro').value, sb: $('sStringBox').checked, ga: $('sGarantia').checked,
      est: ['eTipo', 'eFixacao', 'eRegiao', 'ePerfil', 'eFileiras', 'eVagas'].map(id => $(id).value),
      frete: $('pFrete').value, cond: $('pCond').value, obs: $('pObs').value, fin: [$('finBanco').value, $('finTexto').value, $('finCep').value, $('finEnd').value],
      desc: [$('dDesc').value, $('dEsp').checked, $('dEspPct').value, $('dEspJust').value], verba: [$('vUsar').checked, $('vValor').value],
      soloObs: $('soObs').value, lista: CAT.id,
      tipoPed: TIPO, bess: ['bProposta', 'bCotacao', 'bValor', 'bOC', 'bCond', 'bResp', 'bObs'].map(id => $(id).value),
  };
}
function salvarRascunho() {
  if (!CAT) return;
  try { localStorage.setItem(RASCUNHO, JSON.stringify({ ...estadoRascunho(), altTag: ALT_TAG, altOv: ALT_OV, altJust: ALT_JUST })); } catch (e) { /* sem armazenamento: segue sem rascunho */ }
}
function restaurarRascunho(obj) {
  let r = obj || null;
  if (!r) try { r = JSON.parse(localStorage.getItem(RASCUNHO) || 'null'); } catch (e) { r = null; }
  if (!obj && r && r.altTag) marcarAlteracao(r.altTag, null, r.altOv ? { ovs: r.altOv, just: r.altJust } : null);
  if (!r) return;
  document.querySelector(`input[name=tipoCli][value=${r.tipoCli}]`).checked = true;
  Object.entries(r.campos || {}).forEach(([k, v]) => {
    const el = campo(k); if (!el || ['uf', 'cidade', 'ufInst', 'cidadeInst'].includes(k)) return;
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  });
  // UF primeiro, depois a lista de cidades dela (rascunho sem local mantém Teresina - PI)
  if (r.campos?.uf) { $('cUf').value = r.campos.uf; cidadesUf(r.campos.uf, 'cCidade'); $('cCidade').value = normCidade(r.campos.cidade || ''); }
  if (r.campos?.ufInst) { $('cUfInst').value = r.campos.ufInst; cidadesUf(r.campos.ufInst, 'cCidadeInst'); $('cCidadeInst').value = normCidade(r.campos.cidadeInst || ''); }
  if (digitos(r.campos?.cep).length === 8) setTimeout(consultarCep, 0);
  document.querySelectorAll('.loc2').forEach(x => x.hidden = !$('cOutroLocal').checked);
  entregaUi();
  Object.assign(st, r.st || {});
  if (CAT.itens.some(i => i.nome === r.modulo)) $('sModulo').value = r.modulo;
  $('sQtd').value = r.qtd || 20; if (r.micro) $('sMicro').value = r.micro;
  $('sStringBox').checked = !!r.sb; $('sGarantia').checked = !!r.ga;
  ['eTipo', 'eFixacao', 'eRegiao', 'ePerfil', 'eFileiras', 'eVagas'].forEach((id, k) => { if (r.est && r.est[k] != null) $(id).value = r.est[k]; });
  condicoes();
  if (CAT.frete.some(f => f.nome === r.frete) || r.frete === FRETE_CD_PE_NOME) $('pFrete').value = r.frete;
  if (r.cond) $('pCond').value = r.cond;
  [$('finBanco').value, $('finTexto').value, $('finCep').value, $('finEnd').value] = [...(r.fin || []), '', '', '', ''].slice(0, 4); condNota(); finCcUi();
  $('pObs').value = r.obs || '';
  $('soObs').value = r.soloObs || '';
  if (r.desc) { [$('dDesc').value, $('dEsp').checked, $('dEspPct').value, $('dEspJust').value] = r.desc; descontoUi(); }
  [$('vUsar').checked, $('vValor').value] = r.verba || [false, ''];
  if (r.bess) { ['bProposta', 'bCotacao', 'bValor', 'bOC', 'bCond', 'bResp', 'bObs'].forEach((id, k) => { if (r.bess[k] != null) $(id).value = r.bess[k]; }); BESS_PROP_SALVA = r.bess[0] || ''; }
  if (obj && r.tipoPed === 'bess') document.querySelector('.aba[data-aba="bess"]').click();
  listaExtras();
  if (digitos($('cCnpj').value).length === 14) consultarCnpj();   // revalida na Receita (rascunho/edição)
  conferirCpf();
}

// ── Início (depois de carregar acompanhamento.js) ──
window.addEventListener('load', iniciar);
