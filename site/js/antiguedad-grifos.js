// Antigüedad de los precios de los grifos, contada al mirar la app y no al leer el registro de Osinergmin.
const MS_HORA = 3_600_000;
export const HORAS_MAX_LECTURA = 6; // la VPS lee cada 3 h y reintenta cada 15 min: pasadas 6 h, algo falla

// Días de Lima (UTC-5) entre el precio declarado ('YYYY-MM-DD') y ahora.
export const diasDePrecio = (g, ahoraMs) => Math.max(0, Math.floor((ahoraMs - Date.parse(`${g.fecha}T00:00:00-05:00`)) / (24 * MS_HORA)));

export const textoPrecio = (dias) => (dias === 0 ? 'precio de hoy' : dias === 1 ? 'precio de ayer' : `precio de hace ${dias} días`);

export const lecturaAtrasada = (generadoEn, ahoraMs) => !(ahoraMs - Date.parse(generadoEn ?? '') <= HORAS_MAX_LECTURA * MS_HORA);
