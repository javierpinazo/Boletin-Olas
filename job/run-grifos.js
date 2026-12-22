// Actualiza data/grifos.json si ya toca. Uso: node job/run-grifos.js (lo ejecuta deploy/vps/actualizar-mar.sh).
// Cuando no toca, no escribe nada, para no llenar el registro.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actualizarGrifos } from './grifos.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'site', 'config.json'), 'utf8'));

if (await actualizarGrifos(config, path.join(RAIZ, 'data', 'grifos.json')) === 'fallo') process.exitCode = 1;
