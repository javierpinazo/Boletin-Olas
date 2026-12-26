# Horarios en los resúmenes: desde qué hora y hasta qué hora

Aprobado el 2026-12-25.

## Por qué

El semáforo se calcula hora por hora, pero los resúmenes mostraban lo peor del día. Con el aviso 56-26 (baja a ligero
"desde la tarde del viernes 25") la app decía "alto" todo el día. Se quiere saber desde qué hora o hasta qué hora se
puede entrar al mar.

## Qué cambia

1. **Resúmenes con horario.** El titular del oleaje del DHN, el banner rojo, las tarjetas y las imágenes para compartir
   dicen el horario y cuentan solo las horas que quedan. Si ya pasó la ventana, se muestra el día completo.
2. **Todos los tramos aptos de cada playa**, de 2 horas o más, cada uno con su color, y qué lo impide en las horas rojas.
3. **Intermitencias con fecha.** "moderado … con intermitencias de fuerte el jueves 24" es fuerte solo el jueves 24;
   después vuelve al nivel anterior. Sin fecha, con varias fechas o con una que no cuadra, vale lo peor todo el periodo.
   El mismo cambio va en el lector de Node y en el de Go.

## Qué no cambia

Los límites de cada deporte, el bloque de "Mejor opción" y la alerta de tsunami, que pone todo en rojo. El color del
bloque del DHN sigue siendo el del peor nivel de las horas que quedan.

## Enfoques

- **Frase con la hora (elegido):** "Medio hasta las 12 h, luego Leve"; "Desde las 15 h".
- Partir el día en mañana y tarde: más simple, pero no dice la hora exacta.
