package mar

import (
	"context"
	"errors"
	"log"
	"net/http"
	"path/filepath"
	"time"

	"boletin-olas/internal/comun"
)

// Se actualiza cada 3 h. La tarea revisa cada 15 min; el umbral es algo menor para que unos segundos de diferencia no
// aplacen la consulta a la vuelta siguiente.
const minActualizar = 170 * time.Minute

type copia struct {
	ConsultadoEn string `json:"consultadoEn"`
	Horas        []Hora `json:"horas"`
}

func tocaActualizar(playas []Playa, carpeta string, ahora time.Time) bool {
	for _, p := range playas {
		var c struct{ ConsultadoEn string }
		if comun.LeerJSON(archivo(carpeta, p.ID), &c) != nil {
			return true
		}
		t, ok := comun.LeerInstante(c.ConsultadoEn)
		if !ok || ahora.Sub(t) >= minActualizar {
			return true
		}
	}
	return false
}

func archivo(carpeta, id string) string { return filepath.Join(carpeta, id+".json") }

// Actualizar renueva las copias de la carpeta si ya toca. Si falla el oleaje o el viento, devuelve el error sin tocar
// las copias. Si falla solo el periodo pico, se guarda sin él y surf usa el promedio avisando.
func Actualizar(ctx context.Context, cliente *http.Client, playas []Playa, carpeta string, ahora time.Time) (bool, error) {
	if !tocaActualizar(playas, carpeta, ahora) {
		return false, nil
	}
	todas, err := Cargar(ctx, cliente, playas, time.Minute)
	if err != nil {
		return false, err
	}
	if !hayOleaje(todas) {
		return false, errors.New("Open-Meteo respondió sin datos de oleaje")
	}
	pico := "sí"
	if err := agregarPico(ctx, cliente, playas, todas, time.Minute); err != nil {
		log.Printf("Sin periodo pico en esta consulta: %v", err)
		pico = "NO"
	}
	for i, p := range playas {
		b, err := comun.JSON(copia{comun.Iso(ahora), todas[i]}, "")
		if err != nil {
			return false, err
		}
		if err := comun.Escribir(archivo(carpeta, p.ID), b); err != nil {
			return false, err
		}
	}
	log.Printf("mar actualizado: %d playas, periodo pico %s", len(playas), pico)
	return true, nil
}

func hayOleaje(todas [][]Hora) bool {
	for _, horas := range todas {
		for _, h := range horas {
			if h.Hs != nil {
				return true
			}
		}
	}
	return false
}
