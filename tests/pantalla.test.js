// Cableado de la pantalla multideporte (sobre el texto fuente; el aspecto se prueba en el navegador).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { podarCache } from '../site/js/cache.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('sin conexión: versión nueva de la caché con los módulos nuevos', () => {
  const sw = leer('../site/sw.js');
  assert.match(sw, /const VERSION = 'olas-v14';/);
  assert.match(sw, /'\.\/js\/sports\.js'/);
  assert.match(sw, /'\.\/js\/deporte\.js'/);
});

test('app.js evalúa con el perfil del deporte y las mareas, y sigue los cambios del enlace', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /evaluarPlayaDia\(\{[\s\S]*?perfil: elegido,\s*mareas,[\s\S]*?\}\)/);
  assert.match(app, /addEventListener\('hashchange'/);
  assert.match(app, /cargarPeriodoPico\(playas\)/);
  assert.match(app, /pestanasDeporte\(\),\s*pestanas\(\),/);
});

// El periodo pico solo lo usa surf: no puede retrasar la primera pantalla de nadie.
test('app.js pide el periodo pico sin esperar por él', () => {
  const app = leer('../site/js/app.js');
  const espera = app.slice(app.indexOf('const [dhn, tempMar'), app.indexOf(']);', app.indexOf('const [dhn, tempMar')));
  assert.doesNotMatch(espera, /Pico/);
});

test('fuera de SUP no se habla de remo: los textos salen del perfil', () => {
  const app = leer('../site/js/app.js');
  assert.doesNotMatch(app, /se puede remar|sí\\nse rema|conviene remar|para remar en mar calmo|grupo de remo|remeros de la zona/);
});

test('podarCache: conserva el periodo pico de la selección actual y borra el de las anteriores', () => {
  const m = new Map(['cache:v1:mar:a', 'cache:v1:pico:a', 'cache:v1:mar:b', 'cache:v1:pico:b'].map((k) => [k, '{}']));
  const almacen = { removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  podarCache(almacen, 'mar:a');
  assert.deepEqual([...m.keys()], ['cache:v1:mar:a', 'cache:v1:pico:a']);
});

test('pestañas de deporte: se pueden tocar en el celular', () => {
  assert.match(leer('../site/style.css'), /\.deportes button \{[^}]*min-height: 44px/);
});

test('portada: título, frase y descripción hablan de todos los deportes', () => {
  const descripcion = 'Semáforo de mar y viento en playas del Perú para SUP y kayak, surf, kite, windsurf y wing, buceo, snorkel y pesca, y nado en mar abierto.';
  const html = leer('../site/index.html');
  assert.match(html, /<title>Boletín Olas · Mar y viento para deportes acuáticos en Perú<\/title>/);
  assert.match(html, /<p>Mar y viento para tu deporte · Perú<\/p>/);
  assert.ok(html.includes(`<meta name="description" content="${descripcion}">`));
  assert.equal(JSON.parse(leer('../site/manifest.json')).description, descripcion);
  assert.equal(JSON.parse(leer('../package.json')).description, descripcion);
});
