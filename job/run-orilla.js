// Actualiza data/orilla.json si ya toca. Uso: node job/run-orilla.js (lo ejecuta deploy/vps/actualizar-mar.sh).
// Cuando no toca, no escribe nada, para no llenar el registro.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escribirOrilla } from './orilla.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (await escribirOrilla(path.join(RAIZ, 'data', 'orilla.json')) === 'fallo') process.exitCode = 1;
