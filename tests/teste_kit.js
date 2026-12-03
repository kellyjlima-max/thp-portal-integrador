// node tests/teste_kit.js — confere a montagem contra a planilha WEG (exemplo salvo nela) e a proposta Micro Walmor
const assert = require('assert');
const fs = require('fs');
const vig = fs.readdirSync(__dirname + '/../api/dados/listas').filter(f => /^\d{4}-\d{2}\.json$/.test(f)).sort().pop();
const cat = require('../api/dados/listas/' + (process.env.LISTA ? process.env.LISTA + '.json' : vig));
console.log('lista:', cat.lista);
const Kit = require('../js/kit.js');
const q = (r, nome) => (r.linhas.find(l => l.nome === nome) || { qtd: 0 }).qtd;
let ok = 0; const t = (nome, fn) => { fn(); ok++; console.log('ok -', nome); };

const base = { sistema: 'string', modulo: '715 Wp - TRINA BIFACIAL', qtdModulos: 50, uf: 'PR', cidade: 'FOZ DO IGUACU',
  inversores: [{ nome: 'SIW300H M060 W00', qtd: 1 }, { nome: 'SIW400H T075 W30', qtd: 1 }] };

t('isopleta Foz do Iguaçu = 50', () => assert.strictEqual(Kit.isopletaDe(cat, 'PR', 'FOZ DO IGUACU'), 50));
t('string: equipamentos iguais ao exemplo da planilha (TOTAL FOB 232.839,28)', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'nenhuma' } });
  assert.strictEqual(q(r, 'SPW02-275-20'), 6);
  assert.strictEqual(q(r, 'MC4 6 mm²'), 20);
  assert.strictEqual(q(r, 'Unipolar flexível NH 6 mm² Preto'), 450);
  assert.strictEqual(q(r, 'Unipolar flexível NH 6 mm² Vermelho'), 450);
  assert.strictEqual(q(r, 'MDWP-C50-2'), 1);
  assert.strictEqual(q(r, 'DWB160B160-3DF'), 1);
  const p = Kit.precificar(r.linhas, 1, 1);
  assert.strictEqual(p.total, 232839.28);
  assert.ok(Math.abs(r.sobredim - 35.75 / 81) < 1e-9);
});
t('string: cerâmico 17 × kit p/ 3 (50-C-HR) → 251.764,70', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'ceramico' } });
  assert.strictEqual(q(r, 'Cerâmico kit p/ 3 módulos (50-C-HR-HI-A-5-2080-M)'), 17);
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 251764.7);
});
t('string: fibrometálico HI 17 × (50-F-HR-HI-A-5-2080-V) → 252.072,40', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'fibrocimento', fixacao: 'Metálica', regiao: 'HI' } });
  assert.strictEqual(q(r, 'Fibrometálico kit p/ 3 módulos (50-F-HR-HI-A-5-2080-V)'), 17);
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 252072.4);
});
t('string: metálico minitrilho 2×3 + 11×4 (33mm) → 238.145,65', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'metalico', perfil: 'Minitrilho' } });
  assert.strictEqual(q(r, 'Metálico 3 módulos em ret 33mm (perfil 55cm)'), 2);
  assert.strictEqual(q(r, 'Metálico 4 módulos em ret 33mm (perfil 55cm)'), 11);
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 238145.65);
});
t('string: laje 17 × 3 33mm → 257.288,17', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'laje' } });
  assert.strictEqual(q(r, 'Laje 3 módulos em retrato 33mm'), 17);
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 257288.17);
});
t('string: zipado 2+11 → 237.107,24', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'zipado' } });
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 237107.24);
});
t('string: shingle 17 × 33mm → 254.109,34', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'shingle' } });
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 254109.34);
});
t('string: solo ESP-50 (acima de 20) → 258.798,36', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'solo' } });
  assert.strictEqual(q(r, 'Região 4 e 5 - ESP-50-G20 (715 Wp - TRINA BIFACIAL)'), 50);
  assert.ok(Math.abs(Kit.precificar(r.linhas, 1, 1).total - 258798.36) < 0.02);
});
t('string: carport 1 fileira × 8 vagas → 1 principal + 3 complementares, aviso de módulo incompatível', () => {
  const r = Kit.montarKit(cat, { ...base, estrutura: { tipo: 'carport', fileiras: 1 } });
  assert.strictEqual(q(r, 'Carport GSFW-40 V2 2 Vagas (Principal)'), 1);
  assert.strictEqual(q(r, 'Carport GSFW-40 V2 2 Vagas (Complementar)'), 3);
  assert.ok(r.avisos.some(a => a.includes('não compatível')));
  assert.strictEqual(Kit.precificar(r.linhas, 1, 1).total, 314942.94);
});
t('micro Walmor: 43 módulos → 11 SIW100G M024, 2 DPS, 11 conectores, 110 m cabo, 1 C20 + 5 C40', () => {
  const r = Kit.montarKit(cat, { sistema: 'micro', modulo: '625 Wp - LONGI', qtdModulos: 43, micro: Kit.MICRO_M024, estrutura: { tipo: 'nenhuma' } });
  assert.strictEqual(q(r, 'SIW100G M024 W10'), 11);
  assert.strictEqual(q(r, 'SPW02-275-20'), 2);
  assert.strictEqual(q(r, 'Kit Conector SIW100G W10'), 11);
  assert.strictEqual(q(r, 'Cabo MP Flex HEPR/NH 3X6mm² 90°C PT 1kV'), 110);
  assert.strictEqual(q(r, 'MDWP-C20-2'), 1);
  assert.strictEqual(q(r, 'MDWP-C40-2'), 5);
  assert.strictEqual(r.linhas.length, 7);
  // Fator da proposta SolarEasy (0,510048 × 26%) × frete Centro-Oeste 1,075: demais ≈ R$ 16.465,51 (lista out/26)
  const p = Kit.precificar(r.linhas, 1.075, 0.510048 * 0.74);
  console.log('   demais equipamentos com a lista 11/2026:', p.demais, '(proposta com lista 10/2026: 16465.51)');
  assert.ok(Math.abs(p.demais - 16465.51) / 16465.51 < 0.005);
});
t('micro M010: disjuntores por grupos de 5 em série', () => {
  const r = Kit.montarKit(cat, { sistema: 'micro', modulo: '620 Wp - WEG BIFACIAL', qtdModulos: 26, micro: Kit.MICRO_M010, estrutura: { tipo: 'nenhuma' } });
  assert.strictEqual(q(r, 'SIW100G M010 W00'), 13);
  assert.strictEqual(q(r, 'MDWP-C40-2'), 2);
  assert.strictEqual(q(r, 'MDWP-C20-2'), 1);
  assert.strictEqual(q(r, 'Kit Conector SIW100G W00'), 3);
});
t('micro metálico 4 módulos + 2 módulos + suporte PLPA', () => {
  const r = Kit.montarKit(cat, { sistema: 'micro', modulo: '620 Wp - WEG BIFACIAL', qtdModulos: 10, micro: Kit.MICRO_M024, estrutura: { tipo: 'metalico' } });
  assert.strictEqual(q(r, 'Metálico p/ 4 Módulos (Microinversor)'), 2);
  assert.strictEqual(q(r, 'Metálico p/ 2 Módulos (Microinversor)'), 1);
  assert.strictEqual(q(r, 'KIT SUPORTE FIX PLPA SIW100G'), 3);
});
t('combo 3/4 cobre sempre os módulos', () => {
  for (let n = 1; n <= 200; n++) { const c = Kit.combo34(n); assert.ok(c.k3 >= 0 && c.k4 >= 0 && c.k3 * 3 + c.k4 * 4 >= n, 'n=' + n); }
});
t('Teresina (PI) e São Luís (MA) têm isopleta', () => {
  assert.ok(Kit.isopletaDe(cat, 'PI', 'TERESINA') > 0);
  assert.ok(Kit.isopletaDe(cat, 'MA', 'SAO LUIS') > 0);
});
console.log(`\n${ok} testes ok`);
