package sitio

import (
	"compress/gzip"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func montar(t *testing.T) (fuente, trabajo string) {
	t.Helper()
	fuente, trabajo = t.TempDir(), t.TempDir()
	for ruta, texto := range map[string]string{
		fuente + "/index.html":              "<h1>hola</h1>",
		fuente + "/js/app.js":               strings.Repeat("// mar\n", 500),
		trabajo + "/data/dhn.json":          `{"generadoEn":"x"}`,
		trabajo + "/data/mar/yuyos.json":    "{}",
		trabajo + "/data/mar/otra.json.tmp": "a medias",
		trabajo + "/secreto.txt":            "no",
	} {
		os.MkdirAll(filepath.Dir(ruta), 0o755)
		if err := os.WriteFile(ruta, []byte(texto), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return fuente, trabajo
}

func TestArmar(t *testing.T) {
	fuente, trabajo := montar(t)
	for range 2 { // la segunda vez reemplaza a la primera
		if err := Armar(fuente, trabajo); err != nil {
			t.Fatal(err)
		}
	}
	hay := func(p string) bool { _, err := os.Stat(filepath.Join(trabajo, p)); return err == nil }
	for p, quiero := range map[string]bool{
		"_site/index.html": true, "_site/data/dhn.json": true, "_site/data/mar/yuyos.json": true,
		"_site/data/mar/otra.json.tmp": false, "_site/data/grifos.json": false, "_site.nuevo": false, "_site.viejo": false,
	} {
		if hay(p) != quiero {
			t.Errorf("%s: existe=%t", p, !quiero)
		}
	}
	// Si falla, queda la versión anterior.
	if err := Armar(filepath.Join(fuente, "no-existe"), trabajo); err == nil || !hay("_site/index.html") || hay("_site.nuevo") {
		t.Errorf("tras un fallo debe seguir lo anterior: %v", err)
	}
}

func TestServir(t *testing.T) {
	fuente, trabajo := montar(t)
	if err := Armar(fuente, trabajo); err != nil {
		t.Fatal(err)
	}
	h := Estaticos(trabajo)
	pedir := func(metodo, ruta string, cabeceras ...string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(metodo, "/", nil)
		r.URL.Path = ruta // tal cual, sin que nadie la limpie antes
		for i := 0; i+1 < len(cabeceras); i += 2 {
			r.Header.Set(cabeceras[i], cabeceras[i+1])
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, c := range []struct {
		metodo, ruta string
		codigo       int
		cache        string
	}{
		{"GET", "/", 200, "no-cache"},
		{"GET", "/index.html", 200, "no-cache"}, // sin redirigir: el service worker la guarda
		{"HEAD", "/js/app.js", 200, "no-cache"},
		{"GET", "/data/dhn.json", 200, "no-store"},
		{"GET", "/data/mar/yuyos.json", 200, "no-cache"},
		{"GET", "/js", 404, ""}, // no lista carpetas
		{"GET", "/nada.html", 404, ""},
		{"GET", "/../secreto.txt", 404, ""},
		{"GET", `/..\secreto.txt`, 404, ""},
		{"POST", "/", 405, ""},
	} {
		w := pedir(c.metodo, c.ruta)
		if w.Code != c.codigo || (c.cache != "" && w.Header().Get("Cache-Control") != c.cache) {
			t.Errorf("%s %s: %d, caché %q", c.metodo, c.ruta, w.Code, w.Header().Get("Cache-Control"))
		}
		if w.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("%s: sin CSP", c.ruta)
		}
	}

	w := pedir("GET", "/js/app.js", "Accept-Encoding", "gzip, br")
	z, err := gzip.NewReader(w.Body)
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := io.ReadAll(z); len(b) != 3500 || w.Header().Get("Content-Type") != "text/javascript; charset=utf-8" {
		t.Errorf("gzip: %d bytes, %v", len(b), w.Header())
	}
	if w := pedir("GET", "/js/app.js", "Accept-Encoding", "gzip", "If-None-Match", w.Header().Get("ETag")); w.Code != 304 {
		t.Errorf("sin cambios debe dar 304, dio %d", w.Code)
	}
}
