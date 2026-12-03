// Compartir una playa: un mensaje corto y una imagen vertical (1080×1920) que reproduce su ficha, con el oleaje del
// DHN y la temperatura del agua. Solo presentación: recibe lo ya calculado por app.js. Va aparte de compartir.js para
// que, durante una actualización, un app.js nuevo no dependa de funciones que un compartir.js guardado no tiene.

// datos: { fecha, deporte?, playa, veredicto, color, chip: { texto, color }, alerta, oleaje: { activo, nota },
//   agua: { valor, nota, detalle }, cifras: [{ valor, unidad, etiqueta, color }], solAire: [igual],
//   horas: [6, …], filas: [{ rotulo, tipo: 'celda'|'barra', celdas: [{ color, alto: 0..1, pasada }|null] }],
//   clima, modelo, avisos, mar, url, firma: { texto, url } }. Lo que falte va en null o vacío.
export function textoPlaya(datos) {
  return [
    datos.alerta,
    `Boletín Olas${datos.deporte ? ` · ${datos.deporte}` : ''}, ${datos.fecha}: ${datos.playa}. ${datos.veredicto}.`,
    `Detalle hora a hora: ${datos.url}`,
    datos.firma?.texto ? [datos.firma.texto, datos.firma.url].filter(Boolean).join(' · ') : null,
  ].filter(Boolean).join('\n');
}

// Parte `texto` en líneas que quepan en `ancho` según `medir`; si pasa de `max`, la última acaba en "…".
export function partirLineas(medir, texto, ancho, max) {
  const lineas = [];
  for (const palabra of String(texto ?? '').split(/\s+/).filter(Boolean)) {
    const ultima = lineas[lineas.length - 1];
    if (ultima !== undefined && medir(`${ultima} ${palabra}`) <= ancho) lineas[lineas.length - 1] = `${ultima} ${palabra}`;
    else lineas.push(palabra);
  }
  if (lineas.length <= max) return lineas;
  return [...lineas.slice(0, max - 1), `${lineas[max - 1]}…`];
}

// Los cuatro escalones del oleaje anómalo, como en la página: [nivel del DHN, rótulo, color].
export const PASOS_OLEAJE = [['normal', 'Normal', 'verde'], ['ligero', 'Leve', 'verde'], ['moderado', 'Medio', 'amarillo'], ['fuerte', 'Alto', 'rojo']];

// Los colores de la ficha.
const FONDO = '#08131c';
const FICHA = '#12293b';
const CAJA = '#0b1e2c';
const BORDE = '#1f4058';
const TEXTO = '#e8f1f8';
const SUAVE = '#a9c2d6';
const AZUL = '#7cc4ff';
const RELLENO = { verde: '#3fb27a', amarillo: '#e0a83a', naranja: '#e0a83a', rojo: '#e0614f', sol: '#f2b705', gris: BORDE, neutro: BORDE };
const CIFRA = { verde: '#8fe0b4', amarillo: '#ffe7b3', naranja: '#ffd9c2', rojo: '#ffd0c8', sol: '#ffe7b3', neutro: TEXTO, gris: SUAVE };
const CHIP = { verde: ['#1f5e3c', '#8fe0b4'], amarillo: ['#5a4212', '#ffe7b3'], naranja: ['#5a2a12', '#ffd9c2'], rojo: ['#5a1f18', '#ffd0c8'], gris: [CAJA, SUAVE] };

const ANCHO = 1080;
const ALTO = 1920;
const X = 80;
const UTIL = ANCHO - X * 2;
const TITULO = (t) => `700 ${t}px "Space Grotesk", "Segoe UI", system-ui, sans-serif`;
const CUERPO = (p) => (t) => `${p} ${t}px Inter, "Segoe UI", system-ui, sans-serif`;

// Íconos de trazo según lo que mide cada cifra (mismo dibujo que en la ficha, ver style.css).
export const ICONOS = {
  ola: 'M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0',
  viento: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7',
  rafaga: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z',
  periodo: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l4 2',
  direccion: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M16 8l-2.5 5.5L8 16l2.5-5.5z',
  marea: 'M12 3v9M8 7l4-4 4 4M2 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0',
};

function caja(ctx, x, y, w, h, r, color) {
  const radio = Math.min(r, w / 2, h / 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + radio, y);
  ctx.arcTo(x + w, y, x + w, y + h, radio);
  ctx.arcTo(x + w, y + h, x, y + h, radio);
  ctx.arcTo(x, y + h, x, y, radio);
  ctx.arcTo(x, y, x + w, y, radio);
  ctx.closePath();
  ctx.fill();
}

// Una línea que se achica hasta caber; devuelve su ancho.
function linea(ctx, t, x, y, ancho, tamano, fuente, color, alinear = 'left') {
  let n = tamano;
  ctx.font = fuente(n);
  while (n > 16 && ctx.measureText(t).width > ancho) {
    n -= 2;
    ctx.font = fuente(n);
  }
  ctx.fillStyle = color;
  ctx.textAlign = alinear;
  ctx.fillText(t, x, y);
  ctx.textAlign = 'left';
  return ctx.measureText(t).width;
}

// Un párrafo de hasta `max` líneas; devuelve dónde sigue lo de abajo.
function parrafo(ctx, t, x, y, ancho, tamano, fuente, color, max) {
  if (!t) return y;
  ctx.font = fuente(tamano);
  const lineas = partirLineas((s) => ctx.measureText(s).width, t, ancho, max);
  const paso = Math.round(tamano * 1.35);
  lineas.forEach((l, i) => linea(ctx, l, x, y + i * paso, ancho, tamano, fuente, color));
  return y + lineas.length * paso + 10;
}

function icono(ctx, trazo, x, y, tamano) {
  if (typeof Path2D !== 'function') return; // sin soporte (pruebas): la cifra se entiende sin él
  ctx.save();
  ctx.translate(x - tamano / 2, y);
  ctx.scale(tamano / 24, tamano / 24);
  ctx.strokeStyle = AZUL;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(trazo));
  ctx.restore();
}

// Fila de recuadros con una cifra grande y su rótulo; devuelve dónde sigue lo de abajo.
function recuadros(ctx, cifras, y, alto, conIconos) {
  if (!cifras.length) return y;
  const hueco = 16;
  const w = (UTIL - hueco * (cifras.length - 1)) / cifras.length;
  cifras.forEach((c, i) => {
    const x = X + i * (w + hueco);
    const centro = x + w / 2;
    caja(ctx, x, y, w, alto, 26, CAJA);
    if (conIconos && ICONOS[c.icono]) icono(ctx, ICONOS[c.icono], centro, y + 16, 40);
    const base = y + (conIconos ? 116 : 62);
    linea(ctx, [c.valor, c.unidad].filter(Boolean).join(' '), centro, base, w - 24, 58, TITULO, CIFRA[c.color] ?? TEXTO, 'center');
    linea(ctx, c.etiqueta, centro, base + 38, w - 24, 26, CUERPO(500), SUAVE, 'center');
  });
  return y + alto + 16;
}

function medidor(ctx, { activo, nota }, y) {
  linea(ctx, 'Oleaje anómalo (DHN)', X, y + 28, UTIL, 30, CUERPO(600), SUAVE);
  const hueco = 12;
  const w = (UTIL - hueco * 3) / 4;
  const nivel = activo === 'muy fuerte' ? 'fuerte' : activo;
  PASOS_OLEAJE.forEach(([clave, rotulo, color], i) => {
    const x = X + i * (w + hueco);
    const encendido = clave === nivel;
    if (encendido) caja(ctx, x - 5, y + 43, w + 10, 80, 22, TEXTO);
    caja(ctx, x, y + 48, w, 70, 18, encendido ? RELLENO[color] : CAJA);
    linea(ctx, rotulo, x + w / 2, y + 94, w - 16, 32, CUERPO(700), encendido ? FONDO : SUAVE, 'center');
  });
  linea(ctx, nota ?? '', X, y + 160, UTIL, 28, CUERPO(500), TEXTO);
  return y + 186;
}

function agua(ctx, dato, y) {
  if (!dato) return y;
  caja(ctx, X, y, UTIL, 124, 26, CAJA);
  linea(ctx, 'Agua del mar', X + 28, y + 50, 330, 32, CUERPO(700), TEXTO);
  linea(ctx, dato.detalle ?? '', X + 28, y + 92, 420, 24, CUERPO(500), SUAVE);
  linea(ctx, dato.valor, X + UTIL - 28, y + 68, 400, 60, TITULO, AZUL, 'right');
  linea(ctx, dato.nota ?? '', X + UTIL - 28, y + 104, 420, 24, CUERPO(500), SUAVE, 'right');
  return y + 140;
}

// Las barras de la ficha: semáforo, ola, viento y sol, hora a hora.
function grafico(ctx, datos, y) {
  if (!datos.filas.length) return y;
  const rotulos = 150;
  const x0 = X + rotulos;
  const paso = (UTIL - rotulos) / datos.horas.length;
  let arriba = y + 6;
  for (const fila of datos.filas) {
    const alto = fila.tipo === 'celda' ? 46 : 96;
    linea(ctx, fila.rotulo, x0 - 18, arriba + alto - (fila.tipo === 'celda' ? 8 : 4), rotulos - 18, 26, CUERPO(500), SUAVE, 'right');
    fila.celdas.forEach((c, i) => {
      if (fila.tipo === 'barra') caja(ctx, x0 + i * paso + 3, arriba + alto, paso - 6, 2, 0, BORDE);
      if (!c) return;
      const h = fila.tipo === 'celda' ? alto : Math.max(5, Math.round(alto * c.alto));
      ctx.globalAlpha = c.pasada ? 0.45 : 1;
      caja(ctx, x0 + i * paso + 3, arriba + alto - h, paso - 6, h, fila.tipo === 'celda' ? 10 : 6, RELLENO[c.color] ?? BORDE);
      ctx.globalAlpha = 1;
    });
    arriba += alto + 16;
  }
  datos.horas.forEach((h, i) => {
    if (h % 2 === 0) linea(ctx, String(h), x0 + i * paso + paso / 2, arriba + 18, paso, 24, CUERPO(500), SUAVE, 'center');
  });
  if (datos.filas.some((f) => f.celdas.some((c) => c?.pasada))) {
    linea(ctx, 'Atenuadas: horas ya pasadas', X + UTIL, arriba + 50, UTIL, 22, CUERPO(500), SUAVE, 'right');
    arriba += 30;
  }
  return arriba + 40;
}

export function dibujarPlaya(canvas, datos) {
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  caja(ctx, 0, 0, ANCHO, ALTO, 0, FONDO);
  caja(ctx, 0, 0, ANCHO, 300, 0, '#0e4f7a');
  linea(ctx, ['Boletín Olas', datos.fecha, datos.deporte].filter(Boolean).join(' · ').toUpperCase(), X, 92, UTIL, 32, CUERPO(600), '#c6dcec');
  caja(ctx, 40, 130, ANCHO - 80, 1620, 40, FICHA);

  // Cabecera de la ficha: nombre y, a la derecha, el mismo distintivo de color que en la página.
  const [fondoChip, textoChip] = CHIP[datos.chip.color] ?? CHIP.gris;
  ctx.font = CUERPO(700)(34);
  const anchoChip = Math.min(440, ctx.measureText(datos.chip.texto).width + 56);
  caja(ctx, X + UTIL - anchoChip, 175, anchoChip, 70, 35, fondoChip);
  linea(ctx, datos.chip.texto, X + UTIL - anchoChip / 2, 222, anchoChip - 40, 34, CUERPO(700), textoChip, 'center');
  linea(ctx, datos.playa, X, 234, UTIL - anchoChip - 30, 72, TITULO, '#ffffff');

  let y = 280;
  if (datos.alerta) {
    caja(ctx, X, y, UTIL, 84, 22, '#5a1f18');
    linea(ctx, datos.alerta, X + 24, y + 54, UTIL - 48, 34, CUERPO(700), '#ffd0c8');
    y += 100;
  }
  y = medidor(ctx, datos.oleaje, y);
  y = agua(ctx, datos.agua, y);
  y = recuadros(ctx, datos.cifras, y, 180, true);
  y = recuadros(ctx, datos.solAire, y, 124, false);
  y = grafico(ctx, datos, y);

  // Clima del día y avisos, en lo que queda hasta el final de la ficha.
  if (datos.clima || datos.modelo || datos.avisos) {
    let t = y + 28;
    t = parrafo(ctx, datos.clima, X, t, UTIL, 32, CUERPO(500), TEXTO, datos.alerta ? 2 : 3);
    t = parrafo(ctx, datos.modelo, X, t, UTIL, 31, CUERPO(700), '#c6dcec', datos.alerta ? 1 : 2);
    parrafo(ctx, datos.avisos, X, t, UTIL, 31, CUERPO(600), '#ffe7b3', 1);
  }

  if (datos.mar) linea(ctx, datos.mar, X, 1792, UTIL, 28, CUERPO(500), SUAVE);
  linea(ctx, datos.url.replace(/^https?:\/\//, ''), X, 1840, UTIL, 32, CUERPO(600), AZUL);
  if (datos.firma?.texto) linea(ctx, datos.firma.texto, ANCHO / 2, 1892, UTIL, 32, CUERPO(600), SUAVE, 'center');
}
