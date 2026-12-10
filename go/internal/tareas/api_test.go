package tareas

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"boletin-olas/internal/comun"
)

func TestDecidir(t *testing.T) {
	ahora := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	hace := func(d time.Duration) *string { s := comun.Iso(ahora.Add(-d)); return &s }
	basura := "ayer"
	for _, c := range []struct {
		generado *string
		fallo    time.Duration // 0 = no hubo
		hay      bool
		razon    string
	}{
		{hace(3*time.Hour - time.Second), 0, false, "reciente"},
		{hace(3 * time.Hour), 0, true, "antiguo"},
		{nil, 0, true, "sin-datos"},
		{&basura, 0, true, "antiguo"},
		{hace(4 * time.Hour), 4 * time.Minute, false, "fallo-reciente"},
		{hace(4 * time.Hour), 5 * time.Minute, true, "antiguo"},
	} {
		var fallo time.Time
		if c.fallo > 0 {
			fallo = ahora.Add(-c.fallo)
		}
		if hay, razon := decidir(c.generado, ahora, fallo); hay != c.hay || razon != c.razon {
			t.Errorf("%+v: %t %s", c, hay, razon)
		}
	}
}

func pedir(h http.Handler, metodo string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(metodo, "/api/actualizar", nil))
	return w
}

// Muchas personas abriendo la página a la vez provocan una sola lectura, y todas reciben el resultado.
func TestUnaSolaLectura(t *testing.T) {
	var lecturas atomic.Int32
	var dato atomic.Pointer[string]
	soltar := make(chan struct{})
	h := nuevaAPI(dato.Load, func(context.Context) error {
		lecturas.Add(1)
		<-soltar
		s := comun.Iso(time.Now())
		dato.Store(&s)
		return nil
	})
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := pedir(h, http.MethodGet)
			if s := dato.Load(); w.Body.String() != `{"actualizado":true,"razon":"sin-datos","generadoEn":"`+*s+`"}` {
				t.Errorf("respuesta: %s", w.Body)
			}
		}()
	}
	time.Sleep(50 * time.Millisecond) // que lleguen todas antes de terminar la lectura
	close(soltar)
	wg.Wait()
	if n := lecturas.Load(); n != 1 {
		t.Errorf("%d lecturas", n)
	}
	if w := pedir(h, http.MethodGet); lecturas.Load() != 1 || w.Body.String()[:40] != `{"actualizado":false,"razon":"reciente",` {
		t.Errorf("con dato reciente no debe leer: %s", w.Body)
	}
}

func TestTrasUnFalloEspera(t *testing.T) {
	lecturas := 0
	h := nuevaAPI(func() *string { return nil }, func(context.Context) error { lecturas++; return errors.New("DHN caído") })
	for _, razon := range []string{"fallo", "fallo-reciente"} {
		if w := pedir(h, http.MethodGet); w.Body.String() != `{"actualizado":false,"razon":"`+razon+`","generadoEn":null}` {
			t.Errorf("quiero %s: %s", razon, w.Body)
		}
	}
	if lecturas != 1 {
		t.Errorf("%d lecturas", lecturas)
	}
	if w := pedir(h, http.MethodPost); w.Code != http.StatusNotFound {
		t.Errorf("POST dio %d", w.Code)
	}
}

func TestCandado(t *testing.T) {
	ruta := t.TempDir() + "/x.candado"
	soltar, ok := tomar(ruta, 0)
	if !ok {
		t.Fatal("el primero debe conseguirlo")
	}
	if _, ok := tomar(ruta, 0); ok {
		t.Error("el segundo no debe conseguirlo")
	}
	time.AfterFunc(100*time.Millisecond, soltar)
	if soltar, ok := tomar(ruta, 5*time.Second); !ok {
		t.Error("al soltarlo debe conseguirlo")
	} else {
		soltar()
	}
}
