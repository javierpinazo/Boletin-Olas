// Periodo pico (el que se usa en surf). El modelo por defecto no lo trae, así que se pide aparte al de ECMWF.
// Va en su propio archivo: durante una actualización el service worker puede mezclar un app.js nuevo con un mar.js
// guardado, y pedirle a ese algo que no tiene dejaría la página en blanco.
import { urlVarias } from './mar.js';

const MARINO = 'https://marine-api.open-meteo.com/v1/marine';

export const urlPico = (playas) => `${urlVarias(MARINO, { wave_peak_period: 'tpPico' }, playas)}&models=ecmwf_wam025`;

// Por playa y en el mismo orden: { hora: segundos }. Plazo corto: si no llega, surf usa el periodo promedio.
export async function cargarPeriodoPico(playas, fetchFn = fetch, timeoutMs = 8000) {
  const r = await fetchFn(urlPico(playas), { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`Open-Meteo respondió ${r.status}`);
  const json = await r.json();
  const lista = Array.isArray(json) ? json : [json];
  if (lista.length !== playas.length) throw new Error(`Open-Meteo devolvió ${lista.length} lugares de ${playas.length}`);
  return lista.map(({ hourly }) => Object.fromEntries(
    (hourly?.time ?? []).map((hora, i) => [hora, hourly.wave_peak_period?.[i] ?? null]).filter(([, v]) => v !== null),
  ));
}

export const unirPico = (horas, pico) => horas.map((h) => ({ ...h, tpPico: pico?.[h.hora] ?? null }));

// Un pico guardado y vencido solo vale sin conexión (el aviso en pantalla ya dice que el pronóstico es el guardado).
// Con el mar recién consultado sería un pronóstico viejo presentado como actual.
export const picoUtil = ({ datos, vencido }, marVencido) => (vencido && !marVencido ? null : datos);
