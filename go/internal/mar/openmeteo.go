// Package mar consulta a Open-Meteo el oleaje, el viento y el clima de las playas y guarda una copia por playa.
package mar

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

const (
	urlMarino = "https://marine-api.open-meteo.com/v1/marine"
	urlViento = "https://api.open-meteo.com/v1/forecast"
	comunes   = "forecast_days=3&timezone=America%2FLima"
)

type Playa struct {
	ID     string  `json:"id"`
	Nombre string  `json:"nombre"`
	Lat    float64 `json:"lat"`
	Lon    float64 `json:"lon"`
}

// Hora es una hora del pronóstico ('2026-10-09T07:00', hora de Lima), con null donde no hay dato. Los nombres y el
// orden son los que lee la página (site/js/mar.js).
type Hora struct {
	Hora        string   `json:"hora"`
	Hs          *float64 `json:"hs"`
	Tp          *float64 `json:"tp"`
	DirOla      *float64 `json:"dirOla"`
	NivelMar    *float64 `json:"nivelMar"`
	VientoKmh   *float64 `json:"vientoKmh"`
	DirViento   *float64 `json:"dirViento"`
	RafagaKmh   *float64 `json:"rafagaKmh"`
	TempAire    *float64 `json:"tempAire"`
	Nubes       *float64 `json:"nubes"`
	SolSeg      *float64 `json:"solSeg"`
	UV          *float64 `json:"uv"`
	Sensacion   *float64 `json:"sensacion"`
	Humedad     *float64 `json:"humedad"`
	Lluvia      *float64 `json:"lluvia"`
	ProbLluvia  *float64 `json:"probLluvia"`
	Visibilidad *float64 `json:"visibilidad"`
	Sale        *string  `json:"sale"`
	Pone        *string  `json:"pone"`
	TpPico      *float64 `json:"tpPico"`
}

type campo struct {
	origen  string
	destino func(*Hora) **float64
}

var camposMar = []campo{
	{"wave_height", func(h *Hora) **float64 { return &h.Hs }},
	{"wave_period", func(h *Hora) **float64 { return &h.Tp }},
	{"wave_direction", func(h *Hora) **float64 { return &h.DirOla }},
	{"sea_level_height_msl", func(h *Hora) **float64 { return &h.NivelMar }},
}

var camposViento = []campo{
	{"wind_speed_10m", func(h *Hora) **float64 { return &h.VientoKmh }},
	{"wind_direction_10m", func(h *Hora) **float64 { return &h.DirViento }},
	{"wind_gusts_10m", func(h *Hora) **float64 { return &h.RafagaKmh }},
	{"temperature_2m", func(h *Hora) **float64 { return &h.TempAire }},
	{"cloud_cover", func(h *Hora) **float64 { return &h.Nubes }},
	{"sunshine_duration", func(h *Hora) **float64 { return &h.SolSeg }},
	{"uv_index", func(h *Hora) **float64 { return &h.UV }},
	{"apparent_temperature", func(h *Hora) **float64 { return &h.Sensacion }},
	{"relative_humidity_2m", func(h *Hora) **float64 { return &h.Humedad }},
	{"precipitation", func(h *Hora) **float64 { return &h.Lluvia }},
	{"precipitation_probability", func(h *Hora) **float64 { return &h.ProbLluvia }},
	{"visibility", func(h *Hora) **float64 { return &h.Visibilidad }},
}

var campoPico = []campo{{"wave_peak_period", func(h *Hora) **float64 { return &h.TpPico }}}

// lugar es la respuesta de Open-Meteo para una coordenada.
type lugar struct {
	Hourly map[string]json.RawMessage `json:"hourly"`
	Daily  struct {
		Time    []string  `json:"time"`
		Sunrise []*string `json:"sunrise"`
		Sunset  []*string `json:"sunset"`
	} `json:"daily"`
}

func (l lugar) horas() ([]string, error) {
	var horas []string
	if err := json.Unmarshal(l.Hourly["time"], &horas); err != nil || horas == nil {
		return nil, errors.New("Respuesta de Open-Meteo sin datos horarios")
	}
	return horas, nil
}

func (l lugar) serie(nombre string) ([]*float64, error) {
	crudo, ok := l.Hourly[nombre]
	if !ok {
		return nil, nil
	}
	var v []*float64
	if err := json.Unmarshal(crudo, &v); err != nil {
		return nil, fmt.Errorf("Open-Meteo: %s: %w", nombre, err)
	}
	for _, x := range v {
		if x != nil && *x == 0 {
			*x = 0 // sin "-0"
		}
	}
	return v, nil
}

// Varias playas en una sola consulta: Open-Meteo admite coordenadas separadas por comas y responde en el mismo orden.
func urlVarias(base string, campos []campo, playas []Playa, extra string) string {
	var lat, lon, nombres []string
	for _, p := range playas {
		lat = append(lat, strconv.FormatFloat(p.Lat, 'f', -1, 64))
		lon = append(lon, strconv.FormatFloat(p.Lon, 'f', -1, 64))
	}
	for _, c := range campos {
		nombres = append(nombres, c.origen)
	}
	return fmt.Sprintf("%s?latitude=%s&longitude=%s&hourly=%s&%s%s",
		base, strings.Join(lat, ","), strings.Join(lon, ","), strings.Join(nombres, ","), comunes, extra)
}

func pedir(ctx context.Context, cliente *http.Client, url string, cuantas int, plazo time.Duration) ([]lugar, error) {
	b, err := comun.Bajar(ctx, cliente, "Open-Meteo", url, plazo)
	if err != nil {
		return nil, err
	}
	if b = bytes.TrimSpace(b); !bytes.HasPrefix(b, []byte("[")) { // una sola playa llega sin lista
		b = slices.Concat([]byte("["), b, []byte("]"))
	}
	var lista []lugar
	if err := json.Unmarshal(b, &lista); err != nil {
		return nil, fmt.Errorf("Open-Meteo: respuesta que no entiendo: %w", err)
	}
	if len(lista) != cuantas {
		return nil, fmt.Errorf("Open-Meteo devolvió %d lugares de %d", len(lista), cuantas)
	}
	return lista, nil
}

// Cargar devuelve las horas de cada playa, sin el periodo pico (2 peticiones en total).
func Cargar(ctx context.Context, cliente *http.Client, playas []Playa, plazo time.Duration) ([][]Hora, error) {
	var mar, viento []lugar
	var errMar, errViento error
	listo := make(chan struct{})
	go func() {
		defer close(listo)
		mar, errMar = pedir(ctx, cliente, urlVarias(urlMarino, camposMar, playas, ""), len(playas), plazo)
	}()
	viento, errViento = pedir(ctx, cliente, urlVarias(urlViento, camposViento, playas, "&daily=sunrise,sunset"), len(playas), plazo)
	<-listo
	if err := errors.Join(errMar, errViento); err != nil {
		return nil, err
	}
	todas := make([][]Hora, len(playas))
	for i := range playas {
		var err error
		if todas[i], err = combinar(mar[i], viento[i]); err != nil {
			return nil, err
		}
	}
	return todas, nil
}

func combinar(mar, viento lugar) ([]Hora, error) {
	porHora := map[string]*Hora{}
	tomar := func(l lugar, campos []campo) error {
		horas, err := l.horas()
		if err != nil {
			return err
		}
		for _, h := range horas {
			if porHora[h] == nil {
				porHora[h] = &Hora{Hora: h}
			}
		}
		for _, c := range campos {
			serie, err := l.serie(c.origen)
			if err != nil {
				return err
			}
			for i, v := range serie[:min(len(serie), len(horas))] {
				*c.destino(porHora[horas[i]]) = v
			}
		}
		return nil
	}
	if err := errors.Join(tomar(mar, camposMar), tomar(viento, camposViento)); err != nil {
		return nil, err
	}
	lista := make([]Hora, 0, len(porHora))
	for _, h := range porHora {
		for i, fecha := range viento.Daily.Time { // salida y puesta del sol: un dato por fecha
			if strings.HasPrefix(h.Hora, fecha) {
				h.Sale, h.Pone = soloHora(viento.Daily.Sunrise, i), soloHora(viento.Daily.Sunset, i)
			}
		}
		lista = append(lista, *h)
	}
	slices.SortFunc(lista, func(a, b Hora) int { return cmp.Compare(a.Hora, b.Hora) })
	return lista, nil
}

// '2026-10-09T05:41' -> '05:41'
func soloHora(lista []*string, i int) *string {
	if i >= len(lista) || lista[i] == nil || len(*lista[i]) < 16 {
		return nil
	}
	s := (*lista[i])[11:16]
	return &s
}

// agregarPico completa el periodo pico (el que se usa en surf). El modelo por defecto no lo trae: se pide al de ECMWF.
func agregarPico(ctx context.Context, cliente *http.Client, playas []Playa, todas [][]Hora, plazo time.Duration) error {
	lista, err := pedir(ctx, cliente, urlVarias(urlMarino, campoPico, playas, "&models=ecmwf_wam025"), len(playas), plazo)
	if err != nil {
		return err
	}
	for i, l := range lista {
		horas, err := l.horas()
		if err != nil {
			continue // esa playa queda sin periodo pico
		}
		serie, err := l.serie(campoPico[0].origen)
		if err != nil {
			return err
		}
		porHora := map[string]*float64{}
		for k, v := range serie[:min(len(serie), len(horas))] {
			porHora[horas[k]] = v
		}
		for k := range todas[i] {
			todas[i][k].TpPico = porHora[todas[i][k].Hora]
		}
	}
	return nil
}
