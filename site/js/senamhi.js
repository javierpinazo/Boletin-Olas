// SENAMHI: lectura de sus páginas web y decisión de qué se muestra. Solo funciones puras.
// Su HTML es contenido externo: se lee como texto, nunca se inserta ni se ejecuta. Los avisos son generales (no se
// sabe qué playas cubren) y no entran en el semáforo.
import { normalizar } from './catalogo.js';

export const URL_AVISOS = 'https://www.senamhi.gob.pe/servicios/?p=aviso-meteorologico';
export const urlPronostico = ({ id, dp }) => `https://www.senamhi.gob.pe/?p=pronostico-detalle&dp=${dp}&localidad=${id}`;

export const HORAS_MAX_AVISOS = 3;
export const HORAS_MAX_PRONOSTICO = 24;

// ---------- Avisos ----------
const NIVELES = { 2: 'amarillo', 3: 'naranja', 4: 'rojo' };
const ESTADOS = ['v', 'e', '']; // vigente, emitido, pasado
// Una fecha de calendario que existe: '2026-02-30' o '0000-00-00' romperían la pantalla al darles formato.
const esFecha = (s) => {
  const ms = /^20\d{2}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
};

// La página trae la lista en `var AVMET_FILAS = [[…]];`. Columnas:
// [estado, id, año, título, número, emisión, inicio, fin, horas, nivel].
// Si la lista falta, está vacía o cambió de forma, se lanza: no es lo mismo que "no hay avisos".
export function leerListaAvisos(html) {
  const asignacion = /var\s+AVMET_FILAS\s*=\s*\[/.exec(html);
  const desde = asignacion ? asignacion.index + asignacion[0].length - 1 : -1;
  const hasta = html.indexOf(']];', desde);
  if (desde < 0 || hasta < 0) throw new Error('SENAMHI: no está la lista de avisos');
  const filas = JSON.parse(html.slice(desde, hasta + 2));
  if (!filas.length || !filas.every((f) => Array.isArray(f) && f.length >= 10 && ESTADOS.includes(f[0]))) {
    throw new Error('SENAMHI: la lista de avisos no se entiende');
  }
  return filas.filter((f) => f[0] !== '').map((f) => {
    const [, , , titulo, numero, emision, inicio, fin, , nivel] = f;
    if (typeof titulo !== 'string' || !Number.isInteger(numero) || !esFecha(inicio) || !esFecha(fin)) {
      throw new Error('SENAMHI: cambió el formato de los avisos');
    }
    return { numero, titulo, emision, inicio, fin, nivel: NIVELES[nivel] ?? null };
  });
}

// Se ocultan la temperatura nocturna (la app mira de 06 a 19 h) y lo que es claramente de tierra adentro.
// Ante la duda, se muestra.
function interesaEnLaCosta(titulo) {
  const t = normalizar(titulo);
  if (t.includes('temperatura nocturna')) return false;
  return !/\b(sierra|selva|friaje)\b/.test(t) || /\b(costa|litoral)\b/.test(t);
}

export const avisosDelDia = (avisos, fecha) => avisos.filter((a) => a.inicio <= fecha && fecha <= a.fin && interesaEnLaCosta(a.titulo));

// Lectura: { datos, t }. undefined = consultando por primera vez; null = falló y no hay nada guardado.
const vigente = (lectura, horas, ahoraMs) => Boolean(lectura) && ahoraMs - lectura.t <= horas * 3600_000;

export function vistaAvisos(lectura, fecha, ahoraMs) {
  if (lectura === undefined) return { tipo: 'nada' };
  if (!vigente(lectura, HORAS_MAX_AVISOS, ahoraMs)) return { tipo: 'sin-comprobar' };
  const avisos = avisosDelDia(lectura.datos, fecha);
  return avisos.length ? { tipo: 'lista', avisos, leidoEn: lectura.t } : { tipo: 'nada' };
}

// ---------- Pronóstico por localidad ----------
const ENTIDADES = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
  deg: '°', ordm: 'º', amp: '&', quot: '"', nbsp: ' ', lt: '<', gt: '>',
};

const texto = (html) => html
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#\d+|[a-z]+);/gi, (todo, c) => {
    if (c[0] !== '#') return ENTIDADES[c] ?? todo;
    const codigo = Number(c.slice(1));
    return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : todo;
  })
  .replace(/\s+/g, ' ')
  .trim();

// Cada día se lee solo dentro de su trozo (de un <strong> al siguiente): si le falta un dato, se descarta en vez de
// tomar el del día que sigue.
function leerDia(trozo) {
  const cabeza = trozo.match(/^([^<]{1,30}?)\s{1,40}(\d{1,2}):\s*<\/strong>/);
  const max = trozo.match(/\btext-max\b[^>]*>([^<]*)</);
  const min = trozo.match(/\btext-min\b[^>]*>([^<]*)</);
  const desc = trozo.match(/<p class="desc">([\s\S]*?)<\/p>/);
  if (!cabeza || !max || !min || !desc) return null;
  const dia = {
    semana: normalizar(texto(cabeza[1])),
    dia: Number(cabeza[2]),
    max: parseInt(texto(max[1]), 10),
    min: parseInt(texto(min[1]), 10),
    texto: texto(desc[1]),
  };
  return Number.isFinite(dia.max) && Number.isFinite(dia.min) && dia.texto ? dia : null;
}

// Lanza si la página no es la de esa localidad o no trae días (mantenimiento, verificación, formato nuevo).
export function leerPronostico(html, localidad) {
  const titulo = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)]
    .map((m) => texto(m[1]).match(/\bpara (.+) \([^()]*\)$/)?.[1])
    .find(Boolean);
  if (!titulo || normalizar(titulo) !== normalizar(localidad.nombre)) {
    throw new Error(`SENAMHI: la página no es la de ${localidad.nombre}`);
  }
  const bloque = html.split('prono-detalle-hor')[1]?.split('</article>')[0] ?? '';
  const dias = bloque.split('<strong>').slice(1).map(leerDia).filter(Boolean);
  if (!dias.length) throw new Error(`SENAMHI: sin pronóstico para ${localidad.nombre}`);
  return dias;
}

const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// La página no da mes ni año: el día se reconoce por nombre y número.
export function pronosticoDelDia(lectura, fecha, ahoraMs) {
  if (!vigente(lectura, HORAS_MAX_PRONOSTICO, ahoraMs)) return null;
  const f = new Date(`${fecha}T00:00:00Z`);
  return lectura.datos.find((d) => d.dia === f.getUTCDate() && d.semana === SEMANA[f.getUTCDay()]) ?? null;
}

// Las localidades de las playas dadas, sin repetir. Una playa sin localidad representativa no aporta ninguna.
export const localidadesDe = (playas, localidades = []) =>[...new Set(playas.map((p) => p.localidadSenamhi))]
  .map((id) => localidades.find((l) => l.id === id))
  .filter(Boolean);

// Cuándo volver a leer con la página abierta: a los 30 min; si la lectura de avisos falló, a los 5.
export const tocaReleer = ({ intento, fallo }, ahoraMs) => ahoraMs - intento >= (fallo ? 5 : 30) * 60_000;
