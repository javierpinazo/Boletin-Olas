// Actualiza data/mar/ si ya toca. Uso: node job/run-mar.js (lo ejecuta deploy/vps/actualizar-mar.sh).
// Cuando no toca, no escribe nada, para no llenar el registro.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actualizarMar } from './mar.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { playas } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'site', 'playas.json'), 'utf8'));

try {
  const r = await actualizarMar(playas, path.join(RAIZ, 'data', 'mar'));
  if (r.actualizado) console.log(`${new Date().toISOString()} mar actualizado: ${r.playas} playas, periodo pico ${r.conPico ? 'sí' : 'NO'}`);
} catch (e) {
  console.error(`${new Date().toISOString()} no pude actualizar el mar (se conserva la copia anterior): ${e.message}`);
  process.exit(1);
}
