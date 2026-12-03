// Compartir una playa: mensaje de WhatsApp e imagen vertical con su día.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { textoPlaya, partirLineas, dibujarPlaya } from '../site/js/compartir-playa.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const datos = {
  fecha: 'sáb, 5 dic', playa: 'Yuyos', veredicto: 'Con cuidado, de 6 a 12 h', color: 'amarillo', alerta: null,
  horas: [{ h: 6, color: 'amarillo' }, { h: 7, color: 'rojo' }],
  cifras: { ola: '0,5 m', viento: '16 km/h', rafaga: '43 km/h' },
  oleaje: { texto: 'Normal', color: 'verde' },
  clima: 'SENAMHI · Lima Oeste / Callao: Cielo cubierto en las primeras horas.',
  modelo: 'Modelo: 25–28 °C · UV 10 muy alto', avisos: '⚠ 2 avisos de SENAMHI: llovizna, calor de día',
  mar: 'Mar consultado a las 11:43', url: 'https://olaspaddle.duckdns.org/#sup',
  firma: { texto: 'Soluciones: Automatizate 360', url: null },
};

// Lienzo falso: anota lo escrito. Basta para saber qué dice la imagen.
function lienzo() {
  const escrito = [];
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k === 'fillText') return (t) => escrito.push(String(t));
      if (k === 'measureText') return (t) => ({ width: String(t).length * 12 });
      return k in o ? o[k] : () => {};
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { escrito, canvas: { getContext: () => ctx } };
}

test('mensaje: playa, veredicto, enlace y firma; el deporte solo si no es Paddle', () => {
  assert.equal(textoPlaya(datos), 'Boletín Olas, sáb, 5 dic: Yuyos. Con cuidado, de 6 a 12 h.\nDetalle hora a hora: https://olaspaddle.duckdns.org/#sup\nSoluciones: Automatizate 360');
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

test('imagen: trae la playa, el veredicto, las horas, las cifras, el oleaje, el clima y los avisos', () => {
  const { escrito, canvas } = lienzo();
  dibujarPlaya(canvas, datos);
  const todo = escrito.join('\n');
  for (const parte of ['Yuyos', 'Con cuidado, de 6 a 12 h', '6', '7', '0,5 m', '16 km/h', '43 km/h', 'Oleaje (DHN): Normal', 'SENAMHI · Lima Oeste', 'Modelo: 25–28 °C', '2 avisos de SENAMHI', 'Mar consultado a las 11:43', 'olaspaddle.duckdns.org']) {
    assert.ok(todo.includes(parte), parte);
  }
  assert.deepEqual([canvas.width, canvas.height], [1080, 1920]);
});

test('imagen: las horas ya pasadas se atenúan y se dice', () => {
  const alfas = [];
  const { escrito, canvas } = lienzo();
  const ctx = canvas.getContext();
  canvas.getContext = () => new Proxy(ctx, { set: (o, k, v) => { if (k === 'globalAlpha') alfas.push(v); o[k] = v; return true; } });
  dibujarPlaya(canvas, { ...datos, horas: [{ h: 6, color: 'amarillo', pasada: true }, { h: 7, color: 'rojo' }] });
  assert.deepEqual(alfas, [0.35, 1, 1, 1]);
  assert.ok(escrito.join('\n').includes('Atenuadas: horas ya pasadas'));
  const sin = lienzo();
  dibujarPlaya(sin.canvas, datos);
  assert.ok(!sin.escrito.join('\n').includes('Atenuadas'));
});

test('imagen: lo que falta se omite y la alerta se ve', () => {
  const { escrito, canvas } = lienzo();
  dibujarPlaya(canvas, { ...datos, cifras: null, clima: null, modelo: null, avisos: null, mar: null, horas: [], alerta: 'ALERTA del DHN por sismo/tsunami: no salgas al mar' });
  const todo = escrito.join('\n');
  assert.doesNotMatch(todo, /null|undefined|NaN/);
  assert.match(todo, /ALERTA del DHN/);
});

// ---------- Pantalla (cableado sobre el texto fuente; el aspecto se prueba en el navegador) ----------
const app = leer('../site/js/app.js');

test('cada tarjeta ofrece compartir su playa y el resumen del día sigue igual', () => {
  const tarjeta = app.slice(app.indexOf('function tarjeta(')).split(['', '}', ''].join(String.fromCharCode(10)))[0];
  assert.ok(tarjeta.includes('compartirPlaya(r, oleaje)'));
  assert.ok(app.includes('compartirDia(resultados, oleaje)'));
});

test('lo compartido incluye la alerta de tsunami y nunca calla unos avisos sin comprobar', () => {
  const resumen = app.slice(app.indexOf('function resumenPlaya(')).split(['', '}', ''].join(String.fromCharCode(10)))[0];
  assert.ok(resumen.includes('evaluarTsunami('));
  assert.ok(resumen.includes('Avisos de SENAMHI sin comprobar'));
});

test('la imagen abierta se actualiza cuando llega SENAMHI', () => {
  const repintar = app.slice(app.indexOf('function repintarSenamhi(')).split(['', '}', ''].join(String.fromCharCode(10)))[0];
  assert.ok(repintar.includes('[data-compartir]'));
});

test('sin conexión: la caché incluye el módulo nuevo', () => {
  assert.ok(leer('../site/sw.js').includes("'./js/compartir-playa.js'"));
});
