package dhn

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"boletin-olas/internal/comun"
)

// Boletin de sismo/tsunami. VistoEn es la primera vez que esta app lo vio.
type Boletin struct {
	Numero              string   `json:"numero"`
	Evento              *string  `json:"evento"`
	Version             int      `json:"version"`
	FechaLocal          *string  `json:"fechaLocal"`
	Lugar               *string  `json:"lugar"`
	Magnitud            *float64 `json:"magnitud"`
	GeneraTsunamiEnPeru bool     `json:"generaTsunamiEnPeru"`
	TextoCrudo          string   `json:"textoCrudo"`
	VistoEn             *string  `json:"vistoEn"`
}

var (
	// "no genera tsunami en litoral peruano", con o sin "el".
	reSinRiesgo = regexp.MustCompile(`no genera tsunami en (?:el )?litoral peruano`)
	// "BOLETÍN DE SISMO TSUNAMI N° 28-2026-2" (también Nº, No., Nro., NRO).
	reNumeroBoletin = comun.Regex(`(?i)\bN(?:[°º]|ro\.?|o\.)\s*(\d+-\d{4})-(\d+)`)
	reEspacios      = comun.Regex(`\s+`)
	reFechaLocal    = regexp.MustCompile(`el dia (\d{1,2}) (?:de )?([a-z]+) (?:de )?(\d{4}), a (\d{1,2}):(\d{2})(?::\d{2})? hora local`)
	reLugar         = comun.Regex(`(?i)localizado (.+?)(?:, en tierra)?, con una magnitud`)
	reMagnitud      = regexp.MustCompile(`magnitud de ([\d.,]+) mw`)
)

// ParseTsunami devuelve ok=false si el título no trae número. Un texto que no entendemos se considera alerta (mejor
// falso positivo que falso negativo): GeneraTsunamiEnPeru es true siempre que falte la frase explícita.
func ParseTsunami(it Item) (b Boletin, ok bool) {
	m := reNumeroBoletin.FindStringSubmatch(it.Titulo)
	if m == nil {
		return b, false
	}
	plano := reEspacios.ReplaceAllString(sinTildes(it.Texto), " ")
	b = Boletin{
		Numero: m[1] + "-" + m[2], Evento: &m[1], Version: numero(m[2]),
		GeneraTsunamiEnPeru: !reSinRiesgo.MatchString(plano), TextoCrudo: it.Texto,
	}
	if f := reFechaLocal.FindStringSubmatch(plano); f != nil && comun.Meses[f[2]] != 0 {
		s := fmt.Sprintf("%sT%02d:%s:00-05:00", comun.FechaIso(numero(f[3]), comun.Meses[f[2]], numero(f[1])), numero(f[4]), f[5])
		b.FechaLocal = &s
	}
	if l := reLugar.FindStringSubmatch(it.Texto); l != nil {
		s := comun.Recortar(l[1])
		b.Lugar = &s
	}
	if g := reMagnitud.FindStringSubmatch(plano); g != nil {
		if v, err := strconv.ParseFloat(strings.Replace(g[1], ",", ".", 1), 64); err == nil {
			b.Magnitud = &v
		}
	}
	return b, true
}

func sinTildes(s string) string { return strings.ToLower(comun.QuitarTildes(s)) }

// numero lee dígitos que una expresión regular ya validó.
func numero(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}
