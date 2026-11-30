// Qué puede decir el bloque "Oleaje anómalo (DHN)" de un día. "Normal" solo si un aviso vigente lo respalda: con un
// aviso vencido o uno nuevo que no se pudo leer, no se sabe.
const ORDEN = ['normal', 'ligero', 'moderado', 'fuerte', 'muy fuerte'];

// oleaje: resumenOleajeDia() o null; estado: estadoDhn(). motivo: 'ilegible' | 'sin-datos' | 'sin-vigente' | null.
export function diaDeOleaje(oleaje, estado) {
  const sin = (motivo) => ({ sinDatos: true, motivo, nivelDia: 'normal' });
  if (estado === 'errorParseo') return sin('ilegible');
  if (!oleaje) return sin('sin-datos');
  const niveles = oleaje.grupos.map((g) => g.nivelMax).filter(Boolean);
  if (!niveles.length) return sin('sin-vigente');
  return { sinDatos: false, motivo: null, nivelDia: niveles.reduce((a, b) => (ORDEN.indexOf(b) > ORDEN.indexOf(a) ? b : a)) };
}
