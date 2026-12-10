package dhn

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

const (
	ventanaTsunami = 72 * time.Hour
	maxTsunami     = 10
)

type AvisoCrudo struct {
	Titulo string `json:"titulo"`
	Texto  string `json:"texto"`
	URL    string `json:"url"`
	Motivo string `json:"motivo"`
}

// Datos es el contenido de data/dhn.json.
type Datos struct {
	GeneradoEn string      `json:"generadoEn"`
	ParseError bool        `json:"parseError"`
	Aviso      *Aviso      `json:"aviso"`
	AvisoCrudo *AvisoCrudo `json:"avisoCrudo"`
	Tsunami    []Boletin   `json:"tsunami"`
	// Algunos boletines (p. ej. los de alerta) no traen "El día ... hora local": su vigencia se mide desde que se
	// vieron por primera vez. Este registro se arrastra entre corridas sin podarse: si se perdiera al salir de la
	// ventana, el boletín, que sigue en el portal meses después, volvería a parecer nuevo.
	Vistos map[string]*string `json:"vistos"`
	Firma  string             `json:"firma,omitempty"`
}

var (
	reEsOleaje = regexp.MustCompile(`(?i)AVISO ESPECIAL DE OLEAJE`)
	reEsSismo  = regexp.MustCompile(`(?i)SISMO TSUNAMI`)
	reNuestros = regexp.MustCompile(`(?i)AVISO ESPECIAL DE OLEAJE|SISMO TSUNAMI`)
	reNumeroAv = regexp.MustCompile(`^\d+-\d+$`)
	nivelesOk  = []string{"normal", "ligero", "moderado", "fuerte", "muy fuerte"}
)

// elegirAviso devuelve el aviso de oleaje más nuevo. Uno sin número reconocible quedaría último y se tomaría el
// anterior sin decir nada: si es más nuevo (id del portal mayor o, sin id, más arriba en la página), va primero y, al
// no poder leerlo, se avisa.
func elegirAviso(enPagina []Item) Item {
	orden := func(it Item) int { _, o := numeroDeTitulo(it.Titulo); return o }
	mejor := 0
	for i := range enPagina {
		if orden(enPagina[i]) > orden(enPagina[mejor]) {
			mejor = i
		}
	}
	for i, it := range enPagina {
		if orden(it) != -1 {
			continue
		}
		posterior := i < mejor
		if a, b := it.ID, enPagina[mejor].ID; a != "" && b != "" {
			posterior = numero(a) > numero(b)
		}
		if posterior {
			return it
		}
	}
	return enPagina[mejor]
}

// Construir lee las dos páginas del portal. previo es el dhn.json anterior, o nil.
func Construir(htmlAvisos, htmlTsunami string, previo *Datos, ahora time.Time) (*Datos, error) {
	enPagina := filtrar(SepararItems(htmlAvisos), reEsOleaje)
	if len(enPagina) == 0 {
		return nil, errors.New("La página de avisos no trae ningún aviso de oleaje")
	}
	d := &Datos{GeneradoEn: comun.Iso(ahora), Tsunami: []Boletin{}, Vistos: map[string]*string{}}

	elegido := elegirAviso(enPagina)
	aviso, err := ParseAviso(elegido)
	if err == nil {
		err = revisarLimites(aviso)
	}
	if err == nil {
		d.Aviso = aviso
	} else {
		var ne *NoEntendido
		if !errors.As(err, &ne) {
			return nil, err
		}
		d.ParseError = true
		if previo != nil {
			d.Aviso = previo.Aviso // último aviso que sí entendimos
		}
		d.AvisoCrudo = &AvisoCrudo{elegido.Titulo, elegido.Texto, urlDeAviso(elegido.ID), ne.Motivo}
	}

	if previo != nil {
		maps.Copy(d.Vistos, previo.Vistos)
	}
	boletines := filtrar(SepararItems(htmlTsunami), reEsSismo)
	if len(boletines) == 0 {
		return nil, errors.New("La página de sismo/tsunami no trae ningún boletín")
	}
	for _, it := range boletines {
		b, ok := ParseTsunami(it)
		if !ok { // un boletín ilegible se trata como alerta
			b = Boletin{Numero: it.Titulo, GeneraTsunamiEnPeru: true, TextoCrudo: it.Texto}
		}
		if _, visto := d.Vistos[b.Numero]; !visto {
			// En la primera corrida (sin previo) no se sabe cuándo apareció: queda en null y no cuenta como reciente.
			d.Vistos[b.Numero] = nil
			if previo != nil {
				d.Vistos[b.Numero] = &d.GeneradoEn
			}
		}
		b.VistoEn = d.Vistos[b.Numero]
		if len(d.Tsunami) < maxTsunami && vigente(b, ahora) {
			d.Tsunami = append(d.Tsunami, b)
		}
	}
	return d, validar(d)
}

func vigente(b Boletin, ahora time.Time) bool {
	referencia := b.FechaLocal
	if referencia == nil {
		if b.Evento != nil {
			_, anio, _ := strings.Cut(*b.Evento, "-")
			if n := numero(anio); n != 0 && n != ahora.In(comun.Lima).Year() {
				return false // sin fecha y de otro año
			}
		}
		referencia = b.VistoEn
	}
	if referencia == nil {
		return false
	}
	t, ok := comun.LeerInstante(*referencia)
	return ok && ahora.Sub(t) <= ventanaTsunami
}

func filtrar(items []Item, re *regexp.Regexp) []Item {
	return slices.DeleteFunc(items, func(it Item) bool { return !re.MatchString(it.Titulo) })
}

func revisarLimites(a *Aviso) error {
	for _, t := range a.Tramos {
		for _, limite := range []string{t.Desde, t.Hasta} {
			if !lugares[limite] {
				return noEntiendo(`Límite de tramo desconocido: "%s"`, limite)
			}
		}
	}
	return nil
}

// validar es la última comprobación antes de publicar (el aviso puede venir de un dhn.json anterior).
func validar(d *Datos) error {
	falla := func(f string, a ...any) error { return fmt.Errorf("dhn.json inválido: "+f, a...) }
	if d.Aviso == nil {
		if !d.ParseError {
			return falla("sin aviso y sin parseError")
		}
		return nil
	}
	if !reNumeroAv.MatchString(d.Aviso.Numero) {
		return falla("aviso.numero")
	}
	if len(d.Aviso.Tramos) == 0 {
		return falla("aviso.tramos")
	}
	for _, t := range d.Aviso.Tramos {
		if t.Desde == "" || t.Hasta == "" {
			return falla("tramo %s", t.Nombre)
		}
		if len(t.Linea) == 0 {
			return falla("linea de %s", t.Nombre)
		}
		for _, p := range t.Linea {
			if !slices.Contains(nivelesOk, p.Nivel) {
				return falla("nivel %s", p.Nivel)
			}
			if _, ok := comun.LeerInstante(p.Desde); !ok {
				return falla("desde %s", p.Desde)
			}
		}
	}
	return nil
}

// El propio código que lee el DHN: si cambia, se vuelve a procesar aunque el DHN no haya publicado nada.
//
//go:embed html.go aviso.go tsunami.go construir.go lugares.go
var lector embed.FS

func versionLector() string {
	h := sha256.New()
	for _, n := range []string{"html.go", "aviso.go", "tsunami.go", "construir.go", "lugares.go"} {
		b, _ := lector.ReadFile(n)
		h.Write(b)
	}
	return hex.EncodeToString(h.Sum(nil))
}

// Huella de lo que importa de las dos páginas (no sus adornos) y de la versión del lector.
func firmar(htmlAvisos, htmlTsunami, version string) string {
	contenido := []any{version}
	for _, html := range []string{htmlAvisos, htmlTsunami} {
		contenido = append(contenido, filtrar(SepararItems(html), reNuestros))
	}
	b, _ := comun.JSON(contenido, "")
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// LeerNovedades procesa solo si el DHN publicó algo nuevo. Sin novedades devuelve el dato anterior con la hora de esta
// comprobación (la app la usa para saber que está al día). Una página de error tiene otra huella, así que se intenta
// procesar y falla sin pisar lo anterior.
func LeerNovedades(htmlAvisos, htmlTsunami string, previo *Datos, ahora time.Time) (d *Datos, cambio bool, err error) {
	firma := firmar(htmlAvisos, htmlTsunami, versionLector())
	if previo != nil && previo.Firma == firma {
		igual := *previo
		igual.GeneradoEn = comun.Iso(ahora)
		return &igual, false, nil
	}
	if d, err = Construir(htmlAvisos, htmlTsunami, previo, ahora); err != nil {
		return nil, false, err
	}
	d.Firma = firma
	return d, true, nil
}
