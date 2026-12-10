// Package sitio arma la carpeta _site (lo que ve el público) y la sirve.
package sitio

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"boletin-olas/internal/comun"
)

// Armar junta la página (carpeta fuente) y los datos de <trabajo>/data en <trabajo>/_site. Se arma en una carpeta
// temporal y se cambia de lugar con dos renombrados, así quien esté sirviendo _site casi nunca ve una carpeta a medio
// copiar; si algo falla, queda la versión anterior.
func Armar(fuente, trabajo string) error {
	salida := filepath.Join(trabajo, "_site")
	nueva, vieja := salida+".nuevo", salida+".viejo"
	if err := errors.Join(os.RemoveAll(nueva), os.RemoveAll(vieja)); err != nil {
		return err
	}
	if err := llenar(fuente, filepath.Join(trabajo, "data"), nueva); err != nil {
		return errors.Join(err, os.RemoveAll(nueva))
	}
	if comun.Existe(salida) {
		if err := os.Rename(salida, vieja); err != nil {
			return err
		}
	}
	if err := os.Rename(nueva, salida); err != nil {
		return errors.Join(err, os.Rename(vieja, salida))
	}
	return os.RemoveAll(vieja)
}

func llenar(fuente, datos, nueva string) error {
	if err := os.CopyFS(nueva, os.DirFS(fuente)); err != nil {
		return err
	}
	for _, n := range []string{"dhn.json", "temp-mar.json", "grifos.json"} {
		if err := copiar(filepath.Join(datos, n), filepath.Join(nueva, "data", n)); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	// Copias del mar, una por playa (sin los temporales que se estén escribiendo).
	mar, err := os.ReadDir(filepath.Join(datos, "mar"))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	for _, f := range mar {
		if !strings.HasSuffix(f.Name(), ".json") {
			continue
		}
		if err := copiar(filepath.Join(datos, "mar", f.Name()), filepath.Join(nueva, "data", "mar", f.Name())); err != nil {
			return err
		}
	}
	return nil
}

func copiar(origen, destino string) error {
	b, err := os.ReadFile(origen)
	if err != nil {
		return err
	}
	return comun.Escribir(destino, b)
}

// PublicarDHN copia solo el dhn.json al sitio ya armado (cuando no hay nada más que cambiar).
func PublicarDHN(trabajo string) error {
	return copiar(filepath.Join(trabajo, "data", "dhn.json"), filepath.Join(trabajo, "_site", "data", "dhn.json"))
}
