import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { escenarios, resumen } from './fixtures/sup-escenarios.js';

const antes = JSON.parse(fs.readFileSync(new URL('./fixtures/sup-antes.json', import.meta.url), 'utf8'));

test('SUP: mismo resultado que antes del multideporte', () => {
  assert.deepEqual(escenarios().map(resumen), antes);
});
