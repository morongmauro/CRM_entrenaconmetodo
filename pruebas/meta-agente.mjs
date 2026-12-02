// Agente de meta nutricional: el gasto real sale de lo registrado y del peso,
// y la meta nueva aplica su mismo objetivo. Con pocos datos no propone.
//   node pruebas/meta-agente.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = { window: {}, module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(new URL('../meta-agente.js', import.meta.url), 'utf8'), ctx);
const { metaAgenteCalcular } = ctx.module.exports;
let mal = 0;
const ok = (n, c, x = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + x}`); };
const hoy = '2026-12-02';
const dia = (i) => { const d = new Date('2026-12-02T12:00:00Z'); d.setUTCDate(d.getUTCDate() - i); return d.toISOString().slice(0, 10); };
const hist = (kcal, n = 28) => Object.fromEntries(Array.from({ length: n }, (_, i) => [dia(i + 1), { kcal, p: 150 }]));
const c = { meta_calorias: 2050, proteina_g_kg: 2, grasa_pct_kcal: 25 };

// 1) Come 1.980 y casi no baja (-0,1 kg/sem) con objetivo -15 %.
{
  const meds = [{ fecha: dia(30), peso: 75.4 }, { fecha: dia(16), peso: 75.2 }, { fecha: dia(2), peso: 75.0 }];
  const r = metaAgenteCalcular({ history: hist(1980), meds, c, hoy, objetivoPct: -0.15, formula: { tdee: 2410, bmr: 1550 } });
  ok('casi no baja: estado «ajustar»', r.estado === 'ajustar', JSON.stringify(r));
  ok('gasto real ≈ 2.090 kcal (1.980 + 0,1 kg/sem × 7700/7)', Math.abs(r.tdeeReal - 2090) <= 15, r.tdeeReal);
  ok('propuesta: -15 % del gasto real, en múltiplos de 50 hacia abajo (1.750)', r.propuesta.kcal === 1750, r.propuesta.kcal);
  ok('proteína 2 g/kg × 75 kg = 150 g', r.propuesta.proteina === 150, r.propuesta.proteina);
  ok('macros cuadran con las kcal (±40)', Math.abs(r.propuesta.proteina * 4 + r.propuesta.carbos * 4 + r.propuesta.grasas * 9 - r.propuesta.kcal) <= 40);
  ok('lo explica comparado con la fórmula', /gasto real está cerca de 2\.0\d\d|gasto real está cerca de 2.0/.test(r.lectura) && /fórmula decía 2\.410/.test(r.lectura), r.lectura);
}
// 2) Va bien: baja 0,4 kg/sem comiendo su meta → se queda.
{
  const meds = [{ fecha: dia(28), peso: 76.6 }, { fecha: dia(14), peso: 75.8 }, { fecha: dia(1), peso: 75.0 }];
  const r = metaAgenteCalcular({ history: hist(2050), meds, c, hoy, objetivoPct: -0.15 });
  ok('baja a buen ritmo: «se queda como está»', r.estado === 'bien', `${r.estado} ${r.propuesta && r.propuesta.kcal} ${r.tdeeReal}`);
}
// 3) Pocos registros.
{
  const r = metaAgenteCalcular({ history: hist(2000, 8), meds: [], c, hoy, objetivoPct: -0.15 });
  ok('con 8 días registrados no propone', r.estado === 'pocos_registros' && !r.propuesta && /8 de los últimos 28/.test(r.mensaje), r.mensaje);
}
// 4) Sin pesajes.
{
  const r = metaAgenteCalcular({ history: hist(2000), meds: [{ fecha: dia(3), peso: 75 }], c, hoy, objetivoPct: -0.15 });
  ok('con un solo pesaje no propone y pide pesarse', r.estado === 'sin_pesos' && !r.propuesta && /Pídele que se pese/.test(r.mensaje), r.mensaje);
}
// 5) Cambio grande: por pasos.
{
  const meds = [{ fecha: dia(28), peso: 80 }, { fecha: dia(1), peso: 82.4 }];
  const r = metaAgenteCalcular({ history: hist(2100), meds, c, hoy, objetivoPct: -0.15 });
  ok('si da muy lejos, baja como máximo 300 kcal por revisión', r.propuesta.kcal === 1750 && r.avisos.some(a => /por pasos/.test(a)), `${r.propuesta.kcal} ${r.avisos}`);
}
// 6) Come mucho más que su meta: lo dice.
{
  const meds = [{ fecha: dia(28), peso: 75 }, { fecha: dia(1), peso: 75 }];
  const r = metaAgenteCalcular({ history: hist(2500), meds, c, hoy, objetivoPct: -0.15 });
  ok('si come bastante más que su meta, avisa de adherencia', /Come 22 % más/.test(r.adherencia || ''), r.adherencia);
}
console.log(mal ? `\n${mal} mal` : '\ntodo bien');
process.exit(mal ? 1 : 0);
