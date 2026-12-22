// Descarga el aviso de oleaje y los boletines de sismo/tsunami del DHN y escribe data/dhn.json.
// Uso: node job/run.js   (lo ejecuta GitHub Actions; también sirve a mano)
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerNovedades } from './dhn-novedades.js';
import { escribirTempMar } from './temp-mar.js';
import { escribirGrifos } from './grifos.js';
import { escribirOrilla } from './orilla.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.join(RAIZ, 'data', 'dhn.json');
const URL_AVISOS = 'https://www.dhn.mil.pe/portal/avisos-especiales';
const URL_TSUNAMI = 'https://www.dhn.mil.pe/portal/boletin-sismo-tsunami';

async function bajar(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BoletinOlas/1.0)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`${url} respondió ${r.status}`);
  return new TextDecoder('utf-8').decode(await r.arrayBuffer());
}

// Los archivos que deciden cómo se lee el DHN: si cambian, se vuelve a procesar aunque el DHN no haya publicado nada.
const LECTOR = ['job/dhn-novedades.js', 'job/construir-dhn.js', 'job/parse-aviso.js', 'job/parse-tsunami.js', 'job/html.js', 'job/tiempo.js', 'site/js/lugares.js'];
const versionLector = () => createHash('sha256').update(LECTOR.map((f) => fs.readFileSync(path.join(RAIZ, f), 'utf8')).join('')).digest('hex');

async function principal() {
  const [htmlAvisos, htmlTsunami] = await Promise.all([bajar(URL_AVISOS), bajar(URL_TSUNAMI)]);
  const previo = fs.existsSync(DESTINO) ? JSON.parse(fs.readFileSync(DESTINO, 'utf8')) : null;
  const { dhn, cambio } = leerNovedades({ htmlAvisos, htmlTsunami, previo, ahora: new Date(), version: versionLector() });
  fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
  fs.writeFileSync(DESTINO, `${JSON.stringify(dhn, null, 2)}\n`);
  if (cambio) {
    console.log(
      `dhn.json escrito: aviso ${dhn.aviso?.numero ?? 'ninguno'}, parseError=${dhn.parseError}, ${dhn.tsunami.length} boletín(es) de sismo`,
    );
    if (dhn.parseError) console.warn(`Aviso no entendido: ${dhn.avisoCrudo.motivo}`);
  }
  // La lectura de cada hora es solo el DHN; la temperatura del mar, los grifos y la orilla van con la diaria y, cada 3 h, con
  // deploy/vps/actualizar-mar.sh.
  if (process.argv.includes('--solo-dhn')) {
    // Código 3: sin novedades; actualizar.sh no reconstruye el sitio.
    if (!cambio) process.exitCode = 3;
    return;
  }
  const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'site', 'config.json'), 'utf8'));
  const { zonas } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'site', 'playas.json'), 'utf8'));
  await escribirTempMar(zonas, path.join(RAIZ, 'data', 'temp-mar.json'));
  await escribirGrifos(config, path.join(RAIZ, 'data', 'grifos.json'));
  await escribirOrilla(path.join(RAIZ, 'data', 'orilla.json'));
}

principal().catch((e) => {
  console.error(e);
  process.exit(1); // sin escribir: se conserva el dhn.json anterior y Actions avisa por correo
});
