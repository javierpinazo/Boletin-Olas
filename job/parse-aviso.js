import { MESES, DIAS_SEMANA, quitarTildes, fechaIso, sumarDias, diaSemana, instanteLima } from './tiempo.js';

const HORA_PARTE = { madrugada: 0, manana: 6, tarde: 12, noche: 18 };

export class AvisoNoEntendido extends Error {}

const sinTildes = (s) => quitarTildes(s).toLowerCase();

// "NRO. 39-26", "NRO. 25 - 26", "Nro. 25-26", "N° 45-25", "Nº 25-26", "N.° 52-26" -> { numero: '39-26', orden }.
// `orden` (año·1000 + número) sirve para elegir el aviso más nuevo; el job y el parser comparten esta lectura.
export function numeroDeTitulo(titulo) {
  const m = titulo.match(/\bn(?:ro|\.?\s*[°º])\.?\s*(\d+)\s*-\s*(\d+)/i);
  return m ? { numero: `${m[1]}-${m[2]}`, orden: Number(m[2]) * 1000 + Number(m[1]) } : null;
}

// "Válido del 08 al 12 de octubre del 2026", "del 09 a 13 de setiembre", "del 07 al 11 de agosto 2026",
// "del 29 al 06 de mayo 2026" (arranca el mes anterior), "del 30 de diciembre al 02 de enero 2027".
function leerValidez(titulo) {
  const t = sinTildes(titulo);
  const m = t.match(/valido del (\d{1,2})(?: de ([a-z]+))? al? (\d{1,2}) de ([a-z]+)(?: del?)? (\d{4})/);
  if (!m) throw new AvisoNoEntendido(`No entiendo la validez del título: "${titulo}"`);
  const [, d1, mes1, d2, mes2, anio] = m;
  const m2 = MESES[mes2];
  let m1 = mes1 ? MESES[mes1] : m2;
  if (!mes1 && m2 && Number(d1) > Number(d2)) m1 = m2 === 1 ? 12 : m2 - 1;
  if (!m1 || !m2) throw new AvisoNoEntendido(`Mes desconocido en "${titulo}"`);
  const anioHasta = Number(anio);
  const anioDesde = m1 > m2 ? anioHasta - 1 : anioHasta;
  return { validoDesde: fechaIso(anioDesde, m1, d1), validoHasta: fechaIso(anioHasta, m2, d2) };
}

function leerEmision(texto, validoDesde) {
  const m = sinTildes(texto).match(/callao,\s*(\d{1,2}) de ([a-z]+)\s*(?:del? )?(\d{4})/);
  if (!m || !MESES[m[2]]) return validoDesde;
  return fechaIso(m[3], MESES[m[2]], m[1]);
}

// Busca la fecha civil cuyo día (y día de semana, si viene) coincide, cerca de la emisión.
function resolverDia(dia, semana, emision) {
  for (let i = -2; i <= 14; i++) {
    const f = sumarDias(emision, i);
    if (Number(f.slice(8)) !== dia) continue;
    if (semana !== null && DIAS_SEMANA[diaSemana(f)] !== semana) continue;
    return f;
  }
  throw new AvisoNoEntendido(`No ubico el día ${dia} cerca de ${emision}`);
}

// "Condiciones normales" también es un estado válido de un tramo (p. ej. "Al sur de Chancay hasta
// San Juan de Marcona: Condiciones normales") y la vuelta a la calma dentro de una línea de tiempo.
const RE_NIVEL = /\b(muy fuerte|ligero|moderado|fuerte|condiciones normales)\b/g;
// Momento de inicio: "desde la noche del sábado 06", "a partir de la tarde martes 14", "en la mañana del
// domingo 07", "en la noche del mismo día". "en" es muy común, así que solo vale si trae algo útil
// (parte del día, día de la semana, número de día o "mismo día"): ver momentoDeInicio.
const RE_INICIO =
  /(?:desde|a partir de|en) (?:la |el )?(madrugada|manana|tarde|noche)?(?: del?)?\s*(?:(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b\s*)?(?:(\d{1,2})|(mismo dia))?/g;

function momentoDeInicio(segmento) {
  // Con "en", la parte del día sola ("moderado en la noche") es ambigua: ¿de qué día? Solo vale con
  // una referencia de día; con "desde"/"a partir de" se mantiene el comportamiento histórico.
  const sirve = (m) => m[2] || m[3] || m[4] || (m[1] && !m[0].startsWith('en '));
  return [...segmento.matchAll(RE_INICIO)].find(sirve) ?? null;
}

// "jueves" sin número de día: el primer jueves desde la fecha de referencia (ella incluida).
function resolverSemana(semana, referencia) {
  for (let i = 0; i <= 7; i++) {
    const f = sumarDias(referencia, i);
    if (DIAS_SEMANA[diaSemana(f)] === semana) return f;
  }
  throw new AvisoNoEntendido(`No ubico el ${semana} desde ${referencia}`);
}

// ---------- Redacción narrativa (desde el 52-26) ----------
// "…incrementándose a moderado durante la tarde", "…episodios de fuerte intensidad entre la tarde del mismo día y la
// madrugada del miércoles 2". Una hora sin número de día se refiere al último día mencionado antes en el texto (no a
// la emisión). Ante cualquier duda se rechaza el aviso: mejor decir que no se pudo leer que adivinar una hora.
const RE_NARRATIVA = /\bdurante la (?:madrugada|manana|tarde|noche)\b|episodios de|\bentre la (?:madrugada|manana|tarde|noche)\b/;
const PARTE = '(madrugada|manana|tarde|noche)';
const SEMANA = '(lunes|martes|miercoles|jueves|viernes|sabado|domingo)';
const REFERENCIA = `(?: del?)?(?: ${SEMANA}\\b)?(?: (\\d{1,2})\\b)?(?: de [a-z]+\\b)?( ?(?:del )?mismo dia)?`;
const RE_MOMENTO = new RegExp(`\\b(desde|a partir de|durante|en|entre) (?:la |el )?${PARTE}\\b${REFERENCIA}`);
const RE_FIN_DE_RANGO = new RegExp(`^ y (?:la |el )?${PARTE}\\b${REFERENCIA}`);
const RE_DIA = new RegExp(`\\b${SEMANA} (\\d{1,2})\\b`, 'g');
const DURA_PARTE = 6; // horas

function parsearNarrativa(t, emision, clausula) {
  const rechazar = (motivo) => {
    throw new AvisoNoEntendido(`${motivo}: "${clausula}"`);
  };
  const marcas = [...t.matchAll(RE_NIVEL)];
  // Último día con número escrito antes de la posición `hasta`.
  const ultimoDia = (hasta) => {
    const m = [...t.slice(0, hasta).matchAll(RE_DIA)].pop();
    return m ? resolverDia(Number(m[2]), m[1], emision) : null;
  };
  const resolver = ([semana, numero], posicion) => {
    if (numero) return resolverDia(Number(numero), semana ?? null, emision);
    const anterior = ultimoDia(posicion);
    if (!anterior) rechazar('Hora sin día conocido');
    return semana ? resolverSemana(semana, anterior) : anterior;
  };
  const linea = [];
  const agregar = (nivel, desde) => {
    if (linea.length && desde < linea[linea.length - 1].desde) rechazar('Línea de tiempo desordenada');
    linea.push({ nivel, desde });
  };
  let finDeRango = null; // { desde, nivel }: al acabar un "entre … y …" se vuelve al nivel anterior
  marcas.forEach((marca, i) => {
    const inicio = marca.index + marca[0].length;
    const segmento = t.slice(inicio, marcas[i + 1]?.index ?? t.length);
    // "Persiste el oleaje …" ya está presente al emitirse: una hora que venga después es de lo que sigue.
    const persiste = i === 0 && /persist/.test(t.slice(0, marca.index));
    const m = persiste ? null : RE_MOMENTO.exec(segmento);
    const nivel = marca[0] === 'condiciones normales' ? 'normal' : marca[0];
    if (!m) {
      if (i > 0) rechazar(`Nivel "${marca[0]}" sin momento de inicio`);
      agregar(nivel, instanteLima(emision, 0)); // "Persiste el oleaje …": ya presente al emitirse
      return;
    }
    const posicion = inicio + m.index;
    const fecha = resolver([m[3], m[4]], posicion);
    const desde = instanteLima(fecha, HORA_PARTE[m[2]]);
    if (finDeRango && desde > finDeRango.desde) agregar(finDeRango.nivel, finDeRango.desde);
    finDeRango = null;
    const previo = linea[linea.length - 1]?.nivel;
    agregar(nivel, desde);
    if (m[1] !== 'entre') return;
    const resto = segmento.slice(m.index + m[0].length);
    const fin = RE_FIN_DE_RANGO.exec(resto);
    if (!fin || !previo) rechazar('Rango de horas que no entiendo');
    const finPosicion = posicion + m[0].length;
    const fechaFin = fin[3] ? resolver([fin[2], fin[3]], finPosicion) : fin[2] ? resolverSemana(fin[2], fecha) : fecha;
    const horaFin = HORA_PARTE[fin[1]] + DURA_PARTE;
    const hasta = horaFin === 24 ? instanteLima(sumarDias(fechaFin, 1), 0) : instanteLima(fechaFin, horaFin);
    if (hasta <= desde) rechazar('Rango de horas al revés');
    finDeRango = { desde: hasta, nivel: previo };
  });
  if (finDeRango) agregar(finDeRango.nivel, finDeRango.desde);
  return linea;
}

// "con intermitencias de fuerte el jueves 24 y decreciendo a …": un solo día, con su número. Lo que siga debe ser el fin
// de la frase o el cambio siguiente; con otra fecha ("el jueves 24 y viernes 25") no se reconoce.
const RE_INTERMITENCIA_DE_UN_DIA = new RegExp(
  `^ (?:durante )?(?:el )?(?:${SEMANA} )?(\\d{1,2})\\b(?: de [a-z]+\\b)?\\s*(?:$|[.;]|,?\\s*(?:[ye] )?[a-z]+(?:ando|iendo)(?:se)?\\b)`);

// { desde, hasta } de ese día, sin empezar antes que el nivel anterior; null si no se reconoce o la fecha no cuadra.
function diaDeIntermitencia(segmento, desdeAnterior, emision) {
  const m = RE_INTERMITENCIA_DE_UN_DIA.exec(segmento);
  if (!m) return null;
  let fecha;
  try {
    fecha = resolverDia(Number(m[2]), m[1] ?? null, emision);
  } catch {
    return null;
  }
  const inicio = instanteLima(fecha, 0);
  const hasta = instanteLima(sumarDias(fecha, 1), 0);
  return hasta > desdeAnterior ? { fecha, desde: inicio > desdeAnterior ? inicio : desdeAnterior, hasta } : null;
}

// "Persistencia de oleaje ligero ... incrementando a moderado desde la noche del mismo día y
// decreciendo a ligero desde la tarde del viernes 09 de octubre" -> línea de tiempo de niveles.
// Devuelve null si la cláusula no menciona niveles de oleaje.
export function parsearLinea(clausula, emision) {
  const t = sinTildes(clausula);
  const marcas = [...t.matchAll(RE_NIVEL)];
  if (marcas.length === 0) return null;
  if (RE_NARRATIVA.test(t)) return parsearNarrativa(t, emision, clausula);
  const linea = [];
  let fechaPrevia = null;
  let volver = null; // al acabar una intermitencia de un solo día se vuelve al nivel anterior
  marcas.forEach((marca, i) => {
    const segmentoDe = (k) => t.slice(marcas[k].index + marcas[k][0].length, marcas[k + 1]?.index ?? t.length);
    const segmento = segmentoDe(i);
    let m = momentoDeInicio(segmento);
    // "incrementando a moderado, con intermitencia de fuerte, desde la tarde del viernes 08": la hora
    // llega después de la intermitencia y vale para los dos niveles.
    if (!m && i + 1 < marcas.length && /^\W*con intermiten/.test(segmento)) m = momentoDeInicio(segmentoDe(i + 1));
    let fecha;
    let hora = 0;
    let desde;
    if (!m) {
      const antes = t.slice(Math.max(0, marca.index - 40), marca.index);
      if (i === 0) {
        fecha = emision; // "Persistencia de oleaje ligero": ya presente al emitirse el aviso
      } else if (/intermiten/.test(antes)) {
        const anterior = linea[linea.length - 1];
        const dia = diaDeIntermitencia(segmento, anterior.desde, emision);
        // "ligero con intermitencia de moderado": sin fecha, se asume moderado todo el periodo
        // (lado seguro: nivelEn toma el último punto con la misma hora de inicio).
        fecha = dia?.fecha ?? null;
        desde = dia?.desde ?? anterior.desde;
        if (dia) volver = { nivel: anterior.nivel, desde: dia.hasta, despuesDe: i };
      } else {
        throw new AvisoNoEntendido(`Nivel "${marca[0]}" sin momento de inicio: "${clausula}"`);
      }
    } else {
      if (m[1]) hora = HORA_PARTE[m[1]];
      if (m[3]) fecha = resolverDia(Number(m[3]), m[2] ?? null, emision);
      else if (m[2]) fecha = resolverSemana(m[2], fechaPrevia ?? emision);
      else fecha = fechaPrevia ?? emision; // "del mismo día" o solo "desde la tarde"
    }
    if (fecha !== null) fechaPrevia = fecha;
    desde ??= instanteLima(fecha, hora);
    if (volver && volver.despuesDe < i) {
      if (desde > volver.desde) linea.push({ nivel: volver.nivel, desde: volver.desde });
      volver = null;
    }
    if (linea.length && desde < linea[linea.length - 1].desde) {
      throw new AvisoNoEntendido(`Línea de tiempo desordenada: "${clausula}"`);
    }
    linea.push({ nivel: marca[0] === 'condiciones normales' ? 'normal' : marca[0], desde });
  });
  if (volver) linea.push({ nivel: volver.nivel, desde: volver.desde });
  return linea;
}

function leerLimites(etiqueta) {
  const t = sinTildes(etiqueta)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^litoral \w+ \((?:zona )?|^litoral \w+ zona /, '')
    .replace(/^\(?zona /, '')
    .replace(/^.*?(?=al sur de )/, ''); // "Arribo Al sur de Salaverry…" (errata del DHN en 36-26)
  const m = t.match(/^(al sur de |de )?([a-z ]+?) hasta ([a-z ]+?)\)?$/);
  if (!m) throw new AvisoNoEntendido(`No entiendo el tramo: "${etiqueta}"`);
  return { desde: m[2].trim(), hasta: m[3].trim(), desdeExclusivo: m[1] === 'al sur de ' };
}

// "Estos oleajes estarán presentes en nuestro litoral hasta el viernes 26 de junio" -> '2026-06-26'.
function leerHorizonte(texto, emision, validoTitulo) {
  const m = sinTildes(texto).match(/presentes en nuestro litoral hasta (?:el )?(?:[a-z]+ )?(\d{1,2}) de ([a-z]+)(?: del? (\d{4}))?/);
  if (!m || !MESES[m[2]]) return null;
  const anio = m[3] ? Number(m[3]) : Number(validoTitulo.slice(0, 4));
  let fecha = fechaIso(anio, MESES[m[2]], m[1]);
  if (!m[3] && fecha < emision) fecha = fechaIso(anio + 1, MESES[m[2]], m[1]); // cruce de año
  return fecha;
}

// La nota final ("Nota: Clasificación del estado de mar…") define los niveles con frases como "hasta el
// doble de sus condiciones normales": no es pronóstico y no debe leerse como tramo.
function sinNota(texto) {
  const i = sinTildes(texto).search(/nota\s*:?\s*clasificacion/);
  return i === -1 ? texto : texto.slice(0, i);
}

// Viñeta: "a)" o cualquier símbolo (el portal entrega "?" por un problema de codificación; si lo
// corrigen puede aparecer "▪", "•" o un glifo privado de Wingdings).
const RE_TRAMO = /^\s*(?:(?:[a-z][).]|o(?=\s)|[^\p{L}\p{N}\s])\s*|(?=(?:al sur de|litoral)\b))(.+?):\s*(.*)$/iu;
const PARECE_TRAMO = /(al sur de|zona de|litoral)\b.*\bhasta\b/;
const MENCIONA_NIVEL = /\b(ligero|moderado|fuerte)\b/;

export function parseAviso({ titulo, texto, id = null }) {
  const numero = numeroDeTitulo(titulo)?.numero;
  if (!numero) throw new AvisoNoEntendido(`Sin número de aviso en "${titulo}"`);
  const { validoDesde, validoHasta: validoTitulo } = leerValidez(titulo);
  const emitidoEn = leerEmision(texto, validoDesde);

  const tramos = [];
  for (const linea of sinNota(texto).split('\n')) {
    const m = linea.match(RE_TRAMO);
    if (!m) {
      const t = sinTildes(linea);
      if (PARECE_TRAMO.test(t) && MENCIONA_NIVEL.test(t)) {
        // Un tramo con niveles que no sabemos leer jamás se descarta en silencio: la playa podría
        // quedar con el nivel de un tramo más ancho (verde sin respaldo).
        throw new AvisoNoEntendido(`Línea de tramo no reconocida: "${linea.trim()}"`);
      }
      continue;
    }
    const niveles = parsearLinea(m[2], emitidoEn);
    if (!niveles) continue; // encabezado sin niveles (p. ej. "Litoral Centro (...):")
    const limites = leerLimites(m[1]);
    tramos.push({ nombre: m[1].trim(), ...limites, linea: niveles });
  }
  if (tramos.length === 0) throw new AvisoNoEntendido('No encontré ningún tramo con niveles de oleaje');

  // El título a veces queda corto (24-26: "del 21 al 23" pero pronostica hasta el 24 y dice "presentes hasta
  // el viernes 26"): el aviso rige hasta el último de esos tres momentos.
  const ultimoPunto = tramos.flatMap((t) => t.linea).map((p) => p.desde.slice(0, 10)).sort().pop();
  const validoHasta = [validoTitulo, leerHorizonte(texto, emitidoEn, validoTitulo), ultimoPunto]
    .filter(Boolean)
    .sort()
    .pop();

  const luna = texto.match(/fase lunar de ([^,.]+?)(?: orbitando|[,.])/i);
  return {
    numero,
    emitidoEn,
    validoDesde,
    validoHasta,
    url: id
      ? `https://www.dhn.mil.pe/portal/avisos-especiales/${id}`
      : 'https://www.dhn.mil.pe/portal/avisos-especiales',
    tramos,
    faseLunar: luna ? luna[1].trim() : null,
    textoCrudo: texto,
  };
}
