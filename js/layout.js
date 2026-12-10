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
  trilha(); marcarRec();
})();
