// Lector mínimo del texto de un PDF sin dependencias, suficiente para el boletín de IMARPE (LaTeX, letras en latin1).
// Devuelve, por cada flujo con texto, la lista de sus bloques BT…ET en orden. En las tablas cada celda es un bloque.
import zlib from 'node:zlib';

const MAX_FLUJO = 20_000_000; // un flujo comprimido no puede crecer sin límite

const ESCAPES = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const cadena = (s) => s.replace(/\\([0-7]{1,3}|[\s\S])/g, (_, e) => (/^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ESCAPES[e] ?? e));

// `[(T)120(umbes)]TJ` -> "Tumbes"; un salto grande entre trozos (< -200) es un espacio.
function textoDeBloque(bloque) {
  let texto = '';
  for (const m of bloque.matchAll(/\(((?:\\[\s\S]|[^\\()])*)\)|(-?\d+(?:\.\d+)?)(?=\s*[(\]])/g)) {
    if (m[1] !== undefined) texto += cadena(m[1]);
    else if (Number(m[2]) < -200) texto += ' ';
  }
  return texto.trim();
}

export function bloquesDeTexto(pdf) {
  const crudo = pdf.toString('latin1');
  if (!crudo.startsWith('%PDF-')) throw new Error('No es un PDF');
  const flujos = [];
  const re = /\bobj\s*<<([\s\S]{0,2000}?)>>\s*stream\r?\n/g;
  for (let m = re.exec(crudo); m; m = re.exec(crudo)) {
    const inicio = m.index + m[0].length;
    const fin = crudo.indexOf('endstream', inicio);
    if (fin < 0) break;
    re.lastIndex = fin;
    if (!/\/FlateDecode/.test(m[1]) || /\/(Image|FontFile|Length1|ObjStm|XRef)\b/.test(m[1])) continue;
    let datos;
    try {
      datos = zlib.inflateSync(pdf.subarray(inicio, fin), { maxOutputLength: MAX_FLUJO }).toString('latin1');
    } catch {
      continue; // un flujo dañado no impide leer los demás
    }
    const bloques = [...datos.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)].map((b) => textoDeBloque(b[1])).filter(Boolean);
    if (bloques.length) flujos.push(bloques);
  }
  return flujos;
}
