# Despliegue en la VPS PayHub (olas.veripago.pe)

Sigue `VPS-DIRECTRICES-DESPLIEGUE.md`, con **una desviación documentada**: el job corre en el **host con Node 22**
(ya instalado en `/usr/bin/node`), no en Docker. Motivo: es un script de unos segundos cada hora, no un servicio
residente, y el disco estaba al 81 % (una imagen `node:22-alpine` sumaría ~150 MB). No abre puertos: nginx del host
sirve una carpeta estática.

```
n8n (contenedor, red veripago_payhub)
  └─ Cada hora ──SSH──▶ 172.18.0.1:22 (host) ── llave con comando forzado ──▶ actualizar.sh
                                                  ├─ node job/run.js         → data/dhn.json
                                                  └─ node scripts/build-site → /opt/boletin-olas/_site
nginx del host  olas.veripago.pe ──▶ root /opt/boletin-olas/_site
cron cada 15 min ──▶ actualizar-mar.sh ──▶ Open-Meteo ──▶ data/mar/<playa>.json ──▶ _site
navegador ──▶ lee esas copias de la VPS (no consulta Open-Meteo)
```

## Archivos

| Archivo | Para qué |
|---|---|
| `actualizar.sh` | Lectura horaria del DHN + armar el sitio. Lo ejecuta n8n. Una sola corrida a la vez (`flock`). |
| `actualizar-codigo.sh` | Actualiza el código (`git pull --ff-only` + pruebas + build). **A mano**, nunca desde n8n. |
| `nginx-olas.veripago.pe.conf` | Server block (solo GET/HEAD, CSP, `no-cache`). |
| `n8n-boletin-olas.json` | Flujo: Cada hora → SSH → ¿falló? → marcar ejecución fallida. |
| `n8n-boletin-olas-avisos.json` | Flujo de error: avisarte (conecta tu Telegram/correo en el último nodo). |

## Instalación (una vez)

1. **Disco y RAM** antes de empezar (checklist §9.8): `df -h /` y `free -h`; el disco debe estar bajo el 75 %.
2. **Código:** `git clone https://github.com/javierpinazo/Boletin-Olas.git /opt/boletin-olas` (repo público, sin credenciales).
3. **Primera corrida a mano:** `/opt/boletin-olas/deploy/vps/actualizar.sh` debe terminar con `OK …` y dejar
   `/opt/boletin-olas/_site/data/dhn.json`.
4. **DNS:** registro `A` de `olas.veripago.pe` hacia la IP de la VPS (lo creas tú donde administras `veripago.pe`).
5. **nginx** (como root/sudo):
   ```bash
   sudo cp /opt/boletin-olas/deploy/vps/nginx-olas.veripago.pe.conf /etc/nginx/sites-available/olas.veripago.pe
   sudo ln -s /etc/nginx/sites-available/olas.veripago.pe /etc/nginx/sites-enabled/olas.veripago.pe
   sudo nginx -t && sudo systemctl reload nginx
   sudo /opt/certbot-venv/bin/certbot --nginx -d olas.veripago.pe     # TLS con el certbot del host
   ```
6. **Llave SSH para n8n** (solo puede ejecutar `actualizar.sh`, sin shell ni reenvío de puertos):
   ```bash
   ssh-keygen -t ed25519 -N '' -C 'n8n-boletin-olas' -f ~/.ssh/n8n-boletin-olas
   { printf 'command="/opt/boletin-olas/deploy/vps/actualizar.sh",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding '; cat ~/.ssh/n8n-boletin-olas.pub; } >> ~/.ssh/authorized_keys
   cat ~/.ssh/n8n-boletin-olas        # cópiala a la credencial de n8n y luego bórrala del servidor
   shred -u ~/.ssh/n8n-boletin-olas
   ```
7. **n8n:** Credentials → *SSH* (tipo clave privada): host `172.18.0.1`, puerto `22`, usuario `PayHub`, la llave del
   paso anterior. Importa `n8n-boletin-olas.json`, elige esa credencial en el nodo SSH, **Execute workflow** para probar
   y activa el flujo. Importa también `n8n-boletin-olas-avisos.json` y, en *Settings* del flujo principal,
   elígelo como *Error Workflow*.

## Operación

- **Actualizar el código:** `ssh PayHub@servidor /opt/boletin-olas/deploy/vps/actualizar-codigo.sh`. Si el cambio afecta a
  los datos de `data/` (p. ej. su formato), ejecuta después `/opt/boletin-olas/deploy/vps/actualizar.sh`: si no, no se
  regeneran hasta el cron del día siguiente o hasta que el dato del DHN tenga 3 h.
- **Ver que funciona:** `curl -s https://olas.veripago.pe/data/dhn.json | head -3` y mira `generadoEn` (debe ser de hace
  menos de una hora). La propia página avisa con un banner amarillo si los datos pasan de 3 h.
- **Si el DHN no responde:** el script falla, n8n marca la ejecución como fallida y el sitio sigue sirviendo el último
  `dhn.json`. No hay que hacer nada.
- **Quitarlo:** desactivar el flujo en n8n, borrar la línea de `authorized_keys` que dice `n8n-boletin-olas`, y
  `sudo rm /etc/nginx/sites-enabled/olas.veripago.pe && sudo systemctl reload nginx`.

## Estado y notas (2026-10-10)

- DNS: `olas` (A → IP de la VPS) en Cloudflare, con proxy. Certificado emitido con el certbot del host
  (vence el 2027-01-08; lo renueva el cron diario ya existente).
- Cloudflare va por delante: tras un despliegue (`actualizar-codigo.sh`) puede tardar unos minutos en llegar la
  versión nueva a todos los navegadores; con **Ctrl+F5** se fuerza. Los datos (`data/dhn.json`) van con `no-store`.
- Mientras el flujo de n8n no esté activo, `dhn.json` solo se actualiza al ejecutar `actualizar.sh` o
  `actualizar-codigo.sh` a mano, y la página mostrará el banner de "datos del DHN con más de 3 horas".

## Dominio (2026-10-13)

La página responde en **https://olaspaddle.duckdns.org** (DuckDNS, registro A → IP de la VPS; certificado con el
certbot del host). `olas.veripago.pe` redirige (301) al nuevo. Config en `nginx-olaspaddle.duckdns.org.conf`
(copia de la plantilla con el nombre cambiado; el HTTPS lo añadió certbot). Copia del server block anterior en
`/home/PayHub/olas.veripago.pe.nginx.bak` (servidor).

## Actualización de datos (2026-10-30) — sustituye al flujo horario de n8n

Reglas: (1) al abrir la página, `site/js/app.js` pide `GET /api/actualizar`; (2) el servicio `boletin-olas-api`
(`job/servidor.js`, 127.0.0.1:8091, `MemoryMax=150M`) solo lee el DHN y la temperatura del mar si el último dato tiene
**3 h o más** (`job/refresco.js`), y tras un fallo espera 5 min; (3) el cron de `PayHub` corre `actualizar.sh` cada día a las
**6:00 de Lima (11:00 UTC)**. Los flujos de n8n ya no hacen falta. Con una lectura reciente la respuesta es inmediata; si
hay que leer, tarda ~15 s y la página la muestra sola al terminar.
Instalación: `deploy/vps/boletin-olas-api.service` → `/etc/systemd/system/`, `systemctl enable --now boletin-olas-api`;
el bloque `location = /api/actualizar` de `nginx-olaspaddle.duckdns.org.conf` va dentro del server HTTPS.
Registro del cron: `/home/PayHub/boletin-olas-cron.log`.

## Precios de grifos (2026-11-20)

`job/grifos.js` baja el Excel público de Osinergmin "Últimos precios registrados en EVPC" (el registro que alimenta
Facilito; Facilito en sí exige reCAPTCHA y no se lee) y escribe `data/grifos.json`. Corre junto con el DHN en `run.js`
(cron de las 6 a. m.) y, desde el 2026-12-21, cada 3 h con `job/run-grifos.js`, que lanza el cron de 15 minutos de
`actualizar-mar.sh` (no hay que instalar otro) y mira la hora de los propios precios. Si falla, se conserva el archivo anterior. Los grifos favoritos,
el combustible y los tramos de la ruta están en `site/config.json` (`grifos`). Osinergmin abre una carpeta por año: se
lee la del año en curso y, mientras dé 404, la del anterior.

## Temperatura del mar cada 3 h (2026-12-21)

`job/run-temp-mar.js` revisa `data/temp-mar.json` cada 3 h, también desde `actualizar-mar.sh`. NOAA publica un dato por
día, así que una zona leída hace menos de 12 h no se vuelve a pedir, salvo que el satélite vaya atrasado.

## Mar desde el servidor (2026-11-29)

`deploy/vps/actualizar-mar.sh` consulta oleaje, viento, mareas y periodo pico de todo el catálogo. El cron de `PayHub`
lo lanza cada 15 minutos y `job/run-mar.js` solo consulta cuando la copia tiene 2 h 50 min o más (es decir, cada 3 h).
Si falla, conserva la copia y reintenta en la vuelta siguiente. La app avisa si la copia pasa de 3 h y, con más de 4 h,
no muestra nada en verde.

```bash
*/15 * * * * /opt/boletin-olas/deploy/vps/actualizar-mar.sh >> /home/PayHub/boletin-olas-mar.log 2>&1
```

- **Primera vez:** generar las copias (`node job/run-mar.js`) **antes** de publicar la app que las lee.
- **Ver que funciona:** `tail /home/PayHub/boletin-olas-mar.log` y `curl -s https://olaspaddle.duckdns.org/data/mar/yuyos.json | head -c 60`.
- **Licencia:** el plan gratuito de Open-Meteo es solo para uso no comercial.

## Lectura del DHN cada hora (2026-11-30)

Además de la diaria de las 6:00 y la de abrir la página, el cron de `PayHub` lee el DHN cada hora (solo el DHN):

```bash
5 * * * * /opt/boletin-olas/deploy/vps/actualizar.sh --solo-dhn >> /home/PayHub/boletin-olas-cron.log 2>&1
```

Si el DHN publica un aviso que el programa no entiende, `parseError` queda en `true`: la app lo dice, enlaza y muestra
el texto, y no pasa de amarillo (el riesgo real podría ser rojo). Mira en el registro la línea `Aviso no entendido`.

**Solo se procesa si hay novedades:** `job/dhn-novedades.js` compara una huella del título y el texto de los avisos de
oleaje y boletines de sismo (y de la versión del programa que los lee). Sin cambios, no se procesa ni se arma el sitio:
solo se actualiza `generadoEn` (la hora de la comprobación) en `data/dhn.json` y se copia ese archivo a `_site`. En el
registro aparece `DHN sin novedades`.

## SENAMHI desde el celular (2026-12-01)

La VPS **no llega** a SENAMHI (la conexión no se establece), así que no hay tarea en el servidor: el navegador
consulta `www.senamhi.gob.pe` y la CSP de nginx debe permitirlo en `connect-src`. IMARPE tampoco se puede leer desde
la VPS (verificación de Cloudflare).

Para publicar, en este orden:

1. **Primero la CSP.** Mira cuál es el server block activo, guarda una copia y añade `https://www.senamhi.gob.pe` a sus
   `connect-src`. No lo reemplaces por el del repositorio: el activo tiene el HTTPS de certbot. Luego
   `sudo nginx -t && sudo systemctl reload nginx`.
2. `/opt/boletin-olas/deploy/vps/actualizar-codigo.sh`.
3. Verifica la cabecera con `curl -sI https://olaspaddle.duckdns.org/ | grep -i content-security` y prueba en un celular
   con datos móviles: pronóstico, avisos y semáforo. Cloudflare puede tardar unos minutos.

Si el código se publica antes que la CSP, la app dirá que no pudo comprobar los avisos y no mostrará pronóstico.

## Clima del día (2026-12-03)

La copia del mar suma UV, visibilidad, sensación térmica, humedad, lluvia y salida y puesta del sol. La CSP no cambia.
Para publicar:

1. `/opt/boletin-olas/deploy/vps/actualizar-codigo.sh`.
2. Regenerar las copias del mar sin perder las actuales si falla (la tarea solo vuelve a consultar copias de casi 3 h):
   ```bash
   cd /opt/boletin-olas && rm -rf /home/PayHub/mar.bak && cp -a data/mar /home/PayHub/mar.bak && {
     rm -rf data/mar && ./deploy/vps/actualizar-mar.sh && test -f data/mar/yuyos.json \
       || { rm -rf data/mar; cp -a /home/PayHub/mar.bak data/mar; echo "RESTAURADAS las copias anteriores"; }
   }
   ```
   Si dice que restauró, espera unos minutos y repite: `actualizar-mar.sh` no hace nada si el cron tiene el candado.
   Este paso es opcional: sin él, las copias se renuevan solas en menos de 3 h y la app omite lo que falte.
3. Verificar que `https://olaspaddle.duckdns.org/data/mar/yuyos.json` trae `uv` y `visibilidad`, y probar en un
   celular. La versión nueva se ve en la segunda apertura.

## Temperatura en la orilla, de IMARPE (2026-12-10)

`job/orilla.js` lee el Boletín Diario Oceanográfico del repositorio de IMARPE (`repositorio.imarpe.gob.pe`, API pública,
CC BY 4.0) y escribe `data/orilla.json`. Corre al final de `run.js` (lectura diaria) y con `job/run-orilla.js` desde
`actualizar-mar.sh`; pregunta cada 3 h y solo baja el PDF si hay boletín nuevo. Si falla, se conserva el archivo anterior. No hay que instalar nada.

- La web de IMARPE y SIOFEN siguen detrás de la verificación de Cloudflare: no se usan.
- El DNS de la VPS no resuelve ese nombre: `job/orilla.js` trae la IP de respaldo (`IP`). Si IMARPE cambia de servidor, hay
  que actualizarla.
- Su servidor no envía el certificado intermedio: está en `job/certs/`. Si un día falla por el certificado, revisa si IMARPE
  cambió de emisor.
- Llega con varios días de atraso: la app muestra la fecha de la medición y deja de mostrarla a los 15 días.

Para publicar: `actualizar-codigo.sh` y luego `actualizar.sh`. nginx no cambia.
