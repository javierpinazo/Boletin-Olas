package tempmar

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

// Respaldo: Open-Meteo Marine (promedio diario). Tiene el dato de hoy, pero casi no tiene historial, así que solo se
// usa cuando NOAA OISST falla; el "habitual" sigue saliendo de OISST.
func pedirOpenMeteo(ctx context.Context, cliente *http.Client, lat, lon float64, ahora time.Time) ([]dia, error) {
	url := fmt.Sprintf("https://marine-api.open-meteo.com/v1/marine?latitude=%s&longitude=%s&hourly=sea_surface_temperature&past_days=%d&forecast_days=1&timezone=America%%2FLima",
		num(lat), num(lon), diasDeSerie)
	b, err := comun.Bajar(ctx, cliente, "Open-Meteo", url, 30*time.Second)
	if err != nil {
		return nil, err
	}
	var r struct {
		Hourly struct {
			Time []string   `json:"time"`
			SST  []*float64 `json:"sea_surface_temperature"`
		} `json:"hourly"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return nil, fmt.Errorf("Open-Meteo: respuesta que no entiendo: %w", err)
	}
	suma, n := map[string]float64{}, map[string]float64{}
	for i, t := range r.Hourly.Time {
		if i >= len(r.Hourly.SST) || r.Hourly.SST[i] == nil {
			continue
		}
		if instante, ok := comun.LeerInstante(t + ":00-05:00"); !ok || instante.After(ahora) {
			continue // sin horas futuras
		}
		suma[t[:10]] += *r.Hourly.SST[i]
		n[t[:10]]++
	}
	if len(n) == 0 {
		return nil, fmt.Errorf("Open-Meteo sin temperatura del mar para %s,%s", num(lat), num(lon))
	}
	var filas []dia
	for f := range n {
		filas = append(filas, dia{f, suma[f] / n[f]})
	}
	slices.SortFunc(filas, func(a, b dia) int { return strings.Compare(a.fecha, b.fecha) })
	return filas, nil
}
