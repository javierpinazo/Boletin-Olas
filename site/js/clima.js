// Bloque "Clima del día": resume el modelo para una playa y decide qué avisos de SENAMHI tocan a las playas en
// pantalla. Solo funciones puras; nada de esto entra en el semáforo.
import { normalizar } from './catalogo.js';

// Un dato ausente nunca cuenta como 0: se omite.
const numeros = (horas, campo) => horas.map((h) => h.dato[campo]).filter((v) => typeof v === 'number');
const horaDe = (h) => Number(h.hora.slice(11, 13));
const rango = (valores) => (valores.length ? { min: Math.round(Math.min(...valores)), max: Math.round(Math.max(...valores)) } : null);

export function categoriaUv(valor) {
  if (typeof valor !== 'number') return null;
  const v = Math.round(valor);
  const etiqueta = v <= 2 ? 'bajo' : v <= 5 ? 'moderado' : v <= 7 ? 'alto' : v <= 10 ? 'muy alto' : 'extremo';
  return { valor: v, etiqueta };
}

// [7, 8, 9, 18] → '7–9 h, 18 h'
export function textoHoras(horas) {
  const tramos = [];
  for (const h of horas) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && h === ultimo[1] + 1) ultimo[1] = h;
    else tramos.push([h, h]);
  }
  return tramos.map(([a, b]) => (a === b ? `${a} h` : `${a}–${b} h`)).join(', ');
}

const horasCon = (horas, campo, cumple) => horas.filter((h) => typeof h.dato[campo] === 'number' && cumple(h.dato[campo])).map(horaDe);

// Visibilidad en el aire: niebla bajo 1 km; si no hay, neblina bajo 5 km.
function nieblaDe(horas) {
  for (const [tipo, metros] of [['Niebla', 1000], ['Neblina', 5000]]) {
    const cuando = horasCon(horas, 'visibilidad', (v) => v < metros);
    if (cuando.length) return { tipo, horas: cuando };
  }
  return null;
}

// horas: [{ hora: 'AAAA-MM-DDTHH:00', dato }] de la ventana del día.
export function resumenClima(horas) {
  const temp = rango(numeros(horas, 'tempAire'));
  const uv = numeros(horas, 'uv');
  const sensaciones = numeros(horas, 'sensacion');
  const sensacionMax = sensaciones.length ? Math.max(...sensaciones) : null;
  const aireMax = temp ? Math.max(...numeros(horas, 'tempAire')) : null;
  const lluvias = numeros(horas, 'lluvia');
  const mm = Math.round(lluvias.reduce((a, b) => a + b, 0) * 10) / 10;
  const conSol = horas.find((h) => h.dato.sale && h.dato.pone);
  return {
    temp,
    uv: uv.length ? categoriaUv(Math.max(...uv)) : null,
    niebla: nieblaDe(horas),
    sensacion: aireMax !== null && sensacionMax !== null && sensacionMax - aireMax >= 2 ? Math.round(sensacionMax) : null,
    lluvia: mm >= 0.1 ? { mm, horas: horasCon(horas, 'lluvia', (v) => v > 0) } : null,
    humedad: rango(numeros(horas, 'humedad')),
    sol: conSol ? { sale: conSol.dato.sale, pone: conSol.dato.pone } : null,
  };
}

const coma = (n) => String(n).replace('.', ',');

export function lineaResumen({ temp, uv, niebla, sensacion, lluvia }) {
  return [
    temp && (temp.min === temp.max ? `${temp.min} °C` : `${temp.min}–${temp.max} °C`),
    uv && `UV ${uv.valor} ${uv.etiqueta}`,
    niebla && `${niebla.tipo} ${textoHoras(niebla.horas)}`,
    sensacion !== null && sensacion !== undefined && `Sensación hasta ${sensacion} °C`,
    lluvia && `Lluvia ${coma(lluvia.mm)} mm (${textoHoras(lluvia.horas)})`,
  ].filter(Boolean).join(' · ');
}

// ---------- Avisos de SENAMHI según la zona ----------
const ZONAS = {
  norte: ['Tumbes', 'Piura', 'Lambayeque', 'La Libertad'],
  centro: ['Áncash', 'Lima', 'Callao', 'Ica'],
  sur: ['Ica', 'Arequipa', 'Moquegua', 'Tacna'],
};
const ZONA = '(?:norte|centro|central|sur)\\b';
const UNION = '(?:,|-|/|\\by\\b)';
const COSTA = new RegExp(`\\b(?:costa|litoral)\\b((?:\\s+${ZONA}(?:\\s*${UNION}\\s*(?=${ZONA}))?)*)`, 'g');
// Una lista de zonas se entiende solo si ahí termina la frase de la costa. Con cualquier otra cosa detrás ("sur de
// Lima", "norte chico") la zona está en duda.
const CIERRE = /^\s*(?:$|\.|,|\(|y (?:en )?(?:la )?sierra\b)/;

// Se oculta solo si cada "costa" o "litoral" del título dice sus zonas y ninguna toca a las regiones, y el título no
// nombra ninguna de ellas. Ante la duda, se muestra. Se decide por el título, no por el mapa del aviso.
export function avisoToca(titulo, regiones) {
  const t = normalizar(titulo);
  if (!regiones.length || regiones.some((r) => new RegExp(`\\b${normalizar(r)}\\b`).test(t))) return true;
  const listas = [...t.matchAll(COSTA)].map((m) => (CIERRE.test(t.slice(m.index + m[0].length)) ? m[1].match(/norte|centro|central|sur/g) : null));
  if (!listas.length || listas.some((l) => !l)) return true;
  return listas.flat().some((z) => ZONAS[z === 'central' ? 'centro' : z].some((r) => regiones.includes(r)));
}

export const avisosParaPlayas = (avisos, playas) => avisos.filter((a) => avisoToca(a.titulo, playas.map((p) => p.region)));

const PROPIOS = [...new Set(Object.values(ZONAS).flat())];

export function tituloCorto(titulo) {
  // "y sierra" solo se quita si cierra el título: en medio, quitarlo juntaría zonas de la sierra con las de la costa.
  let t = titulo.replace(/\s*\(extensi[oó]n del aviso[^)]*\)/i, '').trim().replace(/\s+y\s+sierra$/i, '').replace(/\ben la sierra\s+y\s+(?=costa)/i, 'en la ')
    .toLocaleLowerCase('es').trim();
  for (const nombre of PROPIOS) t = t.replace(new RegExp(`(?<![\\p{L}])${nombre.toLocaleLowerCase('es')}(?![\\p{L}])`, 'gu'), nombre);
  return t.charAt(0).toLocaleUpperCase('es') + t.slice(1);
}

export function nombreCorto(titulo) {
  const t = normalizar(titulo);
  if (t.includes('temperatura diurna')) {
    if (t.includes('incremento')) return 'calor de día';
    return t.includes('descenso') ? 'descenso de temperatura de día' : 'temperatura de día';
  }
  if (/\bvientos?\b/.test(t)) return 'viento';
  if (t.includes('llovizna')) return 'llovizna';
  if (/precipitaciones|lluvia/.test(t)) return 'lluvia';
  return tituloCorto(titulo).toLocaleLowerCase('es').split(' en ')[0];
}

export function lineaAvisos(avisos) {
  const nombres = [...new Set(avisos.map((a) => nombreCorto(a.titulo)))];
  return `⚠ ${avisos.length} aviso${avisos.length === 1 ? '' : 's'} de SENAMHI: ${nombres.join(', ')}`;
}
