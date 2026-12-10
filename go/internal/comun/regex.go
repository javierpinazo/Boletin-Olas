// Package comun reúne lo que comparten las demás partes: texto, fechas de Lima, JSON y descargas.
package comun

import (
	"regexp"
	"strings"
)

// Espacios que reconocen \s y trim() de JavaScript (incluye el espacio duro, que el portal del DHN usa a veces).
const espacios = `\t\n\v\f\r \x{a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}`

// Regex compila un patrón dando a \s y al punto el alcance que tienen en JavaScript: en Go, \s es solo ASCII.
func Regex(patron string) *regexp.Regexp {
	var b strings.Builder
	enClase := false
	for i := 0; i < len(patron); i++ {
		c := patron[i]
		switch {
		case c == '\\' && i+1 < len(patron):
			i++
			switch {
			case patron[i] != 's':
				b.WriteByte(c)
				b.WriteByte(patron[i])
			case enClase:
				b.WriteString(espacios)
			default:
				b.WriteString("[" + espacios + "]")
			}
		case c == '[' && !enClase:
			enClase = true
			b.WriteByte(c)
		case c == ']' && enClase:
			enClase = false
			b.WriteByte(c)
		case c == '.' && !enClase:
			b.WriteString(`[^\n\r\x{2028}\x{2029}]`)
		default:
			b.WriteByte(c)
		}
	}
	return regexp.MustCompile(b.String())
}

// Recortar equivale a trim() de JavaScript.
func Recortar(s string) string {
	return strings.TrimFunc(s, EsEspacio)
}

func EsEspacio(r rune) bool {
	switch {
	case r >= '\t' && r <= '\r', r == ' ', r == 0xa0, r == 0x1680, r >= 0x2000 && r <= 0x200a,
		r == 0x2028, r == 0x2029, r == 0x202f, r == 0x205f, r == 0x3000, r == 0xfeff:
		return true
	}
	return false
}
