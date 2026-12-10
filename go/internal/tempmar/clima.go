package tempmar

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

// GenerarClima escribe la temperatura "habitual" del mar por zona y día del año (media 1991–2020 de NOAA OISST,
// suavizada ±7 días). Se corre una vez; el clima no cambia de un día para otro. Escribe tras cada zona y salta las que
// ya están: si NOAA falla a medias, se vuelve a lanzar.
func GenerarClima(ctx context.Context, cliente *http.Client, zonas []Zona, destino string) error {
	var salida struct {
		Fuente string                     `json:"fuente"`
		Zonas  map[string]json.RawMessage `json:"zonas"`
	}
	if comun.LeerJSON(destino, &salida) != nil || salida.Zonas == nil {
		salida.Fuente, salida.Zonas = "NOAA OISST v2.1, media 1991-2020", map[string]json.RawMessage{}
	}
	var fallidas []string
	for _, z := range zonas {
		if salida.Zonas[z.ID] != nil {
			log.Printf("%s: ya estaba", z.ID)
			continue
		}
		filas, err := historico(ctx, cliente, z)
		if err != nil {
			fallidas = append(fallidas, z.ID)
			log.Printf("%s: falló (%v)", z.ID, err)
			continue
		}
		if salida.Zonas[z.ID], err = comun.JSON(suavizar(filas), ""); err != nil {
			return err
		}
		b, err := comun.JSON(salida, "")
		if err != nil {
			return err
		}
		if err := comun.Escribir(destino, b); err != nil {
			return err
		}
		log.Printf("%s: %d días leídos", z.ID, len(filas))
	}
	if len(fallidas) > 0 {
		return fmt.Errorf("faltan: %s. Vuelve a ejecutarlo", strings.Join(fallidas, ", "))
	}
	log.Printf("clima-mar.json completo: %d zonas.", len(zonas))
	return nil
}

func historico(ctx context.Context, cliente *http.Client, z Zona) ([]dia, error) {
	var filas []dia
	for a := 1991; a <= 2020; a += 5 {
		tanda, err := pedirCelda(ctx, cliente, z.Lat, z.Lon, fmt.Sprintf("%d-01-01", a), fmt.Sprintf("%d-12-31", a+4), 5*time.Second)
		if err != nil {
			return nil, err
		}
		filas = append(filas, tanda...)
	}
	return filas, nil
}

// suavizar da la media de cada día del año (0 a 365) con una ventana de ±7 días; null donde no hay datos.
func suavizar(filas []dia) []*float64 {
	var suma, n [366]float64
	for _, f := range filas {
		t, err := time.Parse(time.DateOnly, f.fecha)
		if err != nil {
			continue
		}
		suma[t.YearDay()-1] += f.sst
		n[t.YearDay()-1]++
	}
	serie := make([]*float64, 366)
	for i := range serie {
		total, cuantos := 0.0, 0.0
		for d := -7; d <= 7; d++ {
			k := (i + d + 366) % 366
			if media := suma[k] / n[k]; !math.IsNaN(media) { // sin datos: 0/0
				total += media
				cuantos++
			}
		}
		if cuantos > 0 {
			v := comun.Redondear(total/cuantos, 1)
			serie[i] = &v
		}
	}
	return serie
}
