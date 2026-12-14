/*
 * Verba de marketing do integrador (saldo no CRM THP).
 * - Créditos: aprovados pela WEG por e-mail e lançados pela equipe THP nesta aba.
 * - Uso: no Novo pedido Solar (etapa 5), até 2% do total do pedido e só com saldo disponível (o CRM bloqueia).
 *   Fica "reservado" ao gerar a folha, vira "utilizado" quando a OV é implantada e volta ao saldo se o pedido for cancelado.
 */
'use strict';

const VERBA_LIMITE = 0.02;
const r2v = v => Math.round((+v || 0) * 100) / 100;
let VERBA = null;   // extrato do próprio login (usado no pedido); equipe THP recebe o resumo e não tem saldo próprio
let vbComo = '';    // equipe THP: integrador aberto na aba
let vbAjuste = false;  // o valor digitado passou do máximo e foi travado (aviso até o próximo valor digitado)
// Créditos de um ano valem até 10/02 do ano seguinte (usos até 10/02 consomem a verba do ano anterior)
const ANO_ATUAL = (() => { const h = new Date(), a = h.getFullYear(); return (h.getMonth() === 0 || (h.getMonth() === 1 && h.getDate() <= 10)) ? a - 1 : a; })();
const validade = a => `10/02/${a + 1}`;
$('vbAnoTxt').textContent = `a verba de ${ANO_ATUAL}`;
$('vbAno').onchange = () => abrirVerba();

async function carregarVerba() {
  try { VERBA = await api('/api/verba' + (typeof COMO_ID !== 'undefined' && COMO_ID ? '?como=' + encodeURIComponent(COMO_ID) : '')); } catch (e) { if (e.message !== 'login') VERBA = null; }
  if (typeof calcular === 'function' && CAT && ME) calcular();
}

// ── No pedido ──
const verbaValor = () => {
  if (!$('vUsar').checked) return 0;
  const v = r2v(valorBr($('vValor').value)), teto = $('vMax').dataset.v;
  return ME && !ME.thp && teto !== undefined ? Math.min(v, r2v(+teto)) : v;  // integrador nunca passa do máximo
};
const verbaMax = total => r2v(total * VERBA_LIMITE);
function verbaDisponivel() {
  if (!VERBA || !VERBA.totais) return null;
  // alteração de pedido: a verba já reservada nele volta para a conta
  const doPedido = ALT_TAG ? (VERBA.usos || []).filter(u => !u.manual && String(u.tag) === String(ALT_TAG) && u.situacao !== 'estornado').reduce((t, u) => t + u.valor, 0) : 0;
  return r2v((VERBA.vigente || VERBA.totais).disponivel + doPedido);
}
function verbaUi(totalBruto) {
  const usar = $('vUsar').checked;
  document.querySelectorAll('.vUsar').forEach(x => x.hidden = !usar);
  const max = verbaMax(totalBruto), disp = verbaDisponivel();
  const teto = disp == null ? max : Math.max(0, Math.min(max, disp));
  $('vMax').dataset.v = teto;
  const ajustou = usar && ME && !ME.thp && valorBr($('vValor').value) > teto + 0.005;
  if (ajustou) { $('vValor').value = fmt(teto, 2); vbAjuste = true; }  // integrador: trava no máximo (2% do total e saldo)
  const semSaldo = disp != null && disp <= 0;
  $('vUsar').disabled = semSaldo && !usar;
  $('vUsar').parentElement.title = semSaldo ? 'Sem verba de marketing disponível' : '';
  $('vNota').innerHTML = `Máximo neste pedido: <b>${brl(max)}</b> (2% do total) · `
    + (disp == null ? (ME && ME.thp ? 'login THP: saldo não conferido (teste)' : 'saldo indisponível no momento')
      : `Disponível: <b class="${disp > 0 ? 'ok' : 'neg'}">${brl(Math.max(0, disp))}</b>`)
    + (vbAjuste && usar ? `<br><b class="neg">Valor ajustado ao máximo permitido (${brl(teto)}).</b>` : '');
}
function verbaErros(totalBruto) {
  const v = verbaValor();
  if (!$('vUsar').checked) return [];
  const marca = m => { $('vValor').classList.add('erro'); return [m]; };
  if (!(v > 0)) return marca('Verba de marketing: informe o valor (ou desmarque "Usar verba de marketing").');
  if (v > verbaMax(totalBruto) + 0.005) return marca(`Verba de marketing limitada a 2% do total do pedido (máximo ${brl(verbaMax(totalBruto))}).`);
  const disp = verbaDisponivel();
  if (disp != null && v > disp + 0.005) return marca(`Verba de marketing insuficiente: disponível ${brl(Math.max(0, disp))}.`);
  return [];
}
$('vUsar').onchange = () => { if ($('vUsar').checked && !valorBr($('vValor').value)) $('vValor').value = ''; calcular(); };
// Integrador: trava no máximo (2% do total e o saldo disponível) já ao digitar
function verbaTravar() {
  if (ME && ME.thp) return false;
  const teto = +$('vMax').dataset.v || 0, v = valorBr($('vValor').value);
  if (!(v > teto + 0.005)) return false;
  $('vValor').value = fmt(teto, 2);
  $('vNota').innerHTML = `<b class="neg">Valor ajustado ao máximo permitido: ${brl(teto)}</b> (2% do total do pedido${verbaDisponivel() != null ? ' e saldo disponível' : ''}).`;
  return true;
}
const travarEAvisar = () => { if (verbaTravar()) { const n = $('vNota').innerHTML; calcular(); $('vNota').innerHTML = n; } };
$('vValor').oninput = () => { vbAjuste = false; $('vValor').classList.remove('erro'); calcular(); travarEAvisar(); };
$('vValor').onblur = () => { const v = valorBr($('vValor').value); $('vValor').value = v ? fmt(v, 2) : ''; travarEAvisar(); };
$('vMax').onclick = () => { $('vValor').value = fmt(+$('vMax').dataset.v || 0, 2); $('vValor').classList.remove('erro'); calcular(); };

// ── Aba Verba de marketing ──
const SIT_VERBA = { utilizado: ['Utilizado', 'ok'], reservado: ['Reservado', 'res'], estornado: ['Estornado', 'est'] };
async function abrirVerba() {
  // "Ver como integrador": a THP enxerga exatamente o que o integrador vê (sem lançar nem excluir)
  const vendoComo = typeof COMO_ID !== 'undefined' && !!COMO_ID;
  if (vendoComo) vbComo = COMO_ID;
  const thp = !!(ME && ME.thp) && !vendoComo;
  $('vbComoBox').hidden = !thp;
  const box = $('vbConteudo');
  box.innerHTML = '<p class="nota">Carregando…</p>';
  let d;
  const q = new URLSearchParams();
  if (vbComo && (thp || vendoComo)) q.set('como', vbComo);
  if ($('vbAno').checked) q.set('ano', ANO_ATUAL);
  try { d = await api('/api/verba' + (q.toString() ? '?' + q : '')); }
  catch (e) { if (e.message !== 'login') box.innerHTML = `<p class="erros">${esc(e.message)}</p>`; return; }
  if (thp) {
    const lista = [...(PD_CFG.integradores || [])];
    (d.resumo || []).forEach(r => { if (!lista.some(i => String(i.id) === String(r.id))) lista.push({ id: r.id, nome: r.nome }); });
    lista.sort((a, b) => a.nome.localeCompare(b.nome));
    $('vbComo').innerHTML = opt('', '— resumo de todos —') + lista.map(i => opt(String(i.id), i.nome, String(i.id) === String(vbComo))).join('');
    $('vbComo').onchange = e => { vbComo = e.target.value; abrirVerba(); };
  }
  box.innerHTML = d.resumo ? resumoVerbaHtml(d.resumo) : extratoHtml(d, thp);
  if (d.resumo) box.querySelectorAll('[data-vbi]').forEach(tr => tr.onclick = () => { vbComo = tr.dataset.vbi; abrirVerba(); });
  else ligarExtrato(d, thp);
}
const noAno = () => $('vbAno').checked ? ` (verba ${ANO_ATUAL})` : '';
const kpisVerba = (t, agora) => `<div class="vb-kpis">
  <div><small>Aprovado pela WEG${noAno()}</small><b>${brl(t.aprovado)}</b></div>
  <div><small>Utilizado${noAno()} (com OV)</small><b>${brl(t.utilizado)}</b></div>
  <div><small>Reservado${noAno()} (pedidos sem OV)</small><b>${brl(t.reservado)}</b></div>
  <div class="disp ${t.disponivel > 0 ? '' : 'zero'}"><small>${$('vbAno').checked ? `Disponível (verba ${ANO_ATUAL})` : 'Saldo histórico (todos os anos)'}</small><b>${brl(t.disponivel)}</b></div></div>`
  + `<p class="vb-acum">Os créditos de ${ANO_ATUAL} poderão ser usados até ${validade(ANO_ATUAL)}.</p>`;
function resumoVerbaHtml(rs) {
  if (!rs.length) return '<div class="card"><p class="nota">Nenhuma verba lançada ainda. Escolha o integrador acima para lançar o primeiro crédito aprovado pela WEG.</p></div>';
  const soma = k => rs.reduce((t, r) => t + r[k], 0);
  const ano = $('vbAno').checked;
  return kpisVerba({ aprovado: soma('aprovado'), utilizado: soma('utilizado'), reservado: soma('reservado'), disponivel: soma('disponivel') }, ano ? null : soma('vigente'))
    + `<div class="card"><table class="vb-tab"><thead><tr><th>Integrador</th><th class="v">Aprovado</th><th class="v">Utilizado</th><th class="v">Reservado</th><th class="v">${ano ? `Disponível (verba ${ANO_ATUAL})` : 'Saldo histórico'}</th>${ano ? '' : '<th class="v">Disponível agora</th>'}</tr></thead>
    <tbody>${rs.map(r => `<tr class="clic" data-vbi="${r.id}"><td>${esc(r.nome)}</td><td class="v">${brl(r.aprovado)}</td><td class="v">${brl(r.utilizado)}</td><td class="v">${brl(r.reservado)}</td><td class="v"><b>${brl(r.disponivel)}</b></td>${ano ? '' : `<td class="v"><b>${brl(r.vigente)}</b></td>`}</tr>`).join('')}</tbody></table>
    <p class="nota">Clique no integrador para ver o extrato e lançar créditos.</p></div>`;
}
function extratoHtml(d, thp) {
  const t = d.totais, hoje = new Date().toISOString().slice(0, 10);
  const form = thp ? `<div class="card vb-form"><h3>Lançar</h3><div class="vb-campos">
      <label>Tipo<select class="inp" id="vfTipo"><option value="credito">Crédito aprovado pela WEG</option><option value="uso_manual">Uso anterior (fora do portal)</option></select></label>
      <label>Valor (R$)<input class="inp" id="vfValor" inputmode="decimal" placeholder="0,00"></label>
      <label>Data<input class="inp" id="vfData" type="date" value="${hoje}"></label>
      <label class="larga">Referência *<input class="inp" id="vfRef" placeholder="Assunto e data do e-mail de aprovação da WEG"></label>
      <label class="larga">Observação<input class="inp" id="vfObs" placeholder="opcional"></label>
      <button class="btn" id="vfOk" type="button">Lançar</button></div><p class="erros" id="vfMsg"></p></div>` : '';
  const del = (l, ok) => thp && ok ? `<button class="x" type="button" data-vbx="${l.id}" title="Excluir lançamento">✕</button>` : '';
  const cred = d.creditos.length ? d.creditos.map(c => `<tr><td>${fData(c.data)}</td><td>${esc(c.referencia || '–')}${c.obs ? `<small>${esc(c.obs)}</small>` : ''}</td><td class="v">${brl(c.valor)}</td><td>${del(c, true)}</td></tr>`).join('')
    : `<tr><td colspan="4" class="nota">Nenhum crédito aprovado${noAno()}.</td></tr>`;
  const usos = d.usos.length ? d.usos.map(u => {
    const [txt, cls] = SIT_VERBA[u.situacao] || [u.situacao, ''];
    const ped = u.manual ? esc(u.referencia || 'Uso anterior ao portal') : `[#${u.tag}] ${esc(u.cliente || u.titulo || '')}`;
    return `<tr class="${u.situacao === 'estornado' ? 'fora' : ''}"><td>${fData(u.data)}</td><td>${ped}${u.obs ? `<small>${esc(u.obs)}</small>` : ''}</td><td>${esc(u.ovs || '–')}</td><td class="v">${brl(u.valor)}</td><td><span class="vb-sit ${cls}">${txt}</span></td><td>${del(u, u.manual)}</td></tr>`;
  }).join('') : `<tr><td colspan="6" class="nota">Nenhum uso${noAno()}.</td></tr>`;
  return kpisVerba(t, d.vigente ? d.vigente.disponivel : null)
    + `<p class="nota">Use a verba no <b>Novo pedido Solar</b> (etapa 5): até <b>2% do total de cada pedido</b>, limitado ao saldo disponível. Ao gerar a folha, o valor fica <b>reservado</b>; vira <b>utilizado</b> quando a OV é implantada na WEG; se o pedido for cancelado, volta ao saldo. Os créditos são aprovados pela WEG por e-mail e lançados pela THP.</p>`
    + form
    + `<div class="card"><h3>Créditos aprovados pela WEG</h3><table class="vb-tab"><thead><tr><th>Data</th><th>Referência</th><th class="v">Valor</th><th></th></tr></thead><tbody>${cred}</tbody></table></div>`
    + `<div class="card"><h3>Utilização</h3><table class="vb-tab"><thead><tr><th>Data</th><th>Pedido</th><th>OV</th><th class="v">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${usos}</tbody></table></div>`;
}
function ligarExtrato(d, thp) {
  if (!thp) return;
  $('vfTipo').onchange = () => { $('vfRef').placeholder = $('vfTipo').value === 'credito' ? 'Assunto e data do e-mail de aprovação da WEG' : 'Pedido / OV / cliente em que a verba foi usada'; };
  $('vfOk').onclick = async () => {
    const corpo = { acao: 'lancar', integradorId: +d.integradorId, tipo: $('vfTipo').value, valor: valorBr($('vfValor').value),
      data: $('vfData').value, referencia: $('vfRef').value.trim(), obs: $('vfObs').value.trim() };
    $('vfMsg').textContent = '';
    if (!(corpo.valor > 0)) { $('vfMsg').textContent = 'Informe o valor.'; return; }
    if (corpo.tipo === 'credito' && !corpo.referencia) { $('vfMsg').textContent = 'Informe a referência do e-mail de aprovação da WEG.'; return; }
    $('vfOk').disabled = true;
    try { await api('/api/verba', { method: 'POST', body: JSON.stringify(corpo) }); abrirVerba(); }
    catch (e) { if (e.message !== 'login') $('vfMsg').textContent = e.message; }
    finally { if ($('vfOk')) $('vfOk').disabled = false; }
  };
  $('vbConteudo').querySelectorAll('[data-vbx]').forEach(b => b.onclick = async () => {
    if (!confirm('Excluir este lançamento da verba de marketing?')) return;
    try { await api('/api/verba', { method: 'POST', body: JSON.stringify({ acao: 'excluir', id: +b.dataset.vbx }) }); abrirVerba(); }
    catch (e) { if (e.message !== 'login') alert(e.message); }
  });
}
