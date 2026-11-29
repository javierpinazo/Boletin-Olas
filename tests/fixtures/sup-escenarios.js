// Escenarios fijos del semáforo de SUP. sup-antes.json es su resultado con el código anterior al multideporte.
import fs from 'node:fs';
import { separarItems } from '../../job/html.js';
import { parseAviso } from '../../job/parse-aviso.js';
import { evaluarPlayaDia } from '../../site/js/score.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8');
const config = JSON.parse(leer('../../site/config.json'));
const { playas } = JSON.parse(leer('../../site/playas.json'));
const aviso = parseAviso(separarItems(leer('./avisos-oleaje.html'))[0]);
const FECHA = aviso.validoDesde;
const ahoraMs = Date.parse(`${FECHA}T05:00:00-05:00`);
const dhn = { generadoEn: `${FECHA}T09:00:00Z`, parseError: false, aviso };

const avisoNormal = { ...aviso, tramos: aviso.tramos.map((t) => ({ ...t, linea: [{ nivel: 'normal', desde: `${FECHA}T00:00:00-05:00` }] })) };

const de = (lista, i) => lista[i % lista.length];
const revueltas = (semilla) => Array.from({ length: 13 }, (_, k) => {
  const i = k + semilla;
  return {
    hora: `${FECHA}T${String(k + 6).padStart(2, '0')}:00`,
    hs: de([null, 0.3, 0.8, 0.81, 1.5, 3, 4.5], i), tp: de([8, 13, 15], i),
    vientoKmh: de([5, 9, 15, 16, 26], i * 3), dirViento: de([45, 200], Math.floor(i / 2)),
    rafagaKmh: de([null, 25, 33, 41], i * 5 + 1), dirOla: de([200, 20], Math.floor(i / 3)),
  };
});
const calma = revueltas(0).map((h) => ({ ...h, hs: 0.5, tp: 10, vientoKmh: 8, dirViento: 220, rafagaKmh: 15, dirOla: 230 }));

export function escenarios() {
  const salida = [];
  ['yuyos', 'la-punta', 'punta-hermosa', 'san-bartolo', 'mancora'].forEach((id, p) => {
    const playa = playas.find((x) => x.id === id);
    for (const conAviso of [false, true]) {
      for (const tsunamiAlerta of [false, true]) {
        salida.push(evaluarPlayaDia({
          playa, horasCrudas: revueltas(p * 4 + (conAviso ? 1 : 0)), aviso: conAviso ? aviso : null, dhn, ahoraMs, config, tsunamiAlerta,
        }));
      }
    }
    salida.push(evaluarPlayaDia({ playa, horasCrudas: calma, aviso, dhn, ahoraMs, config }));
    salida.push(evaluarPlayaDia({ playa, horasCrudas: calma, aviso: avisoNormal, dhn: { ...dhn, aviso: avisoNormal }, ahoraMs, config }));
  });
  return salida;
}

export const resumen = (r) => JSON.parse(JSON.stringify({
  color: r.color, bloque: r.bloque, estado: r.estado, motivo: r.motivo, causa: r.causa, grado: r.grado, notas: r.notas,
  hsMedia: r.hsMedia, factorOla: r.factorOla, factorViento: r.factorViento,
  limitante: r.limitante && { factor: r.limitante.factor, color: r.limitante.color },
  horas: r.horas.map((h) => ({
    color: h.color, nivelDhn: h.nivelDhn, dato: h.dato,
    razones: h.razones.map(({ factor, color, texto }) => ({ factor, color, texto })),
  })),
}));
