// Compartir una playa: un mensaje corto y una imagen vertical (1080×1920) con su día. Solo presentación: recibe lo ya
// calculado por app.js. Va aparte de compartir.js para que, durante una actualización, un app.js nuevo no dependa de
// funciones que un compartir.js guardado no tiene.
import { COLOR_PUNTO } from './compartir.js';

// datos: { fecha, deporte?, playa, veredicto, color, alerta, horas: [{ h, color, pasada? }], cifras: { ola, viento, rafaga },
//   oleaje: { texto, color }, clima, modelo, avisos, mar, url, firma: { texto, url } }. Lo que falte va en null.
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

const ANCHO = 1080;
const ALTO = 1920;
const M = 80;
const UTIL = ANCHO - M * 2;
const TITULO = (t) => `700 ${t}px "Space Grotesk", "Segoe UI", system-ui, sans-serif`;
const CUERPO = (p) => (t) => `${p} ${t}px Inter, "Segoe UI", system-ui, sans-serif`;

function caja(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

// Una línea que se achica hasta caber.
function linea(ctx, t, x, y, ancho, tamano, fuente, color, alinear = 'left') {
  let n = tamano;
  ctx.font = fuente(n);
  while (n > 18 && ctx.measureText(t).width > ancho) {
    n -= 2;
    ctx.font = fuente(n);
  }
  ctx.fillStyle = color;
  ctx.textAlign = alinear;
  ctx.fillText(t, x, y);
  ctx.textAlign = 'left';
}

// Un párrafo de hasta `max` líneas; devuelve dónde sigue lo de abajo.
function parrafo(ctx, t, y, tamano, fuente, color, max) {
  if (!t) return y;
  ctx.font = fuente(tamano);
  const lineas = partirLineas((s) => ctx.measureText(s).width, t, UTIL, max);
  const paso = Math.round(tamano * 1.35);
  lineas.forEach((l, i) => linea(ctx, l, M, y + i * paso, UTIL, tamano, fuente, color));
  return y + lineas.length * paso + 26;
}

export function dibujarPlaya(canvas, datos) {
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#08131c';
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = '#0e4f7a';
  ctx.fillRect(0, 0, ANCHO, 470);

  linea(ctx, [datos.fecha, datos.deporte].filter(Boolean).join(' · ').toUpperCase(), M, 140, UTIL, 40, CUERPO(600), '#c6dcec');
  linea(ctx, datos.playa, M, 270, UTIL, 112, TITULO, '#ffffff');
  linea(ctx, datos.veredicto, M, 380, UTIL, 60, TITULO, COLOR_PUNTO[datos.color] ?? COLOR_PUNTO.gris);

  let y = 560;
  if (datos.alerta) {
    caja(ctx, M, 500, UTIL, 120, 24, '#5a1f18');
    linea(ctx, datos.alerta, M + 28, 575, UTIL - 56, 40, CUERPO(700), '#ffd0c8');
    y = 690;
  }

  // Semáforo hora a hora.
  if (datos.horas.length) {
    linea(ctx, 'Hora a hora', M, y, UTIL, 34, CUERPO(600), '#a9c2d6');
    const paso = UTIL / datos.horas.length;
    datos.horas.forEach((h, i) => {
      // Como en la tarjeta: lo que ya pasó se atenúa; el veredicto habla solo de lo que queda.
      ctx.globalAlpha = h.pasada ? 0.35 : 1;
      caja(ctx, M + i * paso + 3, y + 28, paso - 6, 84, 10, COLOR_PUNTO[h.color] ?? COLOR_PUNTO.gris);
      linea(ctx, String(h.h), M + i * paso + paso / 2, y + 158, paso, 28, CUERPO(500), '#c6dcec', 'center');
      ctx.globalAlpha = 1;
    });
    if (datos.horas.some((h) => h.pasada)) {
      linea(ctx, 'Atenuadas: horas ya pasadas', ANCHO - M, y, UTIL / 2, 28, CUERPO(500), '#a9c2d6', 'right');
    }
    y += 220;
  }

  if (datos.cifras) {
    caja(ctx, M, y, UTIL, 170, 28, '#12293b');
    const columnas = [['Ola', datos.cifras.ola], ['Viento', datos.cifras.viento], ['Ráfaga', datos.cifras.rafaga]];
    columnas.forEach(([rotulo, valor], i) => {
      const x = M + (UTIL / 3) * (i + 0.5);
      linea(ctx, valor, x, y + 86, UTIL / 3 - 30, 58, TITULO, '#e8f1f8', 'center');
      linea(ctx, rotulo, x, y + 136, UTIL / 3 - 30, 30, CUERPO(500), '#a9c2d6', 'center');
    });
    y += 240;
  } else {
    y += 20;
  }

  y = parrafo(ctx, `Oleaje (DHN): ${datos.oleaje.texto}`, y, 42, CUERPO(700), COLOR_PUNTO[datos.oleaje.color] ?? '#e8f1f8', 2);
  y = parrafo(ctx, datos.clima, y, 36, CUERPO(500), '#e8f1f8', 5);
  y = parrafo(ctx, datos.modelo, y, 34, CUERPO(600), '#c6dcec', 3);
  parrafo(ctx, datos.avisos, y, 36, CUERPO(600), '#ffe7b3', 2);

  if (datos.mar) linea(ctx, datos.mar, M, 1700, UTIL, 30, CUERPO(500), '#a9c2d6');
  linea(ctx, datos.url.replace(/^https?:\/\//, ''), M, 1760, UTIL, 34, CUERPO(600), '#7cc4ff');
  ctx.fillStyle = '#1f4058';
  ctx.fillRect(M, 1810, UTIL, 2);
  if (datos.firma?.texto) linea(ctx, datos.firma.texto, ANCHO / 2, 1868, UTIL, 36, CUERPO(600), '#a9c2d6', 'center');
}
