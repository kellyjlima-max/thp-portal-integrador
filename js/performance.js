// ── Aba Performance: ano atual × ano anterior (pedidos do CRM). Integrador vê os dele; THP vê todos ou "ver como". ──
let PF = null, pfDe = '', pfPer = 'ano', pfTipo = 'todos', pfSit = 'todos', pfMetrica = 'valor';
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const pfMoeda = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pfCurta = v => { v = Number(v) || 0; return v >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : v >= 1e3 ? 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil' : 'R$ ' + Math.round(v); };
const pfNum = (v, c = 0) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });

async function abrirPerformance() {
  const quem = COMO_ID || '';
  if (PF && pfDe === quem) return renderPerformance();
  pfDe = quem; PF = null;
  $('pfConteudo').innerHTML = '<div class="vazio">Carregando…</div>';
  const q = quem ? '?como=' + encodeURIComponent(quem) : '';
  // situação de cada pedido igual à do Acompanhamento (o CRM marca "Entregue" já no faturamento)
  const acomp = api('/api/pedidos' + q).then(d => d.pedidos || []).catch(() => []);
  try { PF = await api('/api/performance' + q); }
  catch (e) { if (e.message !== 'login') $('pfConteudo').innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
  const nomes = Object.fromEntries(BUCKETS);
  PF.situacao = {};
  (await acomp).forEach(p => { const id = String(p.tag || '').replace('#', ''); if (id) PF.situacao[id] = nomes[grupoPedido(p)]; });
  renderPerformance();
}

// janela do período no ano A; no ano corrente vai só até hoje, e o ano anterior compara até o mesmo dia
function pfJanela(ano) {
  const hoje = new Date().toLocaleDateString('sv-SE'), atual = PF.ano;
  let ini = `${ano}-01-01`, fim = `${ano}-12-31`;
  const ult = m => `${ano}-${String(m).padStart(2, '0')}-${String(new Date(ano, m, 0).getDate()).padStart(2, '0')}`;
  if (/^T\d$/.test(pfPer)) { const t = +pfPer[1]; ini = `${ano}-${String(t * 3 - 2).padStart(2, '0')}-01`; fim = ult(t * 3); }
  else if (/^M\d+$/.test(pfPer)) { const m = +pfPer.slice(1); ini = `${ano}-${String(m).padStart(2, '0')}-01`; fim = ult(m); }
  const corte = (ano === atual ? hoje : String(ano) + hoje.slice(4));
  return [ini, fim < corte ? fim : corte];
}
const pfFiltra = ps => ps.filter(p => (pfTipo === 'todos' || p.tipo === pfTipo) && (pfSit === 'todos' || (pfSit === 'faturados' ? p.faturado : !p.faturado)));
const pfDoAno = (ano, janela = true) => { const [i, f] = janela ? pfJanela(ano) : [`${ano}-01-01`, `${ano}-12-31`]; return pfFiltra(PF.pedidos).filter(p => p.data >= i && p.data <= f); };
const pfSoma = (ps, k = 'valor') => ps.reduce((t, p) => t + (Number(p[k]) || 0), 0);

function pfVar(a, b) {
  if (!b) return a ? '<span class="pf-var nova">novo</span>' : '<span class="pf-var">–</span>';
  const v = (a - b) / b * 100, cls = v > 0.5 ? 'sobe' : v < -0.5 ? 'desce' : '';
  return `<span class="pf-var ${cls}">${v > 0 ? '▲' : v < 0 ? '▼' : ''} ${pfNum(Math.abs(v), 1)}%</span>`;
}

function renderFiltrosPerf() {
  const op = (v, t, sel) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${t}</option>`;
  $('pfFiltros').innerHTML = `
    <label>Período<select id="pfPer">${op('ano', `Ano (até hoje)`, pfPer)}${[1, 2, 3, 4].map(t => op('T' + t, t + 'º trimestre', pfPer)).join('')}${MESES.map((m, i) => op('M' + (i + 1), m, pfPer)).join('')}</select></label>
    <label>Tipo<select id="pfTipo">${op('todos', 'Solar e BESS', pfTipo)}${op('solar', 'Solar', pfTipo)}${op('bess', 'BESS', pfTipo)}</select></label>
    <label>Situação<select id="pfSit">${op('todos', 'Todos os pedidos', pfSit)}${op('faturados', 'Faturados', pfSit)}${op('andamento', 'Em andamento', pfSit)}</select></label>
    <div class="pf-seg" role="group" aria-label="Medir por">${[['valor', 'Valor'], ['qtd', 'Nº de pedidos']].map(([k, t]) => `<button type="button" class="chip ${pfMetrica === k ? 'on' : ''}" data-met="${k}">${t}</button>`).join('')}</div>`;
  $('pfPer').onchange = e => { pfPer = e.target.value; renderPerformance(); };
  $('pfTipo').onchange = e => { pfTipo = e.target.value; renderPerformance(); };
  $('pfSit').onchange = e => { pfSit = e.target.value; renderPerformance(); };
  document.querySelectorAll('[data-met]').forEach(b => b.onclick = () => { pfMetrica = b.dataset.met; renderPerformance(); });
}

function renderPerformance() {
  if (!PF) return;
  renderFiltrosPerf();
  const A = PF.ano, B = A - 1;
  $('pfSub').textContent = (PF.todos ? 'Todos os integradores' : (ME.simulando ? `Pedidos de ${ME.simulando}` : 'Seus pedidos')) + ` — ${A} comparado a ${B}, mesmo período.`;
  const pa = pfDoAno(A), pb = pfDoAno(B);
  const [ja, jb] = [pfJanela(A), pfJanela(B)];
  const vA = pfSoma(pa), vB = pfSoma(pb), kA = pfSoma(pa, 'kwp'), kB = pfSoma(pb, 'kwp');
  const fA = pfSoma(pa, 'valorFaturado'), fB = pfSoma(pb, 'valorFaturado');
  const verba = ano => { const [i, f] = pfJanela(ano); return (PF.verba || []).filter(v => v.data >= i && v.data <= f).reduce((t, v) => t + v.valor, 0); };
  const kpi = (rot, a, b, fmt, nota) => `<div class="pf-kpi"><small>${rot}</small><b>${fmt(a)}</b><div>${pfVar(a, b)}<span class="pf-ant">${B}: ${fmt(b)}</span></div>${nota ? `<em>${nota}</em>` : ''}</div>`;
  const kpis = `<div class="pf-kpis">
    ${kpi('Valor em pedidos', vA, vB, pfMoeda)}
    ${kpi('Nº de pedidos', pa.length, pb.length, v => pfNum(v))}
    ${kpi('Ticket médio', pa.length ? vA / pa.length : 0, pb.length ? vB / pb.length : 0, pfMoeda)}
    ${kpi('Potência vendida', kA, kB, v => pfNum(v, 1) + ' kWp')}
    ${kpi('Valor faturado', fA, fB, pfMoeda)}
    ${kpi('Verba de marketing usada', verba(A), verba(B), pfMoeda)}
  </div>`;
  // série mensal (ano todo, com tipo/situação; o período escolhido fica destacado)
  const mesVal = (ano, m) => { const ps = pfFiltra(PF.pedidos).filter(p => p.data.slice(0, 7) === `${ano}-${String(m + 1).padStart(2, '0')}` && (ano < A || p.data <= new Date().toLocaleDateString('sv-SE'))); return pfMetrica === 'qtd' ? ps.length : pfSoma(ps); };
  const sA = MESES.map((_, m) => mesVal(A, m)), sB = MESES.map((_, m) => mesVal(B, m));
  const mesAtual = new Date().getMonth();
  const noPer = m => pfPer === 'ano' || (/^T/.test(pfPer) && Math.floor(m / 3) + 1 === +pfPer[1]) || pfPer === 'M' + (m + 1);
  const fmtM = pfMetrica === 'qtd' ? v => pfNum(v) : pfCurta;
  const graf1 = pfBarras(sA, sB, A, B, noPer, fmtM, mesAtual);
  const acA = [], acB = []; sA.reduce((t, v, i) => (acA[i] = t + v), 0); sB.reduce((t, v, i) => (acB[i] = t + v), 0);
  const graf2 = pfLinha(acA.slice(0, mesAtual + 1), acB, A, B, fmtM);
  // composição do período
  const grupo = (ps, f) => { const m = new Map(); ps.forEach(p => { const k = f(p); const x = m.get(k) || { n: 0, v: 0 }; x.n++; x.v += p.valor; m.set(k, x); }); return [...m].sort((a, b) => b[1].v - a[1].v); };
  const faixa = p => p.tipo === 'bess' ? 'BESS' : !p.kwp ? 'Solar (sem kWp no título)' : p.kwp <= 10 ? 'Solar até 10 kWp' : p.kwp <= 50 ? 'Solar 10 a 50 kWp' : 'Solar acima de 50 kWp';
  const hbar = (titulo, linhas) => { const max = Math.max(1, ...linhas.map(([, x]) => pfMetrica === 'qtd' ? x.n : x.v));
    return `<div class="card pf-card"><h2>${titulo}</h2>${linhas.length ? linhas.map(([k, x]) => `<div class="pf-hb"><span>${esc(k)}</span><div><i style="width:${Math.max(2, (pfMetrica === 'qtd' ? x.n : x.v) / max * 100)}%"></i></div><b>${pfMetrica === 'qtd' ? pfNum(x.n) : pfCurta(x.v)}</b></div>`).join('') : '<p class="nota">Sem pedidos no período.</p>'}</div>`; };
  const etapa = p => PF.situacao[p.id] || (/entreg|rota/i.test(p.etapa) || p.faturado ? 'Faturado' : /coloc/i.test(p.etapa) ? 'Pedido colocado' : /ganho/i.test(p.etapa) ? 'Pedido ganho' : (p.etapa || 'Outros'));
  // tabela mês a mês
  const mesesTab = MESES.map((m, i) => ({ m, i, a: pfFiltra(PF.pedidos).filter(p => p.data.slice(0, 7) === `${A}-${String(i + 1).padStart(2, '0')}`), b: pfFiltra(PF.pedidos).filter(p => p.data.slice(0, 7) === `${B}-${String(i + 1).padStart(2, '0')}`) }))
    .filter(x => x.i <= mesAtual || x.b.length);
  const tabMes = `<div class="card pf-card"><h2>Mês a mês</h2><div class="tabela-wrap"><table class="pf-tab"><thead><tr><th>Mês</th><th class="v">Pedidos ${A}</th><th class="v">Valor ${A}</th><th class="v">Valor ${B}</th><th class="v">Variação</th><th class="v">Faturado ${A}</th></tr></thead><tbody>
    ${mesesTab.map(x => `<tr class="${noPer(x.i) ? '' : 'fora'}"><td>${x.m}</td><td class="v">${x.a.length}</td><td class="v">${pfMoeda(pfSoma(x.a))}</td><td class="v">${pfMoeda(pfSoma(x.b))}</td><td class="v">${pfVar(pfSoma(x.a), pfSoma(x.b))}</td><td class="v">${pfMoeda(pfSoma(x.a, 'valorFaturado'))}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  const top = grupo(pa, p => p.cliente).slice(0, 10);
  const tabTop = `<div class="card pf-card"><h2>Maiores clientes no período</h2>${top.length ? `<div class="tabela-wrap"><table class="pf-tab"><thead><tr><th>Cliente</th><th class="v">Pedidos</th><th class="v">Valor</th></tr></thead><tbody>${top.map(([k, x]) => `<tr><td>${esc(titulo(k))}</td><td class="v">${x.n}</td><td class="v">${pfMoeda(x.v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="nota">Sem pedidos no período.</p>'}</div>`;
  const rank = PF.todos ? grupo(pa, p => p.integrador || 'Sem integrador') : [];
  const rankB = PF.todos ? new Map(grupo(pb, p => p.integrador || 'Sem integrador')) : new Map();
  const tabRank = PF.todos ? `<div class="card pf-card"><h2>Integradores no período</h2><div class="tabela-wrap"><table class="pf-tab"><thead><tr><th>Integrador</th><th class="v">Pedidos</th><th class="v">Valor ${A}</th><th class="v">Valor ${B}</th><th class="v">Variação</th></tr></thead><tbody>
    ${rank.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="v">${x.n}</td><td class="v">${pfMoeda(x.v)}</td><td class="v">${pfMoeda((rankB.get(k) || {}).v)}</td><td class="v">${pfVar(x.v, (rankB.get(k) || {}).v || 0)}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const lista = [...pa].sort((a, b) => b.data.localeCompare(a.data));
  const tabPed = `<div class="card pf-card"><div class="pf-h"><h2>Pedidos do período (${A})</h2><button class="btn sec" type="button" id="pfExp">Exportar Excel</button></div>
    ${lista.length ? `<div class="tabela-wrap"><table class="pf-tab"><thead><tr><th>Data</th><th>Pedido</th><th>Cliente</th>${PF.todos ? '<th>Integrador</th>' : ''}<th>Tipo</th><th class="v">kWp</th><th>Etapa</th><th class="v">Valor</th></tr></thead><tbody>
    ${lista.map(p => `<tr><td>${fData(p.data)}</td><td>#${p.id}</td><td>${esc(titulo(p.cliente))}</td>${PF.todos ? `<td>${esc(p.integrador)}</td>` : ''}<td>${p.tipo === 'bess' ? 'BESS' : 'Solar'}</td><td class="v">${p.kwp ? pfNum(p.kwp, 2) : '–'}</td><td>${esc(etapa(p))}</td><td class="v">${pfMoeda(p.valor)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="nota">Sem pedidos no período.</p>'}</div>`;
  $('pfConteudo').innerHTML = `
    <p class="pf-janela">Período comparado: <b>${fData(ja[0])} a ${fData(ja[1])}</b> × ${fData(jb[0])} a ${fData(jb[1])}</p>
    ${kpis}
    <div class="pf-grid2">
      <div class="card pf-card"><h2>${pfMetrica === 'qtd' ? 'Pedidos' : 'Valor em pedidos'} por mês</h2>${graf1}</div>
      <div class="card pf-card"><h2>Acumulado no ano</h2>${graf2}</div>
    </div>
    <div class="pf-grid3">
      ${hbar('Pedidos por etapa', grupo(pa, etapa))}
      ${hbar('Solar e BESS por faixa de potência', grupo(pa, faixa))}
      ${tabTop}
    </div>
    ${tabRank}
    ${tabMes}
    ${tabPed}
    <p class="nota pq">Data do pedido = fechamento do negócio no CRM (pedido ganho). Pedidos cancelados não entram. Faturado = pedido com NF ou em rota/entregue.</p>`;
  $('pfExp').onclick = () => pfExportar(lista, A);
}

// Barras mensais: ano atual (azul) e anterior (cinza), lado a lado
function pfBarras(sA, sB, A, B, noPer, fmt, mesAtual) {
  const W = 640, H = 240, L = 56, R = 8, T = 16, Bm = 28, w = (W - L - R) / 12, max = Math.max(1, ...sA, ...sB);
  const esc_ = pfEscala(max), y = v => T + (H - T - Bm) * (1 - v / esc_.max);
  const eixo = esc_.marcas.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pf-gr"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="pf-tx">${fmt(v)}</text>`).join('');
  const barras = MESES.map((m, i) => { const x = L + i * w, bw = Math.min(16, w / 2 - 3), op = noPer(i) ? '' : ' style="opacity:.35"';
    return `<g${op}><rect x="${x + w / 2 - bw - 1}" y="${y(sB[i])}" width="${bw}" height="${Math.max(0, H - Bm - y(sB[i]))}" rx="3" class="pf-b"><title>${m}/${B}: ${fmt(sB[i])}</title></rect>
      ${i <= mesAtual ? `<rect x="${x + w / 2 + 1}" y="${y(sA[i])}" width="${bw}" height="${Math.max(0, H - Bm - y(sA[i]))}" rx="3" class="pf-a"><title>${m}/${A}: ${fmt(sA[i])}</title></rect>` : ''}
      <text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="pf-tx">${m}</text></g>`; }).join('');
  return `<svg class="pf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pedidos por mês, ${A} e ${B}">${eixo}${barras}</svg>${pfLegenda(A, B)}`;
}
function pfLinha(acA, acB, A, B, fmt) {
  const W = 640, H = 240, L = 56, R = 12, T = 16, Bm = 28, w = (W - L - R) / 11, max = Math.max(1, ...acA, ...acB);
  const esc_ = pfEscala(max), y = v => T + (H - T - Bm) * (1 - v / esc_.max), x = i => L + i * w;
  const eixo = esc_.marcas.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pf-gr"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="pf-tx">${fmt(v)}</text>`).join('')
    + MESES.map((m, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="pf-tx">${m}</text>`).join('');
  const pts = s => s.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const ult = acA.length - 1;
  return `<svg class="pf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Acumulado no ano, ${A} e ${B}">${eixo}
    <polyline points="${pts(acB)}" class="pf-lb"/><polyline points="${pts(acA)}" class="pf-la"/>
    ${ult >= 0 ? `<circle cx="${x(ult)}" cy="${y(acA[ult])}" r="4" class="pf-pa"/><text x="${Math.min(x(ult) + 8, W - 90)}" y="${y(acA[ult]) - 8}" class="pf-tx forte">${fmt(acA[ult])}</text>` : ''}
  </svg>${pfLegenda(A, B)}`;
}
function pfEscala(max) {
  const p = Math.pow(10, Math.floor(Math.log10(max))), passo = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => max / s <= 4) || p * 10;
  const m = Math.ceil(max / passo) * passo; return { max: m, marcas: Array.from({ length: Math.round(m / passo) + 1 }, (_, i) => i * passo) };
}
const pfLegenda = (A, B) => `<div class="pf-leg"><span><i class="pf-a"></i>${A}</span><span><i class="pf-b"></i>${B}</span></div>`;

function pfExportar(lista, A) {
  const cab = ['Data', 'Pedido', 'Cliente', 'Integrador', 'Tipo', 'kWp', 'Etapa', 'Faturado', 'Valor'];
  const lin = lista.map(p => [fData(p.data), '#' + p.id, p.cliente, p.integrador, p.tipo === 'bess' ? 'BESS' : 'Solar', p.kwp ? pfNum(p.kwp, 2) : '', PF.situacao[p.id] || p.etapa, p.faturado ? 'Sim' : 'Não', pfNum(p.valor, 2)]);
  const csv = '﻿' + [cab, ...lin].map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `performance-${A}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
