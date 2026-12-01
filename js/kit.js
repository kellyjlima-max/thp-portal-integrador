/*
 * Montagem de kits — mesma lógica da planilha WEG "Montagem de kits representantes-integradores"
 * (abas "Montar Kit - Microinversor" e "Montar Kit Inversor String"), portada para JavaScript.
 *
 * montarKit(catalogo, cfg) → { linhas, kwp, kwInv, sobredim, area, avisos, isopleta }
 * Cada linha: { nome, sap, tipo, grupo ('modulo'|'equip'), qtd, precoLista } — precoLista já por unidade
 * (estrutura de solo: R$/Wp × Wp do módulo). O preço do integrador é aplicado depois (precificar).
 *
 * Funciona no navegador (window.Kit) e no Node (require) para os testes.
 */
(function (raiz) {
  'use strict';

  const LARGURA_PADRAO = 1134;               // módulos até 1134 mm usam kits de 4; acima, kits de 3
  const MICRO_M010 = 'SIW100G M010 W00';
  const MICRO_M024 = 'SIW100G M024 W10';
  const DPS_CA = 'SPW02-275-20';
  const DPS_CENTRAL = '1100Vca 50kA/200kA';
  const MC4 = 'MC4 6 mm²';
  const CABO_PRETO = 'Unipolar flexível NH 6 mm² Preto';
  const CABO_VERMELHO = 'Unipolar flexível NH 6 mm² Vermelho';
  // Microinversor: disjuntor por quantidade de micros em série (tabela ao lado da aba da WEG)
  const DISJ_M010 = { 1: 'MDWP-C10-2', 2: 'MDWP-C16-2', 3: 'MDWP-C20-2', 4: 'MDWP-C32-2', 5: 'MDWP-C40-2' };
  const DISJ_M024 = { 1: 'MDWP-C20-2', 2: 'MDWP-C40-2' };

  const ESTRUTURAS = {
    nenhuma: 'Sem estrutura',
    ceramico: 'Telhado cerâmico',
    fibrocimento: 'Telhado fibrocimento',
    metalico: 'Telhado metálico (trapezoidal)',
    zipado: 'Telhado metálico zipado',
    shingle: 'Telhado shingle',
    laje: 'Laje',
    solo: 'Solo (estrutura fixa)',
    carport: 'Carport (garagem solar)',
  };
  const ESTRUTURAS_MICRO = ['nenhuma', 'ceramico', 'fibrocimento', 'metalico', 'laje'];

  function indexar(cat) {
    if (cat._idx) return cat._idx;
    const porNome = new Map();
    cat.itens.forEach(it => { if (!porNome.has(it.nome)) porNome.set(it.nome, it); });
    cat._idx = { porNome };
    return cat._idx;
  }
  const item = (cat, nome) => indexar(cat).porNome.get(nome) || null;
  const num = v => (v == null || v === '' || isNaN(+v)) ? 0 : +v;

  // Combinação de kits de 3 e 4 módulos usada pela WEG (metálico, laje, zipado, shingle)
  function combo34(n) {
    if (n <= 0) return { k3: 0, k4: 0 };
    if (n === 5) return { k3: 2, k4: 0 };
    if (n === 1 || n === 2 || n === 3) return { k3: 1, k4: 0 };
    const r = n % 4, q = Math.floor(n / 4);
    if (r === 0) return { k3: 0, k4: q };
    if (r === 1) return { k3: 3, k4: q - 2 };
    if (r === 2) return { k3: 2, k4: q - 1 };
    return { k3: 1, k4: q };
  }

  function isopletaDe(cat, uf, cidade) {
    if (!uf || !cidade) return null;
    const c = String(cidade).trim().toUpperCase();
    const achada = cat.cidades.find(x => x[0] === uf && x[1] === c);
    return achada ? achada[2] : null;
  }

  // Kit cerâmico / fibrocimento mais barato que atende a isopleta (mesma regra das colunas Q–W da planilha)
  function kitTelhado(cat, tipo, largura, iso, fixacao, regiao) {
    const nMod = largura <= LARGURA_PADRAO ? 4 : 3;
    const prefixo = tipo === 'ceramico' ? 'Cerâmico kit p/ ' : (fixacao === 'Metálica' ? 'Fibrometálico kit p/ ' : 'Fibromadeira kit p/ ');
    const cands = cat.itens.filter(it => it.tipo === 'Estrutura para telhado' && it.nome.startsWith(prefixo + nMod + ' módulos')
      && num(it.isopleta) >= iso && (tipo === 'ceramico' || it.regiao === regiao));
    if (!cands.length) return null;
    return cands.reduce((m, x) => x.preco < m.preco ? x : m);
  }

  function montarKit(cat, cfg) {
    const avisos = [], linhas = [];
    const add = (nome, qtd, grupo = 'equip', extra = {}) => {
      qtd = Math.round(num(qtd) * 1000) / 1000;
      if (!nome || qtd <= 0) return;
      const it = item(cat, nome);
      if (!it) { avisos.push(`Item "${nome}" não está na lista vigente.`); return; }
      const ja = linhas.find(l => l.nome === nome && !l.precoFixo && !extra.precoFixo);
      if (ja) { ja.qtd += qtd; return; }
      linhas.push({ nome, sap: it.sap, tipo: it.tipo, grupo, qtd, precoLista: it.preco, ...extra });
    };

    const mod = item(cat, cfg.modulo);
    const n = Math.max(0, Math.floor(num(cfg.qtdModulos)));
    if (!mod) return { linhas, kwp: 0, kwInv: 0, sobredim: null, area: 0, avisos: ['Escolha o módulo.'], isopleta: null };
    const largura = num(mod.largura) || LARGURA_PADRAO;
    add(mod.nome, n, 'modulo');

    const iso = num(cfg.isopleta) || isopletaDe(cat, cfg.uf, cfg.cidade);
    let kwInv = 0;
    const est = cfg.estrutura || { tipo: 'nenhuma' };

    if (cfg.sistema === 'micro') {
      // ── Aba "Montar Kit - Microinversor" ──
      const micro = item(cat, cfg.micro || MICRO_M024);
      if (!micro) { avisos.push('Escolha o microinversor.'); }
      else {
        const m010 = micro.nome === MICRO_M010;
        const serieMax = m010 ? 5 : 2;
        const qInv = n > 0 ? Math.ceil(n / (num(micro.entradas) || 4)) : 0;
        kwInv = qInv * num(micro.kw);
        add(micro.nome, qInv);
        if (micro.pmax && num(mod.wp) > num(micro.pmax)) avisos.push(`O módulo ${mod.nome} excede a potência máxima do microinversor ${micro.nome} (${micro.pmax} W).`);
        add(DPS_CA, qInv > 0 ? 2 : 0);
        const conector = cat.itens.find(it => it.tipo === 'Conector CA' && it.modelo === micro.nome);
        const qCon = m010 ? Math.ceil(qInv / serieMax) : qInv;
        if (conector) add(conector.nome, qCon);
        const caboCA = cat.itens.find(it => it.tipo === 'Cabo CA' && it.modelo === micro.nome);
        if (caboCA) add(caboCA.nome, qCon * 10);
        // Disjuntores: grupos completos de micros em série + 1 para o resto
        const grupos = Math.floor(qInv / serieMax), resto = qInv % serieMax;
        const tab = m010 ? DISJ_M010 : DISJ_M024;
        add(tab[serieMax], grupos);
        if (resto) add(tab[resto], 1);

        // Estrutura (micro)
        const suporteHR = m010 ? 'KIT SUPORTE FIX HR/HSR SIW100G 2' : 'KIT SUPORTE FIX HR/HSR SIW100G';
        if (est.tipo === 'ceramico' || est.tipo === 'fibrocimento') {
          const k = kitTelhado(cat, est.tipo, largura, iso || 99, est.fixacao, est.regiao || 'HI');
          if (!iso) avisos.push('Informe a cidade da instalação para escolher a estrutura pela isopleta.');
          if (k) { add(k.nome, Math.ceil(n / num(k.modulos))); add(suporteHR, qInv); }
          else if (iso) avisos.push(`Não há kit de ${ESTRUTURAS[est.tipo].toLowerCase()} para isopleta ${iso} m/s nesta configuração.`);
        } else if (est.tipo === 'metalico') {
          const mm = largura <= LARGURA_PADRAO ? '' : '33mm ';
          const nGrande = serieMax * 2;
          const grande = `Metálico p/ ${nGrande} Módulos ${mm}(Microinversor)`;
          const qG = Math.floor(n / nGrande);
          add(grande, qG);
          add(`Metálico p/ 2 Módulos ${mm}(Microinversor)`, Math.ceil((n - qG * nGrande) / 2));
          add(m010 ? 'KIT SUPORTE FIX PLPA SIW100G 2' : 'KIT SUPORTE FIX PLPA SIW100G', qInv);
        } else if (est.tipo === 'laje') {
          laje(n, largura, add);
          add('KIT SUPORTE FIX HR/HSR SIW100G', qInv);
        } else if (est.tipo && est.tipo !== 'nenhuma') {
          avisos.push(`A estrutura "${ESTRUTURAS[est.tipo]}" não está disponível para kit com microinversor na planilha da WEG.`);
        }
      }
    } else {
      // ── Aba "Montar Kit Inversor String" (inclui híbridos SIW200H/SIW400H) ──
      const invs = (cfg.inversores || []).map(x => ({ it: item(cat, x.nome), qtd: Math.max(0, Math.floor(num(x.qtd))) }))
        .filter(x => x.it && x.qtd > 0);
      if (!invs.length) avisos.push('Escolha ao menos um inversor.');
      let entradas = 0;
      const tipos = new Set();
      invs.forEach(({ it, qtd }) => {
        add(it.nome, qtd);
        kwInv += qtd * num(it.kw);
        entradas += qtd * num(it.entradas);
        tipos.add(it.tipo);
      });
      // Inversor central 800 V: seccionadora + 4 DPS 1100 Vca + 3 fusíveis por inversor
      const centrais = invs.filter(x => x.it.tipo === 'Inversor Trifásico 800 V');
      centrais.forEach(({ it, qtd }) => { if (it.stringbox && it.stringbox !== 'Sem disponibilidade') add(it.stringbox, qtd); });
      if (centrais.length) add(DPS_CENTRAL, 4);
      // DPS CA: 2 (mono 220) + 3 (mono 127/220) + 4 (tri 380) + 4 (tri 220) — pela presença de cada tipo
      let dps = 0;
      if (tipos.has('Inversor Monofásico 220 V')) dps += 2;
      if (tipos.has('Inversor Monofásico 127/220 V')) dps += 3;
      if (tipos.has('Inversor Trifásico 380 V')) dps += 4;
      if (tipos.has('Inversor Trifásico 220 V')) dps += 4;
      add(DPS_CA, dps);
      // Conectores e cabo CC por entrada (string) do inversor
      add(MC4, Math.ceil(entradas * 1.1));
      add(CABO_PRETO, 25 * entradas);
      add(CABO_VERMELHO, 25 * entradas);
      // Proteção CA equivalente de cada inversor (fusível NH do central: 3 por inversor)
      invs.forEach(({ it, qtd }) => {
        if (!it.disjuntor || it.disjuntor === 'Sem disponibilidade') return;
        add(it.disjuntor, it.tipo === 'Inversor Trifásico 800 V' ? qtd * 3 : qtd);
      });
      if (cfg.stringBox) invs.forEach(({ it, qtd }) => {
        if (it.tipo !== 'Inversor Trifásico 800 V' && it.stringbox && it.stringbox !== 'Sem disponibilidade') add(it.stringbox, qtd);
      });
      if (cfg.garantiaEstendida) invs.forEach(({ it, qtd }) => {
        if (it.garantia && it.garantia !== 'Sem disponibilidade') add(it.garantia, qtd);
      });

      // Estrutura (string)
      if (est.tipo === 'ceramico' || est.tipo === 'fibrocimento') {
        const k = kitTelhado(cat, est.tipo, largura, iso || 99, est.fixacao, est.regiao || 'HI');
        if (!iso) avisos.push('Informe a cidade da instalação para escolher a estrutura pela isopleta.');
        if (k) add(k.nome, Math.ceil(n / num(k.modulos)));
        else if (iso) avisos.push(`Não há kit de ${ESTRUTURAS[est.tipo].toLowerCase()} para isopleta ${iso} m/s nesta configuração.`);
      } else if (est.tipo === 'metalico') {
        const longo = est.perfil === 'Perfil longo';
        if (largura <= LARGURA_PADRAO) {
          const c = combo34(n);
          add(longo ? 'Metálico 3 módulos em retrato (perfil longo)' : 'Metálico 3 módulos em retrato (perfil 55cm)', c.k3);
          add(longo ? 'Metálico 4 módulos em retrato (perfil longo)' : 'Metálico 4 módulos em retrato (perfil 55cm)', c.k4);
        } else if (longo) {
          add('Metálico 3 módulos em ret 33mm (perfil longo)', Math.ceil(n / 3));
        } else {
          const c = combo34(n);
          add('Metálico 3 módulos em ret 33mm (perfil 55cm)', c.k3);
          add('Metálico 4 módulos em ret 33mm (perfil 55cm)', c.k4);
        }
      } else if (est.tipo === 'laje') {
        laje(n, largura, add);
      } else if (est.tipo === 'zipado') {
        const c = combo34(n);
        add('Zipado 3 módulos em paisagem (sem perfil)', c.k3);
        add('Zipado 4 módulos em paisagem (sem perfil)', c.k4);
      } else if (est.tipo === 'shingle') {
        if (largura <= LARGURA_PADRAO) {
          const c = combo34(n);
          add('Shingle 3 módulos em retrato (fix. madeira)', c.k3);
          add('Shingle 4 módulos em retrato (fix. madeira)', c.k4);
        } else add('Shingle 3 módulos em retrato 33mm (fix. madeira)', Math.ceil(n / 3));
      } else if (est.tipo === 'solo') {
        const qSolo = n % 2 ? n + 1 : n;   // estrutura de solo é montada em pares
        const faixa = qSolo <= 20 ? 'ate20' : 'acima20';
        const opcoes = cat.itens.filter(it => it.tipo === 'Estrutura para solo fixo' && it.modulo === mod.nome && it.faixa === faixa)
          .sort((a, b) => num(a.isopleta) - num(b.isopleta));
        if (!iso) avisos.push('Informe a cidade da instalação para escolher a estrutura de solo pela isopleta.');
        const esc = opcoes.find(o => (iso || 99) <= num(o.isopleta));
        if (!esc) avisos.push(`Não há estrutura de solo para o módulo ${mod.nome}${iso ? ` e isopleta ${iso} m/s` : ''}.`);
        else {
          const wp = num(mod.wp);
          linhas.push({ nome: esc.nome, sap: esc.sap, tipo: esc.tipo, grupo: 'equip', qtd: qSolo, precoLista: esc.preco * wp, precoFixo: true,
                        detalhe: `${qSolo} módulos × ${wp} Wp` });
          avisos.push('Indicamos a realização de ensaios SPT no solo para melhor definição da estrutura fixa.');
        }
      } else if (est.tipo === 'carport') {
        const fil = Math.max(1, Math.floor(num(est.fileiras) || 1));
        let vagas = Math.ceil(n / fil / 15 * 2);
        if (vagas % 2) vagas += 1;
        if (num(est.vagas) > 0) vagas = Math.floor(num(est.vagas)) + (Math.floor(num(est.vagas)) % 2);
        if (Math.abs(num(mod.area) - 2.701) > 0.0005) avisos.push(`Estrutura carport não compatível com o módulo ${mod.nome}.`);
        add('Carport GSFW-40 V2 2 Vagas (Principal)', fil);
        add('Carport GSFW-40 V2 2 Vagas (Complementar)', fil * (vagas / 2 - 1));
        const cabem = fil * vagas / 2 * 15;
        if (cabem !== n) avisos.push(`Carport: ${fil} fileira(s) × ${vagas} vagas comporta ${cabem} módulos (kit com ${n}).`);
      }
      avisos.push('A montagem não considera os limites de tensão e corrente dos inversores — confira o projeto.');
      if (invs.some(x => x.it.nome === 'SUN5000-150K-MG0')) avisos.push('Com o inversor SUN5000-150K-MG0 é obrigatório usar os otimizadores MERC-1300W-P.');
      if (entradas) avisos.push('A quantidade de cabo CC é uma estimativa (25 m por entrada), cabendo revisão a depender do projeto.');
    }

    (cfg.extras || []).forEach(x => add(x.nome, x.qtd, 'equip', { manual: true }));

    const kwp = n * num(mod.wp) / 1000;
    return {
      linhas, kwp, kwInv,
      sobredim: kwInv > 0 ? kwp / kwInv : null,
      area: n * num(mod.area),
      avisos: [...new Set(avisos)],
      isopleta: iso || null,
    };
  }

  function laje(n, largura, add) {
    if (largura <= LARGURA_PADRAO) {
      const c = combo34(n);
      add('Laje 3 módulos em retrato', c.k3);
      add('Laje 4 módulos em retrato', c.k4);
    } else add('Laje 3 módulos em retrato 33mm', Math.ceil(n / 3));
  }

  // Preço do integrador: lista × frete × fator (A × (1 − desconto) × (1 − extra)), total da linha arredondado
  const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  function precificar(linhas, fatorFrete, fatorIntegrador) {
    let modulos = 0, demais = 0;
    const out = linhas.map(l => {
      const u = l.precoLista * fatorFrete * fatorIntegrador;   // total sem arredondar o unitário (igual à planilha)
      const unit = r2(u), total = r2(u * l.qtd);
      if (l.grupo === 'modulo') modulos += total; else demais += total;
      return { ...l, unit, total };
    });
    return { linhas: out, modulos: r2(modulos), demais: r2(demais), total: r2(modulos + demais) };
  }

  const api = { montarKit, precificar, isopletaDe, combo34, ESTRUTURAS, ESTRUTURAS_MICRO, MICRO_M010, MICRO_M024 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Kit = api;
})(typeof window !== 'undefined' ? window : globalThis);
