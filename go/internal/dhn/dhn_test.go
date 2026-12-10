package dhn

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"testing"
	"time"

	"boletin-olas/internal/comun"
)

const raiz = "../../.."

// Respuesta del lector de Node: un valor o un mensaje de error.
type respuesta struct {
	Valor any
	Error string
}

type itemJS struct {
	ID            *string
	Titulo, Texto string
}

func (i itemJS) item() Item {
	it := Item{Titulo: i.Titulo, Texto: i.Texto}
	if i.ID != nil {
		it.ID = *i.ID
	}
	return it
}

func generico(t *testing.T, v any) any {
	t.Helper()
	b, err := comun.JSON(v, "")
	if err != nil {
		t.Fatal(err)
	}
	var g any
	if err := json.Unmarshal(b, &g); err != nil {
		t.Fatal(err)
	}
	return g
}

func comparar(t *testing.T, que string, r respuesta, v any, err error) {
	t.Helper()
	if err != nil || r.Error != "" {
		if err == nil || err.Error() != r.Error {
			t.Errorf("%s\n  node: error %q\n  go:   error %v", que, r.Error, err)
		}
		return
	}
	if g := generico(t, v); !reflect.DeepEqual(g, r.Valor) {
		a, _ := comun.JSON(r.Valor, "")
		b, _ := comun.JSON(g, "")
		t.Errorf("%s\n  node: %s\n  go:   %s", que, a, b)
	}
}

// ESPERADO permite probar con un archivo más grande que el del repositorio (ver go/paridad/dhn.mjs).
func TestIgualQueNode(t *testing.T) {
	ruta := os.Getenv("ESPERADO")
	if ruta == "" {
		ruta = "testdata/esperado.json"
	}
	var e struct {
		Items  map[string][]itemJS
		Frases []struct {
			Frase, Emision string
			R              respuesta
		}
		Avisos, Boletines []struct {
			It itemJS
			R  respuesta
		}
		Construidos []struct {
			Avisos, Tsunami, Ahora string
			Previo                 *Datos
			R                      respuesta
		}
	}
	if err := comun.LeerJSON(ruta, &e); err != nil {
		t.Fatal(err)
	}
	pagina := func(f string) string {
		b, err := os.ReadFile(filepath.Join(raiz, "tests", "fixtures", f))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	for f, quiero := range e.Items {
		tengo := SepararItems(pagina(f))
		if len(tengo) != len(quiero) {
			t.Fatalf("%s: %d items, Node da %d", f, len(tengo), len(quiero))
		}
		for i := range quiero {
			if tengo[i] != quiero[i].item() {
				t.Errorf("%s, item %d:\n  node: %q\n  go:   %q", f, i, quiero[i].item(), tengo[i])
			}
		}
	}
	for _, c := range e.Frases {
		v, err := ParsearLinea(c.Frase, c.Emision)
		comparar(t, c.Frase, c.R, v, err)
	}
	for _, c := range e.Avisos {
		v, err := ParseAviso(c.It.item())
		comparar(t, c.It.Titulo+"\n"+c.It.Texto, c.R, v, err)
	}
	for _, c := range e.Boletines {
		b, ok := ParseTsunami(c.It.item())
		if ok != (c.R.Error == "") {
			t.Errorf("%s: ok=%t, Node %q", c.It.Titulo, ok, c.R.Error)
		} else if ok {
			c.R.Valor.(map[string]any)["vistoEn"] = nil
			comparar(t, c.It.Titulo, c.R, b, nil)
		}
	}
	for _, c := range e.Construidos {
		ahora, _ := time.Parse(time.RFC3339, c.Ahora)
		d, err := Construir(pagina(c.Avisos), pagina(c.Tsunami), c.Previo, ahora)
		comparar(t, c.Avisos+" + "+c.Tsunami+" "+c.Ahora, c.R, d, err)
	}
	t.Logf("%d frases, %d avisos, %d boletines, %d dhn.json completos", len(e.Frases), len(e.Avisos), len(e.Boletines), len(e.Construidos))
}

func TestLugaresIguales(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(raiz, "site", "js", "lugares.js"))
	if err != nil {
		t.Fatal(err)
	}
	enJS := map[string]bool{}
	for _, m := range regexp.MustCompile(`(?m)^\s*'?([a-z ]+?)'?:\s*-?[\d.]+,`).FindAllStringSubmatch(string(b), -1) {
		enJS[m[1]] = true
	}
	if !reflect.DeepEqual(enJS, lugares) {
		t.Errorf("lugares.go y site/js/lugares.js no coinciden:\n js: %v\n go: %v", enJS, lugares)
	}
}

func TestSinNovedadesSoloCambiaLaHora(t *testing.T) {
	leer := func(f string) string {
		b, err := os.ReadFile(filepath.Join(raiz, "tests", "fixtures", f))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	avisos, tsunami := leer("avisos-2026.html"), leer("tsunami.html")
	t1 := time.Date(2026, 10, 9, 12, 0, 0, 0, time.UTC)
	d1, cambio, err := LeerNovedades(avisos, tsunami, nil, t1)
	if err != nil || !cambio {
		t.Fatalf("primera lectura: cambio=%t, err=%v", cambio, err)
	}
	d2, cambio, err := LeerNovedades(avisos+"<!-- adorno -->", tsunami, d1, t1.Add(time.Hour))
	if err != nil || cambio {
		t.Fatalf("sin novedades: cambio=%t, err=%v", cambio, err)
	}
	if d2.GeneradoEn != "2026-10-09T13:00:00.000Z" || d1.GeneradoEn != "2026-10-09T12:00:00.000Z" || d2.Aviso != d1.Aviso {
		t.Errorf("solo debía cambiar la hora: %s", d2.GeneradoEn)
	}
	if _, _, err := LeerNovedades("<html>error</html>", tsunami, d1, t1); err == nil {
		t.Error("una página de error debe fallar")
	}
}
