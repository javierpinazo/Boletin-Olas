// Package tempmar obtiene la temperatura del mar: NOAA OISST y, de respaldo, Open-Meteo Marine.
package tempmar

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

// OISST: celdas de 0,25°, un dato por día, vía ERDDAP. Sirve igual para el histórico (clima habitual) y para el dato
// casi actual, así que las dos cifras son comparables.
const baseOISST = "https://coastwatch.pfeg.noaa.gov/erddap/griddap"

type dia struct {
	fecha string
	sst   float64
}

var errPlazo = errors.New("OISST: se acabó el plazo")

// Centro de la celda de 0,25° que contiene la coordenada (los centros caen en .125, .375, .625, .875).
func centroCelda(x float64) float64 { return math.Floor(x*4)/4 + 0.125 }

func num(x float64) string { return strconv.FormatFloat(x, 'f', -1, 64) }

// Espera que se corta si se acaba el plazo.
func dormir(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

// ERDDAP responde 503 cuando está saturado y 404 mientras recarga el dato: se reintenta con espera creciente.
func pedirTexto(ctx context.Context, cliente *http.Client, url string, espera time.Duration) (string, error) {
	var ultimo error
	for intento := 1; intento <= 4 && ctx.Err() == nil; intento++ {
		b, err := comun.Bajar(ctx, cliente, "OISST", url, 280*time.Second)
		if err == nil {
			return string(b), nil
		}
		ultimo = err
		dormir(ctx, espera*time.Duration(intento))
	}
	if ctx.Err() != nil {
		return "", errPlazo
	}
	var estado *comun.ErrorEstado
	if errors.As(ultimo, &estado) && estado.Codigo == http.StatusNotFound {
		return "", nil
	}
	return "", ultimo
}

// pedirCelda pide la serie de una celda; si es tierra (NaN) prueba con las celdas más al oeste (mar adentro). Con
// hasta "" pide los datos recientes, hasta el último publicado.
func pedirCelda(ctx context.Context, cliente *http.Client, lat, lon float64, desde, hasta string, espera time.Duration) ([]dia, error) {
	dataset, fin := "ncdcOisst21Agg_LonPM180", "("+hasta+")"
	if hasta == "" {
		dataset, fin = "ncdcOisst21NrtAgg_LonPM180", "(last)"
	}
	la := num(centroCelda(lat))
	for paso := range 3 {
		lo := num(centroCelda(lon) - 0.25*float64(paso))
		url := fmt.Sprintf("%s/%s.csv?sst%%5B(%s):1:%s%%5D%%5B(0.0):1:(0.0)%%5D%%5B(%s):1:(%s)%%5D%%5B(%s):1:(%s)%%5D",
			baseOISST, dataset, desde, fin, la, la, lo, lo)
		texto, err := pedirTexto(ctx, cliente, url, espera)
		if err != nil {
			return nil, err
		}
		if filas := leerCSV(texto); len(filas) > 0 {
			return filas, nil
		}
	}
	return nil, fmt.Errorf("OISST sin datos de mar para %s,%s", num(lat), num(lon))
}

// Dos líneas de encabezado y luego fecha,profundidad,lat,lon,sst.
func leerCSV(texto string) []dia {
	var filas []dia
	for i, l := range strings.Split(strings.TrimSpace(texto), "\n") {
		c := strings.Split(strings.TrimSpace(l), ",")
		if i < 2 || len(c) < 5 || len(c[0]) < 10 {
			continue
		}
		if v, err := strconv.ParseFloat(c[4], 64); err == nil && !math.IsNaN(v) && !math.IsInf(v, 0) {
			filas = append(filas, dia{c[0][:10], v})
		}
	}
	return filas
}
