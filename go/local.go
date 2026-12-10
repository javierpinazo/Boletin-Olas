package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/sitio"
	"boletin-olas/internal/tareas"
)

var reDato = regexp.MustCompile(`^/data/(mar/)?[\w-]+\.json$`)

// local sirve _site/ para verlo en esta computadora. Los datos y la actualización al abrir la página se piden a la VPS,
// para ver lo mismo que en producción; si no responde, se usa la copia propia.
func local(ctx context.Context, b *tareas.Boletin, puerto int, propios bool) error {
	estaticos := sitio.Estaticos(b.Trabajo)
	if propios {
		return escuchar(ctx, estaticos, puerto)
	}
	origen := os.Getenv("OLAS_ORIGEN")
	if origen == "" {
		origen = "https://olaspaddle.duckdns.org"
	}
	log.Printf("datos de %s", origen)
	return escuchar(ctx, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ruta := r.URL.Path
		esAPI := ruta == "/api/actualizar"
		if !esAPI && !reDato.MatchString(ruta) {
			estaticos.ServeHTTP(w, r)
			return
		}
		datos, err := comun.Bajar(r.Context(), b.Cliente, "VPS", origen+ruta, 130*time.Second)
		if err == nil {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.Write(datos)
			return
		}
		log.Printf("%s: no pude leerlo de la VPS (%v); uso la copia propia.", ruta, err)
		if esAPI {
			http.Error(w, `{"actualizado":false}`, http.StatusServiceUnavailable)
			return
		}
		estaticos.ServeHTTP(w, r)
	}), puerto)
}

// hoy es un solo paso antes de salir: lee todo, arma el sitio, lo sirve y abre el navegador.
func hoy(ctx context.Context, b *tareas.Boletin, puerto int) error {
	if err := errors.Join(b.LeerDHN(ctx, false), b.LeerMar(ctx)); err != nil {
		log.Printf("%v\nSigo con los últimos datos guardados (la página avisará si están viejos).", err)
		if err := b.Armar(); err != nil {
			return err
		}
	}
	go func() {
		time.Sleep(500 * time.Millisecond)
		url := fmt.Sprintf("http://localhost:%d", puerto)
		switch runtime.GOOS {
		case "windows":
			exec.Command("cmd", "/c", "start", "", url).Run()
		case "darwin":
			exec.Command("open", url).Run()
		default:
			exec.Command("xdg-open", url).Run()
		}
	}()
	return servir(ctx, b, puerto, false)
}
