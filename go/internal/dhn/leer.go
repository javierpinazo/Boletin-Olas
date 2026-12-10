package dhn

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"time"

	"boletin-olas/internal/comun"
)

const urlTsunami = "https://www.dhn.mil.pe/portal/boletin-sismo-tsunami"

// Actualizar descarga el portal y escribe destino. Si algo falla, conserva el archivo anterior y devuelve el error.
func Actualizar(ctx context.Context, cliente *http.Client, destino string, ahora time.Time) (cambio bool, err error) {
	type pagina struct {
		html string
		err  error
	}
	bajar := func(url string) <-chan pagina {
		c := make(chan pagina, 1)
		go func() {
			b, err := comun.Bajar(ctx, cliente, url, url, time.Minute)
			c <- pagina{string([]rune(string(b))), err} // los bytes que no son UTF-8 quedan como U+FFFD
		}()
		return c
	}
	a, t := bajar(urlAvisos), bajar(urlTsunami)
	avisos, tsunami := <-a, <-t
	if err := errors.Join(avisos.err, tsunami.err); err != nil {
		return false, err
	}

	var previo *Datos
	if err := comun.LeerJSON(destino, &previo); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return false, fmt.Errorf("no pude leer el dhn.json anterior: %w", err)
	}
	d, cambio, err := LeerNovedades(avisos.html, tsunami.html, previo, ahora)
	if err != nil {
		return false, err
	}
	b, err := comun.JSON(d, "  ")
	if err != nil {
		return false, err
	}
	if err := comun.Escribir(destino, append(b, '\n')); err != nil {
		return false, err
	}
	if cambio {
		num := "ninguno"
		if d.Aviso != nil {
			num = d.Aviso.Numero
		}
		log.Printf("dhn.json escrito: aviso %s, parseError=%t, %d boletín(es) de sismo", num, d.ParseError, len(d.Tsunami))
		if d.ParseError {
			log.Printf("Aviso no entendido: %s", d.AvisoCrudo.Motivo)
		}
	}
	return cambio, nil
}
