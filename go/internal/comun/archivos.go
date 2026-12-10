package comun

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
)

// JSON codifica sin escapar <, > ni &; sangria "" da la forma compacta. No añade salto de línea final.
func JSON(v any, sangria string) ([]byte, error) {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	e.SetIndent("", sangria)
	if err := e.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(b.Bytes(), []byte("\n")), nil
}

func LeerJSON(ruta string, v any) error {
	b, err := os.ReadFile(ruta)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

// Escribir guarda en un temporal y lo renombra: quien lea nunca ve un archivo a medias. Crea la carpeta si falta.
func Escribir(ruta string, datos []byte) error {
	if err := os.MkdirAll(filepath.Dir(ruta), 0o755); err != nil {
		return err
	}
	temporal := ruta + ".tmp"
	if err := os.WriteFile(temporal, datos, 0o644); err != nil {
		return err
	}
	return os.Rename(temporal, ruta)
}

func Existe(ruta string) bool {
	_, err := os.Stat(ruta)
	return err == nil
}
