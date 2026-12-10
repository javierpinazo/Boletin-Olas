// Consulta las fuentes reales con el código de Node y guarda, en un solo archivo, lo que respondió cada dirección y lo
// que Node escribió con eso. La prueba TestIgualQueNode (mar, tempmar y grifos) repite las mismas respuestas en Go y exige el mismo
// resultado (y las mismas direcciones). Uso:
//   node go/paridad/fuentes.mjs <destino.json> [cuántas playas] [--con-grifos]
//   FUENTES=<destino.json> go test ./internal/... -run IgualQueNode -v -count=1
// Sin argumentos rehace el archivo del repositorio: 3 playas, 2 zonas y sin grifos (su Excel es muy grande).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { actualizarMar } from '../../job/mar.js';
import { cargarMarVarias } from '../../site/js/mar.js';
import { cargarPeriodoPico } from '../../site/js/pico.js';
import { construirTempMar } from '../../job/temp-mar.js';
import { escribirGrifos } from '../../job/grifos.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const destino = args[0] ?? new URL('../testdata/fuentes.json', import.meta.url);
const leer = (f) => JSON.parse(fs.readFileSync(new URL(`../../site/${f}`, import.meta.url), 'utf8'));
const catalogo = leer('playas.json');
const playas = catalogo.playas.slice(0, Number(args[1] ?? 3));
const zonas = args[0] ? catalogo.zonas : catalogo.zonas.slice(0, 2);
const ahora = new Date();

const respuestas = {};
const grabar = async (url, opciones) => {
  const r = await fetch(url, opciones);
  const cuerpo = Buffer.from(await r.arrayBuffer());
  respuestas[url] = { estado: r.status, cuerpo: cuerpo.toString('base64') };
  return new Response(cuerpo, { status: r.status });
};

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'olas-'));
await actualizarMar(playas, carpeta, {
  ahora: ahora.getTime(),
  cargarMar: (p) => cargarMarVarias(p, grabar, 60_000),
  cargarPico: (p) => cargarPeriodoPico(p, grabar, 60_000),
});
const mar = Object.fromEntries(playas.map((p) => [p.id, fs.readFileSync(path.join(carpeta, `${p.id}.json`), 'utf8')]));

// Primero con NOAA y luego como si NOAA hubiera fallado, para cubrir también el respaldo.
const tempMar = JSON.stringify(await construirTempMar(zonas, { fetchFn: grabar, ahora }));
const sinNoaa = (url, o) => (url.includes('noaa') ? Promise.reject(new Error('NOAA apagado')) : grabar(url, o));
const tempMarRespaldo = JSON.stringify(await construirTempMar(zonas, { fetchFn: sinNoaa, ahora, espera: 1 }));

let grifos = null;
if (process.argv.includes('--con-grifos')) {
  const archivo = path.join(carpeta, 'grifos.json');
  await escribirGrifos(leer('config.json'), archivo, { fetchFn: grabar, ahora });
  grifos = fs.readFileSync(archivo, 'utf8').trim();
}
fs.rmSync(carpeta, { recursive: true });
fs.mkdirSync(path.dirname(destino instanceof URL ? (await import('node:url')).fileURLToPath(destino) : destino), { recursive: true });
fs.writeFileSync(destino, JSON.stringify({ ahora: ahora.toISOString(), playas, zonas, grifosConfig: leer('config.json').grifos, respuestas, mar, tempMar, tempMarRespaldo, grifos }));
console.log(`${playas.length} playas, ${zonas.length} zonas, ${Object.keys(respuestas).length} respuestas grabadas`);
