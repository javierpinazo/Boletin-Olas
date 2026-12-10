package tempmar

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"boletin-olas/internal/comun"
)

const (
	diasDeSerie   = 45
	vigencia      = 12 * time.Hour // el dato es diario
	enParalelo    = 4
	diasAtrasoMax = 3 // NOAA suele ir 1 o 2 días atrás; a veces se detiene sin dar error
)

var fuentes = map[string]string{"oisst": "NOAA OISST v2.1 (preliminar)", "openmeteo": "Open-Meteo Marine (respaldo)"}

type Zona struct {
	ID  string  `json:"id"`
	Lat float64 `json:"lat"`
	Lon float64 `json:"lon"`
}

// Medida es la temperatura reciente de una zona; Serie son pares [fecha, grados].
type Medida struct {
	Fecha   string   `json:"fecha"`
	Actual  float64  `json:"actual"`
	Fuente  string   `json:"fuente"`
	Serie   [][2]any `json:"serie"`
	LeidoEn string   `json:"leidoEn"`
}

type Datos struct {
	GeneradoEn string  `json:"generadoEn"`
	Fuente     string  `json:"fuente"`
	Zonas      enOrden `json:"zonas"`
}

// enOrden se escribe como objeto respetando el orden del catálogo (un map de Go saldría alfabético).
type enOrden struct {
	ids []string
	por map[string]*Medida
}

func (z enOrden) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	for i, id := range z.ids {
		clave, _ := comun.JSON(id, "")
		valor, err := comun.JSON(z.por[id], "")
		if err != nil {
			return nil, err
		}
		if i > 0 {
			b.WriteByte(',')
		}
		fmt.Fprintf(&b, "%s:%s", clave, valor)
	}
	return []byte("{" + b.String() + "}"), nil
}

// ¿La medida es de hace más de diasAtrasoMax días, contados en fecha de Lima?
func atrasada(m *Medida, ahora time.Time) bool {
	hoy := ahora.In(comun.Lima).Format(time.DateOnly)
	return m.Fecha < comun.SumarDias(hoy, -diasAtrasoMax)
}

func nuevaMedida(filas []dia, fuente, leidoEn string) *Medida {
	ultima := filas[len(filas)-1]
	m := &Medida{Fecha: ultima.fecha, Actual: comun.Redondear(ultima.sst, 1), Fuente: fuente, LeidoEn: leidoEn}
	for _, f := range filas {
		m.Serie = append(m.Serie, [2]any{f.fecha, comun.Redondear(f.sst, 1)})
	}
	return m
}

// construir lee cada zona dentro de un plazo total; una zona que falla conserva su dato anterior. `espera` es la pausa
// entre reintentos a NOAA.
func construir(ctx context.Context, cliente *http.Client, zonas []Zona, previo map[string]*Medida, ahora time.Time, espera, plazo time.Duration) (*Datos, error) {
	leidoEn := comun.Iso(ahora)
	desde := ahora.UTC().AddDate(0, 0, -diasDeSerie).Format(time.DateOnly)

	var pendientes []Zona
	for _, z := range zonas {
		if !vigente(previo[z.ID], ahora) {
			pendientes = append(pendientes, z)
		}
	}

	// NOAA dispone de 2/3 del plazo; el resto queda para el respaldo, que se pide todo a la vez.
	total, soltarTotal := context.WithTimeout(ctx, plazo)
	defer soltarTotal()
	noaa, soltarNoaa := context.WithTimeout(ctx, plazo*2/3)
	defer soltarNoaa()

	var mu sync.Mutex
	nuevas, errores := map[string]*Medida{}, map[string]error{}
	enCola(pendientes, enParalelo, func(z Zona) {
		filas, err := pedirCelda(noaa, cliente, z.Lat, z.Lon, desde, "", espera)
		mu.Lock()
		defer mu.Unlock()
		if err != nil {
			errores[z.ID] = err
			return
		}
		nuevas[z.ID] = nuevaMedida(filas, "oisst", leidoEn)
	})

	var sinDato []Zona
	for _, z := range pendientes {
		if m := nuevas[z.ID]; m == nil || atrasada(m, ahora) {
			sinDato = append(sinDato, z)
		}
	}
	enCola(sinDato, len(sinDato), func(z Zona) {
		filas, err := pedirOpenMeteo(total, cliente, z.Lat, z.Lon, ahora)
		mu.Lock()
		defer mu.Unlock()
		deNoaa := nuevas[z.ID]
		motivo := fmt.Sprintf("NOAA falló (%v)", errores[z.ID])
		if deNoaa != nil {
			motivo = fmt.Sprintf("NOAA atrasado (%s)", deNoaa.Fecha)
		}
		if err != nil {
			errores[z.ID] = fmt.Errorf("%s; respaldo: %w", motivo, err)
			log.Printf("%s: sin respaldo (%v).", z.ID, errores[z.ID])
			return
		}
		respaldo := nuevaMedida(filas, "openmeteo", leidoEn)
		if deNoaa != nil && respaldo.Fecha <= deNoaa.Fecha {
			return
		}
		nuevas[z.ID] = respaldo
		log.Printf("%s: %s; uso Open-Meteo.", z.ID, motivo)
	})

	d := &Datos{GeneradoEn: leidoEn, Zonas: enOrden{por: map[string]*Medida{}}}
	var usadas []string
	for _, z := range zonas {
		dato, anterior := nuevas[z.ID], previo[z.ID]
		// Un NOAA atrasado no pisa un dato anterior más reciente.
		if dato == nil || (anterior != nil && atrasada(dato, ahora) && anterior.Fecha > dato.Fecha) {
			dato = anterior
		}
		if dato == nil {
			continue
		}
		d.Zonas.ids = append(d.Zonas.ids, z.ID)
		d.Zonas.por[z.ID] = dato
		if f := fuentes[dato.Fuente]; !slices.Contains(usadas, f) {
			usadas = append(usadas, f)
		}
	}
	if len(usadas) == 0 {
		for _, z := range zonas {
			if errores[z.ID] != nil {
				return nil, errores[z.ID]
			}
		}
		return nil, errors.New("No hay zonas que leer")
	}
	d.Fuente = strings.Join(usadas, " + ")
	return d, nil
}

// Un dato leído hace menos de 12 h no se vuelve a pedir, salvo un satélite atrasado.
func vigente(m *Medida, ahora time.Time) bool {
	if m == nil {
		return false
	}
	leido, ok := comun.LeerInstante(m.LeidoEn)
	edad := ahora.Sub(leido)
	return ok && edad >= 0 && edad < vigencia && !(m.Fuente == "oisst" && atrasada(m, ahora))
}

// enCola atiende las zonas de a n a la vez.
func enCola(zonas []Zona, n int, fn func(Zona)) {
	turnos := make(chan struct{}, max(n, 1))
	var wg sync.WaitGroup
	for _, z := range zonas {
		turnos <- struct{}{}
		wg.Add(1)
		go func() {
			defer func() { <-turnos; wg.Done() }()
			fn(z)
		}()
	}
	wg.Wait()
}

// Actualizar escribe destino. Si todo falla, conserva el archivo anterior y devuelve el error.
func Actualizar(ctx context.Context, cliente *http.Client, zonas []Zona, destino string, ahora time.Time) error {
	var previo struct{ Zonas map[string]*Medida }
	if comun.LeerJSON(destino, &previo) != nil {
		previo.Zonas = nil // ausente, ilegible o con el formato antiguo: cuenta como sin previo
	}
	d, err := construir(ctx, cliente, zonas, previo.Zonas, ahora, 5*time.Second, time.Minute)
	if err != nil {
		return err
	}
	b, err := comun.JSON(d, "")
	if err != nil {
		return err
	}
	if err := comun.Escribir(destino, append(b, '\n')); err != nil {
		return err
	}
	var partes []string
	for _, id := range d.Zonas.ids {
		m := d.Zonas.por[id]
		partes = append(partes, fmt.Sprintf("%s %g °C (%s, %s)", id, m.Actual, m.Fecha, m.Fuente))
	}
	log.Printf("temp-mar.json escrito: %s", strings.Join(partes, ", "))
	return nil
}
