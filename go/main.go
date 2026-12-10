// Boletín Olas en Go: un solo programa que lee los datos, arma el sitio, lo sirve y se programa solo.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/mar"
	"boletin-olas/internal/sitio"
	"boletin-olas/internal/tareas"
	"boletin-olas/internal/tempmar"
)

const ayuda = `Uso: boletin <orden> [opciones]

  servir      Sirve la página y /api/actualizar. Con -tareas lee los datos a sus horas (reemplaza al cron).
  dhn         Lee el DHN, la temperatura del mar y los grifos, y arma el sitio. Con -solo, únicamente el DHN.
  mar         Renueva las copias del mar si tienen casi 3 horas.
  sitio       Arma _site/ con la página y los datos que haya.
  local       Sirve _site/ en esta computadora con los datos de la VPS (o los propios, con -propios).
  hoy         Lee todo, arma el sitio, lo sirve y abre el navegador.
  valores     Muestra ola, periodo y viento de hoy: boletin valores [id de playa...]
  verificar   Comprueba que todas las playas del catálogo tengan dato de ola.
  clima-mar   Genera site/clima-mar.json (la temperatura habitual). Se corre una vez.

Opciones de todas las órdenes:
  -raiz       Carpeta del repositorio, la que contiene site/ (por defecto, se busca desde la carpeta actual).
  -trabajo    Dónde se escriben data/ y _site/ (por defecto, <raiz>/go: no toca lo que genera Node).
`

func main() {
	log.SetFlags(log.LstdFlags)
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, ayuda)
		os.Exit(2)
	}
	ctx, cancelar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancelar()
	if err := ejecutar(ctx, os.Args[1], os.Args[2:]); err != nil {
		log.Printf("error: %v", err)
		os.Exit(1)
	}
}

func ejecutar(ctx context.Context, orden string, args []string) error {
	op := flag.NewFlagSet(orden, flag.ExitOnError)
	raiz := op.String("raiz", "", "carpeta del repositorio")
	trabajo := op.String("trabajo", "", "carpeta donde se escriben data/ y _site/")
	var puerto *int
	var solo, conTareas, propios *bool
	switch orden {
	case "servir":
		puerto = op.Int("puerto", 8092, "puerto; solo escucha en 127.0.0.1")
		conTareas = op.Bool("tareas", false, "leer los datos a sus horas")
	case "dhn":
		solo = op.Bool("solo", false, "solo el DHN")
	case "local":
		puerto = op.Int("puerto", 8080, "puerto")
		propios = op.Bool("propios", false, "usar los datos de _site/ en vez de los de la VPS")
	case "hoy":
		puerto = op.Int("puerto", 8080, "puerto")
	case "mar", "sitio", "valores", "verificar", "clima-mar":
	default:
		fmt.Fprint(os.Stderr, ayuda)
		return fmt.Errorf("no conozco la orden %q", orden)
	}
	op.Parse(args)

	b, err := ubicar(*raiz, *trabajo)
	if err != nil {
		return err
	}
	switch orden {
	case "servir":
		return servir(ctx, b, *puerto, *conTareas)
	case "dhn":
		return b.LeerDHN(ctx, *solo)
	case "mar":
		return b.LeerMar(ctx)
	case "sitio":
		return b.Armar()
	case "local":
		return local(ctx, b, *puerto, *propios)
	case "hoy":
		return hoy(ctx, b, *puerto)
	case "valores":
		return valores(ctx, b, op.Args())
	case "verificar":
		return verificar(ctx, b)
	default: // clima-mar
		c, err := b.Catalogo()
		if err != nil {
			return err
		}
		return tempmar.GenerarClima(ctx, b.Cliente, c.Zonas, filepath.Join(b.Fuente, "clima-mar.json"))
	}
}

func ubicar(raiz, trabajo string) (*tareas.Boletin, error) {
	if raiz == "" {
		actual, err := os.Getwd()
		if err != nil {
			return nil, err
		}
		for raiz = actual; !comun.Existe(filepath.Join(raiz, "site", "playas.json")); raiz = filepath.Dir(raiz) {
			if raiz == filepath.Dir(raiz) {
				return nil, errors.New("no encuentro la carpeta del repositorio; indícala con -raiz")
			}
		}
	}
	if trabajo == "" {
		trabajo = filepath.Join(raiz, "go")
	}
	// Los plazos los pone cada consulta.
	return &tareas.Boletin{Fuente: filepath.Join(raiz, "site"), Trabajo: trabajo, Cliente: &http.Client{}}, nil
}

func servir(ctx context.Context, b *tareas.Boletin, puerto int, conTareas bool) error {
	mux := http.NewServeMux()
	mux.Handle("/api/actualizar", b.API())
	mux.Handle("/", sitio.Estaticos(b.Trabajo))
	if conTareas {
		go b.Programar(ctx)
	}
	return escuchar(ctx, mux, puerto)
}

// escuchar atiende en 127.0.0.1 (nginx o el navegador de esta computadora) hasta que se cancele ctx.
func escuchar(ctx context.Context, h http.Handler, puerto int) error {
	s := &http.Server{
		Addr: fmt.Sprintf("127.0.0.1:%d", puerto), Handler: h,
		ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute,
	}
	terminado := make(chan struct{})
	go func() {
		defer close(terminado)
		<-ctx.Done()
		plazo, cancelar := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancelar()
		s.Shutdown(plazo)
	}()
	log.Printf("escuchando en http://localhost:%d", puerto)
	if err := s.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-terminado
	return nil
}

// valores sirve para calibrar los umbrales de site/config.json comparándolos con lo que ves en la orilla.
func valores(ctx context.Context, b *tareas.Boletin, ids []string) error {
	if len(ids) == 0 {
		ids = []string{"yuyos", "la-punta", "punta-hermosa", "san-bartolo"}
	}
	c, err := b.Catalogo()
	if err != nil {
		return err
	}
	porID := map[string]mar.Playa{}
	for _, p := range c.Playas {
		porID[p.ID] = p
	}
	var playas []mar.Playa
	for _, id := range ids {
		p, ok := porID[id]
		if !ok {
			return fmt.Errorf("no hay ninguna playa %q en el catálogo", id)
		}
		playas = append(playas, p)
	}
	todas, err := mar.Cargar(ctx, b.Cliente, playas, 30*time.Second)
	if err != nil {
		return err
	}
	fecha := time.Now().In(comun.Lima).Format(time.DateOnly)
	for i, p := range playas {
		fmt.Printf("\n%s (%s)\nhora   ola(m)  periodo(s)  viento(km/h)  dir(°)\n", p.Nombre, fecha)
		for k, h := range todas[i] {
			if h.Hora[:10] == fecha && k%3 == 0 {
				fmt.Printf("%s  %-6s  %-10s  %-12s  %s\n", h.Hora[11:], cifra(h.Hs), cifra(h.Tp), cifra(h.VientoKmh), cifra(h.DirViento))
			}
		}
	}
	return nil
}

func verificar(ctx context.Context, b *tareas.Boletin) error {
	c, err := b.Catalogo()
	if err != nil {
		return err
	}
	todas, err := mar.Cargar(ctx, b.Cliente, c.Playas, time.Minute)
	if err != nil {
		return err
	}
	mediodia := time.Now().In(comun.Lima).Format(time.DateOnly) + "T12:00"
	sinDato := 0
	for i, p := range c.Playas {
		var ola *float64
		for _, h := range todas[i] {
			if h.Hora == mediodia {
				ola = h.Hs
			}
		}
		if ola == nil {
			sinDato++
		}
		fmt.Printf("%-24s ola 12 h: %s\n", p.ID, cifra(ola))
	}
	if sinDato > 0 {
		return fmt.Errorf("%d playas sin dato de ola", sinDato)
	}
	fmt.Printf("\nLas %d playas tienen dato de ola.\n", len(c.Playas))
	return nil
}

func cifra(x *float64) string {
	if x == nil {
		return "SIN DATO"
	}
	return fmt.Sprint(*x)
}
