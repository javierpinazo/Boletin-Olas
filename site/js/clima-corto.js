// Lo esencial del clima del modelo para la tarjeta cerrada: "UV 9 · Lluvia 0,6 mm". Recibe resumenClima(). La temperatura
// ya está en el recuadro "Aire"; las horas, la categoría del UV y la sensación quedan para el detalle.
export function lineaCorta({ uv, niebla, lluvia }) {
  return [
    uv && `UV ${uv.valor}`,
    niebla && niebla.tipo,
    lluvia && `Lluvia ${String(lluvia.mm).replace('.', ',')} mm`,
  ].filter(Boolean).join(' · ');
}
