package comun

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"time"
)

const agente = "Mozilla/5.0 (compatible; BoletinOlas/1.0)"

// ErrorEstado es una respuesta HTTP fuera de 200–299.
type ErrorEstado struct {
	Quien  string
	Codigo int
}

func (e *ErrorEstado) Error() string { return fmt.Sprintf("%s respondió %d", e.Quien, e.Codigo) }

// Bajar descarga una dirección completa dentro del plazo. `quien` es el nombre que sale en los errores.
func Bajar(ctx context.Context, cliente *http.Client, quien, url string, plazo time.Duration) ([]byte, error) {
	ctx, cancelar := context.WithTimeout(ctx, plazo)
	defer cancelar()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", agente)
	r, err := cliente.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("%s no respondió a tiempo: %w", quien, ctx.Err())
		}
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode < 200 || r.StatusCode > 299 {
		return nil, &ErrorEstado{quien, r.StatusCode}
	}
	return io.ReadAll(r.Body)
}
