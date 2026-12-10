package tareas

import (
	"context"
	"log"
	"net/http"
	"sync"
	"time"

	"boletin-olas/internal/comun"
)

const (
	edadMax          = 3 * time.Hour
	esperaTrasFallo  = 5 * time.Minute
	plazoActualizar  = 2 * time.Minute
	razonDatoVigente = "reciente"
)

// decidir dice si conviene volver a leer el DHN cuando alguien abre la página: solo si el último dato tiene 3 horas o
// más. Tras un fallo se espera antes de reintentar (ultimoFallo en cero: no hubo).
func decidir(generadoEn *string, ahora, ultimoFallo time.Time) (actualizar bool, razon string) {
	razon = "sin-datos"
	if generadoEn != nil {
		razon = "antiguo"
		if t, ok := comun.LeerInstante(*generadoEn); ok && ahora.Sub(t) < edadMax {
			return false, razonDatoVigente
		}
	}
	if !ultimoFallo.IsZero() && ahora.Sub(ultimoFallo) < esperaTrasFallo {
		return false, "fallo-reciente"
	}
	return true, razon
}

func (b *Boletin) generadoEn() *string {
	var d struct {
		GeneradoEn *string `json:"generadoEn"`
	}
	if comun.LeerJSON(b.datos("dhn.json"), &d) != nil {
		return nil
	}
	return d.GeneradoEn
}

type respuestaAPI struct {
	Actualizado bool    `json:"actualizado"`
	Razon       string  `json:"razon"`
	GeneradoEn  *string `json:"generadoEn"`
}

// lectura es una actualización en marcha; `lista` se cierra al terminar.
type lectura struct {
	lista chan struct{}
	bien  bool
}

// API atiende GET /api/actualizar, que la página pide al abrirse. No recibe ningún dato del cliente: ni parámetros ni
// cuerpo. Si hay una actualización en curso, todos esperan la misma.
func (b *Boletin) API() http.Handler {
	return nuevaAPI(b.generadoEn, func(ctx context.Context) error { return b.LeerDHN(ctx, false) })
}

func nuevaAPI(generadoEn func() *string, leer func(context.Context) error) http.Handler {
	var mu sync.Mutex
	var enCurso *lectura
	var ultimoFallo time.Time

	// La lectura no depende de quien la pidió: si cierra la página, termina igual para los demás.
	correr := func(l *lectura) {
		ctx, cancelar := context.WithTimeout(context.Background(), plazoActualizar)
		defer cancelar()
		err := leer(ctx)
		mu.Lock()
		defer mu.Unlock()
		l.bien, enCurso, ultimoFallo = err == nil, nil, time.Time{}
		if err != nil {
			log.Printf("actualización al abrir la página: %v", err)
			ultimoFallo = time.Now()
		}
		close(l.lista)
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method != http.MethodGet {
			w.WriteHeader(http.StatusNotFound)
			w.Write([]byte("{}"))
			return
		}
		mu.Lock()
		hay, razon := decidir(generadoEn(), time.Now(), ultimoFallo)
		if hay && enCurso == nil {
			enCurso = &lectura{lista: make(chan struct{})}
			go correr(enCurso)
		}
		l := enCurso
		mu.Unlock()

		res := respuestaAPI{Razon: razon}
		if hay {
			select {
			case <-l.lista:
			case <-r.Context().Done():
				return
			}
			if res.Actualizado = l.bien; !l.bien {
				res.Razon = "fallo"
			}
		}
		res.GeneradoEn = generadoEn()
		cuerpo, _ := comun.JSON(res, "")
		w.Write(cuerpo)
	})
}
