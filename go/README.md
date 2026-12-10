# Boletín Olas en Go

> **Estado (2026-12-10): pendiente de implementación.** Está escrita y comparada con Node, pero no instalada en la VPS.
> Falta:
>
> - [ ] Ejecutarla en Linux (hasta ahora solo se ha compilado para Linux; se probó en Windows).
> - [ ] Abrir la página servida por Go en un navegador y en un celular.
> - [ ] Ver que las tareas se cumplan a sus horas (solo se probó el arranque).
> - [ ] Probar `clima-mar` con la descarga completa (solo se probó el cálculo).
> - [ ] Instalarla en la VPS en el puerto 8092, comparar unos días y pasar el público (pasos al final).

Todo lo que en este repositorio hace Node (`job/` y `scripts/`), más los scripts de bash, el cron y el servicio de la
VPS, en un solo ejecutable sin librerías externas. La versión de Node sigue siendo la que está en producción; esta
escribe en `go/data/` y `go/_site/`, así que las dos pueden correr a la vez sin pisarse.

La página (`site/`) sigue en JavaScript porque corre en el navegador. Go la usa tal cual.

## Uso

```bash
cd go
go build -o boletin .        # en Windows: go build -o boletin.exe .
./boletin hoy                # lee todo, arma el sitio y abre el navegador
```

| Orden | Reemplaza a |
|---|---|
| `boletin servir -tareas` | nginx para los archivos, `job/servidor.js`, el cron y `deploy/vps/actualizar*.sh` |
| `boletin dhn` / `boletin dhn -solo` | `job/run.js` + `build-site.mjs` / lo mismo con `--solo-dhn` |
| `boletin mar` | `job/run-mar.js` + `actualizar-mar.sh` |
| `boletin sitio` | `scripts/build-site.mjs` |
| `boletin local` / `boletin local -propios` | `scripts/serve.mjs` / lo mismo con `--local` |
| `boletin hoy` | `scripts/hoy.mjs` |
| `boletin valores [id...]` | `scripts/valores-hoy.mjs` |
| `boletin verificar` | `scripts/verificar-catalogo.mjs` |
| `boletin clima-mar` | `scripts/clima-mar.mjs` (escribe en `site/clima-mar.json`) |

`boletin` sin nada muestra las opciones. Con `-tareas`: mar cada 15 min (consulta cada 3 h), DHN cada hora al minuto 5 y
lectura completa a las 6:00 de Lima. Al arrancar se pone al día.

## Dónde está cada cosa

| Carpeta | Qué hace |
|---|---|
| `internal/dhn` | Lee los avisos de oleaje y los boletines de sismo/tsunami |
| `internal/mar` | Oleaje, viento, clima y periodo pico (Open-Meteo) |
| `internal/tempmar` | Temperatura del mar (NOAA; respaldo Open-Meteo) y clima habitual |
| `internal/grifos` | Precios de Osinergmin |
| `internal/sitio` | Arma y sirve `_site/` |
| `internal/tareas` | Orden de las lecturas, horarios, candados y `/api/actualizar` |
| `internal/comun`, `internal/prueba` | Utilidades compartidas; respuestas grabadas para las pruebas |

## Que dé lo mismo que Node

`go test ./...` compara con lo que respondió Node, guardado en `testdata/`. **Mientras convivan las dos versiones, un
cambio en el lector del DHN hay que hacerlo en ambas**; después, rehaz las muestras y vuelve a probar:

```bash
node go/paridad/dhn.mjs        # avisos reales y frases al azar
node go/paridad/fuentes.mjs    # consulta las fuentes reales y graba las respuestas
cd go && go test ./...
```

Los dos aceptan un destino y una cantidad para una comparación más grande (ver el comentario inicial de cada uno). Si
cambias los puntos de `site/js/lugares.js`, la prueba pedirá el mismo cambio en `internal/dhn/lugares.go`.

## Probarla en la VPS, al lado de la actual

La VPS no necesita Go: se compila aquí y se copia el ejecutable.

1. `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o boletin-linux .`
2. Cópialo a `/opt/boletin-olas/go/boletin` y dale permiso de ejecución.
3. Instala `despliegue/boletin-olas-go.service` en `/etc/systemd/system/` y actívalo. Usa el puerto 8092; la de Node, el 8091.
4. Compara unos días `go/data/` con `data/`.
5. Para pasar el público a Go: en el server block de nginx, `location /` pasa a `proxy_pass http://127.0.0.1:8092;` y
   `/api/actualizar` apunta al mismo puerto; quita de ahí las cabeceras que Go ya pone. nginx se queda para el HTTPS.
   Recién entonces se desactivan las líneas del cron y `boletin-olas-api`.

Para volver atrás basta con restaurar el server block y el cron.
