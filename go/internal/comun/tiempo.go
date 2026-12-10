package comun

import (
	"fmt"
	"math"
	"strings"
	"time"
)

// Lima es UTC-5, sin horario de verano.
var Lima = time.FixedZone("Lima", -5*3600)

var Meses = map[string]int{
	"enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
	"agosto": 8, "setiembre": 9, "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}

var diasSemana = [...]string{"domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"}

// QuitarTildes deja las letras latinas sin tilde ni diéresis (la ñ queda en n).
func QuitarTildes(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= 0x300 && r <= 0x36f {
			return -1
		}
		if n, ok := sinTilde[r]; ok {
			return n
		}
		return r
	}, s)
}

// FechaIso devuelve 'YYYY-MM-DD' (fecha civil, sin zona).
func FechaIso(anio, mes, dia int) string { return fmt.Sprintf("%d-%02d-%02d", anio, mes, dia) }

func civil(iso string) time.Time {
	var a, m, d int
	fmt.Sscanf(iso, "%d-%d-%d", &a, &m, &d)
	return time.Date(a, time.Month(m), d, 0, 0, 0, 0, time.UTC)
}

func SumarDias(iso string, n int) string { return civil(iso).AddDate(0, 0, n).Format(time.DateOnly) }

// DiaSemana da el nombre en minúsculas y sin tildes.
func DiaSemana(iso string) string { return diasSemana[civil(iso).Weekday()] }

// InstanteLima devuelve 'YYYY-MM-DDTHH:00:00-05:00'.
func InstanteLima(iso string, hora int) string { return fmt.Sprintf("%sT%02d:00:00-05:00", iso, hora) }

// Iso escribe el instante como toISOString() de JavaScript: UTC con milisegundos.
func Iso(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

// LeerInstante lee una fecha con hora y zona; ok es false si no se entiende.
func LeerInstante(s string) (t time.Time, ok bool) {
	t, err := time.Parse(time.RFC3339, s)
	return t, err == nil
}

// Redondear redondea a `decimales` como Math.round (las mitades suben).
func Redondear(x float64, decimales int) float64 {
	p := math.Pow10(decimales)
	return math.Floor(x*p+0.5) / p
}
