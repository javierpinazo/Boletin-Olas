// Perfiles por deporte: qué factores entran en el semáforo de cada uno y con qué umbrales.
// Este es el único archivo que hay que tocar para calibrar un deporte. Lo común a todos (ventana horaria,
// avisos del DHN, tabla de exposición de la ola) sigue en config.json.
// "// propuesto: calibrar" marca los valores que todavía no se han probado en el agua.
// Cada comentario dice dónde acaba el verde y el amarillo; lo que queda fuera del amarillo es rojo.

export const KN = 1.852; // km/h por nudo
export const aNudos = (kmh) => Math.round((kmh / KN) * 10) / 10;

// Viento "de tierra" (terral, offshore): llega a `semiancho` grados o menos de la dirección opuesta a la
// orientación de la playa. dirDesde/dirHasta solo se usan si la playa no tiene orientación.
const RUMBO_TIERRA = { dirDesde: 20, dirHasta: 160, semiancho: 70 };

const SUP = {
  id: 'sup',
  etiqueta: 'Paddle/\u200Bkayak', // el separador invisible deja partirla en dos líneas en pantallas angostas
  // Playas que ve quien todavía no eligió las suyas para este deporte (las de siempre).
  playas: ['yuyos', 'la-punta', 'punta-hermosa', 'san-bartolo'],
  unidad: 'kmh',
  factoresZona: true, // factor de ola y de viento de la zona protegida donde se rema
  escalaMar: true, // titulares "Mar calmo / Mar movido…"
  registro: true, // "¿Cómo estaba el mar hoy?" para calibrar
  reglas: { ola: 'calma', viento: 'terral', rafagas: 'limite', marea: false },
  umbrales: {
    altura: { verde: 0.8, amarillo: 1.3, agitado: 2.0 }, // m
    periodo: { calmoHs: 0.6, verde: 12, amarillo: 14, rojoHs: 0.8 }, // periodo promedio, s
    viento: { verde: 15, amarillo: 25 }, // km/h
    rafagas: { verde: 25, amarillo: 40 }, // km/h
    terral: { ...RUMBO_TIERRA, verde: 8, amarillo: 15 }, // km/h
  },
  avisos: [],
  textos: {
    si: 'sí\nse rema', conCuidado: 'se rema\ncon cuidado', no: 'no\nconviene remar',
    puede: 'se puede remar', ventana: 'de remo', grupo: 'grupo de remo', bloque: 'para remar en mar calmo',
    conviene: 'para mar calmo',
  },
};

const SURF = {
  id: 'surf',
  etiqueta: 'Surf',
  playas: ['punta-hermosa', 'san-bartolo', 'santa-maria-del-mar', 'cerro-azul'],
  unidad: 'kn',
  factoresZona: false,
  escalaMar: false,
  registro: false,
  reglas: { ola: 'rango', viento: 'offshore', rafagas: null, marea: false },
  umbrales: {
    // m, mar afuera (no es la altura de la rompiente). Verde 1 a 2,5; amarillo desde 0,7 y hasta 3.
    olaSurf: { verde: [1, 2.5], amarillo: [0.7, 3] }, // amarillo propuesto: calibrar
    periodoPico: { verde: 12 }, // s: verde si es mayor; si no, amarillo
    offshore: { // nudos
      tierra: { verde: 15, amarillo: 20 }, // propuesto: calibrar
      otro: { verde: 8, amarillo: 15 }, // propuesto: calibrar
    },
    terral: { ...RUMBO_TIERRA },
  },
  avisos: [],
  textos: {
    si: 'sí hay\nsurf', conCuidado: 'surf\ncon reparos', no: 'no hay\nbuen surf',
    puede: 'hay surf', ventana: 'de surf', grupo: 'grupo de surf', bloque: 'para surfear',
  },
};

const VIENTO = {
  id: 'viento',
  etiqueta: 'Viento',
  // En Lima casi no hay horas de viento suficiente: ninguna playa pasó de 1 % en verde en 90 días.
  playas: ['san-bartolo', 'santa-maria-del-mar', 'pucusana', 'cerro-azul'],
  unidad: 'kn',
  factoresZona: false,
  escalaMar: false,
  registro: false,
  reglas: { ola: null, viento: 'rango', rafagas: 'proporcion', marea: false },
  umbrales: {
    rangoViento: { verde: [14, 25], amarillo: [10, 30] }, // nudos; amarillo propuesto: calibrar. De tierra: rojo.
    // Ráfaga dividida entre viento, desde 10 nudos. El modelo da ráfagas típicas de 1,7 veces el viento.
    proporcion: { desde: 10, verde: 1.7, amarillo: 2 }, // propuesto: calibrar
    rafagaMax: { verde: 35, amarillo: 40 }, // nudos; propuesto: calibrar
    terral: { ...RUMBO_TIERRA },
  },
  avisos: [],
  textos: {
    si: 'sí hay\nviento', conCuidado: 'viento\ncon cuidado', no: 'no conviene\nsalir',
    puede: 'hay viento para navegar', ventana: 'de navegación', grupo: 'grupo de kite, windsurf o wing', bloque: 'para navegar con viento',
  },
};

const BUCEO = {
  id: 'buceo',
  etiqueta: 'Buceo',
  playas: ['ancon', 'la-punta', 'pescadores-chorrillos', 'pucusana'],
  unidad: 'kn',
  factoresZona: false,
  escalaMar: false,
  registro: false,
  reglas: { ola: 'maxima', viento: 'terral', rafagas: null, marea: true },
  umbrales: {
    olaMaxima: { verde: 1, amarillo: 1.5 }, // m: verde por debajo de 1; amarillo hasta 1,5 (propuesto: calibrar)
    marea: { horas: 2 }, // verde hasta 2 h antes o después de una bajamar; propuesto: calibrar
    viento: { verde: 22.23, amarillo: 33.34 }, // km/h (12 y 18 nudos); propuesto: calibrar
    terral: { ...RUMBO_TIERRA, verde: 14.82, amarillo: 22.23 }, // km/h (8 y 12 nudos); propuesto: calibrar
  },
  avisos: ['No hay datos de visibilidad en el agua ni de corrientes.', 'La marea es de modelo: aproximada.'],
  textos: {
    si: 'buen día\nbajo el agua', conCuidado: 'bajo el agua,\ncon cuidado', no: 'no conviene\nentrar',
    puede: 'se puede bucear o pescar', ventana: 'de buceo y pesca', grupo: 'grupo de buceo o pesca', bloque: 'para bucear o pescar',
  },
};

// Todo el perfil de nado es propuesto: calibrar.
const NADO = {
  id: 'nado',
  etiqueta: 'Nado',
  playas: ['punta-hermosa', 'san-bartolo', 'ancon', 'pescadores-chorrillos'],
  unidad: 'kn',
  factoresZona: true, // supone la misma zona protegida de remo
  escalaMar: true,
  registro: false,
  reglas: { ola: 'calma', viento: 'terral', rafagas: 'limite', marea: false },
  umbrales: {
    altura: { verde: 0.8, amarillo: 1, agitado: 2.0 }, // m
    periodo: { ...SUP.umbrales.periodo },
    viento: { verde: 18.5, amarillo: 27.78 }, // km/h (menos de 10 nudos; hasta 15)
    rafagas: { ...SUP.umbrales.rafagas },
    terral: { ...SUP.umbrales.terral },
  },
  avisos: ['No hay datos de corrientes ni de calidad sanitaria del agua.'],
  textos: {
    si: 'sí se\npuede nadar', conCuidado: 'se nada\ncon cuidado', no: 'no\nconviene nadar',
    puede: 'se puede nadar', ventana: 'de nado', grupo: 'grupo de nado', bloque: 'para nadar en mar abierto',
    conviene: 'para nadar',
  },
};

export const DEPORTES = { sup: SUP, surf: SURF, viento: VIENTO, buceo: BUCEO, nado: NADO };
export const IDS = Object.keys(DEPORTES);
export const POR_DEFECTO = 'sup';
