// Compartir una playa: mensaje de WhatsApp e imagen vertical que reproduce su ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { textoPlaya, partirLineas, dibujarPlaya, PASOS_OLEAJE, ICONOS } from '../site/js/compartir-playa.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const celdas = (colores, alto = 1) => colores.map((color) => ({ color, alto, pasada: false }));
const datos = {
  fecha: 'sáb, 5 dic', playa: 'La Punta', veredicto: 'Con cuidado, de 6 a 11 h', color: 'amarillo', alerta: null,
  chip: { texto: 'Con cuidado 6–11 h', color: 'amarillo' },
  oleaje: { activo: 'normal', nota: 'El DHN no tiene avisos para este día' },
  agua: { valor: '25,2 °C', nota: '+7 °C sobre lo habitual', detalle: 'Satélite, mar abierto · jue, 3 dic' },
  cifras: [
    { valor: '0,1', unidad: 'm', etiqueta: 'Ola · calmo', color: 'verde' },
    { valor: '18', unidad: 'km/h', etiqueta: 'Viento máx.', color: 'amarillo' },
    { valor: '48', unidad: 'km/h', etiqueta: 'Ráfaga máx.', color: 'rojo' },
  ],
  solAire: [
    { valor: '12', unidad: 'h', etiqueta: 'Sol directo · soleado', color: 'sol' },
    { valor: '25–29', unidad: '°C', etiqueta: 'Aire (mín–máx)', color: 'neutro' },
  ],
  horas: [6, 7],
  filas: [
    { rotulo: 'Apto', tipo: 'celda', celdas: celdas(['amarillo', 'rojo']) },
    { rotulo: 'Ola (m)', tipo: 'barra', celdas: celdas(['verde', 'verde'], 0.06) },
    { rotulo: 'Viento', tipo: 'barra', celdas: [{ color: 'verde', alto: 0.4, pasada: false }, null] },
    { rotulo: 'Sol', tipo: 'barra', celdas: celdas(['sol', 'sol'], 1) },
  ],
  clima: 'SENAMHI · Lima Oeste / Callao: Cielo cubierto en las primeras horas.',
  modelo: 'Modelo: 25–29 °C · UV 10 muy alto', avisos: '⚠ 2 avisos de SENAMHI: llovizna, calor de día',
  mar: 'Mar consultado a las 11:43', url: 'https://olaspaddle.duckdns.org/#sup',
  firma: { texto: 'Soluciones: Automatizate 360', url: null },
};

// Lienzo falso: anota lo escrito y cómo se pinta. Basta para saber qué dice la imagen.
function lienzo() {
  const escrito = [];
  const alfas = [];
  const rellenos = [];
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k === 'fillText') return (t) => escrito.push(String(t));
      if (k === 'measureText') return (t) => ({ width: String(t).length * 12 });
      return k in o ? o[k] : () => {};
    },
    set: (o, k, v) => {
      if (k === 'globalAlpha') alfas.push(v);
      if (k === 'fillStyle') rellenos.push(v);
      o[k] = v;
      return true;
    },
  });
  return { escrito, alfas, rellenos, canvas: { getContext: () => ctx } };
}
const dibujar = (d) => { const l = lienzo(); dibujarPlaya(l.canvas, d); return { ...l, todo: l.escrito.join('\n') }; };

test('mensaje: playa, veredicto, enlace y firma; el deporte solo si no es Paddle', () => {
  assert.equal(textoPlaya(datos), 'Boletín Olas, sáb, 5 dic: La Punta. Con cuidado, de 6 a 11 h.\nDetalle hora a hora: https://olaspaddle.duckdns.org/#sup\nSoluciones: Automatizate 360');
  assert.match(textoPlaya({ ...datos, deporte: 'Surf' }), /^Boletín Olas · Surf, /);
});

test('mensaje: una alerta de tsunami va primero', () => {
  assert.match(textoPlaya({ ...datos, alerta: 'ALERTA del DHN por sismo/tsunami: no salgas al mar' }), /^ALERTA del DHN/);
});

test('texto largo: se parte en líneas y se recorta con puntos suspensivos', () => {
  const medir = (t) => t.length * 10;
  assert.deepEqual(partirLineas(medir, 'uno dos tres cuatro', 80, 5), ['uno dos', 'tres', 'cuatro']);
  assert.deepEqual(partirLineas(medir, 'uno dos tres cuatro', 80, 2), ['uno dos', 'tres…']);
  assert.deepEqual(partirLineas(medir, '', 80, 2), []);
});

test('imagen: lo de la ficha, con el agua del mar y los cuatro niveles de oleaje', () => {
  const { todo, canvas } = dibujar(datos);
  assert.deepEqual(PASOS_OLEAJE.map((p) => p[1]), ['Normal', 'Leve', 'Medio', 'Alto']);
  for (const parte of ['La Punta', 'Con cuidado 6–11 h', 'Oleaje anómalo (DHN)', 'Normal', 'Leve', 'Medio', 'Alto',
    'Agua del mar', '25,2 °C', '+7 °C sobre lo habitual', 'Satélite, mar abierto', '0,1', 'Ola · calmo', 'Viento máx.',
    '48', 'Sol directo · soleado', '25–29', 'Apto', 'Ola (m)', 'Viento', 'Sol', 'SENAMHI · Lima Oeste', 'Modelo: 25–29 °C',
    '2 avisos de SENAMHI', 'Mar consultado a las 11:43', 'olaspaddle.duckdns.org']) {
    assert.ok(todo.includes(parte), parte);
  }
  assert.deepEqual([canvas.width, canvas.height], [1080, 1920]);
});

test('imagen: solo el nivel de oleaje del día va encendido; sin dato, ninguno', () => {
  const encendidos = (activo) => dibujar({ ...datos, filas: [], cifras: [], solAire: [], chip: { texto: 'x', color: 'gris' }, oleaje: { activo, nota: 'n' } })
    .rellenos.filter((c) => ['#3fb27a', '#e0a83a', '#e0614f'].includes(c));
  assert.deepEqual(encendidos('normal'), ['#3fb27a']);
  assert.deepEqual(encendidos('moderado'), ['#e0a83a']);
  assert.deepEqual(encendidos('muy fuerte'), ['#e0614f']);
  assert.deepEqual(encendidos(null), []);
});

test('imagen: las horas ya pasadas se atenúan y se dice', () => {
  const filas = [{ rotulo: 'Apto', tipo: 'celda', celdas: [{ color: 'amarillo', alto: 1, pasada: true }, { color: 'rojo', alto: 1, pasada: false }] }];
  const con = dibujar({ ...datos, filas });
  assert.deepEqual(con.alfas, [0.45, 1, 1, 1]);
  assert.ok(con.todo.includes('Atenuadas: horas ya pasadas'));
  assert.ok(!dibujar(datos).todo.includes('Atenuadas'));
});

test('imagen: lo que falta se omite y la alerta se ve', () => {
  const { todo } = dibujar({ ...datos, agua: null, cifras: [], solAire: [], filas: [], clima: null, modelo: null, avisos: null, mar: null, oleaje: { activo: null, nota: 'Sin datos: revisa dhn.mil.pe' }, alerta: 'ALERTA del DHN por sismo/tsunami: no salgas al mar' });
  assert.doesNotMatch(todo, /null|undefined|NaN|Agua del mar/);
  assert.match(todo, /ALERTA del DHN/);
  assert.match(todo, /Sin datos: revisa dhn\.mil\.pe/);
});

// ---------- Pantalla (cableado sobre el texto fuente; el aspecto se prueba en el navegador) ----------
const app = leer('../site/js/app.js');
const funcion = (nombre) => app.slice(app.indexOf(`function ${nombre}(`)).split(['', '}', ''].join(String.fromCharCode(10)))[0];

test('cada tarjeta ofrece compartir su playa y el resumen del día sigue igual', () => {
  assert.ok(funcion('tarjeta').includes('compartirPlaya(r, oleaje)'));
  assert.ok(app.includes('compartirDia(resultados, oleaje)'));
});

test('la imagen toma las cifras y barras de la misma ficha, y el agua de la zona de la playa', () => {
  assert.ok(funcion('modeloFicha').includes('panelGrafico(r)'));
  const resumen = funcion('resumenPlaya');
  assert.ok(resumen.includes('modeloFicha(r)'));
  assert.ok(resumen.includes('aguaDe(r.playa)'));
  assert.ok(funcion('aguaDe').includes('zonaTemp'));
});

test('lo compartido incluye la alerta de tsunami y nunca calla unos avisos sin comprobar', () => {
  const resumen = funcion('resumenPlaya');
  assert.ok(resumen.includes('evaluarTsunami('));
  assert.ok(resumen.includes('Avisos de SENAMHI sin comprobar'));
});

test('la imagen abierta se actualiza cuando llega SENAMHI', () => {
  assert.ok(funcion('repintarSenamhi').includes('[data-compartir]'));
});

test('sin conexión: la caché incluye el módulo', () => {
  assert.ok(leer('../site/sw.js').includes("'./js/compartir-playa.js'"));
});

test('cada cifra lleva el ícono de lo que mide, no el de su posición', () => {
  const trazos = [];
  globalThis.Path2D = class { constructor(d) { trazos.push(d); } };
  try {
    const cifra = (icono) => ({ valor: '1', unidad: '', etiqueta: icono, color: 'verde', icono });
    dibujar({ ...datos, cifras: [cifra('ola'), cifra('periodo'), cifra('viento')], solAire: [] });
    assert.deepEqual(trazos, [ICONOS.ola, ICONOS.periodo, ICONOS.viento]);
  } finally {
    delete globalThis.Path2D;
  }
});

test('ficha: surf, viento y buceo nombran sus íconos y hay estilo para cada uno', () => {
  const panel = funcion('panelGrafico');
  for (const nombre of ['ola', 'periodo', 'viento', 'rafaga', 'direccion', 'marea']) {
    assert.ok(panel.includes(`'${nombre}'`), nombre);
    assert.ok(leer('../site/style.css').includes(`.cifra.ico-${nombre} {`), nombre);
    assert.ok(ICONOS[nombre], nombre);
  }
  assert.ok(!leer('../site/style.css').includes('.cifra:nth-child('));
  assert.ok(funcion('modeloFicha').includes('ico-'));
});

test('temperatura: el texto no afirma que NOAA falló cuando solo está atrasado', () => {
  assert.ok(app.includes('no hay lectura satelital reciente de NOAA'));
});

test('compartir esta playa lleva el símbolo de WhatsApp, en el enlace y en su botón', () => {
  const css = leer('../site/style.css');
  const regla = css.split('}').find((r) => r.includes('.compartir-playa summary::before') && r.includes('.compartir-playa a.boton-oceano::before'));
  assert.ok(regla, 'una regla para los dos');
  assert.ok(regla.includes('data:image/svg+xml'));
  assert.ok(regla.includes('%2325d366'), 'verde de WhatsApp');
  assert.ok(css.includes('justify-content: flex-start; min-height: 44px'), 'el símbolo queda junto al texto');
});
