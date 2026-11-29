// Qué deporte se muestra: el del enlace (#surf), si no el último usado en este navegador, si no SUP.
import { IDS, POR_DEFECTO } from './sports.js';

const CLAVE = 'boletin-olas:deporte:v1';

// null si el hash no es de un deporte (p. ej. #top, que usa la barra de marca).
export function deporteDeHash(hash) {
  const id = String(hash ?? '').replace(/^#/, '');
  return IDS.includes(id) ? id : null;
}

export const elegirDeporte = (hash, guardado) => deporteDeHash(hash) ?? (IDS.includes(guardado) ? guardado : POR_DEFECTO);

export function leerDeporte(storage) {
  try {
    return storage?.getItem(CLAVE) ?? null;
  } catch {
    return null;
  }
}

export function guardarDeporte(storage, id) {
  try {
    storage.setItem(CLAVE, id);
    return true;
  } catch {
    return false;
  }
}
