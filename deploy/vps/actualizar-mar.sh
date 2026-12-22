#!/usr/bin/env bash
# Mar desde Open-Meteo -> data/mar/<playa>.json -> _site/. Lo lanza el cron de PayHub cada 15 minutos (ver README.md);
# job/run-mar.js solo consulta cuando la copia tiene casi 3 horas. No depende del DHN.
# En la misma vuelta, job/run-grifos.js hace lo propio con los precios de los grifos -> data/grifos.json,
# job/run-temp-mar.js con la temperatura del mar -> data/temp-mar.json y job/run-orilla.js con la de IMARPE -> data/orilla.json.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$RAIZ"
export PATH="/usr/local/bin:/usr/bin:/bin"

# Una sola corrida del mar a la vez.
exec 8>/tmp/boletin-olas-mar.lock
if ! flock -n 8; then
  exit 0
fi

# Si uno falla, se conserva su copia anterior, los demás siguen y la siguiente vuelta lo reintenta.
estado=0
nice -n 10 /usr/bin/node job/run-mar.js || estado=$?
nice -n 10 /usr/bin/node job/run-grifos.js || estado=$?
nice -n 10 /usr/bin/node job/run-temp-mar.js || estado=$?
nice -n 10 /usr/bin/node job/run-orilla.js || estado=$?

# Se arma el sitio solo si las copias publicadas están atrasadas (también si falló una publicación anterior).
# El candado es el mismo de actualizar.sh y solo se toma para armar, no durante la consulta.
armar=0
diff -rq data/mar _site/data/mar >/dev/null 2>&1 || armar=1
for f in grifos.json temp-mar.json orilla.json; do
  if [ -f "data/$f" ] && ! cmp -s "data/$f" "_site/data/$f"; then armar=1; fi
done
if [ "$armar" -eq 1 ]; then
  flock -w 120 /tmp/boletin-olas.lock nice -n 10 /usr/bin/node scripts/build-site.mjs
fi
exit "$estado"
