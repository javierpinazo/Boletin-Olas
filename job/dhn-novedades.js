// ¿Publicó el DHN algo nuevo desde la última lectura? Si no, no se vuelve a procesar nada.
import { createHash } from 'node:crypto';
import { separarItems } from './html.js';
import { construirDhn } from './construir-dhn.js';

const RE_NUESTROS = /AVISO ESPECIAL DE OLEAJE|SISMO TSUNAMI/i;

// Huella de lo que importa de las dos páginas (título y texto de avisos de oleaje y boletines de sismo; no sus
// adornos) y de la versión del programa que los lee: si se corrige el lector, se vuelve a procesar.
export function firmaDhn(htmlAvisos, htmlTsunami, version) {
  const contenido = [htmlAvisos, htmlTsunami].map((html) => separarItems(html)
    .filter((i) => RE_NUESTROS.test(i.titulo))
    .map((i) => [i.id, i.titulo, i.texto]));
  return createHash('sha256').update(JSON.stringify([version, ...contenido])).digest('hex');
}

// Sin novedades: el dato anterior con la hora de esta comprobación (la app la usa para saber que está al día).
// Una página de error tiene otra huella, así que se intenta procesar y falla sin pisar lo anterior.
export function leerNovedades({ htmlAvisos, htmlTsunami, previo, ahora, version, construir = construirDhn }) {
  const firma = firmaDhn(htmlAvisos, htmlTsunami, version);
  if (previo?.firma === firma) return { cambio: false, dhn: { ...previo, generadoEn: ahora.toISOString() } };
  return { cambio: true, dhn: { ...construir({ htmlAvisos, htmlTsunami, previo, ahora }), firma } };
}
