// Actualiza data/temp-mar.json si ya toca. Uso: node job/run-temp-mar.js (lo ejecuta deploy/vps/actualizar-mar.sh).
// Cuando no toca, no escribe nada, para no llenar el registro.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actualizarTempMar } from './temp-mar.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { zonas } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'site', 'playas.json'), 'utf8'));

if (await actualizarTempMar(zonas, path.join(RAIZ, 'data', 'temp-mar.json')) === 'fallo') process.exitCode = 1;
