// Package prueba repite en las pruebas las respuestas que grabó go/paridad/fuentes.mjs, sin usar la red.
package prueba

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"os"
	"testing"

	"boletin-olas/internal/comun"
)

type Respuesta struct {
	Estado int
	Cuerpo []byte
}

type Fuentes struct {
	Ahora         string
	Playas, Zonas []struct {
		ID, Nombre string
		Lat, Lon   float64
	}
	Respuestas      map[string]Respuesta
	Mar             map[string]string
	TempMar         string
	TempMarRespaldo string
	Grifos          *string
	GrifosConfig    any
}

// Leer carga el archivo grabado; FUENTES permite usar uno más grande que el del repositorio.
func Leer(t *testing.T) Fuentes {
	t.Helper()
	ruta := os.Getenv("FUENTES")
	if ruta == "" {
		ruta = "../../testdata/fuentes.json"
	}
	var f Fuentes
	if err := comun.LeerJSON(ruta, &f); err != nil {
		t.Fatal(err)
	}
	return f
}

// Cliente arma un cliente HTTP que responde con fn en vez de salir a la red.
func Cliente(fn func(url string) (Respuesta, error)) *http.Client {
	return &http.Client{Transport: transporte(fn)}
}

// Cliente responde lo grabado; una dirección que Node no pidió es un error.
func (f Fuentes) Cliente() *http.Client {
	return Cliente(func(url string) (Respuesta, error) {
		if r, ok := f.Respuestas[url]; ok {
			return r, nil
		}
		return Respuesta{}, errors.New("Node no pidió esta dirección")
	})
}

type transporte func(string) (Respuesta, error)

func (fn transporte) RoundTrip(r *http.Request) (*http.Response, error) {
	if err := r.Context().Err(); err != nil {
		return nil, err
	}
	x, err := fn(r.URL.String())
	if err != nil {
		return nil, err
	}
	return &http.Response{StatusCode: x.Estado, Header: http.Header{}, Body: io.NopCloser(bytes.NewReader(x.Cuerpo)), Request: r}, nil
}
