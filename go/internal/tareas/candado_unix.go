//go:build unix

package tareas

import (
	"os"
	"path/filepath"
	"syscall"
	"time"
)

// tomar consigue el candado de un archivo (flock), esperando como mucho `espera`. Sirve entre procesos, p. ej. el
// servicio y una corrida a mano; el sistema lo suelta solo si el programa muere.
func tomar(ruta string, espera time.Duration) (soltar func(), ok bool) {
	if os.MkdirAll(filepath.Dir(ruta), 0o755) != nil {
		return nil, false
	}
	f, err := os.OpenFile(ruta, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, false
	}
	for limite := time.Now().Add(espera); ; time.Sleep(200 * time.Millisecond) {
		if syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) == nil {
			return func() { f.Close() }, true
		}
		if !time.Now().Before(limite) {
			f.Close()
			return nil, false
		}
	}
}
