// Temperatura reciente del mar por zona de la costa → data/temp-mar.json. Fuente principal: NOAA OISST (comparable
// con el clima habitual); si falla o lleva más de 3 días sin publicar, respaldo con Open-Meteo Marine. Es un dato accesorio: tiene un plazo total, una
// zona que falla conserva su dato anterior y, si todo falla, el job principal no se cae.
import fs from 'node:fs';
import path from 'node:path';
import { pedirCelda } from './oisst.js';
import { pedirOpenMeteo } from './sst-openmeteo.js';
import { tocaLeer } from './refresco.js';

const FUENTES = { oisst: 'NOAA OISST v2.1 (preliminar)', openmeteo: 'Open-Meteo Marine (respaldo)' };
const redondear = (x) => Math.round(x * 10) / 10;
const VIGENCIA_MS = 12 * 3600_000; // el dato es diario
const EN_PARALELO = 4;
const DIAS_ATRASO_MAX = 3; // NOAA suele ir 1 o 2 días atrás; a veces se detiene sin dar error

// ¿La medida es de hace más de DIAS_ATRASO_MAX días, contados en fecha de Lima?
const atrasada = (m, ahora) => {
  const hoy = new Date(ahora.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
  return (Date.parse(hoy) - Date.parse(m.fecha)) / 864e5 > DIAS_ATRASO_MAX;
};

// Señal que se aborta a los `ms`; `soltar` libera el temporizador.
function plazo(ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return { senal: c.signal, soltar: () => clearTimeout(t) };
}

async function deAPocos(lista, n, fn) {
  const cola = [...lista];
  await Promise.all(Array.from({ length: Math.min(n, cola.length) }, async () => {
    while (cola.length) await fn(cola.shift());
  }));
}

function medida(filas, fuente, leidoEn) {
  const ultima = filas[filas.length - 1];
  return { fecha: ultima.fecha, actual: redondear(ultima.sst), fuente, serie: filas.map((f) => [f.fecha, redondear(f.sst)]), leidoEn };
}

export async function construirTempMar(zonas, { fetchFn = fetch, ahora = new Date(), espera = 5000, plazoMs = 60_000, previo = null } = {}) {
  const leidoEn = ahora.toISOString();
  const desde = new Date(ahora.getTime() - 45 * 864e5).toISOString().slice(0, 10);
  const nuevas = {};
  const errores = {};
  const vigente = (z) => {
    const anterior = previo?.zonas?.[z.id];
    const edad = ahora.getTime() - Date.parse(anterior?.leidoEn ?? '');
    // Un satélite atrasado se vuelve a intentar aunque se haya leído hace poco.
    return edad >= 0 && edad < VIGENCIA_MS && !(anterior.fuente === 'oisst' && atrasada(anterior, ahora));
  };
  const pendientes = zonas.filter((z) => !vigente(z));

  // NOAA dispone de 2/3 del plazo; el resto queda para el respaldo, que se pide todo a la vez.
  const noaa = plazo((plazoMs * 2) / 3);
  const total = plazo(plazoMs);
  try {
    await deAPocos(pendientes, EN_PARALELO, async (z) => {
      try {
        const { filas } = await pedirCelda({ lat: z.lat, lon: z.lon, desde, reciente: true, fetchFn, espera, senal: noaa.senal });
        nuevas[z.id] = medida(filas, 'oisst', leidoEn);
      } catch (e) {
        errores[z.id] = e.message;
      }
    });
    await Promise.all(pendientes.filter((z) => !nuevas[z.id] || atrasada(nuevas[z.id], ahora)).map(async (z) => {
      const deNoaa = nuevas[z.id];
      const motivo = deNoaa ? `NOAA atrasado (${deNoaa.fecha})` : `NOAA falló (${errores[z.id]})`;
      try {
        const filas = await pedirOpenMeteo({ lat: z.lat, lon: z.lon, ahora, fetchFn, senal: total.senal });
        const respaldo = medida(filas, 'openmeteo', leidoEn);
        if (deNoaa && respaldo.fecha <= deNoaa.fecha) return;
        nuevas[z.id] = respaldo;
        console.warn(`${z.id}: ${motivo}; uso Open-Meteo.`);
      } catch (e) {
        errores[z.id] = `${errores[z.id] ?? motivo}; respaldo: ${e.message}`;
        console.warn(`${z.id}: sin respaldo (${errores[z.id]}).`);
      }
    }));
  } finally {
    noaa.soltar();
    total.soltar();
  }

  const resultado = {};
  for (const z of zonas) {
    const nueva = nuevas[z.id];
    const anterior = previo?.zonas?.[z.id];
    // Un NOAA atrasado no pisa un dato anterior más reciente.
    const dato = nueva && anterior && atrasada(nueva, ahora) && anterior.fecha > nueva.fecha ? anterior : nueva ?? anterior;
    if (dato) resultado[z.id] = dato;
  }
  if (!Object.keys(resultado).length) throw new Error(Object.values(errores)[0] ?? 'No hay zonas que leer');
  const usadas = new Set(Object.values(resultado).map((v) => v.fuente));
  return { generadoEn: leidoEn, fuente: [...usadas].map((f) => FUENTES[f]).join(' + '), zonas: resultado };
}

// Un archivo ausente, ilegible o con el formato antiguo (por playa) cuenta como sin previo.
function leerPrevio(destino) {
  try {
    const datos = JSON.parse(fs.readFileSync(destino, 'utf8'));
    return datos?.zonas ? datos : null;
  } catch {
    return null;
  }
}

export async function escribirTempMar(zonas, destino, opciones = {}) {
  try {
    const datos = await construirTempMar(zonas, { previo: leerPrevio(destino), ...opciones });
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    // Con temporal y renombrado: quien esté armando el sitio nunca copia un archivo a medias.
    const temporal = `${destino}.${process.pid}.tmp`;
    fs.writeFileSync(temporal, `${JSON.stringify(datos)}\n`);
    fs.renameSync(temporal, destino);
    console.log(`temp-mar.json escrito: ${Object.entries(datos.zonas).map(([k, v]) => `${k} ${v.actual} °C (${v.fecha}, ${v.fuente})`).join(', ')}`);
    return true;
  } catch (e) {
    console.warn(`No pude actualizar la temperatura del mar (se conserva la anterior): ${e.message}`);
    return false;
  }
}

// 'reciente' (no revisó), 'actualizado' o 'fallo'. Al revisar solo se piden las zonas que lo necesitan (ver `vigente`).
export async function actualizarTempMar(zonas, destino, { ahora = new Date(), ...opciones } = {}) {
  if (!tocaLeer(leerPrevio(destino)?.generadoEn, ahora)) return 'reciente';
  return (await escribirTempMar(zonas, destino, { ahora, ...opciones })) ? 'actualizado' : 'fallo';
}
