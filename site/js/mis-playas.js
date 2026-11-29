// "Mis playas": los ids que cada quien eligió para cada deporte, guardados en el navegador.
export const MAX_PLAYAS = 6;
export const CLAVE_MIS_PLAYAS = 'boletin-olas:mis-playas:v1';
// Las 4 de Lima y Callao: lo que ve quien todavía no eligió las suyas.
export const ORIGINALES = ['yuyos', 'la-punta', 'punta-hermosa', 'san-bartolo'];

// Paddle conserva la clave de siempre: quien ya tenía su lista la sigue viendo ahí.
const claveDe = (deporte) => (deporte === 'sup' ? CLAVE_MIS_PLAYAS : `${CLAVE_MIS_PLAYAS}:${deporte}`);

export function guardarMisPlayas(storage, lista, deporte = 'sup') {
  try {
    if (!storage) return false;
    storage.setItem(claveDe(deporte), JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

// Lo que el remero eligió ([] si todavía nada). Solo lee: mientras no elija, no se guarda nada.
export function leerMisPlayas(storage, idsCatalogo, deporte = 'sup') {
  try {
    const datos = JSON.parse(storage?.getItem(claveDe(deporte)) ?? '[]');
    return Array.isArray(datos) ? [...new Set(datos)].filter((id) => idsCatalogo.includes(id)).slice(0, MAX_PLAYAS) : [];
  } catch {
    return [];
  }
}

export const playasAVer = (elegidas, porDefecto = ORIGINALES) => (elegidas.length ? elegidas : porDefecto);

// Las playas de todas las listas (elegidas o sugeridas), sin repetir: su mar se pide junto, así cambiar de deporte
// es inmediato y funciona sin conexión.
export const playasACargar = (listas, deportes) => [...new Set(
  Object.keys(deportes).flatMap((id) => playasAVer(listas[id] ?? [], deportes[id].playas)),
)];

export const agregar = (lista, id) => (lista.includes(id) || lista.length >= MAX_PLAYAS ? lista : [...lista, id]);
export const quitar = (lista, id) => lista.filter((x) => x !== id);

export function mover(lista, id, paso) {
  const i = lista.indexOf(id);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= lista.length) return lista;
  const copia = [...lista];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}
