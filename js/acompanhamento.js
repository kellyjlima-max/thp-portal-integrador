/*
 * Aba Acompanhamento — pedidos solares do integrador (OV, liberação, pagamento, NFs), vindos do CRM THP.
 * Mesmo código da aba Pedidos do app do parceiro (weg-leads/parceiro.html), trazido para o portal.
 * Depende de: $, esc, fmt, fData, titulo, api (app.js) e dos elementos #chips, #busca, #resumo, #pedidos.
 */
// Valor do pedido = soma das OVs ativas (não canceladas) quando o Easy traz o valor delas — a OV pode
// mudar depois do pedido (ex.: #3595, a WEG incluiu um inversor na OV). Sem OV com valor, fica o do negócio.
function valorPelasOvs(p) {
  const ativas = (p.ovs || []).filter(o => o.status !== 'cancelado' && Number(o.valorTotal) > 0);
  const soma = ativas.reduce((t, o) => t + Number(o.valorTotal), 0);
  return soma > 0 ? { ...p, valorNegocio: p.valor, valor: Math.round(soma * 100) / 100 } : p;
}
let PEDIDOS = null, PD_CFG = { ativo: false }, pdComo = '', filtroPd = '', pdVisao = 'quadro', pdDe = '', pdAte = '', pdOrdem = 'recente';
const dataPd = p => String(p.criadoEm || '').slice(0, 10);  // data do pedido (AAAA-MM-DD)
// Pedido implantado por outro representante (região fora da THP): a NF não vem no Easy da THP, só pelo e-mail dele
const REP_EMAILS = { 'AV Tech': ['ludmila@avtechrep.com.br', 'vendas3@avtechrep.com.br', 'comercial2@avtechrep.com.br', 'vendas@avtechrep.com.br', 'comercial@avtechrep.com.br'],
  ErnaniFF: ['vendas@ernaniff.com.br', 'ernani@ernaniff.com.br'], Carboni: ['eduardo@carbonirepresentacoes.net'] };
const DIAS_NF_REP = 10;  // sem NF há mais de N dias desde o pedido → pendente
function nfPendenteRep(p) {
  if (!p.outroRep) return false;
  const { n, canc } = passoPedido(p);
  return !canc && n < 4 && !p.recebidoEm && dataPd(p) && dataPd(p) <= diasAtras(DIAS_NF_REP);
}
function linkPedirNf(p) {
  const para = (p.repEmails && p.repEmails.length ? p.repEmails : REP_EMAILS[p.outroRep] || []).join(';');
  const ovs = [...(p.ovs || []).map(o => o.ov), ...(p.ovsEmail || []).filter(o => !o.cancelada).map(o => o.ov)].filter((v, i, a) => v && a.indexOf(v) === i);
  const corpo = `Bom dia,\n\nManda pra nós a NF deste pedido, por gentileza?\n\n${ovs.length ? `OV Solar: ${ovs.join(' / ')}\n` : ''}Cliente: ${p.codigoCliente ? p.codigoCliente + ' – ' : ''}${p.cliente || ''}\n\nObrigada,`;
  return `mailto:${para}?cc=${encodeURIComponent('bcc@thprep.com.br;thiagopereira@thprep.com.br;vendas1@thprep.com.br')}`
    + `&subject=${encodeURIComponent(`NF do pedido - ${p.cliente || ''} [${p.tag}]`)}&body=${encodeURIComponent(corpo)}`;
}
const diasAtras = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };  // AAAA-MM-DD no fuso local
const fMoeda = v => v == null ? '–' : 'R$ ' + fmt(v, 2);
// Ícones outline (mesmo traço do menu lateral) para o quadro e a gaveta de detalhes
const IC_ = d => `<svg class="ic-s" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICP = {
  ok: IC_('<path d="M20 6 9 17l-5-5"/>'), x: IC_('<path d="M18 6 6 18M6 6l12 12"/>'), relogio: IC_('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  nota: IC_('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
  cartao: IC_('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>'), lapis: IC_('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  reabrir: IC_('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'), quadro: IC_('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>'),
  cal: IC_('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'), seta: IC_('<path d="m9 18 6-6-6-6"/>'),
  alerta: IC_('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  lista: IC_('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
};
const PASSOS = ['Pedido enviado à THP', 'OV implantada', 'OV liberada', 'Pagamento efetuado', 'Faturado', 'Entregue'];
// NFs do pedido: as ligadas pelo código do cliente (p.nfs, com tipo venda/remessa/faturamento) + as das OVs ligadas pela #tag
function nfsPedido(p) {
  const vistas = new Set(), out = [];
  (p.nfs || []).forEach(f => { vistas.add(f.nf); out.push(f); });
  (p.ovs || []).forEach(o => (o.nfs || []).forEach(f => { if (!vistas.has(f.nf)) { vistas.add(f.nf); out.push({ ...f, ov: o.ov, tipo: 'faturamento' }); } }));
  return out.sort((a, b) => String(a.emissao || '').localeCompare(String(b.emissao || '')));
}
// Previsão de entrega: NF mais recente que leva o material (não a nota de venda) + DIAS_ENTREGA corridos
const DIAS_ENTREGA = 30;  // Kelly 14/12/2026: 12 dias dava "Entregue" para pedido ainda em rota
function previsaoEntrega(p) {
  const d = nfsPedido(p).filter(f => f.tipo !== 'venda' && f.emissao).map(f => String(f.emissao).slice(0, 10)).sort().pop();
  if (!d) return null;
  const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + DIAS_ENTREGA);
  return x.toLocaleDateString('sv-SE');
}
// data + N dias úteis (sáb/dom não contam; feriados não considerados aqui)
function diasUteis(iso, n) {
  if (!iso) return null;
  const d = new Date(iso.slice(0, 10) + 'T12:00:00');
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n--; }
  return d.toLocaleDateString('sv-SE');
}
const pagoPedido = p => p.pagamentoEm != null || (p.ovs || []).some(o => o.pagamento === 'ok');
function passoPedido(p) {  // índice do último passo concluído (0..5) e se foi cancelado
  const ovs = p.ovs || [], nfs = nfsPedido(p);
  const oe = p.ovsEmail || [];
  const canc = p.perdido || (ovs.length > 0 && ovs.every(o => o.status === 'cancelado')) || (oe.length > 0 && oe.every(o => o.cancelada));
  let n = 0;
  // Liberada só quando a WEG responde o e-mail de liberação ("OV … Liberada") ou já saiu NF. OV no Easy ≠ liberada.
  if (ovs.length || nfs.length || (p.ovsEmail || []).length) n = 1;
  if ((p.ovsEmail || []).some(o => o.liberada)) n = 2;
  // Só a nota de venda (faturamento futuro / financiamento): a OV já foi liberada, mas a remessa só sai depois do
  // pagamento — o pedido continua em "Aguardando pagamento" (e depois crédito/faturamento), não em "Faturado".
  const soVenda = nfs.length > 0 && nfs.every(f => f.tipo === 'venda');
  if (soVenda) n = Math.max(n, 2);
  if (pagoPedido(p) || p.liberacaoFinanceira) n = 3;  // comprovante de pagamento recebido por e-mail (ou já liberado no crédito)
  if (!soVenda && (nfs.length || ovs.some(o => o.status === 'faturado' || o.status === 'parcial'))) n = 4;
  // Entregue = ~30 dias corridos depois da NF que leva o material (o CRM põe o negócio em "Entregue" já no
  // faturamento). Sem data de NF, vale a etapa do CRM.
  const pe = previsaoEntrega(p);
  if (pe ? n >= 4 && pe <= new Date().toLocaleDateString('sv-SE') : !soVenda && /entregue/i.test(p.etapa || '')) n = 5;
  if (p.recebidoEm) n = 5;  // o integrador avisou por e-mail que recebeu o material
  // Planner da THP (exportação importada): vale sempre a etapa MAIS ADIANTADA entre o portal e o Planner (Kelly, 14/12/2026)
  const pl = p.planner && !canc ? p.planner.n : -1;
  const doPlanner = pl > n;
  if (doPlanner) n = pl;
  return { n, canc, soVenda, doPlanner };
}
// Mesmas colunas do quadro do Planner da THP (bucket = etapa em que o pedido está)
const BUCKETS = [['implantar', 'Implantar pedido'], ['liberacao', 'Aguardando liberação do pedido'], ['pagamento', 'Aguardando pagamento'],
  ['credito', 'Em liberação no crédito'], ['faturamento', 'Aguardando faturamento'], ['rota', 'Em rota de entrega'],
  ['entregue', 'Entregue'], ['cancelados', 'Cancelados']];
// cores das etapas na paleta WEG/WEMOB: do cinza (início) ao ciano/azul e marinho (entregue)
const COR_BUCKET = { implantar: '#8a95a3', liberacao: '#00BBE1', pagamento: '#0099cc', credito: '#007bb8',
  faturamento: '#00579D', rota: '#1b4f82', entregue: '#002E52', cancelados: '#B7BEC8' };
function grupoPedido(p) {
  const { n, canc } = passoPedido(p);
  if (canc) return 'cancelados';
  if (n >= 5) return 'entregue';
  if (n === 4) return 'rota';
  if (n === 3 && (p.liberacaoFinanceira || (p.planner && p.planner.fat && p.planner.n === 3))) return 'faturamento';  // liberado no crédito (RITM) → faturar em até 7 dias úteis
  return ['implantar', 'liberacao', 'pagamento', 'credito'][n];
}
function cardMini(p) {
  const ov = [...(p.ovs || []).map(o => o.ov), ...(p.ovsEmail || []).map(o => o.ov)][0];
  return `<div class="pd-mini" data-tag="${esc(p.tag)}" title="Abrir detalhes" tabindex="0" role="button" style="border-left-color:${COR_BUCKET[grupoPedido(p)] || '#94a3b8'}">
    <div class="pd-mini-l1"><b class="pd-mini-cli">${esc(p.cliente || p.titulo || '')}</b><span class="pd-mini-seta">${ICP.seta}</span></div>
    <div class="pd-mini-val">${fMoeda(p.valor)}</div>
    <div class="pd-mini-meta"><span>${esc(p.tag)}</span><span>${fData(dataPd(p))}</span>${ov ? `<span>OV ${esc(ov)}</span>` : ''}${p.pagamentoEm != null ? `<span class="pd-st ok">${ICP.cartao}pago</span>` : ''}</div></div>`;
}
async function renderPedidos() {
  $('chips').innerHTML = ''; $('lista').style.display = 'none';
  if (PEDIDOS === null) {
    $('pedidos').innerHTML = '<div class="vazio">Carregando seus pedidos…</div>';
    try { PEDIDOS = ((await api('/api/pedidos' + (pdComo ? '?como=' + encodeURIComponent(pdComo) : ''))).pedidos || []).map(valorPelasOvs); }
    catch (e) { if (e.message !== 'login') $('pedidos').innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
    if (ABA !== 'acomp') return;
  }
  const q = ($('busca').value || '').toLowerCase().trim();
  const base = PEDIDOS.filter(p => !q || [p.cliente, p.titulo, p.tag, p.codigoCliente, ...(p.ovs || []).map(o => o.ov), ...(p.ovsEmail || []).map(o => o.ov), ...nfsPedido(p).flatMap(f => [f.nf, f.ov])]
    .some(v => String(v || '').toLowerCase().includes(q)))
    .filter(p => (!pdDe || dataPd(p) >= pdDe) && (!pdAte || dataPd(p) <= pdAte));  // contadores dos chips já respeitam as datas
  const GR = [['', 'Todos'], ...BUCKETS];
  const cont = {}; base.forEach(p => { const g = grupoPedido(p); cont[g] = (cont[g] || 0) + 1; }); cont[''] = base.length;
  $('chips').innerHTML = GR.filter(([k]) => k === '' || cont[k] || filtroPd === k)
    .map(([k, n]) => `<button class="chip ${filtroPd === k ? 'on' : ''}" data-pd="${k}">${k ? `<i class="pd-dot" style="background:${COR_BUCKET[k]}"></i>` : ''}${n}<b>${cont[k] || 0}</b></button>`).join('');
  document.querySelectorAll('.chip[data-pd]').forEach(b => b.onclick = () => { filtroPd = b.dataset.pd; renderPedidos(); });
  $('resumo').textContent = `${PEDIDOS.length} pedido${PEDIDOS.length === 1 ? '' : 's'} solar${PEDIDOS.length === 1 ? '' : 'es'}`;
  const itens = base.filter(p => !filtroPd || grupoPedido(p) === filtroPd);
  const ORD = { recente: (a, b) => dataPd(b).localeCompare(dataPd(a)) || b.id - a.id,
                antigo:  (a, b) => dataPd(a).localeCompare(dataPd(b)) || a.id - b.id,
                maior:   (a, b) => (Number(b.valor) || 0) - (Number(a.valor) || 0),
                menor:   (a, b) => (Number(a.valor) || 0) - (Number(b.valor) || 0) };
  itens.sort(ORD[pdOrdem] || ORD.recente);
  const soma = itens.reduce((t, p) => t + (Number(p.valor) || 0), 0);
  const barra = `
    <div class="pd-barra">
      ${PD_CFG.teste ? `<label>Ver como (teste THP)<select id="pdComo"><option value="">— este login —</option>${(PD_CFG.integradores || []).map(i => `<option value="${i.id}" ${String(pdComo) === String(i.id) ? 'selected' : ''}>${esc(i.nome)}</option>`).join('')}</select></label>` : ''}
      <div class="pd-rapido">${[30, 60].map(n => `<button class="chip ${pdDe === diasAtras(n) && !pdAte ? 'on' : ''}" data-dias="${n}">Últimos ${n} dias</button>`).join('')}</div>
      <label>De<input type="date" id="pdDe" value="${esc(pdDe)}" max="${esc(pdAte)}"></label>
      <label>Até<input type="date" id="pdAte" value="${esc(pdAte)}" min="${esc(pdDe)}"></label>
      <label>Ordenar por<select id="pdOrdem">
        ${[['recente', 'Mais recente'], ['antigo', 'Mais antigo'], ['maior', 'Maior valor'], ['menor', 'Menor valor']]
          .map(([k, n]) => `<option value="${k}" ${pdOrdem === k ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      ${pdDe || pdAte ? `<button class="pd-limpar" id="pdLimpar">${ICP.x}Ver todos</button>` : ''}
      <div class="pd-visao">${[['quadro', 'Quadro', ICP.quadro], ['lista', 'Lista', ICP.lista]].map(([k, n, ic]) => `<button class="chip ${pdVisao === k ? 'on' : ''}" data-visao="${k}">${ic}${n}</button>`).join('')}</div>
      <div class="pd-total">${itens.length} pedido${itens.length === 1 ? '' : 's'} · <b>${fMoeda(soma)}</b></div>
    </div>`;
  const grupos = BUCKETS.map(([k, nome]) => ({ k, nome, ps: itens.filter(p => grupoPedido(p) === k) })).filter(g => g.ps.length || (pdVisao === 'quadro' && !filtroPd));  // coluna Cancelados sempre visível no quadro
  const somaG = ps => fMoeda(ps.reduce((t, p) => t + (Number(p.valor) || 0), 0));
  const corpo = !itens.length ? `<div class="vazio">${PEDIDOS.length ? 'Nenhum pedido neste filtro.' : 'Ainda não há pedidos solares dos seus clientes.<br>Quando a THP implantar um pedido, ele aparece aqui.'}</div>`
    : pdVisao === 'quadro'
      ? `<div class="pd-scroll-top" id="pdScrollTop"><div></div></div><div class="pd-quadro" id="pdQuadro">${grupos.map(g => `<div class="pd-col" style="--cor:${COR_BUCKET[g.k]}"><div class="pd-col-h"><i class="pd-dot" style="background:var(--cor)"></i><b>${esc(g.nome)}</b><span class="pd-cont">${g.ps.length}</span><small>Total: ${somaG(g.ps)}</small></div>${g.ps.map(cardMini).join('') || '<div class="pd-col-vazio">—</div>'}</div>`).join('')}</div>`
      : grupos.map(g => `<div class="pd-sec" style="--cor:${COR_BUCKET[g.k]}"><b>${esc(g.nome)}</b> <span>${g.ps.length} · ${somaG(g.ps)}</span></div>${g.ps.map(cardPedido).join('')}`).join('');
  // THP: pedidos de outro representante ainda sem NF (não vêm no Easy da THP) — pedir a nota a ele
  const pend = PD_CFG.podeCancelar ? PEDIDOS.filter(nfPendenteRep).sort((a, b) => dataPd(a).localeCompare(dataPd(b))) : [];
  const aviso = pend.length ? `<details class="card pd-pend"><summary>${ICP.alerta}<b>NF pendente com outro representante</b><span class="pd-cont">${pend.length}</span>
      <small>Pedidos implantados por AV Tech, ErnaniFF ou Carboni sem NF há mais de ${DIAS_NF_REP} dias — a nota só chega se o representante mandar.</small></summary>
      <div class="tabela-wrap"><table class="pd-pend-tab"><tbody>${pend.map(p => `<tr><td>${esc(p.tag)}</td><td>${esc(p.cliente || '')}</td><td>${esc(p.outroRep)}</td><td>desde ${fData(dataPd(p))}</td>
        <td class="acoes"><a class="lnk" href="${esc(linkPedirNf(p))}">${ICP.nota}Pedir NF</a><button class="lnk" type="button" data-abrir="${esc(p.tag)}">Abrir</button></td></tr>`).join('')}</tbody></table></div></details>` : '';
  $('pedidos').innerHTML = barra + aviso + corpo;
  $('pedidos').querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirDetalhe(b.dataset.abrir));
  // barra de rolagem horizontal também em cima do quadro, sincronizada com a de baixo
  const qd = $('pdQuadro'), st = $('pdScrollTop');
  if (qd && st) {
    const ajusta = () => { st.firstElementChild.style.width = qd.scrollWidth + 'px'; st.style.display = qd.scrollWidth > qd.clientWidth + 2 ? '' : 'none'; };
    ajusta(); requestAnimationFrame(ajusta);
    let lock = false;
    st.onscroll = () => { if (lock) return; lock = true; qd.scrollLeft = st.scrollLeft; lock = false; };
    qd.onscroll = () => { if (lock) return; lock = true; st.scrollLeft = qd.scrollLeft; lock = false; };
    window.onresize = ajusta;
  }
  document.querySelectorAll('.pd-visao [data-visao]').forEach(b => b.onclick = () => { pdVisao = b.dataset.visao; renderPedidos(); });
  ligarBotoesPedido(document);
  document.querySelectorAll('.pd-mini[data-tag]').forEach(c => { c.onclick = () => abrirDetalhe(c.dataset.tag); c.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); abrirDetalhe(c.dataset.tag); } }; });
  if (PD_DET) abrirDetalhe(PD_DET);  // mantém o painel aberto (e atualizado) depois de recarregar a lista
  $('pdDe').onchange = e => { pdDe = e.target.value; renderPedidos(); };
  $('pdAte').onchange = e => { pdAte = e.target.value; renderPedidos(); };
  $('pdOrdem').onchange = e => { pdOrdem = e.target.value; renderPedidos(); };
  if ($('pdComo')) $('pdComo').onchange = e => { pdComo = e.target.value; PEDIDOS = null; renderPedidos(); };
  document.querySelectorAll('.pd-rapido [data-dias]').forEach(b => b.onclick = () => {
    pdDe = diasAtras(+b.dataset.dias); pdAte = ''; renderPedidos();  // padrão 30 dias; "Limpar datas" mostra todos
  });
  if ($('pdLimpar')) $('pdLimpar').onclick = () => { pdDe = pdAte = ''; renderPedidos(); };
}
function ligarBotoesPedido(raiz) {
  raiz.querySelectorAll('.pd-alterar[data-tag]').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    if (b.dataset.modo === 'implantado') pedirJustificativa(b.dataset.tag, b.dataset.ovs);
    else solicitarAlteracao(b.dataset.tag);
  });
  raiz.querySelectorAll('.pd-cc[data-tag]').forEach(b => b.onclick = (e) => { e.stopPropagation(); pedirCartaCorrecao(b.dataset.tag, b.dataset.cliente); });
  raiz.querySelectorAll('[data-avaria]').forEach(b => b.onclick = (e) => { e.stopPropagation(); pedirAvaria(b.dataset); });
  raiz.querySelectorAll('[data-nf]').forEach(b => b.onclick = (e) => { e.stopPropagation(); pedirNfManual(b.dataset); });
  raiz.querySelectorAll('[data-nfpdf]').forEach(b => b.onclick = (e) => { e.stopPropagation(); baixarNf(b); });
  raiz.querySelectorAll('[data-entregue]').forEach(b => b.onclick = (e) => { e.stopPropagation(); pedirEntregue(b.dataset); });
  raiz.querySelectorAll('.pd-acao[data-situacao]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    const cancelar = b.dataset.situacao === 'cancelar', p = PEDIDOS.find(x => String(x.id) === b.dataset.id);
    if (cancelar) return pedirCancelamento(b.dataset.id, p);
    if (!confirm(`Reabrir o pedido ${p ? p.tag + ' — ' + (p.cliente || '') : ''}?`)) return;
    b.disabled = true; b.textContent = '…';
    try {
      await api(`/api/pedidos/${b.dataset.id}/situacao`, { method: 'POST', body: JSON.stringify({ cancelar }) });
      PEDIDOS = null; renderPedidos();
    } catch (err) { if (err.message !== 'login') { alert(err.message); b.disabled = false; b.innerHTML = cancelar ? ICP.x + 'Cancelar' : ICP.reabrir + 'Reabrir'; } }
  });
}

// ── Painel lateral de detalhes (clique no cartão do quadro) ──
let PD_DET = '';  // tag do pedido aberto no painel
function painelDetalhe() {
  let el = $('pdDet');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'pdDet'; el.className = 'pd-det-fundo'; el.hidden = true;
  el.innerHTML = '<aside class="pd-det" role="dialog" aria-label="Detalhes do pedido"><header><div class="pd-det-cab"><small id="pdDetSub"></small><b id="pdDetTit"></b><div class="pd-det-linha"><span id="pdDetValor"></span><span id="pdDetSt"></span></div></div><button type="button" id="pdDetX" title="Fechar e voltar ao quadro" aria-label="Fechar">' + ICP.x + '</button></header><div id="pdDetCorpo"></div></aside>';
  document.body.appendChild(el);
  $('pdDetX').onclick = fecharDetalhe;
  el.onclick = e => { if (e.target === el) fecharDetalhe(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el.hidden) fecharDetalhe(); });
  return el;
}
function abrirDetalhe(tag) {
  const p = (PEDIDOS || []).find(x => String(x.tag) === String(tag));
  if (!p) { fecharDetalhe(); return; }
  PD_DET = String(tag);
  const el = painelDetalhe();
  $('pdDetTit').textContent = titulo(p.cliente || p.titulo || '');
  $('pdDetSub').textContent = `Pedido ${p.tag}${dataPd(p) ? ' · ' + fData(dataPd(p)) : ''}`;
  $('pdDetValor').textContent = fMoeda(p.valor);
  const gr = grupoPedido(p), nomeGr = (BUCKETS.find(b => b[0] === gr) || [, ''])[1];
  $('pdDetSt').innerHTML = nomeGr ? `<span class="pd-chip-st" style="--cor:${COR_BUCKET[gr] || '#94a3b8'}">${esc(nomeGr)}</span>` : '';
  $('pdDetCorpo').innerHTML = cardPedido(p, true);
  ligarBotoesPedido($('pdDetCorpo'));
  document.querySelectorAll('.pd-mini.sel').forEach(x => x.classList.remove('sel'));
  document.querySelector(`.pd-mini[data-tag="${CSS.escape(PD_DET)}"]`)?.classList.add('sel');
  el.hidden = false; document.body.classList.add('pd-det-aberto');
}
function fecharDetalhe() {
  PD_DET = '';
  const el = $('pdDet'); if (el) el.hidden = true;
  document.body.classList.remove('pd-det-aberto');
  document.querySelectorAll('.pd-mini.sel').forEach(x => x.classList.remove('sel'));
}

// Situação da OV com o mesmo vocabulário para todas: a do Histórico do Easy quando existe ("Aberto",
// "Faturado Parcial"…); senão traduz o status interno do CRM (pendente → Aberto etc.).
const SIT_STATUS = { pendente: 'Aberto', parcial: 'Faturado parcial', faturado: 'Faturado', verificar: 'Em verificação', cancelado: 'Cancelado' };
function situacaoOv(o) {
  if (o.status === 'faturado' || o.status === 'parcial' || o.status === 'cancelado') return SIT_STATUS[o.status];
  const s = String(o.situacao || '').trim();
  if (s) return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return SIT_STATUS[o.status] || '–';
}
function cardPedido(p, naGaveta) {
  const { n, canc, soVenda: soNfVenda } = passoPedido(p), ovs = p.ovs || [];
  // verde = etapa concluída · listrado azul = etapa em andamento (a próxima) · cinza = ainda não
  const tl = PASSOS.map((nome, i) => `<div class="${canc ? '' : i <= n ? 'ok' : i === n + 1 ? 'at' : ''}" title="${i <= n ? 'Concluído' : i === n + 1 ? 'Em andamento' : 'Pendente'}"><i></i><small>${nome}</small></div>`).join('');
  const nfs = nfsPedido(p);
  const soVenda = nfs.length && nfs.every(f => f.tipo === 'venda');
  const etapa = canc ? 'Cancelado' : n >= 5 ? 'Entregue' :
    n === 4 ? (soVenda ? 'Nota de venda emitida · aguardando remessa' : (ovs.some(o => o.status === 'parcial') ? 'Faturado parcial · material enviado' : 'Faturado · material enviado') + (previsaoEntrega(p) ? ` · entrega prevista até ${fData(previsaoEntrega(p))}` : '')) :
    n === 3 ? (p.liberacaoFinanceira ? `Liberado no crédito${p.liberacaoFinanceira.em ? ' em ' + fData(p.liberacaoFinanceira.em) : ''} · faturamento até ${fData(diasUteis(p.liberacaoFinanceira.em, 7))}` : 'Pagamento efetuado · aguardando liberação no crédito') :
    n === 2 ? (soNfVenda ? 'NF de venda emitida (faturamento futuro) · aguardando pagamento' : 'OV liberada · aguardando pagamento') :
    n === 1 ? 'OV implantada · aguardando liberação da WEG' :
    'Pedido enviado à THP · aguardando implantação da OV';
  const libDe = ov => (p.ovsEmail || []).find(o => String(o.ov) === String(ov));
  const libTxt = o => o && o.cancelada ? `<span class="pd-st canc">${ICP.x}Cancelada${o.canceladaEm ? ' em ' + fData(o.canceladaEm) : ''}</span>` : o && o.liberada ? `<span class="pd-st ok">${ICP.ok}Liberada${o.liberadaEm ? ' em ' + fData(o.liberadaEm) : ''}</span>` : n >= 3 ? `<span class="pd-st ok">${ICP.ok}Liberada</span>` : `<span class="pd-st esp">${ICP.relogio}Aguardando liberação</span>`;
  const TIPO_NF = { venda: 'NF de venda', remessa: 'NF de remessa', faturamento: 'NF' };
  // data planejada do Easy (WEG): só faz sentido depois do pagamento e se ainda não passou
  const prev = ovs.map(o => o.previsaoFaturamento).filter(Boolean).sort().pop();
  // Mesmo quadro para toda OV — venha do Easy (ligada pela #tag) ou só do histórico de e-mails.
  const ovsTag = new Set(ovs.map(o => String(o.ov)));
  const soEmail = (p.ovsEmail || []).filter(o => !ovsTag.has(String(o.ov)));
  const linhasOv = [
    ...ovs.map(o => ({ ov: o.ov, lib: libDe(o.ov), valor: o.valorTotal, faturado: o.valorFaturado, implantada: o.criadaEm || libDe(o.ov)?.implantadaEm, situacao: situacaoOv(o) })),
    ...soEmail.map(o => ({ ov: o.ov, lib: o, valor: ovs.length + soEmail.length === 1 ? p.valor : null, faturado: n >= 4 ? (nfs.filter(f => f.tipo !== 'remessa' && f.valor != null).reduce((t, f) => t + Number(f.valor), 0) || (ovs.length + soEmail.length === 1 ? p.valor : null)) : 0,  // NF sem valor (veio por e-mail) → valor do pedido
      implantada: o.implantadaEm, situacao: o.cancelada ? 'Cancelado' : n >= 5 ? 'Entregue' : n >= 4 ? (soVenda ? 'Faturado (nota de venda)' : 'Faturado') : 'Aberto' })),
  ];
  // OV cancelada: número riscado; a OV que a substituiu (não cancelada, implantada depois) leva "(nova)"
  const ehCanc = o => !!(o.lib && o.lib.cancelada) || /^cancelad/i.test(String(o.situacao || ''));
  const canceladas = linhasOv.filter(ehCanc);
  const ehNova = o => !ehCanc(o) && canceladas.some(c => !c.implantada || !o.implantada || String(o.implantada).slice(0, 10) >= String(c.implantada).slice(0, 10));
  // OV cancelada vai por último e só com número riscado + situação: valor, datas de implantação e de
  // liberação valem apenas para a OV nova (uma data de implantação e uma de liberação por pedido).
  const ovHtml = [...linhasOv.filter(o => !ehCanc(o)), ...canceladas].map(o => ehCanc(o) ? `
      <div class="pd-grid">
        <div><small>OV</small><b class="pd-ov-canc" title="OV cancelada">${esc(o.ov)}</b></div>
        <div><small>Situação</small><span class="pd-st canc">${ICP.x}Cancelada</span></div>
      </div>` : `
      <div class="pd-grid">
        <div><small>OV</small><b>${esc(o.ov)}</b>${ehNova(o) ? ' <span class="pd-nova">nova</span>' : ''}</div>
        <div><small>Liberação WEG</small>${libTxt(o.lib)}</div>
        <div><small>Valor da OV</small>${fMoeda(o.valor)}</div>
        <div><small>Faturado</small>${fMoeda(o.faturado)}</div>
        <div><small>Implantada em</small>${fData(o.implantada)}</div>
        <div><small>Situação</small>${esc(o.situacao || '–')}</div>
      </div>`).join('');
  const ovEmailHtml = '';
  const nfHtml = nfs.map(f => `<div class="pd-nf">${ICP.nota}<span><b>${TIPO_NF[f.tipo] || 'NF'}${f.nf ? ' ' + esc(f.nf) : ' emitida'}</b> · ${fData(f.emissao)}${f.valor ? ' · ' + fMoeda(f.valor) : ''}${f.ov ? ` · OV ${esc(f.ov)}` : ''}${f.remessaOv ? ` · remessa na OV ${esc(f.remessaOv)}` : ''}${f.transportadora ? ` · ${esc(f.transportadora)}` : ''}</span>${f.nf && p.nfArquivos && p.nfArquivos[f.nf] ? `<button class="lnk pd-nf-pdf" type="button" data-nfpdf="${p.nfArquivos[f.nf]}" data-nfnome="${esc(f.nf)}">Baixar PDF</button>` : ''}</div>`).join('');
  const ovAtiva = linhasOv.filter(o => !ehCanc(o)).map(o => o.ov);
  const temNf = nfs.length > 0 || n >= 4;
  const acoesThp = PD_CFG.podeCancelar && (canc || n < 5 || !temNf) ? `<div class="pd-alt pd-thp">
      ${canc || temNf ? '' : `<button class="pd-alterar" type="button" data-nf="${p.id}" data-ov="${esc(ovAtiva[0] || '')}" data-cod="${esc(p.codigoCliente || '')}" data-valor="${esc(p.valor == null ? '' : String(p.valor))}" title="Para pedidos que não aparecem no Easy da THP (ex.: implantados pela AV Tech)">${ICP.nota}Informar nota fiscal</button>`}
      ${p.outroRep && !canc && !temNf ? `<a class="pd-alterar" href="${esc(linkPedirNf(p))}" title="Abre um e-mail ao representante pedindo a NF">${ICP.nota}Pedir NF ao representante</a>` : ''}
      ${canc || n >= 5 ? '' : `<button class="pd-alterar" type="button" data-entregue="${p.id}" data-cliente="${esc(p.cliente || '')}" title="Para pedidos já entregues sem NF ou e-mail de recebimento registrado">${ICP.ok}Marcar como entregue</button>`}
      ${canc ? `<button class="pd-acao" data-situacao="reabrir" data-id="${p.id}" type="button" title="Volta para Pedido Ganho">${ICP.reabrir}Reabrir pedido</button>`
             : n >= 4 ? '<span></span>' : `<button class="pd-acao perigo" data-situacao="cancelar" data-id="${p.id}" type="button" title="Move para Cancelados (perdido no CRM); pede justificativa">${ICP.x}Cancelar pedido</button>`}
    </div>` : '';
  // faturado/entregue: o integrador pode relatar avaria no material recebido
  const avaria = !canc && n >= 4 ? `<div class="pd-alt"><button class="pd-alterar" type="button" data-avaria="${p.id}" data-cliente="${esc(p.cliente || '')}" data-nfs="${esc(nfs.map(f => f.nf).filter(Boolean).join(','))}" data-nfent="${esc(nfs.filter(f => f.nf && f.tipo !== 'venda').map(f => f.nf).join(','))}" data-ovs="${esc(ovAtiva.join(','))}">${ICP.alerta}Informar avaria</button>
      <small>Material chegou danificado? Relate com fotos da NF (verso anotado) e do item avariado.</small></div>` : '';
  const acoes = botoesAlteracao(p, n, canc, ovAtiva) + avaria + acoesThp;
  return `
    <div class="card pd-card${naGaveta ? ' na-gaveta' : ''}">
      ${naGaveta ? '' : `<div class="pd-cab">
        <div><b class="pd-cli">${esc(titulo(p.cliente || p.titulo))}</b><div class="pd-tag">${esc(p.titulo || '')} · pedido ${esc(p.tag)}${dataPd(p) ? ` · ${fData(dataPd(p))}` : ''}</div></div>
        <div class="pd-valor">${fMoeda(p.valor)}</div>
      </div>`}
      <section class="pd-bloco">
        ${naGaveta ? '<h4>Andamento</h4>' : ''}
        <div class="pd-etapa ${canc ? 'canc' : n >= 5 ? 'fim' : ''}">${etapa}</div>
        <div class="pd-tl ${canc ? 'canc' : ''}">${tl}</div>
        ${soNfVenda && !canc ? `<div class="pd-info">${ICP.nota}Só a NF de venda foi emitida; a NF de remessa (que leva o material) sai depois do pagamento.</div>` : ''}
        ${passoPedido(p).doPlanner ? `<div class="pd-info">${ICP.ok}Etapa conforme o Planner da THP: ${esc(p.planner.bucket)}</div>` : ''}
        ${(p.avarias || []).map(a => `<div class="pd-info${a.lisId ? ' ok' : ''}">${ICP.alerta}${a.lisId
          ? `Avaria${a.nf ? ` (NF ${esc(a.nf)})` : ''}: atendimento <b>${esc(a.lisId)}</b> aberto no LIS da WEG`
          : `Avaria${a.nf ? ` (NF ${esc(a.nf)})` : ''} informada em ${fData(a.em.slice(0, 10))} — a THP vai abrir o atendimento com a WEG`}</div>`).join('')}
        ${p.correcaoEndereco && !canc ? `<div class="pd-info${p.correcaoEndereco.solicitadaEm ? ' ok' : ''}">${ICP.nota}${p.correcaoEndereco.solicitadaEm
          ? `Carta de correção do endereço (financiamento) solicitada em ${fData(p.correcaoEndereco.solicitadaEm)}`
          : `Financiamento: após o faturamento, a THP solicita carta de correção da NF para o endereço da carta do banco (CEP ${esc(p.correcaoEndereco.cep)})`}</div>` : ''}
        ${p.outroRep ? `<div class="pd-info">${ICP.nota}Implantado por ${esc(p.outroRep)} (região fora da THP): a NF chega pelo e-mail do representante</div>` : ''}
        ${p.recebidoEm && !canc ? `<div class="pd-info ok">${ICP.ok}${p.entregaThp ? 'Entrega confirmada pela THP' : 'Recebimento confirmado pelo integrador'} em ${fData(p.recebidoEm)}</div>` : ''}
        ${pagoPedido(p) ? `<div class="pd-info ok">${ICP.cartao}Comprovante de pagamento recebido${p.pagamentoEm ? ' em ' + fData(p.pagamentoEm) : ''}</div>` : ''}
        ${!canc && n === 3 && prev && prev.slice(0, 10) >= new Date().toLocaleDateString('sv-SE') ? `<div class="pd-info">${ICP.relogio}Previsão de faturamento: <b>${fData(prev)}</b></div>` : ''}
        ${naGaveta && p.titulo ? `<div class="pd-info">${esc(p.titulo)}</div>` : ''}
      </section>
      ${ovHtml || ovEmailHtml ? `<section class="pd-bloco"><h4>Ordens de venda</h4>${ovHtml}${ovEmailHtml}</section>` : ''}
      ${nfHtml ? `<section class="pd-bloco"><h4>Notas fiscais</h4>${nfHtml}</section>` : ''}
      ${acoes ? `<section class="pd-bloco"><h4>Ações</h4>${acoes}</section>` : ''}
      ${!ovHtml && !ovEmailHtml && !nfHtml ? '<div class="pd-info vazio-ov">A OV aparece aqui assim que o pedido for implantado na WEG.</div>' : ''}
    </div>`;
}


// ── Alteração / carta de correção ──
// sem OV: edita o pedido · OV implantada (ainda não faturada): alteração com justificativa (a OV é cancelada e implantada de novo)
// faturado: só carta de correção de endereço, e só para cliente pessoa física
function botoesAlteracao(p, n, canc, ovs) {
  if (canc) return '';
  const tag = esc(String(p.id));
  if (n === 0 && !ovs.length)
    return `<div class="pd-alt"><button class="pd-alterar" data-tag="${tag}" type="button" title="Abre o pedido em Novo pedido para você editar e enviar de novo (mesmo número)">${ICP.lapis}Editar pedido</button></div>`;
  if (n < 4)
    return `<div class="pd-alt"><button class="pd-alterar" data-modo="implantado" data-ovs="${esc(ovs.join(', '))}" data-tag="${tag}" type="button" title="Pedido já implantado: a alteração exige justificativa">${ICP.lapis}Solicitar alteração</button>
      <small>OV já implantada: a alteração precisa de justificativa (a OV é cancelada e implantada novamente).</small></div>`;
  if (p.pf) {
    // carta de correção só até 5 dias depois da emissão da NF
    const limite = prazoCarta(p);
    if (limite && limite < new Date().toLocaleDateString('sv-SE')) return '';
    return `<div class="pd-alt"><button class="pd-cc" data-tag="${tag}" data-cliente="${esc(p.cliente || '')}" type="button">${ICP.nota}Solicitar carta de correção (endereço)</button>
      <small>Pedido faturado: pelo portal só é possível corrigir o endereço da NF (cliente pessoa física)${limite ? `, até <b>${fData(limite)}</b>` : ''}.</small></div>`;
  }
  return '';  // faturado (pessoa jurídica): o pedido não pode mais ser alterado
}

const CARTA_DIAS = 5;
function prazoCarta(p) {  // data (AAAA-MM-DD) até quando cabe carta de correção: emissão da NF mais recente + 5 dias
  const em = nfsPedido(p).map(f => String(f.emissao || '').slice(0, 10)).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop();
  if (!em) return null;
  const d = new Date(em + 'T12:00:00'); d.setDate(d.getDate() + CARTA_DIAS);
  return d.toLocaleDateString('sv-SE');
}
function abrirModal({ titulo, html, ok, aoConfirmar }) {
  $('mdTit').textContent = titulo; $('mdCorpo').innerHTML = html; $('mdErro').textContent = ''; $('mdOk').textContent = ok || 'Confirmar';
  $('mdFundo').hidden = false;
  const fechar = () => { $('mdFundo').hidden = true; };
  $('mdCancelar').onclick = fechar;
  $('mdFundo').onclick = e => { if (e.target === $('mdFundo')) fechar(); };
  $('mdOk').onclick = async () => {
    $('mdErro').textContent = ''; $('mdOk').disabled = true;
    try { if (await aoConfirmar() !== false) fechar(); }
    catch (e) { if (e.message !== 'login') $('mdErro').textContent = e.message; }
    finally { $('mdOk').disabled = false; }
  };
  const f = $('mdCorpo').querySelector('textarea, input'); if (f) f.focus();
}

function pedirCancelamento(id, p) {
  abrirModal({
    titulo: `Cancelar o pedido ${p ? p.tag : ''}`, ok: 'Confirmar cancelamento',
    html: `<p class="nota">${p ? `<b>${esc(p.cliente || '')}</b> · ${fMoeda(p.valor)}<br>` : ''}O pedido vai para <b>Cancelados</b> e fica como perdido no CRM. A justificativa fica registrada no histórico do pedido.</p>
      <label>Justificativa do cancelamento *<textarea class="inp" id="mdJust" rows="3" placeholder="ex.: cliente desistiu; pedido duplicado; pagamento não realizado no prazo…"></textarea></label>`,
    aoConfirmar: async () => {
      const just = $('mdJust').value.trim();
      if (just.length < 5) { $('mdErro').textContent = 'Escreva a justificativa do cancelamento.'; return false; }
      await api(`/api/pedidos/${id}/situacao`, { method: 'POST', body: JSON.stringify({ cancelar: true, justificativa: just }) });
      PEDIDOS = null; fecharDetalhe(); renderPedidos();
    },
  });
}

// Fotos ficam leves antes de subir (o e-mail da THP aceita ~3,5 MB no total): reduz para 1600 px e JPEG 75%.
function fotoLeve(f) {
  return new Promise(res => {
    if (!/^image\//.test(f.type) || /hei[cf]/i.test(f.type)) {  // PDF/HEIC: vai como veio
      const r = new FileReader(); r.onload = () => res({ nome: f.name, base64: String(r.result).split(',')[1] }); r.readAsDataURL(f); return;
    }
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res({ nome: f.name.replace(/\.[^.]+$/, '') + '.jpg', base64: c.toDataURL('image/jpeg', 0.75).split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); const r = new FileReader(); r.onload = () => res({ nome: f.name, base64: String(r.result).split(',')[1] }); r.readAsDataURL(f); };
    img.src = url;
  });
}
function pedirAvaria(d) {
  const hoje = new Date().toLocaleDateString('sv-SE');
  abrirModal({
    titulo: 'Informar avaria na entrega', ok: 'Enviar relato à THP',
    html: `<p class="nota"><b>${esc(d.cliente || '')}</b>${d.nfs ? ` · NF ${esc(d.nfs.replace(/,/g, ', '))}` : ''}. O relato vai por e-mail para a THP abrir a ocorrência com a WEG e a transportadora.</p>
      <div class="av-alerta">${ICP.alerta}<div><b>Obrigatório: NF recebida, frente e VERSO.</b> No verso da NF, anote a avaria no ato do recebimento (o que estava danificado e a quantidade), com nome, assinatura e data de quem recebeu. Sem essa anotação a transportadora pode recusar a indenização.</div></div>
      ${(d.nfent || d.nfs) ? `<label>NF de entrega (a que acompanhou o material) *<select class="inp" id="avNfEnt">${(d.nfent || d.nfs).split(',').filter(Boolean).map(n => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}
      <label>Data do recebimento<input class="inp" id="avData" type="date" max="${hoje}" value="${hoje}"></label>
      <label>O que aconteceu? *<textarea class="inp" id="avDesc" rows="4" placeholder="Itens avariados (ex.: 2 módulos com vidro trincado), quantidade, estado da embalagem e como foi constatado."></textarea></label>
      <label>Fotos da NF recebida (frente e verso com a anotação) *<input class="inp" id="avNf" type="file" accept="image/*,application/pdf" multiple></label>
      <div class="av-prev" id="avNfPrev"></div>
      <label>Fotos do item avariado (do próprio material, mostrando o dano) *<input class="inp" id="avFotos" type="file" accept="image/*" multiple></label>
      <div class="av-prev" id="avFotosPrev"></div>
      <p class="nota pq">Até 12 arquivos. As fotos são reduzidas automaticamente antes do envio. A WEG só aceita o atendimento com fotos do próprio item avariado.</p>`,
    aoConfirmar: async () => {
      const desc = $('avDesc').value.trim(), nf = [...$('avNf').files], fo = [...$('avFotos').files];
      if (desc.length < 15) { $('mdErro').textContent = 'Descreva o que aconteceu (itens, quantidade e como foi constatado).'; return false; }
      if (!nf.length) { $('mdErro').textContent = 'Anexe a NF recebida, frente e verso com a anotação da avaria.'; return false; }
      if (!fo.length) { $('mdErro').textContent = 'Anexe ao menos uma foto do item avariado.'; return false; }
      if (nf.length + fo.length > 12) { $('mdErro').textContent = 'Envie no máximo 12 arquivos.'; return false; }
      $('mdOk').textContent = 'Enviando…';
      try {
        const r = await api('/api/avaria', { method: 'POST', body: JSON.stringify({ tag: d.avaria, descricao: desc, recebidoEm: $('avData').value,
          nfs: (d.nfs || '').split(',').filter(Boolean), ovs: (d.ovs || '').split(',').filter(Boolean), nfEntrega: $('avNfEnt') ? $('avNfEnt').value : '',
          fotosNf: await Promise.all(nf.map(fotoLeve)), fotosDescarga: await Promise.all(fo.map(fotoLeve)) }) });
        alert(r.teste ? 'Login THP: simulação — nada foi enviado. Com o login do integrador, o relato vai por e-mail para a THP.'
          : 'Relato de avaria enviado à THP. Você recebe uma cópia do e-mail.');
      } finally { $('mdOk').textContent = 'Enviar relato à THP'; }
    },
  });
  const prev = (inp, alvo) => { $(inp).onchange = () => { $(alvo).innerHTML = [...$(inp).files].map(f => /^image\//.test(f.type) ? `<img src="${URL.createObjectURL(f)}" alt="">` : `<span>${esc(f.name)}</span>`).join(''); }; };
  prev('avNf', 'avNfPrev'); prev('avFotos', 'avFotosPrev');
}

function pedirNfManual(d) {
  const hoje = new Date().toLocaleDateString('sv-SE');
  abrirModal({
    titulo: 'Informar nota fiscal', ok: 'Registrar NF',
    html: `<p class="nota">Use para pedidos que não aparecem no Easy da THP (ex.: implantados por outro representante). A NF entra no acompanhamento do pedido.</p>
      <div class="md-grid">
        <label class="md-l2">Nº da NF *<input class="inp" id="mdNf" inputmode="numeric" placeholder="ex.: 2105"></label>
        <label class="md-l2">Emissão *<input class="inp" id="mdNfData" type="date" max="${hoje}"></label>
        <label class="md-l2">OV<input class="inp" id="mdNfOv" inputmode="numeric" value="${esc(d.ov || '')}"></label>
        <label class="md-l2">Valor (R$)<input class="inp" id="mdNfValor" inputmode="decimal" placeholder="opcional"></label>
      </div>
      <p class="nota pq">OV começando com 5 = nota de venda (faturamento futuro); as demais contam como faturamento.</p>`,
    aoConfirmar: async () => {
      const nf = $('mdNf').value.trim(), em = $('mdNfData').value;
      if (!nf) { $('mdErro').textContent = 'Informe o número da NF.'; return false; }
      if (!em) { $('mdErro').textContent = 'Informe a data de emissão.'; return false; }
      await api(`/api/pedidos/${d.nf}/nf`, { method: 'POST', body: JSON.stringify({ nf, emissao: em, ov: $('mdNfOv').value.trim(), valor: $('mdNfValor').value.trim(), codigoCliente: d.cod || '' }) });
      PEDIDOS = null; renderPedidos();
    },
  });
}

function pedirEntregue(d) {
  const hoje = new Date().toLocaleDateString('sv-SE');
  abrirModal({
    titulo: 'Marcar como entregue', ok: 'Confirmar entrega',
    html: `<p class="nota">Confirma que o material do pedido <b>${esc(d.cliente || '#' + d.entregue)}</b> já foi entregue. O pedido passa para <b>Entregue</b> no acompanhamento e na performance.</p>
      <div class="md-grid"><label class="md-l2">Data da entrega *<input class="inp" id="mdEntData" type="date" max="${hoje}" value="${hoje}"></label></div>`,
    aoConfirmar: async () => {
      const data = $('mdEntData').value;
      if (!data) { $('mdErro').textContent = 'Informe a data da entrega.'; return false; }
      await api(`/api/pedidos/${d.entregue}/entregue`, { method: 'POST', body: JSON.stringify({ data }) });
      PEDIDOS = null; renderPedidos();
    },
  });
}

function pedirJustificativa(tag, ovs) {
  abrirModal({
    titulo: `Alterar o pedido [#${tag}]`, ok: 'Continuar para a alteração',
    html: `<p class="nota">Este pedido já foi implantado na WEG${ovs ? ` (OV ${esc(ovs)})` : ''}. Para alterar, a THP precisa <b>cancelar a OV e implantar novamente</b>.</p>
      <label>Justificativa da alteração *<textarea class="inp" id="mdJust" rows="3" placeholder="ex.: cliente pediu troca do inversor; endereço de entrega mudou…"></textarea></label>`,
    aoConfirmar: async () => {
      const just = $('mdJust').value.trim();
      if (just.length < 5) { $('mdErro').textContent = 'Escreva a justificativa da alteração.'; return false; }
      await solicitarAlteracao(tag, { ovs, just });
    },
  });
}

function pedirCartaCorrecao(tag, cliente) {
  abrirModal({
    titulo: `Carta de correção — pedido [#${tag}]`, ok: 'Enviar solicitação à THP',
    html: `<p class="nota">Somente para corrigir o <b>endereço</b> na NF${cliente ? ` de <b>${esc(cliente)}</b>` : ''} (cliente pessoa física). Informe o endereço correto:</p>
      <div class="md-grid">
        <label>CEP *<input class="inp" id="ccCep" inputmode="numeric" placeholder="00000-000"></label>
        <label>UF *<input class="inp" id="ccUf" maxlength="2" placeholder="PI"></label>
        <label class="md-l2">Cidade *<input class="inp" id="ccCidade"></label>
        <label class="md-l3">Rua / logradouro *<input class="inp" id="ccRua"></label>
        <label>Número *<input class="inp" id="ccNum" placeholder="123 ou S/N"></label>
        <label class="md-l2">Bairro *<input class="inp" id="ccBairro"></label>
        <label class="md-l2">Complemento<input class="inp" id="ccComp"></label>
        <label class="md-l4">Observações<input class="inp" id="ccObs" placeholder="opcional"></label>
      </div>`,
    aoConfirmar: async () => {
      const e = { cep: $('ccCep').value.trim(), uf: $('ccUf').value.trim().toUpperCase(), cidade: $('ccCidade').value.trim(), rua: $('ccRua').value.trim(),
        numero: $('ccNum').value.trim(), bairro: $('ccBairro').value.trim(), complemento: $('ccComp').value.trim() };
      if (e.cep.replace(/\D/g, '').length !== 8) { $('mdErro').textContent = 'CEP com 8 dígitos.'; return false; }
      if (!/^[A-Z]{2}$/.test(e.uf) || !e.cidade || !e.rua || !e.numero || !e.bairro) { $('mdErro').textContent = 'Preencha CEP, UF, cidade, rua, número e bairro.'; return false; }
      e.cep = e.cep.replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2');
      const r = await api('/api/carta_correcao', { method: 'POST', body: JSON.stringify({ tag, endereco: e, obs: $('ccObs').value.trim() }) });
      alert(r.teste ? 'Login THP (teste): a solicitação não foi enviada.' : `Solicitação de carta de correção do pedido [#${tag}] enviada à THP por e-mail. Você está em cópia.`);
    },
  });
}

// PDF da NF (DANFE anexado ao pedido no CRM): baixa com a sessão do portal e abre em nova aba
async function baixarNf(b) {
  const txt = b.textContent; b.disabled = true; b.textContent = 'Abrindo…';
  const janela = window.open('', '_blank');
  try {
    const headers = {}; const sess = lerSessao(); if (sess) headers['X-THP-Sessao'] = sess;
    const r = await fetch(`/api/nf/${b.dataset.nfpdf}`, { credentials: 'same-origin', headers });
    if (r.status === 401) { if (janela) janela.close(); mostrarLogin(); return; }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || 'Erro ' + r.status);
    const url = URL.createObjectURL(await r.blob());
    if (janela) janela.location = url;
    else { const a = document.createElement('a'); a.href = url; a.download = `NF ${b.dataset.nfnome}.pdf`; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (janela) janela.close(); alert('Não consegui abrir a NF: ' + e.message); }
  finally { b.disabled = false; b.textContent = txt; }
}
