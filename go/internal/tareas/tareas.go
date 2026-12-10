// Package tareas une las piezas: qué se lee, cuándo, y en qué orden se publica. Reemplaza a deploy/vps/actualizar.sh,
// actualizar-mar.sh, el cron y el servicio job/servidor.js.
package tareas

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/dhn"
	"boletin-olas/internal/grifos"
	"boletin-olas/internal/mar"
	"boletin-olas/internal/sitio"
	"boletin-olas/internal/tempmar"
)

// Boletin sabe dónde está cada cosa. Fuente es la carpeta site/ del repositorio (solo se lee); en Trabajo se escriben
// data/ y _site/.
type Boletin struct {
	Fuente  string
	Trabajo string
	Cliente *http.Client
}

type Catalogo struct {
	Playas []mar.Playa    `json:"playas"`
	Zonas  []tempmar.Zona `json:"zonas"`
}

func (b *Boletin) Catalogo() (c Catalogo, err error) {
	if err = comun.LeerJSON(filepath.Join(b.Fuente, "playas.json"), &c); err == nil && len(c.Playas) == 0 {
		err = errors.New("playas.json no trae playas")
	}
	return c, err
}

func (b *Boletin) datos(partes ...string) string {
	return filepath.Join(append([]string{b.Trabajo, "data"}, partes...)...)
}

func (b *Boletin) candado(nombre string) string { return b.datos("." + nombre + ".candado") }

// LeerDHN lee el aviso de oleaje y los boletines de sismo/tsunami y publica el sitio. Con solo=false lee además la
// temperatura del mar y los grifos, que son accesorios: si fallan, se conserva lo anterior y se sigue. Si el DHN no
// responde, devuelve el error sin tocar _site: la página sigue con el último dato y avisa sola cuando está viejo.
func (b *Boletin) LeerDHN(ctx context.Context, solo bool) error {
	soltar, ok := tomar(b.candado("dhn"), 0)
	if !ok {
		log.Print("Ya hay una corrida en curso; no hago nada.")
		return nil
	}
	defer soltar()

	ahora := time.Now()
	cambio, err := dhn.Actualizar(ctx, b.Cliente, b.datos("dhn.json"), ahora)
	if err != nil {
		return fmt.Errorf("no pude leer el DHN (se conserva lo anterior): %w", err)
	}
	if !solo {
		if err := b.leerAccesorios(ctx, ahora); err != nil {
			return err
		}
	} else if !cambio && comun.Existe(filepath.Join(b.Trabajo, "_site", "index.html")) {
		// Sin novedades solo se publica la hora de esta comprobación; sin ella la app creería a las 3 h que los datos
		// están viejos.
		log.Print("DHN sin novedades")
		return sitio.PublicarDHN(b.Trabajo)
	}
	return b.armar()
}

func (b *Boletin) leerAccesorios(ctx context.Context, ahora time.Time) error {
	var config struct {
		Grifos grifos.Config `json:"grifos"`
	}
	if err := comun.LeerJSON(filepath.Join(b.Fuente, "config.json"), &config); err != nil {
		return err
	}
	c, err := b.Catalogo()
	if err != nil {
		return err
	}
	if err := tempmar.Actualizar(ctx, b.Cliente, c.Zonas, b.datos("temp-mar.json"), ahora); err != nil {
		log.Printf("No pude actualizar la temperatura del mar (se conserva la anterior): %v", err)
	}
	if err := grifos.Actualizar(ctx, b.Cliente, config.Grifos, b.datos("grifos.json"), ahora); err != nil {
		log.Printf("No pude actualizar los precios de grifos (se conserva lo anterior): %v", err)
	}
	return nil
}

func (b *Boletin) armar() error {
	if err := sitio.Armar(b.Fuente, b.Trabajo); err != nil {
		return fmt.Errorf("no pude armar el sitio: %w", err)
	}
	log.Print("_site listo")
	return nil
}

// Armar vuelve a montar _site, esperando si hay otra tarea armándolo.
func (b *Boletin) Armar() error {
	soltar, ok := tomar(b.candado("dhn"), 2*time.Minute)
	if !ok {
		return errors.New("otra tarea tiene ocupado el sitio")
	}
	defer soltar()
	return b.armar()
}

// LeerMar renueva las copias del mar si ya toca (cada 3 h) y las publica.
func (b *Boletin) LeerMar(ctx context.Context) error {
	soltar, ok := tomar(b.candado("mar"), 0)
	if !ok {
		return nil
	}
	defer soltar()
	c, err := b.Catalogo()
	if err != nil {
		return err
	}
	if _, err := mar.Actualizar(ctx, b.Cliente, c.Playas, b.datos("mar"), time.Now()); err != nil {
		return fmt.Errorf("no pude actualizar el mar (se conserva la copia anterior): %w", err)
	}
	// Se arma el sitio si las copias publicadas están atrasadas (también si falló una publicación anterior).
	if b.marPublicado(c.Playas) {
		return nil
	}
	return b.Armar()
}

func (b *Boletin) marPublicado(playas []mar.Playa) bool {
	for _, p := range playas {
		nueva, err1 := os.ReadFile(b.datos("mar", p.ID+".json"))
		publica, err2 := os.ReadFile(filepath.Join(b.Trabajo, "_site", "data", "mar", p.ID+".json"))
		if err1 != nil || err2 != nil || !bytes.Equal(nueva, publica) {
			return false
		}
	}
	return true
}

// Programar corre las tareas a sus horas hasta que se cancele ctx: el mar cada 15 min (consulta cada 3 h), el DHN cada
// hora al minuto 5 y la lectura completa a las 6:00 de Lima. Al arrancar se pone al día con lo que esté atrasado.
func (b *Boletin) Programar(ctx context.Context) {
	correr := func(nombre string, fn func(context.Context) error) {
		ctx, cancelar := context.WithTimeout(ctx, 10*time.Minute)
		defer cancelar()
		if err := fn(ctx); err != nil {
			log.Printf("%s: %v", nombre, err)
		}
	}
	completa := func(ctx context.Context) error { return b.LeerDHN(ctx, false) }
	soloDHN := func(ctx context.Context) error { return b.LeerDHN(ctx, true) }

	// Primero se publica lo que haya: la página no espera a la primera lectura, y se recupera una corrida que se
	// interrumpió antes de publicar.
	correr("arranque", func(context.Context) error { return b.Armar() })
	go correr("mar", b.LeerMar)
	if hay, _ := decidir(b.generadoEn(), time.Now(), time.Time{}); hay {
		go correr("lectura inicial", completa)
	}
	for {
		siguiente := time.Now().Truncate(time.Minute).Add(time.Minute)
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Until(siguiente)):
		}
		switch h := siguiente.In(comun.Lima); {
		case h.Hour() == 6 && h.Minute() == 0:
			go correr("lectura diaria", completa)
		case h.Minute() == 5:
			go correr("DHN", soloDHN)
		}
		if siguiente.Minute()%15 == 0 {
			go correr("mar", b.LeerMar)
		}
	}
}
