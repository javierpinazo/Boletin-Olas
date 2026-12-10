// Genera internal/comun/tildes_tabla.go: letras latinas con tilde y su forma sin ella (NFD sin marcas U+0300–U+036F).
// Evita depender de golang.org/x/text. Uso: node go/paridad/tildes.mjs
import fs from 'node:fs';

const pares = [];
for (const [a, b] of [[0xc0, 0x24f], [0x1e00, 0x1eff]]) {
  for (let c = a; c <= b; c += 1) {
    const s = String.fromCodePoint(c);
    const sin = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (sin !== s && [...sin].length === 1) pares.push(`\t'${s}': '${sin}',`);
  }
}
fs.writeFileSync(new URL('../internal/comun/tildes_tabla.go', import.meta.url),
  `// Generado por go/paridad/tildes.mjs. No editar.\n\npackage comun\n\nvar sinTilde = map[rune]rune{\n${pares.join('\n')}\n}\n`);
console.log(`${pares.length} letras`);
