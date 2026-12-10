// Package dhn lee el portal del DHN (avisos de oleaje y boletines de sismo/tsunami) y arma data/dhn.json.
package dhn

import (
	"regexp"
	"strconv"
	"strings"

	"boletin-olas/internal/comun"
)

var entidades = map[string]string{
	"nbsp": " ", "amp": "&", "lt": "<", "gt": ">", "quot": `"`, "apos": "'",
	"aacute": "á", "eacute": "é", "iacute": "í", "oacute": "ó", "uacute": "ú", "ntilde": "ñ", "uuml": "ü",
	"Aacute": "Á", "Eacute": "É", "Iacute": "Í", "Oacute": "Ó", "Uacute": "Ú", "Ntilde": "Ñ", "Uuml": "Ü",
	"ordm": "º", "deg": "°", "iexcl": "¡", "iquest": "¿",
}

var (
	reBr        = comun.Regex(`(?i)<br\s*/?>`)
	reCierre    = regexp.MustCompile(`(?i)</(div|p|h\d)>`)
	reEtiqueta  = regexp.MustCompile(`<[^>]*>`)
	reEntidad   = regexp.MustCompile(`(?i)&(#x[0-9a-f]+|#\d+|[a-z]+);`)
	reBlancos   = regexp.MustCompile(`[ \t\r\f\v]+`)
	reSalto     = regexp.MustCompile(` ?\n ?`)
	reSaltos    = regexp.MustCompile(`\n{3,}`)
	reTitulo    = regexp.MustCompile(`(?s)<div class="accordion-title">(.*?)</div>`)
	reID        = regexp.MustCompile(`pdf-aviso-especial/(\d+)`)
	reCorchetes = comun.Regex(`\s*\[[^\]]*\]\s*$`)
)

// Entidades con nombre conocidas y numéricas (&#243; / &#xF3;); las desconocidas quedan como están.
func decodificar(m string) string {
	cuerpo := m[1 : len(m)-1]
	if cuerpo[0] != '#' {
		if s, ok := entidades[cuerpo]; ok {
			return s
		}
		return m
	}
	digitos, base := cuerpo[1:], 10
	if digitos[0] == 'x' || digitos[0] == 'X' {
		digitos, base = digitos[1:], 16
	}
	n, err := strconv.ParseInt(digitos, base, 64)
	if err != nil || n <= 0 || n > 0x10ffff {
		return m
	}
	return string(rune(n))
}

func htmlATexto(html string) string {
	s := reBr.ReplaceAllString(html, "\n")
	s = reCierre.ReplaceAllString(s, "\n")
	s = reEtiqueta.ReplaceAllString(s, "")
	s = reEntidad.ReplaceAllStringFunc(s, decodificar)
	s = reBlancos.ReplaceAllString(s, " ")
	s = reSalto.ReplaceAllString(s, "\n")
	s = reSaltos.ReplaceAllString(s, "\n\n")
	return comun.Recortar(s)
}

// Item es un aviso o boletín del portal. ID es "" si no trae enlace al PDF.
type Item struct{ ID, Titulo, Texto string }

// SepararItems: cada aviso o boletín es un <div class="position-relative"> con accordion-header-links (enlace al PDF
// con el id), accordion-title y accordion-content.
func SepararItems(html string) []Item {
	var items []Item
	for _, trozo := range strings.Split(html, `<div class="position-relative">`)[1:] {
		titulo := reTitulo.FindStringSubmatch(trozo)
		partes := strings.Split(trozo, `<div class="accordion-content">`)
		if titulo == nil || len(partes) < 2 {
			continue
		}
		it := Item{
			Titulo: reCorchetes.ReplaceAllString(htmlATexto(titulo[1]), ""),
			Texto:  htmlATexto(partes[1]),
		}
		if id := reID.FindStringSubmatch(trozo); id != nil {
			it.ID = id[1]
		}
		items = append(items, it)
	}
	return items
}
