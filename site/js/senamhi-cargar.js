// Consultas a SENAMHI desde el navegador (la VPS no llega a sus servidores). Se guarda 30 min lo extraído, no el
// HTML. Ninguna de estas funciones falla: sin lectura ni copia guardada devuelven null.
import { conCache } from './cache.js';
import { URL_AVISOS, urlPronostico, leerListaAvisos, leerPronostico } from './senamhi.js';

const PLAZO_MS = 20_000;

async function pedirTexto(url, fetchFn) {
  const r = await fetchFn(url, {
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(PLAZO_MS),
  });
  if (!r.ok) throw new Error(`SENAMHI respondió ${r.status}`);
  return r.text();
}

// La lectura de la página va dentro de lo que se guarda: una página de mantenimiento cuenta como fallo y no pisa la
// copia buena. Si falla, se devuelve la guardada con su hora; quien la muestra decide si todavía vale.
async function leer(almacen, clave, url, interpretar, { fetchFn = fetch, forzar = false, ahora = Date.now() } = {}) {
  try {
    const { datos, t } = await conCache(almacen, clave, async () => interpretar(await pedirTexto(url, fetchFn)), { forzar, ahora });
    return { datos, t };
  } catch {
    return null;
  }
}

export const cargarAvisos = (almacen, opciones) => leer(almacen, 'senamhi:avisos', URL_AVISOS, leerListaAvisos, opciones);

export async function cargarPronosticos(almacen, localidades, opciones) {
  return new Map(await Promise.all(localidades.map(async (l) => [
    l.id,
    await leer(almacen, `senamhi:pronostico:${l.id}`, urlPronostico(l), (html) => leerPronostico(html, l), opciones),
  ])));
}
