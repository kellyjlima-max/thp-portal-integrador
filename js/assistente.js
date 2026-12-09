/*
 * Assistente de dúvidas (robô) do pedido Solar/BESS. Conversa fica só nesta aba do navegador.
 * Envia ao /api/assistente a pergunta e um resumo do que está na tela (sem CPF/CNPJ, e-mails ou telefones do cliente).
 */
'use strict';

const AS = { msgs: [], ocupado: false };
const SUGESTOES = {
  pedido: ['Como escolho a estrutura de solo?', 'Qual região do telhado devo marcar?', 'Por que não consigo gerar a folha?', 'Como uso a verba de marketing?'],
  bess: ['Como preencho o pedido de BESS?', 'A proposta não aparece na lista', 'Quais dados do cliente são obrigatórios?'],
  acomp: ['Como altero um pedido já enviado?', 'Como peço carta de correção?', 'O que significa cada situação?'],
  verba: ['Como funciona a verba de marketing?', 'Até quando posso usar meus créditos?', 'Por que a verba está reservada?'],
};
const txt = id => { const e = $(id); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; };
const val = id => { const e = $(id); return e ? (e.tagName === 'SELECT' ? (e.selectedOptions[0]?.text || '') : e.value) : ''; };

function contextoTela() {
  const c = { aba: { pedido: 'Novo pedido Solar', bess: 'Novo pedido BESS', acomp: 'Acompanhamento', verba: 'Verba de marketing' }[ABA] || ABA };
  try {
    const pf = document.querySelector('input[name=tipoCli]:checked')?.value === 'PF';
    c.cliente = { tipo: pf ? 'Pessoa física' : 'Pessoa jurídica', uf: val('cUf'), cidade: val('cCidade'), cepPreenchido: !!$('cCep').value,
      outraCidadeInstalacao: $('cOutroLocal') ? !!$('cOutroLocal').checked : undefined };
    if (ABA === 'pedido') {
      Object.assign(c, {
        sistema: { string: 'Inversor string', hibrido: 'Híbrido com bateria', micro: 'Microinversor' }[st.sistema],
        modulo: val('sModulo'), qtdModulos: $('sQtd').value, inversores: (st.inversores || []).filter(x => x.nome).map(x => `${x.qtd}× ${x.nome}`),
        baterias: (st.baterias || []).filter(x => x.nome).map(x => `${x.qtd}× ${x.nome}`),
        estrutura: val('eTipo'), fixacao: !$('eFixacao').closest('[hidden]') ? val('eFixacao') : undefined, perfil: !$('ePerfil').closest('[hidden]') ? val('ePerfil') : undefined,
        regiaoTelhado: !$('eRegiao').closest('[hidden]') ? val('eRegiao') : undefined,
        desconto: ULTIMO && ULTIMO.desc ? ULTIMO.desc.rotulo : '', frete: val('pFrete'), pagamento: val('pCond'),
        verba: $('vUsar').checked ? { valor: $('vValor').value, limites: txt('vNota') } : 'não usada',
        potencia: txt('rKwp'), investimentoTotal: txt('rTotal'), fatorComFrete: txt('rFcf'),
        avisos: txt('rAvisos').slice(0, 800), errosAoGerar: txt('rErros').slice(0, 1200), tabelaDePrecos: val('rListaSel'),
      });
    } else if (ABA === 'bess') {
      Object.assign(c, { proposta: val('bProposta'), cotacao: $('bCotacao').value, valor: $('bValor').value, condicao: $('bCond').value, errosAoGerar: txt('rErros').slice(0, 800) });
    } else if (ABA === 'verba') {
      c.verbaNaTela = txt('vbConteudo').slice(0, 900);
    } else if (ABA === 'acomp') {
      c.pedidosNaTela = txt('pedidos').slice(0, 900);
    }
  } catch (e) { /* contexto é opcional */ }
  return c;
}

function asRender() {
  const box = $('asMsgs');
  box.innerHTML = (AS.msgs.length ? '' : `<div class="as-msg bot">Oi! Sou o assistente do portal. Pergunte sobre o preenchimento do pedido Solar ou BESS. Dúvidas comerciais (preço especial, prazo, estoque) a equipe THP responde.</div>`)
    + AS.msgs.map(m => `<div class="as-msg ${m.role === 'user' ? 'eu' : 'bot'}">${m.role === 'user' ? esc(m.content) : asFormatar(m.content)}</div>`).join('')
    + (AS.ocupado ? '<div class="as-msg bot as-digitando"><span></span><span></span><span></span></div>' : '');
  $('asSug').innerHTML = AS.msgs.length ? '' : (SUGESTOES[ABA] || SUGESTOES.pedido).map(s => `<button type="button" class="as-chip">${esc(s)}</button>`).join('');
  $('asSug').querySelectorAll('.as-chip').forEach(b => b.onclick = () => asEnviar(b.textContent));
  box.scrollTop = box.scrollHeight;
}
const asFormatar = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.*)$/gm, '• $1').replace(/\n/g, '<br>');

async function asEnviar(pergunta) {
  pergunta = String(pergunta || $('asTxt').value).trim();
  if (!pergunta || AS.ocupado) return;
  $('asTxt').value = '';
  AS.msgs.push({ role: 'user', content: pergunta });
  AS.ocupado = true; asRender();
  try {
    const r = await api('/api/assistente', { method: 'POST', body: JSON.stringify({ mensagens: AS.msgs.slice(-12), contexto: contextoTela() }) });
    AS.msgs.push({ role: 'assistant', content: r.resposta });
  } catch (e) {
    if (e.message !== 'login') AS.msgs.push({ role: 'assistant', content: e.message || 'Não consegui responder agora. Tente de novo.' });
  } finally { AS.ocupado = false; asRender(); }
}

$('asBtn').onclick = () => { const ab = $('asPainel').hidden; $('asPainel').hidden = !ab; $('asBtn').classList.toggle('aberto', ab); if (ab) { asRender(); $('asTxt').focus(); } };
$('asFechar').onclick = () => { $('asPainel').hidden = true; $('asBtn').classList.remove('aberto'); };
$('asLimpar').onclick = () => { AS.msgs = []; asRender(); };
$('asEnviar').onclick = () => asEnviar();
$('asTxt').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); asEnviar(); } };
