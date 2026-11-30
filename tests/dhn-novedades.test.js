// El DHN se revisa cada hora; si no publicó nada nuevo, no se procesa: solo se anota a qué hora se comprobó (sin eso,
// la app creería a las 3 h que los datos están viejos).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { leerNovedades, firmaDhn } from '../job/dhn-novedades.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const avisos = leer('./fixtures/aviso-52-26.html');
const tsunami = leer('./fixtures/tsunami.html');
const ahora = new Date('2026-11-30T23:00:00Z');
const luego = new Date('2026-12-01T00:05:00Z');
const leerCon = (extra) => leerNovedades({ htmlAvisos: avisos, htmlTsunami: tsunami, previo: null, ahora, version: 'v1', ...extra });
const primero = leerCon({});

test('primera lectura: procesa y guarda la firma de lo leído', () => {
  assert.equal(primero.cambio, true);
  assert.equal(primero.dhn.aviso.numero, '52-26');
  assert.equal(primero.dhn.firma, firmaDhn(avisos, tsunami, 'v1'));
});

test('sin novedades: no procesa; solo cambia la hora de la comprobación', () => {
  let procesado = 0;
  const r = leerCon({ previo: primero.dhn, ahora: luego, construir: () => { procesado += 1; } });
  assert.equal(r.cambio, false);
  assert.equal(procesado, 0);
  assert.deepEqual(r.dhn, { ...primero.dhn, generadoEn: luego.toISOString() });
});

test('cambios que no son contenido (adornos de la página) no cuentan como novedad', () => {
  const r = leerCon({ previo: primero.dhn, htmlAvisos: `<head><meta name="token" content="otro"></head>${avisos}` });
  assert.equal(r.cambio, false);
});

test('hay novedad si cambia un aviso, un boletín de sismo o el programa que los lee', () => {
  const casos = {
    'texto de un aviso corregido': { htmlAvisos: avisos.replace('Callao, 28 de noviembre 2026', 'Callao, 28 de noviembre 2026 (corregido)') },
    'título de un boletín de sismo': { htmlTsunami: tsunami.replace(/SISMO TSUNAMI/i, 'SISMO TSUNAMI NUEVO') },
    'programa actualizado': { version: 'v2' },
  };
  for (const [nombre, extra] of Object.entries(casos)) {
    let procesado = 0;
    const r = leerCon({ previo: primero.dhn, ...extra, construir: () => { procesado += 1; return { aviso: null }; } });
    assert.equal(r.cambio, true, nombre);
    assert.equal(procesado, 1, nombre);
  }
});

// El portal puede devolver una página de error: no es "sin novedades" ni debe pisar lo anterior.
test('una página sin avisos no se toma como "sin novedades"', () => {
  assert.throws(() => leerCon({ previo: primero.dhn, htmlAvisos: '<html>Error 500</html>' }), /ningún aviso/);
});

test('run.js: con --solo-dhn y sin novedades sale con código 3', () => {
  const run = leer('../job/run.js');
  assert.match(run, /leerNovedades\(/);
  assert.match(run, /if \(!cambio\) process\.exitCode = 3;/);
});

test('actualizar.sh: sin novedades no reconstruye el sitio; solo publica la hora de la comprobación', () => {
  const sh = leer('../deploy/vps/actualizar.sh');
  const bloque = sh.slice(sh.indexOf('if [ "$estado" -eq 3 ]'), sh.indexOf('exit 0\nfi', sh.indexOf('if [ "$estado" -eq 3 ]')));
  assert.match(bloque, /cp data\/dhn\.json _site\/data\/dhn\.json\.tmp/);
  assert.match(bloque, /mv _site\/data\/dhn\.json\.tmp _site\/data\/dhn\.json/);
  assert.doesNotMatch(bloque, /build-site/);
});
