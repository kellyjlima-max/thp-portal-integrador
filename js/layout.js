// Layout: menu lateral (recolher no desktop, gaveta no celular), trilha e atalho de suporte.
// Só cuida da navegação visual; a troca de abas continua no app.js (.aba[data-aba]).
(() => {
  const g = id => document.getElementById(id);
  const corpo = document.body, celular = () => matchMedia('(max-width:900px)').matches;
  const marcarRec = () => { const min = corpo.classList.contains('lat-min'); g('latRec').setAttribute('aria-expanded', String(!min)); g('latRec').title = min ? 'Expandir menu' : 'Recolher menu'; g('latRec').setAttribute('aria-label', g('latRec').title); };
  try { if (localStorage.getItem('thpLatMin') === '1') corpo.classList.add('lat-min'); } catch (e) {}
  const fecharGaveta = (voltarFoco) => {
    if (!corpo.classList.contains('lat-aberta')) return;
    corpo.classList.remove('lat-aberta'); g('latFundo').hidden = true; g('latAbrir').setAttribute('aria-expanded', 'false');
    if (voltarFoco) g('latAbrir').focus();
  };
  g('latRec').onclick = () => {
    if (celular()) return fecharGaveta(true);
    const min = corpo.classList.toggle('lat-min');
    try { localStorage.setItem('thpLatMin', min ? '1' : '0'); } catch (e) {}
    marcarRec();
  };
  g('latAbrir').onclick = () => {
    corpo.classList.add('lat-aberta'); g('latFundo').hidden = false; g('latAbrir').setAttribute('aria-expanded', 'true');
    setTimeout(() => (document.querySelector('.lateral .aba.on') || g('latRec')).focus(), 60);
  };
  g('latFundo').onclick = () => fecharGaveta(true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharGaveta(true); });
  const CAB = { pedido: ['Novo pedido Solar', 'Monte o gerador fotovoltaico WEG e envie o pedido para a THP.'],
                bess: ['Novo pedido BESS', 'Pedido de sistema de armazenamento de energia a partir da proposta aprovada pelo cliente.'] };
  const trilha = () => {
    const b = document.querySelector('.aba.on');
    g('trilhaAba').textContent = b ? b.querySelector('span').textContent : '';
    const c = b && CAB[b.dataset.aba]; if (c) { g('pgTit').textContent = c[0]; g('pgDesc').textContent = c[1]; }
    document.querySelectorAll('.aba').forEach(x => x === b ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  };
  document.querySelectorAll('.aba').forEach(b => b.addEventListener('click', () => { trilha(); if (celular()) fecharGaveta(false); }));
  g('latSup').onclick = () => { if (celular()) fecharGaveta(false); g('asBtn').click(); };
  // Celular: resumo do pedido vira uma folha recolhível presa ao rodapé, com o investimento total sempre à vista
  const vp = g('vPedido'), res = vp && vp.querySelector('.cfg-resumo');
  if (res) {
    const barra = document.createElement('div');
    barra.className = 'resumo-barra'; barra.id = 'rBarra';
    barra.innerHTML = '<div class="rb-txt"><small id="rbRot">Investimento total</small><b id="rbTotal">–</b></div><button type="button" class="btn" id="rbVer" aria-expanded="false" aria-controls="rFolhaRes"><span id="rbVerTxt">Ver resumo</span><svg class="ic-s" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg></button>';
    vp.appendChild(barra); res.id = res.id || 'rFolhaRes';
    const copiaTotal = () => {
      const bess = g('rTotal') && g('rTotal').closest('.inv') && g('rTotal').closest('.inv').style.display === 'none';
      g('rbRot').textContent = bess ? 'Pedido BESS' : 'Investimento total';
      g('rbTotal').textContent = bess ? 'Finalizar e enviar' : (g('rTotal') ? g('rTotal').textContent : '–');
    };
    if (g('rTotal')) new MutationObserver(copiaTotal).observe(g('rTotal'), { childList: true, characterData: true, subtree: true });
    const abrirRes = abre => { corpo.classList.toggle('resumo-aberto', abre); g('rbVerTxt').textContent = abre ? 'Fechar' : 'Ver resumo'; g('rbVer').setAttribute('aria-expanded', String(abre)); };
    g('rbVer').onclick = () => { copiaTotal(); abrirRes(!corpo.classList.contains('resumo-aberto')); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && corpo.classList.contains('resumo-aberto')) abrirRes(false); });
    const marcaAba = () => { const b = document.querySelector('.aba.on'); corpo.classList.toggle('na-aba-pedido', !!b && (b.dataset.aba === 'pedido' || b.dataset.aba === 'bess')); abrirRes(false); copiaTotal(); };
    document.querySelectorAll('.aba').forEach(b => b.addEventListener('click', marcaAba));
    marcaAba();
  }
  trilha(); marcarRec();
})();
