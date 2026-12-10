package mar

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/prueba"
)

func preparar(t *testing.T) (prueba.Fuentes, []Playa, time.Time) {
	f := prueba.Leer(t)
	var playas []Playa
	for _, p := range f.Playas {
		playas = append(playas, Playa(p))
	}
	ahora, ok := comun.LeerInstante(f.Ahora)
	if !ok {
		t.Fatal("hora de la grabación ilegible")
	}
	return f, playas, ahora
}

func TestIgualQueNode(t *testing.T) {
	f, playas, ahora := preparar(t)
	carpeta := t.TempDir()
	if hecho, err := Actualizar(context.Background(), f.Cliente(), playas, carpeta, ahora); err != nil || !hecho {
		t.Fatalf("hecho=%t, err=%v", hecho, err)
	}
	for _, p := range playas {
		b, err := os.ReadFile(archivo(carpeta, p.ID))
		if err != nil {
			t.Fatal(err)
		}
		if string(b) != f.Mar[p.ID] {
			t.Errorf("%s:\n  node: %.400s\n  go:   %.400s", p.ID, f.Mar[p.ID], b)
		}
	}
	t.Logf("%d playas iguales", len(playas))
}

func TestNoConsultaSiLaCopiaEsReciente(t *testing.T) {
	f, playas, ahora := preparar(t)
	carpeta := t.TempDir()
	ctx := context.Background()
	if _, err := Actualizar(ctx, f.Cliente(), playas, carpeta, ahora); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		pasan time.Duration
		toca  bool
	}{{169 * time.Minute, false}, {170 * time.Minute, true}} {
		hecho, err := Actualizar(ctx, f.Cliente(), playas, carpeta, ahora.Add(c.pasan))
		if err != nil || hecho != c.toca {
			t.Errorf("a los %v: hecho=%t, err=%v", c.pasan, hecho, err)
		}
	}
}

func TestFallos(t *testing.T) {
	f, playas, ahora := preparar(t)
	sin := func(parte string) func(string) (prueba.Respuesta, error) {
		return func(url string) (prueba.Respuesta, error) {
			if strings.Contains(url, parte) {
				return prueba.Respuesta{Estado: 503}, nil
			}
			return f.Respuestas[url], nil
		}
	}
	for _, api := range []string{"wave_height", "wind_speed_10m"} {
		carpeta := t.TempDir()
		if _, err := Actualizar(context.Background(), prueba.Cliente(sin(api)), playas, carpeta, ahora); err == nil {
			t.Errorf("sin %s debe fallar", api)
		}
		if quedan, _ := filepath.Glob(filepath.Join(carpeta, "*")); len(quedan) > 0 {
			t.Errorf("sin %s no debe escribir nada: %v", api, quedan)
		}
	}
	// Sin periodo pico sí se guarda.
	carpeta := t.TempDir()
	if hecho, err := Actualizar(context.Background(), prueba.Cliente(sin("wave_peak_period")), playas, carpeta, ahora); err != nil || !hecho {
		t.Fatalf("sin pico: hecho=%t, err=%v", hecho, err)
	}
	var c copia
	if err := comun.LeerJSON(archivo(carpeta, playas[0].ID), &c); err != nil || c.Horas[0].Hs == nil || c.Horas[0].TpPico != nil {
		t.Errorf("sin pico debe quedar la ola y no el pico: %v", err)
	}
}
