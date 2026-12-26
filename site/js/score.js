import { LUGARES } from './lugares.js';
import { DEPORTES, aNudos } from './sports.js';
import { tramosAptos, esOleajeFuerte, fraseOleajeFuerte } from './tramos.js';

export const VERDE = 'verde';
export const AMARILLO = 'amarillo';
export const ROJO = 'rojo';
const ORDEN = { [VERDE]: 0, [AMARILLO]: 1, [ROJO]: 2 };

export const peor = (a, b) => (ORDEN[a] >= ORDEN[b] ? a : b);

const f1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

// Velocidad en la unidad del perfil; por dentro todo está en km/h.
// En nudos con un decimal: los límites se comparan así, y redondear a entero mostraría "14 nudos, falta viento".
export const numeroVelocidad = (kmh, unidad) => (unidad === 'kn' ? f1(aNudos(kmh)) : String(Math.round(kmh)));
const velocidad = (kmh, unidad) => `${numeroVelocidad(kmh, unidad)} ${unidad === 'kn' ? 'nudos' : 'km/h'}`;
const tresColores = (valor, limites) => (valor <= limites.verde ? VERDE : valor <= limites.amarillo ? AMARILLO : ROJO);

// ---------- Factores por hora ----------

export function colorAltura(hs, u) {
  if (hs <= u.altura.verde) return { color: VERDE, texto: `Olas de ${f1(hs)} m` };
  if (hs <= u.altura.amarillo) return { color: AMARILLO, texto: `Olas de ${f1(hs)} m, algo altas`, corto: 'Mucha ola' };
  return { color: ROJO, texto: `Olas de ${f1(hs)} m, demasiado altas`, corto: 'Mucha ola' };
}

// Surf: la ola tiene que estar dentro de un rango; fuera de él puede faltar o sobrar.
export function colorOlaSurf(hs, u) {
  const { verde, amarillo } = u.olaSurf;
  const texto = `Olas de ${f1(hs)} m`;
  if (hs >= verde[0] && hs <= verde[1]) return { color: VERDE, texto };
  const color = hs >= amarillo[0] && hs <= amarillo[1] ? AMARILLO : ROJO;
  if (hs < verde[0]) return { color, texto: `${texto}, ${color === ROJO ? 'muy ' : ''}poca ola`, corto: 'Poca ola' };
  return { color, texto: `${texto}, ${color === ROJO ? 'demasiado ' : ''}grandes`, corto: 'Mucha ola' };
}

// Surf: periodo pico; donde el modelo no lo da se usa el promedio, que sale más corto (más exigente).
export function colorPeriodoSurf(dato, u) {
  const conPico = !sinDato(dato.tpPico);
  const tp = conPico ? dato.tpPico : dato.tp;
  const texto = conPico ? `Periodo pico de ${f1(tp)} s` : `Periodo de ${f1(tp)} s (promedio, sin dato pico)`;
  if (tp > u.periodoPico.verde) return { color: VERDE, texto };
  return { color: AMARILLO, texto: `${texto}, corto`, corto: 'Periodo corto' };
}

// Buceo, snorkel y pesca: cuanta menos ola, mejor.
export function colorOlaMaxima(hs, u) {
  const texto = `Olas de ${f1(hs)} m`;
  if (hs < u.olaMaxima.verde) return { color: VERDE, texto };
  if (hs <= u.olaMaxima.amarillo) return { color: AMARILLO, texto: `${texto}, algo altas`, corto: 'Mucha ola' };
  return { color: ROJO, texto: `${texto}, demasiado altas`, corto: 'Mucha ola' };
}

export function colorMarea(hora, mareas, u) {
  const bajas = (mareas ?? []).filter((m) => m.tipo === 'bajamar');
  if (!bajas.length) return { color: AMARILLO, texto: 'Sin dato de marea para esta hora', corto: 'Sin datos' };
  const cerca = bajas.find((m) => Math.abs(hora - m.hora) <= u.marea.horas);
  if (cerca) return { color: VERDE, texto: `Cerca de la bajamar de las ${cerca.hora} h` };
  return { color: AMARILLO, texto: 'Lejos de la marea baja', corto: 'Lejos de marea baja' };
}

// Escala descriptiva del mar por altura de ola. El rojo queda reservado para lo muy alto (más de
// `altura.agitado`), el tsunami o el oleaje Alto del DHN; el naranja es el tramo intermedio.
export const ETIQUETA_GRADO = {
  calmo: 'Mar calmo', algo: 'Mar con algo de olas', movido: 'Mar movido', agitado: 'Mar muy agitado',
};
export const COLOR_GRADO = { calmo: VERDE, algo: AMARILLO, movido: 'naranja', agitado: ROJO };
const ORDEN_GRADO = ['calmo', 'algo', 'movido', 'agitado'];

export function gradoMar(hs, u) {
  if (hs <= u.altura.verde) return 'calmo';
  if (hs <= u.altura.amarillo) return 'algo';
  if (hs <= u.altura.agitado) return 'movido';
  return 'agitado';
}

export function colorPeriodo(tp, hs, u) {
  const p = u.periodo;
  if (hs <= p.calmoHs) return { color: VERDE, texto: `Periodo de ${f1(tp)} s` };
  if (tp > p.amarillo && hs > p.rojoHs) {
    return { color: ROJO, texto: `Mar de fondo largo (${f1(tp)} s) con rompiente fuerte en orilla`, corto: 'Periodo largo' };
  }
  if (tp > p.verde) return { color: AMARILLO, texto: `Periodo largo (${f1(tp)} s), rompiente en orilla`, corto: 'Periodo largo' };
  return { color: VERDE, texto: `Periodo de ${f1(tp)} s` };
}

// Diferencia angular mínima entre dos rumbos (0–180°).
const diferenciaAngular = (a, b) => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
};

// Terral: el viento sale de tierra y empuja mar adentro. Con la orientación de la playa (hacia dónde mira
// el mar, en grados) la tierra queda en orientacion + 180; sin ella se usa el rango global del config.
export function esTerral(dirViento, u, orientacion) {
  if (orientacion === undefined || orientacion === null) {
    return dirViento >= u.terral.dirDesde && dirViento <= u.terral.dirHasta;
  }
  return diferenciaAngular(dirViento, orientacion + 180) <= u.terral.semiancho;
}

// Cuánto de la ola de la celda llega a una playa según de dónde viene: de frente (la ola viene desde el
// mar hacia el que mira la playa) entera; de costado o de espaldas, menos. Sin datos, 1 (no corrige).
export function factorExposicion(dirOla, orientacion, u) {
  if (sinDato(dirOla) || orientacion === undefined || orientacion === null) return 1;
  const d = diferenciaAngular(dirOla, orientacion);
  return u.exposicionOla.find((t) => d <= t.hasta)?.factor ?? 1;
}

export function colorRafaga(kmh, u, unidad) {
  const texto = `Ráfagas de ${velocidad(kmh, unidad)}`;
  const color = tresColores(kmh, u.rafagas);
  if (color === VERDE) return { color, texto };
  return { color, texto: color === ROJO ? `${texto}, peligrosas` : texto, corto: 'Ráfagas fuertes' };
}

export function colorViento(kmh, dirViento, u, orientacion, unidad) {
  let color = tresColores(kmh, u.viento);
  let texto = `Viento de ${velocidad(kmh, unidad)}`;
  let corto = 'Mucho viento';
  if (esTerral(dirViento, u, orientacion)) {
    const colorTerral = tresColores(kmh, u.terral);
    if (ORDEN[colorTerral] > ORDEN[color]) color = colorTerral;
    if (colorTerral !== VERDE) {
      texto = `Viento terral de ${velocidad(kmh, unidad)} (empuja mar adentro)`;
      corto = 'Viento de tierra';
    }
  }
  return color === VERDE ? { color, texto } : { color, texto, corto };
}

// Surf: el viento de tierra ordena la ola y se tolera más fuerte que el de otros lados.
export function colorVientoSurf(kmh, dirViento, u, orientacion) {
  const deTierra = esTerral(dirViento, u, orientacion);
  const color = tresColores(aNudos(kmh), deTierra ? u.offshore.tierra : u.offshore.otro);
  const texto = `Viento ${deTierra ? 'de tierra ' : ''}de ${velocidad(kmh, 'kn')}`;
  return color === VERDE ? { color, texto } : { color, texto, corto: 'Mucho viento' };
}

// Kite, windsurf y wing: hace falta viento dentro de un rango, y nunca de tierra (aleja de la orilla).
export function colorVientoRango(kmh, dirViento, u, orientacion) {
  if (esTerral(dirViento, u, orientacion)) {
    return { color: ROJO, texto: `Viento de tierra de ${velocidad(kmh, 'kn')} (aleja de la orilla)`, corto: 'Viento de tierra' };
  }
  const nudos = aNudos(kmh);
  const texto = `Viento de ${velocidad(kmh, 'kn')}`;
  const { verde, amarillo } = u.rangoViento;
  if (nudos >= verde[0] && nudos <= verde[1]) return { color: VERDE, texto };
  const color = nudos >= amarillo[0] && nudos <= amarillo[1] ? AMARILLO : ROJO;
  const falta = nudos < verde[0];
  return { color, texto: `${texto}, ${falta ? 'falta viento' : 'demasiado fuerte'}`, corto: falta ? 'Falta viento' : 'Mucho viento' };
}

// Ráfagas para deportes de viento: pesan su fuerza y cuánto se despegan del viento sostenido.
export function colorRafagaProporcion(rafagaKmh, vientoKmh, u) {
  const rafaga = aNudos(rafagaKmh);
  const viento = aNudos(vientoKmh);
  const texto = `Ráfagas de ${velocidad(rafagaKmh, 'kn')}`;
  const porMaximo = tresColores(rafaga, u.rafagaMax);
  const porProporcion = viento < u.proporcion.desde ? VERDE : tresColores(rafaga / viento, u.proporcion);
  const color = peor(porMaximo, porProporcion);
  if (color === VERDE) return { color, texto };
  const detalle = ORDEN[porProporcion] >= ORDEN[porMaximo] ? 'muy irregulares frente al viento' : 'peligrosas';
  return { color, texto: `${texto}, ${detalle}`, corto: 'Ráfagas fuertes' };
}

const NIVEL_A_COLOR = { normal: VERDE, ligero: VERDE, moderado: AMARILLO, fuerte: ROJO, 'muy fuerte': ROJO };

export function colorDhn(nivel) {
  if (nivel === null || nivel === undefined) {
    return { color: AMARILLO, texto: 'Sin dato del DHN para esta hora' };
  }
  const color = NIVEL_A_COLOR[nivel] ?? AMARILLO;
  return { color, texto: `Oleaje ${nivel} según el DHN` };
}

// ---------- Aviso del DHN: tramo de la playa y nivel en un instante ----------

// Un tramo contiene la playa si queda entre su límite sur ("hasta", inclusivo) y su límite norte
// ("desde", exclusivo cuando dice "al sur de"). Gana el tramo más angosto. null si no hay.
export function tramoParaPlaya(playa, aviso) {
  if (!aviso) return null;
  const lat = playa.latTramo ?? playa.lat;
  let mejor = null;
  let anchoMejor = Infinity;
  for (const tramo of aviso.tramos) {
    const norte = LUGARES[tramo.desde];
    const sur = LUGARES[tramo.hasta];
    if (norte === undefined || sur === undefined) continue;
    const dentroNorte = tramo.desdeExclusivo ? lat < norte : lat <= norte;
    if (dentroNorte && lat >= sur && norte - sur < anchoMejor) {
      mejor = tramo;
      anchoMejor = norte - sur;
    }
  }
  return mejor;
}

// Nivel vigente en `instante` ('YYYY-MM-DDTHH:MM:SS-05:00', comparable como texto).
// null si el aviso ya venció.
export function nivelEn(tramo, aviso, instante) {
  if (instante > `${aviso.validoHasta}T23:59:59-05:00`) return null;
  let nivel = 'normal';
  for (const punto of tramo.linea) {
    if (punto.desde <= instante) nivel = punto.nivel;
  }
  return nivel;
}

// 'ok' | 'ausente' | 'obsoleto' | 'errorParseo'
export function estadoDhn(dhn, ahoraMs, u) {
  if (!dhn) return 'ausente';
  if (ahoraMs - Date.parse(dhn.generadoEn) > u.horasMaxDhn * 3600 * 1000) return 'obsoleto';
  if (dhn.parseError) return 'errorParseo';
  return 'ok';
}

// ---------- Evaluación de una hora ----------

const sinDato = (n) => n === null || n === undefined || Number.isNaN(n);

// Cada regla devuelve las razones de la hora según el perfil; un dato que el perfil no usa no cuenta.
const faltante = (factor, texto) => ({ factor, color: AMARILLO, texto, corto: 'Sin datos' });

function razonesOla(dato, perfil, u) {
  const regla = perfil.reglas.ola;
  if (!regla) return [];
  if (sinDato(dato.hs) || (regla === 'calma' && sinDato(dato.tp))) {
    return [faltante('oleaje', 'Sin dato de oleaje para esta hora')];
  }
  if (regla === 'maxima') return [{ factor: 'altura', ...colorOlaMaxima(dato.hs, u) }];
  if (regla === 'rango') {
    return [
      { factor: 'altura', ...colorOlaSurf(dato.hs, u) },
      sinDato(dato.tpPico) && sinDato(dato.tp)
        ? faltante('periodo', 'Sin dato de periodo para esta hora')
        : { factor: 'periodo', ...colorPeriodoSurf(dato, u) },
    ];
  }
  return [{ factor: 'altura', ...colorAltura(dato.hs, u) }, { factor: 'periodo', ...colorPeriodo(dato.tp, dato.hs, u) }];
}

function razonViento(dato, perfil, u, orientacion) {
  if (sinDato(dato.vientoKmh) || sinDato(dato.dirViento)) return faltante('viento', 'Sin dato de viento para esta hora');
  const regla = perfil.reglas.viento;
  if (regla === 'offshore') return { factor: 'viento', ...colorVientoSurf(dato.vientoKmh, dato.dirViento, u, orientacion) };
  if (regla === 'rango') return { factor: 'viento', ...colorVientoRango(dato.vientoKmh, dato.dirViento, u, orientacion) };
  return { factor: 'viento', ...colorViento(dato.vientoKmh, dato.dirViento, u, orientacion, perfil.unidad) };
}

function razonesRafagas(dato, perfil, u) {
  const regla = perfil.reglas.rafagas;
  // En 'limite' las ráfagas solo cuentan si la fuente las trae (el campo existe); si existe pero vino vacío,
  // amarillo. En 'proporcion' son parte central del perfil: sin ellas, amarillo.
  if (!regla || (regla === 'limite' && !('rafagaKmh' in dato))) return [];
  if (sinDato(dato.rafagaKmh)) return [faltante('rafagas', 'Sin dato de ráfagas para esta hora')];
  if (regla === 'limite') return [{ factor: 'rafagas', ...colorRafaga(dato.rafagaKmh, u, perfil.unidad) }];
  if (sinDato(dato.vientoKmh)) return [];
  return [{ factor: 'rafagas', ...colorRafagaProporcion(dato.rafagaKmh, dato.vientoKmh, u) }];
}

export function evaluarHora(dato, ctx) {
  const { umbrales: u, nivelDhn, estado, tsunamiAlerta, orientacion, mareas, marViejo, perfil = DEPORTES.sup } = ctx;
  const razones = [];
  if (tsunamiAlerta) {
    razones.push({ factor: 'tsunami', color: ROJO, texto: 'Alerta de sismo/tsunami del DHN', corto: 'Tsunami' });
  }
  razones.push(...razonesOla(dato, perfil, u));
  razones.push(razonViento(dato, perfil, u, orientacion));
  razones.push(...razonesRafagas(dato, perfil, u));
  if (perfil.reglas.marea) razones.push({ factor: 'marea', ...colorMarea(Number(dato.hora.slice(11, 13)), mareas, u) });
  let dhn = colorDhn(nivelDhn);
  if (estado !== 'ok' && dhn.color === VERDE) {
    dhn = { color: AMARILLO, texto: 'Sin aviso DHN reciente, revisa dhn.mil.pe' };
  }
  razones.push({ factor: 'dhn', ...dhn, corto: 'Aviso DHN' });
  if (marViejo) razones.push({ factor: 'mar', color: AMARILLO, texto: 'Datos del mar de hace más de 4 horas', corto: 'Datos antiguos' });
  const color = razones.reduce((c, r) => peor(c, r.color), VERDE);
  return { hora: dato.hora, color, razones, dato, nivelDhn };
}

// Color de una cifra o barra. SUP conserva el de siempre (`clasico`); los demás deportes usan el peor color que esos
// factores tengan en el semáforo de las horas mostradas, para que nada se vea verde si el semáforo no lo está.
export function colorSegunPerfil(perfil, horas, factores, clasico) {
  if (perfil.id === 'sup') return clasico;
  const colores = horas.flatMap((h) => h.razones).filter((r) => factores.includes(r.factor)).map((r) => r.color);
  return colores.length ? colores.reduce(peor) : 'neutro';
}

// ---------- Evaluación de una playa en un día ----------

function rachas(horas, aceptable) {
  const salida = [];
  let inicio = null;
  horas.forEach((h, i) => {
    if (aceptable(h)) {
      if (inicio === null) inicio = i;
    } else if (inicio !== null) {
      salida.push([inicio, i - 1]);
      inicio = null;
    }
  });
  if (inicio !== null) salida.push([inicio, horas.length - 1]);
  return salida;
}

const horaDe = (iso) => Number(iso.slice(11, 13));

function mejorRacha(horas, aceptable, minHoras) {
  let mejor = null;
  for (const [a, b] of rachas(horas, aceptable)) {
    if (b - a + 1 < minHoras) continue;
    if (!mejor || b - a > mejor[1] - mejor[0]) mejor = [a, b];
  }
  return mejor;
}

// horasCrudas: [{hora:'2026-10-09T06:00', hs, tp, vientoKmh, dirViento}], ya filtradas a la ventana.
// Open-Meteo da la ola de su celda de mar abierto; en la zona tranquila donde se rema suele ser bastante
// menor. `playa.factorOla` (config.json, 1 si falta) la corrige; la ola original queda en `hsModelo`.
// Además, si la ola llega de costado o de espaldas a la playa (orientación), solo llega una parte.
// Donde un solo factor no alcanza (Yuyos, junto a un espigón), `playa.factorOlaDhn` da uno por nivel del DHN;
// `sinDato` es el precavido, para cuando no se puede saber el nivel.
export function factorOlaEn(playa, nivel) {
  const porNivel = playa.factorOlaDhn;
  if (!porNivel) return playa.factorOla ?? 1;
  return porNivel[nivel] ?? porNivel.sinDato;
}

function corregirOla(dato, factorOla, orientacion, u) {
  if (sinDato(dato.hs)) return dato;
  const exposicion = factorExposicion(dato.dirOla, orientacion, u);
  const factor = factorOla * exposicion;
  if (factor === 1) return dato;
  return {
    ...dato,
    hsModelo: dato.hs,
    hs: Math.round(dato.hs * factor * 100) / 100,
    ...(exposicion < 1 ? { exposicion } : {}),
  };
}

// El modelo da el viento y las ráfagas de una celda de varios km (a menudo tierra adentro); en la playa suelen
// ser menores. `playa.factorViento` (config.json o aprendido de tus salidas; 1 si falta) los corrige.
// El valor original queda en vientoModelo / rafagaModelo. Un dato faltante sigue faltando.
function corregirViento(dato, factor) {
  if (factor === 1) return dato;
  const escala = (v) => (sinDato(v) ? v : Math.round(v * factor * 10) / 10);
  const corregido = { ...dato };
  if (!sinDato(dato.vientoKmh)) {
    corregido.vientoModelo = dato.vientoKmh;
    corregido.vientoKmh = escala(dato.vientoKmh);
  }
  if ('rafagaKmh' in dato && !sinDato(dato.rafagaKmh)) {
    corregido.rafagaModelo = dato.rafagaKmh;
    corregido.rafagaKmh = escala(dato.rafagaKmh);
  }
  return corregido;
}

// Texto de por qué una hora no es verde: la(s) razón(es) de su peor color.
export function motivoHora(hora) {
  if (hora.color === VERDE) return '';
  return [...new Set(hora.razones.filter((r) => r.color === hora.color).map((r) => r.texto))].join(' · ');
}

export function evaluarPlayaDia({
  playa, horasCrudas: horasDelModelo, aviso, dhn, ahoraMs, config, tsunamiAlerta = false, perfil = DEPORTES.sup, mareas, marViejo,
}) {
  const u = { ...config.umbrales, ...perfil.umbrales };
  // Los factores describen la zona protegida de remo: los deportes de mar abierto usan el modelo tal cual.
  const zona = perfil.factoresZona;
  const factorOla = zona ? playa.factorOla ?? 1 : 1;
  const factorViento = zona ? playa.factorViento ?? 1 : 1;
  const estDhn = estadoDhn(dhn, ahoraMs, u);
  const tramo = aviso ? tramoParaPlaya(playa, aviso) : null;
  // Para elegir el factor de ola: con el DHN al día y sin aviso vigente en esa fecha, el oleaje se toma como
  // normal (el semáforo sigue sin pasar de amarillo). Con datos del DHN con problemas no hay nivel.
  const nivelParaFactor = (dato) => (estDhn === 'ok' && tramo ? nivelEn(tramo, aviso, `${dato.hora}:00-05:00`) ?? 'normal' : null);
  const horasCrudas = horasDelModelo.map((dato) => corregirViento(
    corregirOla(dato, zona ? factorOlaEn(playa, nivelParaFactor(dato)) : 1, playa.orientacion, u), factorViento));
  const notas = [];
  if (marViejo) notas.push('El mar se consultó hace más de 4 horas: nada se muestra en verde.');
  if (estDhn === 'ausente') notas.push('No hay datos del DHN: el semáforo no puede pasar de amarillo.');
  if (estDhn === 'obsoleto') notas.push('Los datos del DHN están desactualizados: tope amarillo.');
  if (estDhn === 'errorParseo') notas.push('No pude leer el último aviso del DHN: tope amarillo, revisa el texto original.');
  if (aviso && !tramo) notas.push('Esta playa no aparece en los tramos del aviso del DHN: tope amarillo.');
  if (aviso && tramo && horasCrudas.some((h) => `${h.hora}:00-05:00` > `${aviso.validoHasta}T23:59:59-05:00`)) {
    const [, mes, dia] = aviso.validoHasta.split('-');
    notas.push(`El último aviso del DHN venció el ${dia}/${mes}: tope amarillo hasta que haya uno nuevo.`);
  }

  const horas = horasCrudas.map((dato) => {
    let nivelDhn = null;
    if (aviso && tramo) nivelDhn = nivelEn(tramo, aviso, `${dato.hora}:00-05:00`);
    return evaluarHora(dato, {
      umbrales: u, nivelDhn, estado: aviso && tramo ? estDhn : 'ausente', tsunamiAlerta, orientacion: playa.orientacion, perfil, mareas, marViejo,
    });
  });

  const min = u.bloqueMinHoras;
  const estado = horas.length === 0 ? 'sin-horas' : horas.length < min ? 'pocas-horas' : 'ok';
  const verde = mejorRacha(horas, (h) => h.color === VERDE, min);
  const apto = mejorRacha(horas, (h) => h.color !== ROJO, min);
  const rango = verde ?? apto;
  let bloque = null;
  let color = ROJO;
  if (rango) {
    color = verde ? VERDE : AMARILLO;
    bloque = {
      desde: horaDe(horas[rango[0]].hora),
      hasta: horaDe(horas[rango[1]].hora) + 1,
      color,
    };
  }

  let motivo;
  if (bloque) {
    const siguiente = horas[rango[1] + 1];
    motivo = `${color === VERDE ? 'Verde' : 'Amarillo'} ${bloque.desde}–${bloque.hasta} h`;
    if (siguiente && siguiente.color !== VERDE) {
      const r = siguiente.razones.filter((x) => x.color !== VERDE).sort((a, b) => ORDEN[b.color] - ORDEN[a.color])[0];
      motivo += `. Luego: ${r.texto.toLowerCase()}`;
    }
    if (color === AMARILLO) {
      const r = horas[rango[0]].razones.find((x) => x.color === AMARILLO);
      if (r) motivo += `. ${r.texto}`;
    }
  } else if (estado === 'sin-horas') {
    motivo = 'No quedan horas dentro de la ventana de este día';
  } else if (estado === 'pocas-horas') {
    motivo = `Queda menos de ${min} horas dentro de la ventana`;
  } else {
    const roja = horas.flatMap((h) => h.razones).find((x) => x.color === ROJO);
    motivo = roja ? `No apto: ${roja.texto.toLowerCase()}` : `No hay ${min} horas seguidas aptas`;
  }

  const alturas = horas.map((h) => h.dato.hs).filter((v) => !sinDato(v));
  const hsMedia = alturas.length ? alturas.reduce((a, b) => a + b, 0) / alturas.length : null;
  const dhnAlto = horas.some(esOleajeFuerte);

  // Qué limita el día: el factor del peor color que más veces aparece entre las horas. Sirve para no decir
  // "Mar calmo" en verde cuando lo que impide remar es el viento o las ráfagas. En los deportes sin escala del
  // mar es el titular, así que el tsunami y el oleaje fuerte del DHN van primero.
  const peorColor = horas.reduce((c, h) => peor(c, h.color), VERDE);
  const cuenta = new Map();
  if (peorColor !== VERDE) {
    for (const h of horas) {
      for (const r of h.razones) if (r.color === peorColor) cuenta.set(r.factor, (cuenta.get(r.factor) ?? 0) + 1);
    }
  }
  let [factorLimitante] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!perfil.escalaMar && horas.length > 0) {
    if (tsunamiAlerta) factorLimitante = 'tsunami';
    else if (dhnAlto) factorLimitante = 'dhn';
  }
  const razonLimitante = horas.flatMap((h) => h.razones).find((r) => r.factor === factorLimitante && r.color === peorColor);
  // `corto` (el titular) solo lo necesitan los deportes sin escala del mar.
  const limitante = factorLimitante
    ? { factor: factorLimitante, color: peorColor, ...(perfil.escalaMar ? {} : { corto: razonLimitante?.corto }) }
    : null;

  let grado = null;
  let causa;
  if (!perfil.escalaMar) {
    causa = razonLimitante?.texto ?? motivo;
  } else {
    grado = hsMedia === null ? null : gradoMar(hsMedia, u);
    if (horas.length > 0 && (tsunamiAlerta || dhnAlto)) grado = 'agitado';
    if (tsunamiAlerta) causa = 'Alerta de sismo/tsunami del DHN';
    else if (dhnAlto) causa = `Oleaje Alto según el DHN ${fraseOleajeFuerte(horas)}`.trim();
    else if (hsMedia !== null && hsMedia > u.altura.verde) {
      const delModelo = horas.map((h) => h.dato.hsModelo ?? h.dato.hs).filter((v) => !sinDato(v));
      const modeloMedia = delModelo.reduce((a, b) => a + b, 0) / delModelo.length;
      const { conviene } = perfil.textos;
      causa = factorOla === 1
        ? `Olas de ${f1(hsMedia)} m según el modelo; ${conviene} conviene menos de ${f1(u.altura.verde)} m`
        : `Olas de ${f1(hsMedia)} m en tu zona (modelo: ${f1(modeloMedia)} m); ${conviene} conviene menos de ${f1(u.altura.verde)} m`;
    } else causa = motivo;
  }

  return { playa, horas, bloque, tramos: tramosAptos(horas, min), color, estado, motivo, notas, tramo: tramo?.nombre ?? null, hsMedia, grado, causa, factorOla, factorViento, limitante };
}

// Playa para la que Open-Meteo no respondió: sin semáforo.
export function resultadoSinMar(playa) {
  return {
    playa, horas: [], bloque: null, color: ROJO, estado: 'sin-mar', hsMedia: null, grado: null, causa: null,
    motivo: 'No pude obtener el mar ahora', notas: [], tramo: null,
  };
}

// Qué titular mostrar: sin mar en ninguna playa, ya no quedan horas suficientes, la mejor playa,
// o "ninguna apta" (hay horas y el mar no da para remar).
export function estadoDia(resultados) {
  const conMar = resultados.filter((r) => r.estado !== 'sin-mar');
  if (conMar.length === 0) return { tipo: 'sin-mar' };
  const mejor = mejorPlaya(conMar);
  if (mejor) return { tipo: 'mejor', mejor };
  if (conMar.every((r) => r.estado === 'sin-horas' || r.estado === 'pocas-horas')) return { tipo: 'sin-horas' };
  // Sin bloque apto: se describe el mar de la playa que está en mejor grado, no se "juzga".
  const representante = conMar
    .filter((r) => r.grado)
    .sort((a, b) => ORDEN_GRADO.indexOf(a.grado) - ORDEN_GRADO.indexOf(b.grado) || (a.hsMedia ?? Infinity) - (b.hsMedia ?? Infinity))[0]
    // Sin escala del mar: la playa cuyo factor limitante es menos grave.
    ?? conMar.filter((r) => r.limitante?.corto).sort((a, b) => ORDEN[a.limitante.color] - ORDEN[b.limitante.color])[0];
  return {
    tipo: 'ninguna',
    grado: representante?.grado ?? null,
    causa: representante?.causa ?? null,
    limitante: representante?.limitante ?? null,
  };
}

// Alerta de oleaje del DHN (fuerte / muy fuerte) en alguna hora evaluada de alguna playa.
export function alertaOleaje(resultados) {
  const niveles = new Set(resultados.flatMap((r) => r.horas.map((h) => h.nivelDhn)));
  if (niveles.has('muy fuerte')) return { nivel: 'muy fuerte' };
  if (niveles.has('fuerte')) return { nivel: 'fuerte' };
  return null;
}

export function mejorPlaya(resultados) {
  const candidatas = resultados.filter((r) => r.bloque);
  candidatas.sort(
    (a, b) =>
      ORDEN[a.color] - ORDEN[b.color] ||
      b.bloque.hasta - b.bloque.desde - (a.bloque.hasta - a.bloque.desde) ||
      a.bloque.desde - b.bloque.desde,
  );
  return candidatas[0] ?? null;
}

// ---------- Tsunami ----------

// Por cada evento (28-2026) vale el boletín de mayor versión. Hay alerta si alguno de esos
// boletines, de las últimas 24 h, no declara "no genera tsunami en el litoral peruano".
export function evaluarTsunami(boletines, ahoraMs) {
  const ultimos = new Map();
  for (const b of boletines ?? []) {
    const clave = b.evento ?? b.numero;
    const previo = ultimos.get(clave);
    if (!previo || b.version > previo.version) ultimos.set(clave, b);
  }
  // Sin fechaLocal vale vistoEn (cuándo lo vio el job); sin ninguna de las dos, cuenta como reciente.
  const referencia = (b) => Date.parse(b.fechaLocal ?? b.vistoEn ?? '') || ahoraMs;
  const recientes = [...ultimos.values()].filter((b) => ahoraMs - referencia(b) <= 24 * 3600 * 1000);
  const alerta = recientes.find((b) => b.generaTsunamiEnPeru);
  if (alerta) return { estado: 'alerta', boletin: alerta };
  if (recientes.length) {
    recientes.sort((a, b) => referencia(b) - referencia(a));
    return { estado: 'informativo', boletin: recientes[0] };
  }
  return { estado: 'ninguno', boletin: null };
}

// ---------- Oleaje anómalo del DHN en lenguaje llano: Leve / Medio / Alto ----------

const ORDEN_NIVEL = ['normal', 'ligero', 'moderado', 'fuerte', 'muy fuerte'];
export const ETIQUETA_NIVEL = {
  normal: 'Normal', ligero: 'Leve', moderado: 'Medio', fuerte: 'Alto', 'muy fuerte': 'Alto (muy fuerte)',
};

function segmentosDelDia(tramo, aviso, fecha, ventana, desdeHora) {
  const segmentos = [];
  for (let h = desdeHora; h < ventana.horaFin; h++) {
    const nivel = nivelEn(tramo, aviso, `${fecha}T${String(h).padStart(2, '0')}:00:00-05:00`);
    const ultimo = segmentos[segmentos.length - 1];
    if (ultimo && ultimo.nivel === nivel) ultimo.hasta = h + 1;
    else segmentos.push({ desde: h, hasta: h + 1, nivel });
  }
  return segmentos;
}

// "Medio hasta las 12 h, luego Leve" / "Leve de 6 a 19 h" / "Sin aviso vigente del DHN".
export function textoSegmentos(segmentos) {
  const etiqueta = (n) => (n === null ? 'Sin aviso vigente del DHN' : ETIQUETA_NIVEL[n]);
  if (segmentos.length === 1) {
    const s = segmentos[0];
    return s.nivel === null ? etiqueta(null) : `${etiqueta(s.nivel)} de ${s.desde} a ${s.hasta} h`;
  }
  return segmentos
    .map((s, i) => (i === segmentos.length - 1 ? etiqueta(s.nivel) : `${etiqueta(s.nivel)} hasta las ${s.hasta} h`))
    .join(', luego ');
}

// Nivel del aviso del DHN a lo largo de la ventana de `fecha`, agrupando las playas que comparten
// tramo. null si no hay aviso. No usa datos del mar: es solo lo que dice el DHN.
// `desdeHora`: la hora actual si es hoy, para contar solo lo que queda. Pasada la ventana, el día completo.
export function resumenOleajeDia({ aviso, playas, fecha, ventana, desdeHora = ventana.horaInicio }) {
  if (!aviso) return null;
  const desde = desdeHora >= ventana.horaFin ? ventana.horaInicio : Math.max(desdeHora, ventana.horaInicio);
  const grupos = new Map();
  for (const playa of playas) {
    const tramo = tramoParaPlaya(playa, aviso);
    const clave = tramo?.nombre ?? null;
    if (!grupos.has(clave)) {
      const segmentos = tramo ? segmentosDelDia(tramo, aviso, fecha, ventana, desde) : [];
      const niveles = segmentos.map((s) => s.nivel).filter((n) => n !== null);
      grupos.set(clave, {
        tramo: clave,
        playas: [],
        segmentos,
        nivelMax: niveles.length ? niveles.reduce((a, b) => (ORDEN_NIVEL.indexOf(b) > ORDEN_NIVEL.indexOf(a) ? b : a)) : null,
        texto: tramo ? textoSegmentos(segmentos) : 'Esta playa no aparece en los tramos del aviso',
      });
    }
    grupos.get(clave).playas.push(playa.nombre);
  }
  return { grupos: [...grupos.values()] };
}

// Titular y chip cuando no hay un bloque apto. Con olas bajas ("calmo" / "algo") pero un factor de viento
// que lo impide, se dice la causa y se usa SU color: nunca un "Mar calmo" en verde si no se puede remar.
// Si el problema es la ola (movido / agitado), manda la escala del mar.
const LIMITANTE_TITULO = {
  rafagas: 'ráfagas peligrosas', viento: 'viento fuerte', periodo: 'periodo largo', dhn: 'aviso del DHN',
  tsunami: 'alerta de tsunami', oleaje: 'faltan datos del mar', mar: 'datos del mar antiguos',
};
const LIMITANTE_CHIP = {
  rafagas: 'Ráfagas', viento: 'Viento', periodo: 'Periodo largo', dhn: 'Aviso DHN',
  tsunami: 'Tsunami', oleaje: 'Sin datos', mar: 'Datos antiguos',
};

export function describirSinBloque(grado, limitante) {
  // Deportes sin escala del mar: se nombra directamente lo que limita.
  if (!grado) {
    const corto = limitante?.corto ?? 'Sin bloque apto';
    return { color: limitante?.color ?? ROJO, titulo: corto, chip: corto };
  }
  const olasBajas = grado === 'calmo' || grado === 'algo';
  if (olasBajas && limitante && LIMITANTE_TITULO[limitante.factor]) {
    return {
      color: limitante.color,
      titulo: `${ETIQUETA_GRADO[grado]}, pero ${LIMITANTE_TITULO[limitante.factor]}`,
      chip: LIMITANTE_CHIP[limitante.factor],
    };
  }
  return { color: COLOR_GRADO[grado], titulo: ETIQUETA_GRADO[grado], chip: ETIQUETA_GRADO[grado] };
}
