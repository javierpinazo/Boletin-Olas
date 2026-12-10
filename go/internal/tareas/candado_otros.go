//go:build !unix

package tareas

import (
	"sync"
	"time"
)

var candados sync.Map

// En Windows (solo para desarrollo) el candado vale dentro del mismo programa, no entre programas.
func tomar(ruta string, espera time.Duration) (soltar func(), ok bool) {
	for limite := time.Now().Add(espera); ; time.Sleep(200 * time.Millisecond) {
		if _, ocupado := candados.LoadOrStore(ruta, true); !ocupado {
			return func() { candados.Delete(ruta) }, true
		}
		if !time.Now().Before(limite) {
			return nil, false
		}
	}
}
