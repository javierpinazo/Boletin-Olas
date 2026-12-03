// Qué puede decir el bloque "Oleaje anómalo (DHN)" de un día. Con el DHN al día, si no hay aviso para esa fecha el día
// es normal. Con datos viejos o ausentes, un aviso nuevo que no se pudo leer o una playa fuera de sus tramos, no se sabe.
const ORDEN = ['normal', 'ligero', 'moderado', 'fuerte', 'muy fuerte'];

// oleaje: resumenOleajeDia() o null (sin aviso); estado: estadoDhn().
// motivo: 'ilegible' | 'sin-datos' | 'sin-vigente' (fuera de los tramos) | 'sin-aviso' (día normal) | null.
export function diaDeOleaje(oleaje, estado) {
  const sin = (motivo) => ({ sinDatos: true, motivo, nivelDia: 'normal' });
  if (estado === 'errorParseo') return sin('ilegible');
  const grupos = oleaje?.grupos ?? [];
  const niveles = grupos.map((g) => g.nivelMax).filter(Boolean);
  if (!niveles.length) {
    if (estado !== 'ok') return sin('sin-datos');
    if (grupos.some((g) => g.tramo === null)) return sin('sin-vigente');
    return { sinDatos: false, motivo: 'sin-aviso', nivelDia: 'normal' };
  }
  return { sinDatos: false, motivo: null, nivelDia: niveles.reduce((a, b) => (ORDEN.indexOf(b) > ORDEN.indexOf(a) ? b : a)) };
}
