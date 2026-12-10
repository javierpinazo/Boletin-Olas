package tempmar

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/prueba"
)

func TestIgualQueNode(t *testing.T) {
	f := prueba.Leer(t)
	ahora, _ := comun.LeerInstante(f.Ahora)
	var zonas []Zona
	for _, z := range f.Zonas {
		zonas = append(zonas, Zona{z.ID, z.Lat, z.Lon})
	}
	sinNoaa := prueba.Cliente(func(url string) (prueba.Respuesta, error) {
		if r, ok := f.Respuestas[url]; ok && !strings.Contains(url, "noaa") {
			return r, nil
		}
		return prueba.Respuesta{}, errors.New("apagado")
	})
	for nombre, c := range map[string]struct {
		quiero string
		d      func() (*Datos, error)
	}{
		"con NOAA": {f.TempMar, func() (*Datos, error) {
			return construir(context.Background(), f.Cliente(), zonas, nil, ahora, time.Millisecond, time.Minute)
		}},
		"con el respaldo": {f.TempMarRespaldo, func() (*Datos, error) {
			return construir(context.Background(), sinNoaa, zonas, nil, ahora, time.Millisecond, time.Minute)
		}},
	} {
		d, err := c.d()
		if err != nil {
			t.Fatalf("%s: %v", nombre, err)
		}
		if b, _ := comun.JSON(d, ""); string(b) != c.quiero {
			t.Errorf("%s:\n  node: %.500s\n  go:   %.500s", nombre, c.quiero, b)
		}
	}
	t.Logf("%d zonas iguales", len(zonas))
}

func TestAtrasoYConservacion(t *testing.T) {
	ahora := time.Date(2026, 12, 10, 15, 0, 0, 0, time.UTC)
	zona := []Zona{{"callao", -12.05, -77.3}}
	csv := func(fecha, sst string) string {
		return "time,zlev,latitude,longitude,sst\nUTC,m,d,d,C\n" + fecha + "T12:00:00Z,0.0,-12.125,-77.375," + sst + "\n"
	}
	meteo := func(fecha string) string {
		return fmt.Sprintf(`{"hourly":{"time":["%sT03:00","%sT04:00"],"sea_surface_temperature":[20.0,21.1]}}`, fecha, fecha)
	}
	viejo := func(fecha, fuente string, hace time.Duration) map[string]*Medida {
		return map[string]*Medida{"callao": {Fecha: fecha, Actual: 19, Fuente: fuente, LeidoEn: comun.Iso(ahora.Add(-hace))}}
	}
	for nombre, c := range map[string]struct {
		noaa, meteo string // "" = falla
		previo      map[string]*Medida
		fuente      string // "" = error
		actual      float64
		pide        bool
	}{
		"NOAA al día":                         {csv("2026-12-07", "22.04"), "", nil, "oisst", 22, true},
		"NOAA atrasado usa el respaldo":       {csv("2026-12-06", "22.0"), meteo("2026-12-10"), nil, "openmeteo", 20.6, true},
		"NOAA atrasado y sin respaldo":        {csv("2026-12-06", "22.0"), "", nil, "oisst", 22, true},
		"atrasado no pisa un dato más nuevo":  {csv("2026-12-05", "22.0"), "", viejo("2026-12-06", "openmeteo", 20*time.Hour), "openmeteo", 19, true},
		"todo falla, se conserva lo anterior": {"", "", viejo("2026-12-08", "oisst", 20*time.Hour), "oisst", 19, true},
		"leído hace poco, no se pide":         {"", "", viejo("2026-12-08", "oisst", time.Hour), "oisst", 19, false},
		"todo falla y no hay anterior":        {"", "", nil, "", 0, true},
		"celda en tierra prueba al oeste":     {csv("2026-12-08", "NaN"), "", nil, "", 0, true},
	} {
		t.Run(nombre, func(t *testing.T) {
			pidio := false
			cliente := prueba.Cliente(func(url string) (prueba.Respuesta, error) {
				cuerpo := c.meteo
				if strings.Contains(url, "noaa") {
					cuerpo, pidio = c.noaa, true
				}
				if cuerpo == "" {
					return prueba.Respuesta{Estado: 503}, nil
				}
				return prueba.Respuesta{Estado: 200, Cuerpo: []byte(cuerpo)}, nil
			})
			d, err := construir(context.Background(), cliente, zona, c.previo, ahora, time.Microsecond, time.Minute)
			if pidio != c.pide {
				t.Errorf("¿pidió a NOAA? %t", pidio)
			}
			if c.fuente == "" {
				if err == nil {
					t.Error("debía fallar")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if m := d.Zonas.por["callao"]; m.Fuente != c.fuente || m.Actual != c.actual {
				t.Errorf("quedó %s %g", m.Fuente, m.Actual)
			}
		})
	}
}

func TestSuavizar(t *testing.T) {
	filas := []dia{{"2001-01-01", 20}, {"2002-01-01", 22}, {"2001-01-03", 24}}
	s := suavizar(filas)
	if *s[0] != 22.5 || *s[365] != 22.5 || s[100] != nil || *s[9] != 24 {
		t.Errorf("1-ene %v, 31-dic %v, 10-ene %v, abril %v", *s[0], *s[365], *s[9], s[100])
	}
}
