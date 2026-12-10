// Layout: menu lateral (recolher no desktop, gaveta no celular), trilha e atalho de suporte.
// Só cuida da navegação visual; a troca de abas continua no app.js (.aba[data-aba]).
(() => {
  const g = id => document.getElementById(id);
  const corpo = document.body, celular = () => matchMedia('(max-width:900px)').matches;
  try { if (localStorage.getItem('thpLatMin') === '1') corpo.classList.add('lat-min'); } catch (e) {}
  const fecharGaveta = () => { corpo.classList.remove('lat-aberta'); g('latFundo').hidden = true; };
  g('latRec').onclick = () => {
    if (celular()) return fecharGaveta();
    const min = corpo.classList.toggle('lat-min');
    try { localStorage.setItem('thpLatMin', min ? '1' : '0'); } catch (e) {}
  };
  g('latAbrir').onclick = () => { corpo.classList.add('lat-aberta'); g('latFundo').hidden = false; };
  g('latFundo').onclick = fecharGaveta;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && corpo.classList.contains('lat-aberta')) fecharGaveta(); });
  const trilha = () => { const b = document.querySelector('.aba.on'); g('trilhaAba').textContent = b ? b.querySelector('span').textContent : ''; };
  document.querySelectorAll('.aba').forEach(b => b.addEventListener('click', () => { trilha(); if (celular()) fecharGaveta(); }));
  g('latSup').onclick = () => { if (celular()) fecharGaveta(); g('asBtn').click(); };
  trilha();
})();
