package sitio

import (
	"bytes"
	"compress/gzip"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

var tipos = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
	".woff2": "font/woff2", ".png": "image/png",
}

// La página no usa nada de terceros salvo Open-Meteo y SENAMHI. Es la misma política que la de nginx.
const csp = "default-src 'self'; connect-src 'self' https://marine-api.open-meteo.com https://api.open-meteo.com https://www.senamhi.gob.pe; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

// Estaticos sirve la carpeta _site de trabajo, de solo lectura y con las cabeceras que hoy pone nginx. No usa
// http.FileServer porque redirige /index.html a / y el service worker guarda esa dirección: un navegador rechaza una
// respuesta redirigida al abrir la app sin conexión.
func Estaticos(trabajo string) http.Handler {
	carpeta := filepath.Join(trabajo, "_site")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "solo lectura", http.StatusMethodNotAllowed)
			return
		}
		nombre := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if nombre == "" {
			nombre = "index.html"
		}
		archivo := filepath.Join(carpeta, filepath.FromSlash(nombre))
		info, err := os.Stat(archivo)
		if !filepath.IsLocal(filepath.FromSlash(nombre)) || err != nil || !info.Mode().IsRegular() {
			http.Error(w, "no encontrado", http.StatusNotFound)
			return
		}
		datos, err := os.ReadFile(archivo) // son archivos pequeños; así no queda abierto mientras se rearma el sitio
		if err != nil {
			http.Error(w, "no encontrado", http.StatusNotFound)
			return
		}

		tipo := tipos[path.Ext(nombre)]
		if tipo == "" {
			tipo = "application/octet-stream"
		}
		h.Set("Content-Type", tipo)
		// Los archivos no llevan hash en el nombre: siempre revalidar. El aviso del DHN, ni siquiera guardarlo.
		h.Set("Cache-Control", "no-cache")
		if nombre == "data/dhn.json" {
			h.Set("Cache-Control", "no-store")
		}
		etiqueta := fmt.Sprintf("%x-%x", info.ModTime().UnixNano(), info.Size())
		if comprimible := !strings.HasPrefix(tipo, "font/") && tipo != "image/png"; comprimible && len(datos) > 512 {
			h.Set("Vary", "Accept-Encoding")
			if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
				datos = comprimir(datos)
				etiqueta += "-gz"
				h.Set("Content-Encoding", "gzip")
			}
		}
		h.Set("ETag", `"`+etiqueta+`"`)
		http.ServeContent(w, r, nombre, info.ModTime(), bytes.NewReader(datos))
	})
}

func comprimir(datos []byte) []byte {
	var b bytes.Buffer
	z := gzip.NewWriter(&b)
	z.Write(datos) // escribir en memoria no falla
	z.Close()
	return b.Bytes()
}
