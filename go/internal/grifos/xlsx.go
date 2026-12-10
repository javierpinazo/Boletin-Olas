package grifos

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

// recorrerXlsx lee la primera hoja de un .xlsx (un zip con XML) y llama a fn con cada fila, encabezado incluido. La
// fila se reutiliza entre llamadas: el registro es grande y así no se carga entero en memoria.
func recorrerXlsx(datos []byte, fn func(fila []string) error) error {
	z, err := zip.NewReader(bytes.NewReader(datos), int64(len(datos)))
	if err != nil {
		return errors.New("No es un archivo zip/xlsx válido")
	}
	var compartidas []string
	if f, err := z.Open("xl/sharedStrings.xml"); err == nil {
		compartidas, err = leerCompartidas(f)
		f.Close()
		if err != nil {
			return err
		}
	}
	hoja, err := z.Open("xl/worksheets/sheet1.xml")
	if err != nil {
		return errors.New("El xlsx no tiene la hoja 1")
	}
	defer hoja.Close()
	return leerHoja(hoja, compartidas, fn)
}

func leerCompartidas(r io.Reader) ([]string, error) {
	var lista []string
	var actual strings.Builder
	enTexto := false
	d := xml.NewDecoder(r)
	for {
		tok, err := d.RawToken()
		if err == io.EOF {
			return lista, nil
		}
		if err != nil {
			return nil, fmt.Errorf("textos del xlsx dañados: %w", err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "si" {
				actual.Reset()
			}
			enTexto = t.Name.Local == "t"
		case xml.EndElement:
			if t.Name.Local == "si" {
				lista = append(lista, actual.String())
			}
			enTexto = false
		case xml.CharData:
			if enTexto {
				actual.Write(t)
			}
		}
	}
}

func leerHoja(r io.Reader, compartidas []string, fn func([]string) error) error {
	var fila []string
	var valor strings.Builder
	col, tipo, enValor := -1, "", false
	d := xml.NewDecoder(r)
	for {
		tok, err := d.RawToken()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return fmt.Errorf("hoja del xlsx dañada: %w", err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "row":
				fila = fila[:0]
			case "c":
				col, tipo = -1, ""
				valor.Reset()
				for _, a := range t.Attr {
					switch a.Name.Local {
					case "r":
						col = columna(a.Value)
					case "t":
						tipo = a.Value
					}
				}
			case "v", "t":
				enValor = true
			}
		case xml.CharData:
			if enValor {
				valor.Write(t)
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "v", "t":
				enValor = false
			case "c":
				if col < 0 {
					continue
				}
				texto := valor.String()
				if tipo == "s" {
					i, err := strconv.Atoi(texto)
					texto = ""
					if err == nil && i >= 0 && i < len(compartidas) {
						texto = compartidas[i]
					}
				}
				for len(fila) <= col {
					fila = append(fila, "")
				}
				fila[col] = texto
			case "row":
				if err := fn(fila); err != nil {
					return err
				}
			}
		}
	}
}

// "B7" -> 1; -1 si no es una referencia de celda.
func columna(ref string) int {
	n := 0
	for _, c := range ref {
		if c < 'A' || c > 'Z' {
			break
		}
		n = n*26 + int(c-'A') + 1
		if n > 16_384 { // máximo de Excel
			return -1
		}
	}
	return n - 1
}
