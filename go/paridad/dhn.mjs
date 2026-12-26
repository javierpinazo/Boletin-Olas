// Genera internal/dhn/testdata/esperado.json: lo que responde el lector de Node ante los avisos reales de
// tests/fixtures y ante frases al azar (con semilla fija). Las pruebas de Go exigen exactamente lo mismo.
// Uso: node go/paridad/dhn.mjs [cuántas frases] [destino]
import fs from 'node:fs';
import { separarItems } from '../../job/html.js';
import { parseAviso, parsearLinea } from '../../job/parse-aviso.js';
import { parseTsunami } from '../../job/parse-tsunami.js';
import { construirDhn } from '../../job/construir-dhn.js';

const FIX = new URL('../../tests/fixtures/', import.meta.url);
const html = Object.fromEntries(fs.readdirSync(FIX).filter((f) => /^(aviso|tsunami).*\.html$/.test(f))
  .map((f) => [f, fs.readFileSync(new URL(f, FIX), 'utf8')]));
const intentar = (fn) => { try { return { valor: fn() }; } catch (e) { return { error: e.message }; } };

let semilla = 20261210;
const azar = () => { semilla = (Math.imul(semilla, 1664525) + 1013904223) >>> 0; return semilla / 2 ** 32; };
const de = (l) => l[Math.floor(azar() * l.length)];
const talvez = (p, s) => (azar() < p ? s() : '');

const NIVEL = ['ligero', 'moderado', 'fuerte', 'muy fuerte', 'condiciones normales', 'Ligero', 'MODERADO'];
const PARTE = ['madrugada', 'mañana', 'tarde', 'noche', 'manana'];
const SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const ESP = () => (azar() < 0.04 ? de(['\u00a0', '  ', '\t']) : ' ');
const semanaDia = () => de([
  () => ` ${de(SEMANA)} ${String(1 + Math.floor(azar() * 31)).padStart(de([1, 2]), '0')}`,
  () => { // día y semana que sí coinciden, cerca de la emisión
    const d = new Date(Date.UTC(2026, 9, 7 + Math.floor(azar() * 9)));
    return ` ${SEMANA[(d.getUTCDay() + 6) % 7]} ${String(d.getUTCDate()).padStart(2, '0')}${talvez(0.3, () => ' de octubre')}`;
  },
  () => ` ${de(SEMANA)}`, () => ' mismo día', () => ` ${1 + Math.floor(azar() * 31)}`, () => '',
])();
const momento = () => `${de(['desde', 'desde', 'a partir de', 'en', 'durante', 'entre'])}${ESP()}${talvez(0.9, () => 'la ')}${talvez(0.9, () => de(PARTE))}${talvez(0.6, () => ' del')}${semanaDia()}`;
const rango = () => `entre la ${de(PARTE)}${talvez(0.6, () => ' del')}${semanaDia()} y la ${de(PARTE)}${talvez(0.6, () => ' del')}${semanaDia()}`;
const frase = () => {
  const n = 1 + Math.floor(azar() * 4);
  let s = de(['Persistencia de oleaje ', 'Persiste el oleaje ', 'Oleaje ', 'Arribo de oleaje ', 'Se registrará oleaje ', '']);
  for (let i = 0; i < n; i += 1) {
    if (i) s += de([' incrementando a ', ', incrementándose a ', ' y decreciendo a ', ' con intermitencia de ', ', con intermitencia de ', ' con episodios de ', '. Luego ', ' – retornando a ']);
    s += de(NIVEL) + talvez(0.2, () => ' intensidad') + talvez(0.8, () => `${ESP()}${azar() < 0.2 ? rango() : momento()}`);
  }
  return s + talvez(0.5, () => '.');
};
const LUGAR = ['Tumbes', 'Paita', 'Salaverry', 'Chimbote', 'Callao', 'Pisco', 'San Juan de Marcona', 'Ilo', 'Tacna', 'Atlántida', 'Ancón'];
const renglon = () => `${de(['? ', '• ', 'a) ', 'b.', 'o ', '▪', '', '', '1) ', '\uf0a7 '])}${de(['Al sur de ', 'Litoral Norte (Zona ', 'Litoral Sur (', 'Zona de ', 'De ', 'Arribo Al sur de ', 'Litoral Centro zona ', ''])}${de(LUGAR)} hasta ${de(LUGAR)}${de([')', '', '', ' '])}${de([':', ': ', ' : ', ' '])}${frase()}`;

const cuantas = Number(process.argv[2] ?? 400);
const frases = Array.from({ length: cuantas }, frase);
// Intermitencias con fecha (56-26): un solo día, varios, o una fecha que no cuadra.
for (const cuando of ['el jueves 15', 'el 15 de octubre', 'durante el jueves 15 de octubre,', 'jueves 15.', 'el miércoles 14', 'el lunes 15', 'el jueves 08', 'el jueves 15 y viernes 16', 'el jueves 15 al sábado 17', 'el jueves\u00a015']) {
  for (const sigue of ['', ' y decreciendo a ligero desde la tarde del viernes 16', ' disminuyendo a ligero en la noche del mismo día', ' y decreciendo a ligero desde la tarde del martes 13']) {
    frases.push(`Oleaje moderado del suroeste desde la mañana del miércoles 14 con intermitencias de fuerte ${cuando}${sigue}`);
  }
}
const avisos = Object.entries(html).filter(([f]) => f.startsWith('aviso')).flatMap(([, h]) => separarItems(h));
const TITULO = ['AVISO ESPECIAL DE OLEAJE NRO. 39-26 (Válido del 08 al 12 de octubre del 2026)', 'Aviso especial de oleaje N.° 1 - 27 Válido del 30 de diciembre al 02 de enero 2027',
  'AVISO Nº 24-26 válido del 29 al 06 de mayo 2026', 'Sin número válido del 09 a 13 de setiembre 2026', 'NRO. 7-26 válido del 1 al 2 de brumario 2026'];
const inventados = Array.from({ length: cuantas / 2 }, () => ({
  id: de([null, '812']), titulo: de(TITULO),
  texto: [talvez(0.7, () => `Callao, ${de(['08', '7', '29'])} de ${de(['octubre', 'abril', 'diciembre'])} ${de(['del ', 'de ', ''])}2026`), ...Array.from({ length: 1 + Math.floor(azar() * 3) }, renglon),
    talvez(0.4, () => 'Estos oleajes estarán presentes en nuestro litoral hasta el viernes 2 de enero.'), talvez(0.4, () => 'Con fase lunar de Cuarto Menguante orbitando.'),
    talvez(0.4, () => 'Nota: Clasificación del estado de mar\nLitoral hasta Ilo fuerte: hasta el doble de sus condiciones normales')].join('\n'),
}));

const avisosHtml = Object.keys(html).filter((f) => f.startsWith('aviso'));
const tsunamiHtml = Object.keys(html).filter((f) => f.startsWith('tsunami'));
const AHORA = ['2025-07-31T12:00:00.000Z', '2026-06-25T10:00:00.000Z', '2026-10-09T20:00:00.000Z', '2027-01-01T03:00:00.000Z'];
const construidos = [];
for (const a of [...avisosHtml, ...tsunamiHtml.slice(0, 1)]) for (const t of [...tsunamiHtml, avisosHtml[0]]) {
  let previo = null;
  for (const ahora of AHORA) {
    const r = intentar(() => construirDhn({ htmlAvisos: html[a], htmlTsunami: html[t], previo, ahora: new Date(ahora) }));
    construidos.push({ avisos: a, tsunami: t, ahora, previo, r });
    previo = r.valor ?? previo;
  }
}
const salida = {
  items: Object.fromEntries(Object.entries(html).map(([f, h]) => [f, separarItems(h)])),
  frases: frases.map((f) => ({ frase: f, emision: '2026-10-08', r: intentar(() => parsearLinea(f, '2026-10-08')) })),
  avisos: [...avisos, ...inventados].map((it) => ({ it, r: intentar(() => parseAviso(it)) })),
  boletines: Object.entries(html).filter(([f]) => f.startsWith('tsunami')).flatMap(([, h]) => separarItems(h)).map((it) => ({ it, r: intentar(() => parseTsunami(it)) })),
  construidos,
};
const cuenta = (l) => `${l.length} (${l.filter((x) => x.r.error).length} rechazados)`;
fs.writeFileSync(process.argv[3] ?? new URL('../internal/dhn/testdata/esperado.json', import.meta.url), JSON.stringify(salida));
console.log(`frases ${cuenta(salida.frases)}, avisos ${cuenta(salida.avisos)}, boletines ${cuenta(salida.boletines)}, construidos ${cuenta(construidos)}`);
