// Package grifos arma data/grifos.json con los precios de Osinergmin (registro SCOP: el mismo que alimenta Facilito).
package grifos

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"boletin-olas/internal/comun"
)

// "Últimos precios registrados en EVPC", un .xlsx público que Osinergmin actualiza a diario. No trae coordenadas, así
// que "en tu ruta" se decide por distrito y por avenidas citadas en la dirección.
const urlEVPC = "https://www.osinergmin.gob.pe/seccion/centro_documental/hidrocarburos/SCOP/SCOP-DOCS/2026/Registro-precios/Ultimos-Precios-Registrados-EVPC.xlsx"

// Config es la sección "grifos" de site/config.json.
type Config struct {
	Producto         string `json:"producto"`
	Etiqueta         string `json:"etiqueta"`
	MaximoDiasPrecio int    `json:"maximoDiasPrecio"`
	CuantosPorZona   int    `json:"cuantosPorZona"`
	CuantosLima      int    `json:"cuantosLima"`
	Favoritos        []struct {
		Nombre string `json:"nombre"`
		Codigo string `json:"codigo"`
	} `json:"favoritos"`
	Zonas []struct {
		Nombre    string   `json:"nombre"`
		Distritos []string `json:"distritos"`
		Avenidas  []string `json:"avenidas"`
	} `json:"zonas"`
}

type Grifo struct {
	ID        string  `json:"id"`
	Razon     string  `json:"razon"`
	Distrito  string  `json:"distrito"`
	Direccion string  `json:"direccion"`
	Precio    float64 `json:"precio"`
	Fecha     string  `json:"fecha"`
	Dias      int     `json:"dias"`
	provincia string
}

type favorito struct {
	Nombre string `json:"nombre"`
	Grifo
}

type favoritoSinPrecio struct {
	Nombre    string `json:"nombre"`
	ID        string `json:"id"`
	SinPrecio bool   `json:"sinPrecio"`
}

type Zona struct {
	Nombre string  `json:"nombre"`
	Grifos []Grifo `json:"grifos"`
}

type Datos struct {
	GeneradoEn  string   `json:"generadoEn"`
	Fuente      string   `json:"fuente"`
	Producto    string   `json:"producto"`
	Unidad      string   `json:"unidad"`
	MedianaLima *float64 `json:"medianaLima"`
	Favoritos   []any    `json:"favoritos"`
	Zonas       []Zona   `json:"zonas"`
	Lima        []Grifo  `json:"lima"`
}

func sinEspaciosDobles(s string) string {
	return strings.Join(strings.FieldsFunc(s, comun.EsEspacio), " ")
}

func norm(s string) string { return sinEspaciosDobles(strings.ToUpper(comun.QuitarTildes(s))) }

// Fecha de Excel (días desde 1899-12-30, con fracción) -> 'YYYY-MM-DD'.
func fechaExcel(serie string) (string, error) {
	n, err := strconv.ParseFloat(strings.TrimSpace(serie), 64)
	if err != nil || math.IsNaN(n) || math.Abs(n) > 1e7 {
		return "", fmt.Errorf("fecha de registro que no entiendo: %q", serie)
	}
	return time.UnixMilli(int64(math.Floor((n-25569)*86_400_000 + 0.5))).UTC().Format(time.DateOnly), nil
}

// leerGrifos deja un grifo por código de Osinergmin; si tiene varias filas del producto, la de registro más reciente.
func leerGrifos(xlsx []byte, producto string, ahora time.Time) ([]Grifo, error) {
	var grifos []Grifo
	donde := map[string]int{} // código -> posición en grifos
	var columnas map[string]int
	producto = norm(producto)

	err := recorrerXlsx(xlsx, func(fila []string) error {
		if columnas == nil {
			columnas = map[string]int{}
			for i, nombre := range fila {
				columnas[nombre] = i
			}
			return nil
		}
		v := func(nombre string) string {
			if i, ok := columnas[nombre]; ok && i < len(fila) {
				return fila[i]
			}
			return ""
		}
		if norm(v("DEPARTAMENTO")) != "LIMA" || norm(v("PRODUCTO")) != producto || norm(v("PRODUCTO_ACTIVO")) == "NO" {
			return nil
		}
		precio, err := strconv.ParseFloat(strings.TrimSpace(v("PRECIO_VENTA")), 64)
		if err != nil || !(precio > 5 && precio < 80) {
			return nil
		}
		fecha, err := fechaExcel(v("FCHA_REGISTRO"))
		if err != nil {
			return err
		}
		id := v("CODIGO_OSINERG")
		i, repetido := donde[id]
		if repetido && grifos[i].Fecha >= fecha {
			return nil
		}
		mediodia, _ := time.Parse(time.RFC3339, fecha+"T12:00:00Z")
		g := Grifo{
			ID: id, Razon: comun.Recortar(v("RAZON")), Distrito: comun.Recortar(v("DISTRITO")), provincia: norm(v("PROVINCIA")),
			Direccion: sinEspaciosDobles(v("DIRECCION")), Precio: comun.Redondear(precio, 2), Fecha: fecha,
			Dias: max(0, int(math.Floor(ahora.Sub(mediodia).Hours()/24+0.5))),
		}
		if repetido {
			grifos[i] = g
			return nil
		}
		donde[id] = len(grifos)
		grifos = append(grifos, g)
		return nil
	})
	return grifos, err
}

func construir(xlsx []byte, c Config, ahora time.Time) (*Datos, error) {
	todos, err := leerGrifos(xlsx, c.Producto, ahora)
	if err != nil {
		return nil, err
	}
	d := &Datos{
		GeneradoEn: comun.Iso(ahora), Fuente: "Osinergmin, últimos precios registrados por los grifos (SCOP/Facilito)",
		Producto: c.Etiqueta, Unidad: "galón", Favoritos: []any{}, Zonas: []Zona{}, Lima: []Grifo{},
	}
	for _, f := range c.Favoritos {
		i := slices.IndexFunc(todos, func(g Grifo) bool { return g.ID == f.Codigo })
		if i < 0 {
			d.Favoritos = append(d.Favoritos, favoritoSinPrecio{f.Nombre, f.Codigo, true})
		} else {
			d.Favoritos = append(d.Favoritos, favorito{f.Nombre, todos[i]})
		}
	}

	var lima []Grifo
	for _, g := range todos {
		if g.provincia == "LIMA" && g.Dias <= c.MaximoDiasPrecio {
			lima = append(lima, g)
		}
	}
	slices.SortStableFunc(lima, func(a, b Grifo) int {
		return cmp.Or(cmp.Compare(a.Precio, b.Precio), cmp.Compare(a.Dias, b.Dias))
	})
	if len(lima) > 0 {
		d.MedianaLima = &lima[len(lima)/2].Precio
	}

	for _, z := range c.Zonas {
		d.Zonas = append(d.Zonas, Zona{z.Nombre, []Grifo{}})
	}
	for _, g := range lima { // ya van del más barato al más caro
		if len(d.Lima) < c.CuantosLima {
			d.Lima = append(d.Lima, g)
		}
		if i := zonaDe(g, c); i >= 0 && len(d.Zonas[i].Grifos) < c.CuantosPorZona {
			d.Zonas[i].Grifos = append(d.Zonas[i].Grifos, g)
		}
	}
	return d, nil
}

// Cada grifo cuenta en la primera zona (tramo de la ruta) que lo reclame por distrito o por avenida en la dirección.
func zonaDe(g Grifo, c Config) int {
	distrito, direccion := norm(g.Distrito), norm(g.Direccion)
	for i, z := range c.Zonas {
		if slices.ContainsFunc(z.Distritos, func(s string) bool { return norm(s) == distrito }) ||
			slices.ContainsFunc(z.Avenidas, func(s string) bool { return strings.Contains(direccion, norm(s)) }) {
			return i
		}
	}
	return -1
}

// Actualizar escribe destino. Si algo falla, conserva el archivo anterior y devuelve el error.
func Actualizar(ctx context.Context, cliente *http.Client, c Config, destino string, ahora time.Time) error {
	xlsx, err := comun.Bajar(ctx, cliente, "Osinergmin", urlEVPC, 2*time.Minute)
	if err != nil {
		return err
	}
	d, err := construir(xlsx, c, ahora)
	if err != nil {
		return err
	}
	if len(d.Lima) == 0 {
		return errors.New("El registro no trajo precios de Lima")
	}
	b, err := comun.JSON(d, "")
	if err != nil {
		return err
	}
	if err := comun.Escribir(destino, append(b, '\n')); err != nil {
		return err
	}
	enRuta := 0
	for _, z := range d.Zonas {
		enRuta += len(z.Grifos)
	}
	log.Printf("grifos.json escrito: %d favoritos, %d en ruta, mediana S/ %g", len(d.Favoritos), enRuta, *d.MedianaLima)
	return nil
}
