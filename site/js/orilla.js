// Temperatura medida en la orilla por las estaciones de IMARPE. Es informativa y llega con días de atraso: se muestra
// siempre con su fecha, solo para las playas cercanas a una estación, y deja de mostrarse cuando ya es muy vieja.
import { distanciaKm } from './catalogo.js';

export const KM_MAX = 30;
export const DIAS_MAX = 15;

// Estaciones útiles para las playas dadas: [{ nombre, temp, dias, playas: [nombre…] }], o [] si no hay nada que mostrar.
export function estacionesCercanas(playas, orilla, ahoraMs) {
  const dias = Math.floor((ahoraMs - Date.parse(`${orilla?.fecha}T00:00:00-05:00`)) / 864e5);
  if (!(dias >= 0 && dias <= DIAS_MAX)) return [];
  const porEstacion = new Map();
  for (const playa of playas) {
    let mejor = null;
    for (const [id, e] of Object.entries(orilla.estaciones ?? {})) {
      const km = distanciaKm(playa, e);
      if (km <= KM_MAX && (!mejor || km < mejor.km)) mejor = { id, km, e };
    }
    if (!mejor) continue;
    if (!porEstacion.has(mejor.id)) porEstacion.set(mejor.id, { nombre: mejor.e.nombre, temp: mejor.e.temp, dias, playas: [] });
    porEstacion.get(mejor.id).playas.push(playa.nombre);
  }
  return [...porEstacion.values()];
}

export const haceDias = (n) => (n === 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`);
