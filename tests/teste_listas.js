// node tests/teste_listas.js — para cada lista publicada, confere a montagem com o exemplo salvo na planilha WEG do mês
// (aba "Montar Kit Inversor String": 50 módulos, SIW300H M060 + SIW400H T075, Foz do Iguaçu; totais FOB de cada estrutura)
const assert = require('assert');
const Kit = require('../js/kit.js');
const EXEMPLOS = {
  '2026-11': { modulo: '715 Wp - TRINA BIFACIAL', fixacao: 'Metálica', totais: { nenhuma: 232839.28, ceramico: 251764.70, fibro: 252072.40, metalico: 238145.65, laje: 257288.17, zipado: 237107.24, shingle: 254109.34, solo: 258798.36, carport: 314942.94 } },
  '2026-10': { modulo: '630 Wp - LONGI', fixacao: 'Madeira', totais: { nenhuma: 210344.22, ceramico: 224587.54, fibro: 224030.18, metalico: 215436.34, laje: 227887.51, zipado: 214624.09, shingle: 224690.56, solo: 233335.77, carport: 287931.89 } },
};
const EST = { nenhuma: { tipo: 'nenhuma' }, ceramico: { tipo: 'ceramico' }, fibro: { tipo: 'fibrocimento', fixacao: 'Metálica', regiao: 'HI' },
  metalico: { tipo: 'metalico', perfil: 'Minitrilho' }, laje: { tipo: 'laje' }, zipado: { tipo: 'zipado' }, shingle: { tipo: 'shingle' },
  solo: { tipo: 'solo' }, carport: { tipo: 'carport', fileiras: 1 } };
let ok = 0;
for (const [id, ex] of Object.entries(EXEMPLOS)) {
  const cat = require(`../api/dados/listas/${id}.json`);
  for (const [k, est] of Object.entries(EST)) {
    const r = Kit.montarKit(cat, { sistema: 'string', modulo: ex.modulo, qtdModulos: 50, uf: 'PR', cidade: 'FOZ DO IGUACU',
      inversores: [{ nome: 'SIW300H M060 W00', qtd: 1 }, { nome: 'SIW400H T075 W30', qtd: 1 }], estrutura: k === 'fibro' ? { ...est, fixacao: ex.fixacao } : est });
    const tot = Kit.precificar(r.linhas, 1, 1).total;
    assert.ok(Math.abs(tot - ex.totais[k]) < 0.03, `${id} ${k}: portal ${tot} × planilha ${ex.totais[k]}`);
    ok++;
  }
  console.log(`ok - ${cat.lista}: ${Object.keys(EST).length} estruturas batem com a planilha`);
}
console.log(`\n${ok} conferências ok`);
