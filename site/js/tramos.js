// Horarios para los resúmenes: desde qué hora y hasta qué hora se puede entrar al mar, y qué lo impide el resto.
// Trabaja con las horas ya evaluadas ({ hora, color, razones, nivelDhn }); un tramo es { desde, hasta } en horas enteras.

const horaDe = (h) => Number(h.hora.slice(11, 13));

// Une las horas seguidas que comparten clave; con clave null la hora no entra en ningún tramo.
function agrupar(horas, claveDe) {
  const tramos = [];
  let anterior = null;
  horas.forEach((h, i) => {
    const clave = claveDe(h, i);
    if (clave !== null && clave === anterior) tramos[tramos.length - 1].hasta = horaDe(h) + 1;
    else if (clave !== null) tramos.push({ desde: horaDe(h), hasta: horaDe(h) + 1, clave });
    anterior = clave;
  });
  return tramos;
}

const dura = (minHoras) => (t) => t.hasta - t.desde >= minHoras;
const dentroDe = (tramos, h) => tramos.some((t) => horaDe(h) >= t.desde && horaDe(h) < t.hasta);

// Todos los tramos aptos de `minHoras` o más. Una hora verde suelta junto a amarillas cuenta como amarilla.
export function tramosAptos(horas, minHoras) {
  const verdes = agrupar(horas, (h) => (h.color === 'verde' ? 'verde' : null)).filter(dura(minHoras));
  const amarillos = agrupar(horas, (h) => (h.color === 'rojo' || dentroDe(verdes, h) ? null : 'amarillo')).filter(dura(minHoras));
  return [...verdes, ...amarillos]
    .map(({ desde, hasta, clave }) => ({ desde, hasta, color: clave }))
    .sort((a, b) => a.desde - b.desde);
}

// Lo que impide una hora roja: el tsunami y el oleaje fuerte del DHN van primero; si no, la primera razón roja.
function impedimento(h) {
  const rojas = h.razones.filter((r) => r.color === 'rojo');
  if (rojas.some((r) => r.factor === 'tsunami')) return 'alerta de tsunami';
  if (rojas.some((r) => r.factor === 'dhn')) return 'oleaje fuerte (DHN)';
  return (rojas[0]?.corto ?? 'no apto').toLowerCase();
}

export const tramosNoAptos = (horas) => agrupar(horas, (h) => (h.color === 'rojo' ? impedimento(h) : null))
  .map(({ desde, hasta, clave }) => ({ desde, hasta, motivo: clave }));

// Primera y última hora evaluadas: lo que queda del día dentro de la ventana.
export const jornadaDe = (horas) => ({ desde: horaDe(horas[0]), hasta: horaDe(horas[horas.length - 1]) + 1 });

// En una oración: "desde las 15 h", "hasta las 10 h", "de 9 a 12 h"; vacía si dura toda la jornada.
export function fraseTramo({ desde, hasta }, jornada) {
  const alInicio = desde <= jornada.desde;
  const alFinal = hasta >= jornada.hasta;
  if (alInicio && alFinal) return '';
  if (alFinal) return `desde las ${desde} h`;
  return alInicio ? `hasta las ${hasta} h` : `de ${desde} a ${hasta} h`;
}

// En un distintivo: "Desde las 15 h", "Hasta las 10 h", "9–12 h".
export function textoTramo(tramo, jornada) {
  const frase = fraseTramo(tramo, jornada);
  return /^(desde|hasta)/.test(frase) ? frase[0].toUpperCase() + frase.slice(1) : `${tramo.desde}–${tramo.hasta} h`;
}

export const esOleajeFuerte = (h) => h.nivelDhn === 'fuerte' || h.nivelDhn === 'muy fuerte';

export function fraseOleajeFuerte(horas) {
  if (!horas.length) return '';
  const jornada = jornadaDe(horas);
  return agrupar(horas, (h) => (esOleajeFuerte(h) ? 'fuerte' : null)).map((t) => fraseTramo(t, jornada)).filter(Boolean).join(' y ');
}

// Horas con oleaje fuerte del DHN en alguna de las playas, y si todas lo tienen a las mismas horas.
export function tramosOleajeFuerte(resultados) {
  const porPlaya = resultados.map((r) => r.horas).filter((hs) => hs.length);
  const porHora = new Map();
  for (const h of porPlaya.flat()) {
    const n = horaDe(h);
    if (!porHora.has(n) || esOleajeFuerte(h)) porHora.set(n, h);
  }
  const union = [...porHora.entries()].sort((a, b) => a[0] - b[0]).map(([, h]) => h);
  const horasFuertes = (hs) => hs.filter(esOleajeFuerte).map(horaDe).join();
  return { texto: fraseOleajeFuerte(union), todas: porPlaya.every((hs) => horasFuertes(hs) === horasFuertes(union)) };
}

// Varios tramos en una línea: "6–10 y 16–19 h"; si cambian de color, cada uno con su símbolo: "✔ 6–10 · ⚠ 16–19 h".
export function textoTramos(tramos, jornada, simbolos) {
  if (tramos.length === 1) return textoTramo(tramos[0], jornada);
  const mismoColor = tramos.every((t) => t.color === tramos[0].color);
  return `${tramos.map((t) => `${mismoColor ? '' : `${simbolos[t.color]} `}${t.desde}–${t.hasta}`).join(mismoColor ? ' y ' : ' · ')} h`;
}
