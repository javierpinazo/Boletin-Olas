// Temperatura del mar medida en la orilla por las estaciones costeras de IMARPE → data/orilla.json.
// Fuente: Boletín Diario Oceanográfico, en el repositorio institucional de IMARPE (API de DSpace, licencia CC BY 4.0).
// Suele llegar con varios días de atraso: se publica siempre con la fecha de la medición. Dato accesorio: si falla, se
// conserva el archivo anterior y el job principal sigue.
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import tls from 'node:tls';
import { bloquesDeTexto } from './pdf-texto.js';
import { MESES, fechaIso } from './tiempo.js';
import { tocaLeer } from './refresco.js';

const SERVIDOR = 'repositorio.imarpe.gob.pe';
const IP = '45.232.105.213'; // el DNS de la VPS no resuelve este nombre; el certificado se comprueba igual con el nombre
const API = `https://${SERVIDOR}/server/api`;
export const URL_BUSQUEDA = `${API}/discover/search/objects?query=${encodeURIComponent('"Boletín Diario Oceanográfico"')}&sort=dc.date.accessioned,DESC&size=10`;
const INTENTOS = 3; // boletines que se prueban si el más nuevo no se entiende
const PLAZO_MS = 30_000; // para todo: la actualización al abrir la página tiene 2 min en total
const MAX_BYTES = 30_000_000;

const ESTACIONES = {
  tumbes: 'Tumbes', paita: 'Paita', sanjose: 'San José', chicama: 'Chicama', huanchaco: 'Huanchaco', chimbote: 'Chimbote',
  huacho: 'Huacho', callao: 'Callao', pisco: 'Pisco', chala: 'Chala', matarani: 'Matarani', ilo: 'Ilo',
};

// ---------- Descarga ----------
// Si el DNS falla o no contesta en 2 s, se usa la IP conocida. Con dns.lookup el proceso no terminaría hasta que el DNS
// se rindiera (unos 15 s en la VPS).
function buscarIp(nombre, opciones, listo) {
  new dns.Resolver({ timeout: 2000, tries: 1 }).resolve4(nombre, (e, ips) => {
    const ip = e || !ips.length ? IP : ips[0];
    if (opciones.all) listo(null, [{ address: ip, family: 4 }]);
    else listo(null, ip, 4);
  });
}

let agente;
// El servidor no envía el certificado intermedio: se añade a las raíces de siempre. La comprobación sigue activa.
// Una sola conexión para todo: en la VPS el DNS tarda varios segundos en fallar y así se espera una vez.
const conexion = () => (agente ??= new https.Agent({
  keepAlive: true, maxSockets: 1, lookup: buscarIp,
  ca: [...tls.rootCertificates, fs.readFileSync(new URL('./certs/sectigo-dv-r36.pem', import.meta.url), 'utf8')],
}));

export function bajar(url, senal = AbortSignal.timeout(PLAZO_MS)) {
  return new Promise((bien, mal) => {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' || hostname !== SERVIDOR) { mal(new Error(`IMARPE: dirección inesperada (${hostname})`)); return; }
    const req = https.get(url, {
      agent: conexion(), signal: senal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BoletinOlas/1.0)' },
    }, (r) => {
      if (r.statusCode !== 200) { r.resume(); mal(new Error(`IMARPE respondió ${r.statusCode}`)); return; }
      const trozos = [];
      let total = 0;
      r.on('data', (t) => {
        total += t.length;
        if (total > MAX_BYTES) req.destroy(new Error('IMARPE: archivo demasiado grande'));
        else trozos.push(t);
      });
      r.on('end', () => bien(Buffer.concat(trozos)));
      r.on('error', mal);
    });
    req.on('error', mal);
  });
}

// ---------- Lectura ----------
// "Boletín Diario Oceanográfico vol. 13 N° 338, 2026" -> orden 2026338. La fecha del registro no sirve para ordenar:
// hay boletines con el año mal escrito.
export function listarBoletines(json) {
  return (json?._embedded?.searchResult?._embedded?.objects ?? []).map((o) => {
    const item = o?._embedded?.indexableObject;
    const titulo = item?.metadata?.['dc.title']?.[0]?.value ?? '';
    const m = titulo.match(/Bolet[ií]n Diario Oceanogr[aá]fico.*N\s*[°º]\s*(\d{1,3}),\s*(20\d{2})/i);
    const url = item?.metadata?.['dc.identifier.uri']?.[0]?.value ?? null;
    return m && item._links?.bundles?.href
      ? { titulo, orden: Number(m[2]) * 1000 + Number(m[1]), url, archivos: item._links.bundles.href } : null;
  }).filter(Boolean).sort((a, b) => b.orden - a.orden);
}

const numero = (s) => Number(s.replace(',', '.'));
const clave = (s) => s.toLowerCase().replace(/[^a-z]/g, ''); // las tildes van sueltas en el PDF: "Jose´"

// Tabla 1: por estación, nombre | ubicación | temperatura | anomalía, cada celda en su bloque. "(1)" = sin datos.
export function leerTabla(flujos) {
  for (const bloques of flujos) {
    const todo = bloques.join('').replace(/\s+/g, '');
    const f = todo.match(/Tabla1\..*?parael(\d{1,2})de([a-z]+)de(20\d{2})/i);
    if (!f || !MESES[f[2].toLowerCase()]) continue;
    const fecha = fechaIso(Number(f[3]), MESES[f[2].toLowerCase()], Number(f[1]));
    const celdas = bloques.map((b) => b.replace(/\s+/g, ''));
    const ubicaciones = celdas.map((c, i) => [i, c.match(/^(\d{2},\d{2})\D?S(\d{2},\d{2})\D?W$/)]).filter(([, m]) => m);
    const estaciones = {};
    ubicaciones.forEach(([i, m], k) => {
      const id = clave(celdas[i - 1] ?? '');
      if (!ESTACIONES[id]) return;
      const siguiente = ubicaciones[k + 1]?.[0];
      const valores = celdas.slice(i + 1, siguiente === undefined ? i + 3 : siguiente - 1);
      const temp = /^\d{2},\d$/.test(valores[0] ?? '') ? numero(valores[0]) : null;
      if (temp === null || temp < 8 || temp > 35) return;
      const anomalia = /^[+-]?\d{1,2},\d$/.test(valores[1] ?? '') ? numero(valores[1]) : null;
      estaciones[id] = { nombre: ESTACIONES[id], lat: -numero(m[1]), lon: -numero(m[2]), temp, anomalia };
    });
    if (Object.keys(estaciones).length) return { fecha, estaciones };
  }
  throw new Error('IMARPE: no encontré la tabla de temperaturas en el boletín');
}

const json = async (url, pedir) => JSON.parse((await pedir(url)).toString('utf8'));

async function leerBoletin(b, pedir) {
  const { _embedded: { bundles = [] } = {} } = await json(b.archivos, pedir);
  const originales = bundles.find((x) => x.name === 'ORIGINAL');
  if (!originales) throw new Error(`IMARPE: ${b.titulo} no trae archivo`);
  const { _embedded: { bitstreams = [] } = {} } = await json(originales._links.bitstreams.href, pedir);
  const pdf = bitstreams.find((x) => /\.pdf$/i.test(x.name));
  if (!pdf) throw new Error(`IMARPE: ${b.titulo} no trae PDF`);
  return leerTabla(bloquesDeTexto(await pedir(pdf._links.content.href)));
}

export async function construirOrilla({ previo = null, ahora = new Date(), pedir } = {}) {
  const plazo = AbortSignal.timeout(PLAZO_MS);
  pedir ??= (url) => bajar(url, plazo);
  const consultadoEn = ahora.toISOString();
  const boletines = listarBoletines(await json(URL_BUSQUEDA, pedir));
  if (!boletines.length) throw new Error('IMARPE: la búsqueda no trajo boletines');
  let fallo;
  for (const b of boletines.slice(0, INTENTOS)) {
    // Nada más nuevo que lo que ya se tiene: no se vuelve a bajar el PDF (pesa varios MB).
    if (previo?.orden >= b.orden) return { ...previo, consultadoEn };
    try {
      const { fecha, estaciones } = await leerBoletin(b, pedir);
      const dias = (ahora.getTime() - Date.parse(`${fecha}T12:00:00-05:00`)) / 864e5;
      if (dias < -1 || dias > 60) throw new Error(`IMARPE: fecha de medición dudosa (${fecha}) en ${b.titulo}`);
      return { fuente: 'IMARPE, Boletín Diario Oceanográfico (CC BY 4.0)', boletin: b.titulo, url: b.url, orden: b.orden, fecha, estaciones, consultadoEn };
    } catch (e) {
      fallo = e;
    }
  }
  throw fallo;
}

// Pregunta cada 3 h si hay boletín nuevo. 'reciente' (no preguntó), 'actualizado' o 'fallo'.
export async function escribirOrilla(destino, { ahora = new Date(), pedir } = {}) {
  let previo = null;
  try {
    const d = JSON.parse(fs.readFileSync(destino, 'utf8'));
    if (d?.estaciones && d.orden) previo = d;
  } catch { /* sin previo */ }
  if (!tocaLeer(previo?.consultadoEn, ahora)) return 'reciente';
  try {
    const datos = await construirOrilla({ previo, ahora, pedir });
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    // Con temporal y renombrado: quien esté armando el sitio nunca copia un archivo a medias.
    const temporal = `${destino}.${process.pid}.tmp`;
    fs.writeFileSync(temporal, `${JSON.stringify(datos)}\n`);
    fs.renameSync(temporal, destino);
    console.log(`orilla.json escrito: ${datos.boletin}, medido el ${datos.fecha}, ${Object.keys(datos.estaciones).length} estaciones`);
    return 'actualizado';
  } catch (e) {
    console.warn(`No pude actualizar la temperatura en la orilla (se conserva la anterior): ${e.message}`);
    return 'fallo';
  }
}
