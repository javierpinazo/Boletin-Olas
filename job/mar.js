// Consulta a Open-Meteo el mar de todas las playas del catálogo y guarda una copia por playa en data/mar/<id>.json.
// Los celulares leen esas copias: las consultas a Open-Meteo no crecen con los usuarios.
import fs from 'node:fs';
import path from 'node:path';
import { cargarMarVarias } from '../site/js/mar.js';
import { cargarPeriodoPico, unirPico } from '../site/js/pico.js';

// Se actualiza cada 3 h. La tarea revisa cada 15 min; el umbral es algo menor para que unos segundos de diferencia
// no aplacen la consulta a la vuelta siguiente.
export const MIN_ACTUALIZAR = 170;
const PLAZO_MS = 60_000;

const archivo = (carpeta, id) => path.join(carpeta, `${id}.json`);

function consultadoEn(carpeta, id) {
  try {
    return Date.parse(JSON.parse(fs.readFileSync(archivo(carpeta, id), 'utf8')).consultadoEn);
  } catch {
    return NaN;
  }
}

export const tocaActualizar = (playas, carpeta, ahora) => playas.some((p) => {
  const t = consultadoEn(carpeta, p.id);
  return !Number.isFinite(t) || ahora - t >= MIN_ACTUALIZAR * 60_000;
});

// Si falla oleaje o viento, lanza sin tocar las copias. Si falla solo el periodo pico, se guarda sin él y surf usa
// el promedio avisando.
export async function actualizarMar(playas, carpeta, {
  ahora = Date.now(),
  cargarMar = (p) => cargarMarVarias(p, fetch, PLAZO_MS),
  cargarPico = (p) => cargarPeriodoPico(p, fetch, PLAZO_MS),
} = {}) {
  if (!tocaActualizar(playas, carpeta, ahora)) return { actualizado: false };
  const horas = await cargarMar(playas);
  if (!horas.some((lista) => lista.some((h) => typeof h.hs === 'number'))) {
    throw new Error('Open-Meteo respondió sin datos de oleaje');
  }
  let pico;
  try {
    pico = await cargarPico(playas);
  } catch (e) {
    console.warn(`Sin periodo pico en esta consulta: ${e.message}`);
  }
  fs.mkdirSync(carpeta, { recursive: true });
  const consulta = new Date(ahora).toISOString();
  playas.forEach((p, i) => {
    // Se escribe aparte y se renombra: quien lea nunca ve un archivo a medias.
    const temporal = `${archivo(carpeta, p.id)}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify({ consultadoEn: consulta, horas: unirPico(horas[i], pico?.[i]) }));
    fs.renameSync(temporal, archivo(carpeta, p.id));
  });
  return { actualizado: true, playas: playas.length, conPico: Boolean(pico) };
}
