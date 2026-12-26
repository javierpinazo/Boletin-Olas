# Pendientes

Actualizado el 2026-12-25.

## 1. Temperatura en la orilla (IMARPE): publicada, falta verla en un celular

Publicada en la VPS el 2026-12-21 (commit `c791aad`, en `main` y en GitHub). Se revisa cada 3 h.

- [x] Pasar la rama `imarpe-orilla` a `main` y subir `main`.
- [x] Actualizar la VPS con `deploy/vps/actualizar-codigo.sh`.
- [x] Comprobar que `https://olaspaddle.duckdns.org/data/orilla.json` responde con la fecha de la medición: boletín N° 351,
      medido el 2026-12-16, 11 estaciones.
- [ ] Verla en un celular: "Temperatura del mar" → "Medido en la orilla". La versión nueva sale en la segunda apertura, y
      solo aparece si alguna de tus playas está a 30 km o menos de una estación.

Detalles en `deploy/vps/README.md`, sección "Temperatura en la orilla, de IMARPE".

## 2. Enviar el correo a SENAMHI

La VPS no conecta con `www.senamhi.gob.pe`; mientras tanto, los avisos y el pronóstico se leen desde el celular.

- [ ] Confirmar en la web de SENAMHI el correo de atención. `atencionalciudadano@senamhi.gob.pe` sale de un documento suyo,
      sin verificar que siga vigente.
- [ ] Completar lo que está entre corchetes y enviarlo. La IP de la VPS no se escribe aquí porque el repositorio es público.
- [ ] Anotar aquí la fecha de envío y la respuesta. Como acceso a la información pública, el plazo es de hasta 10 días hábiles.

> **Asunto:** Solicitud de acceso desde un servidor a los avisos y pronósticos públicos de www.senamhi.gob.pe
>
> Estimados señores de SENAMHI:
>
> Soy [nombre completo], DNI [número]. Desarrollo Boletín Olas (https://olaspaddle.duckdns.org), una página gratuita que
> ayuda a deportistas y bañistas a decidir si es seguro entrar al mar en 44 playas del Perú. Muestra sus avisos
> meteorológicos y pronósticos, citando a SENAMHI como fuente.
>
> Nuestro servidor no logra conectarse a www.senamhi.gob.pe: la conexión se agota sin respuesta. Desde una conexión
> doméstica en el Perú, la misma página abre con normalidad. El servidor sí accede a idesep.senamhi.gob.pe.
>
> Les solicito una de estas opciones:
>
> 1. Permitir el acceso desde la dirección IP [IP de la VPS] a las páginas públicas de avisos meteorológicos y de
>    pronóstico por localidad.
> 2. Indicarnos si existe un servicio de datos (API, WFS, RSS o similar) con los avisos vigentes y su zona de cobertura.
>    En el geoservidor de IDESEP, las capas de avisos que consultamos están vacías o corresponden a 2020.
>
> Haríamos como máximo una consulta cada 30 minutos por página y guardaríamos una copia, de modo que el número de usuarios
> no aumente la carga de sus servidores. Si tienen condiciones de uso o un límite distinto, los respetaremos.
>
> Agradeceré que deriven este mensaje al área correspondiente. Quedo atento a su respuesta.
>
> Atentamente,
> [Nombre completo]
> [Correo] · [Teléfono]

## 3. Implementar la versión en Go

Escrita y comparada con Node en la rama `version-go`, ya en GitHub. Producción sigue en Node. Lo que falta está al inicio
de `go/README.md`, en esa rama.

- [ ] Portar a Go la lectura de IMARPE (`job/orilla.js` y `job/pdf-texto.js`), que se hizo después.
- [ ] Pasar a Go los arreglos del 2026-12-21, que ya están en Node: grifos, temperatura del mar y orilla cada 3 h con su propia hora
      (hoy solo a las 6:00, en `leerAccesorios`); días del precio en fecha de Lima, y Excel del año en curso (`urlEVPC` lleva
      `/2026/` escrito, así que dejaría de actualizarse el 1 de enero).
- [ ] Completar las pruebas de esa lista e instalarla en la VPS en el puerto 8092, junto a la actual.

## 4. Revisar los precios de los grifos en enero de 2027

Osinergmin abre una carpeta por año. La app ya busca la de 2027 y, mientras no exista, usa la de 2026.

- [ ] En los primeros días de enero, comprobar que los grifos sigan con precios de hoy o de ayer. Si se quedan atrás, ver si
      Osinergmin cambió el nombre del archivo o la carpeta (`urlEvpc`, en `job/grifos.js`).

## 5. Horarios en los resúmenes: publicados, falta verlos en un celular

Publicados en la VPS el 2026-12-25 (commit `fc94ccc`, en `main` y en GitHub). El lector de Go tiene el mismo cambio en la
rama `version-go`. Diseño en `docs/superpowers/specs/2026-12-25-tramos-por-hora-design.md`.

- [x] Pasar `olas-por-horas` a `main`, subirla y actualizar la VPS con `deploy/vps/actualizar-codigo.sh`.
- [ ] Verlo en un celular. La versión nueva sale en la segunda apertura.

## 6. Osinergmin no acepta conexiones desde la VPS

Desde el 2026-12-24, cerca de las 21:00, rechaza a la VPS y a los 12 servidores de otros países con que se probó; desde el
Perú el archivo se descarga bien. La app conserva los últimos precios, dice su antigüedad y reintenta cada 15 min.

- [ ] El lunes 28, comprobar si volvió: `generadoEn` en `https://olaspaddle.duckdns.org/data/grifos.json`.
- [ ] Si sigue cerrado, decidir si una PC en el Perú descarga el archivo y envía los precios, y escribir a Osinergmin.

## Publicado el 2026-12-21

- [x] Precios de los grifos cada 3 h, sin depender de la hora del DHN, y "precio de hoy" contado en fecha de Lima (`b5bf3d1`).
- [x] Temperatura del mar por satélite revisada cada 3 h (`3784a34`).
- [x] Excel de los grifos según el año en curso (`56898b9`).
- [x] Temperatura en la orilla, de IMARPE, cada 3 h (`c791aad`).
