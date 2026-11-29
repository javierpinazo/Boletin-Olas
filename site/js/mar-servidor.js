// El mar lo consulta la VPS cada 3 horas (job/mar.js) y la app lee su copia: un archivo por playa.
export const HORAS_REFRESCO = 3;
export const HORAS_MAX_MAR = 4; // con una copia más antigua, nada se muestra en verde
const MIN_GRACIA = 5; // lo que puede tardar la tarea sin que sea una falla

export const urlMarPlaya = (id) => `./data/mar/${id}.json`;

// 'ok' | 'atrasado' (debió actualizarse y no se pudo) | 'viejo' (más de 4 h, o sin hora válida)
export function estadoMar(consultadoEn, ahoraMs) {
  const edadMin = (ahoraMs - Date.parse(consultadoEn ?? '')) / 60_000;
  if (!Number.isFinite(edadMin) || edadMin > HORAS_MAX_MAR * 60) return 'viejo';
  return edadMin > HORAS_REFRESCO * 60 + MIN_GRACIA ? 'atrasado' : 'ok';
}

// Las copias en el orden de `playas`; null la que no se pudo leer. Si no llega ninguna, falla, para que se use la
// última guardada en el celular.
export async function cargarMarServidor(playas, pedir) {
  const respuestas = await Promise.allSettled(playas.map(async (p) => {
    const copia = await pedir(urlMarPlaya(p.id));
    if (!Array.isArray(copia?.horas) || typeof copia.consultadoEn !== 'string') throw new Error(`No es una copia del mar: ${p.id}`);
    return copia;
  }));
  if (respuestas.length && respuestas.every((r) => r.status === 'rejected')) throw respuestas[0].reason;
  return respuestas.map((r) => (r.status === 'fulfilled' ? r.value : null));
}
