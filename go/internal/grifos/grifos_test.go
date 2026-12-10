package grifos

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"boletin-olas/internal/comun"
	"boletin-olas/internal/prueba"
)

// El Excel real es muy grande para el repositorio: solo se compara con FUENTES (go/paridad/fuentes.mjs --con-grifos).
func TestIgualQueNode(t *testing.T) {
	f := prueba.Leer(t)
	if f.Grifos == nil {
		t.Skip("la grabación no trae grifos")
	}
	ahora, _ := comun.LeerInstante(f.Ahora)
	var c Config
	b, _ := json.Marshal(f.GrifosConfig)
	if err := json.Unmarshal(b, &c); err != nil {
		t.Fatal(err)
	}
	inicio := time.Now()
	d, err := construir(f.Respuestas[urlEVPC].Cuerpo, c, ahora)
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := comun.JSON(d, ""); string(b) != *f.Grifos {
		t.Errorf("\n  node: %s\n  go:   %s", *f.Grifos, b)
	}
	t.Logf("grifos iguales; Excel leído en %v", time.Since(inicio))
}

func libro(t *testing.T, hoja, textos string) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, s := range map[string]string{"xl/worksheets/sheet1.xml": hoja, "xl/sharedStrings.xml": textos} {
		w, err := z.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(s))
	}
	z.Close()
	return b.Bytes()
}

func TestConstruir(t *testing.T) {
	ahora := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	excel := func(dias int) string { return fmt.Sprint(46366 - dias) } // 46366 = 2026-12-10
	filas := [][]string{
		{"DEPARTAMENTO", "PROVINCIA", "DISTRITO", "PRODUCTO", "PRODUCTO_ACTIVO", "PRECIO_VENTA", "FCHA_REGISTRO", "CODIGO_OSINERG", "RAZON", "DIRECCION"},
		{"LIMA", "LIMA", "ATE", "Gasohol Premium", "SI", "20.5", excel(3), "1", "Viejo", "Av. Uno"},
		{"LIMA", "LIMA", "ATE", "Gasohol Premium", "SI", "21.456", excel(1), "1", " Uno &amp; Cía ", "Av.  Javier   Prado 100"},
		{"LIMA", "LIMA", "JESUS MARIA", "GASOHOL PREMIUM", "SI", "19", excel(2), "2", "Dos", "Jr. Dos"},
		{"LIMA", "LIMA", "ATE", "GASOHOL PREMIUM", "SI", "18", excel(60), "3", "Vencido", "Av. Tres"},
		{"LIMA", "HUARAL", "CHANCAY", "GASOHOL PREMIUM", "SI", "17", excel(1), "4", "Otra provincia", "Jesús María"},
		{"LIMA", "LIMA", "ATE", "GASOHOL REGULAR", "SI", "15", excel(1), "5", "Otro producto", "-"},
		{"LIMA", "LIMA", "ATE", "GASOHOL PREMIUM", "NO", "15", excel(1), "6", "Inactivo", "-"},
		{"LIMA", "LIMA", "ATE", "GASOHOL PREMIUM", "SI", "0.1", excel(1), "7", "Precio absurdo", "-"},
	}
	// Textos de la primera fila compartidos (t="s"); el resto, en línea o como valor.
	var hoja, textos strings.Builder
	for i, f := range filas {
		fmt.Fprintf(&hoja, `<row r="%d">`, i+1)
		for k, v := range f {
			ref := fmt.Sprintf("%c%d", 'A'+k, i+1)
			switch {
			case i == 0:
				fmt.Fprintf(&textos, "<si><r><t>%s</t></r><r><t xml:space=\"preserve\">%s</t></r></si>", v[:2], v[2:])
				fmt.Fprintf(&hoja, `<c r="%s" t="s"><v>%d</v></c>`, ref, k)
			case k == 5 || k == 6:
				fmt.Fprintf(&hoja, `<c r="%s" s="1"><v>%s</v></c>`, ref, v)
			default:
				fmt.Fprintf(&hoja, `<c r="%s" t="inlineStr"><is><t>%s</t></is></c>`, ref, v)
			}
		}
		hoja.WriteString("</row>")
	}
	xlsx := libro(t, `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>`+hoja.String()+`</sheetData></worksheet>`, "<sst>"+textos.String()+"</sst>")

	var c Config
	json.Unmarshal([]byte(`{"producto":"GASOHOL PREMIUM","etiqueta":"Gasohol premium","maximoDiasPrecio":30,"cuantosPorZona":2,"cuantosLima":3,
		"favoritos":[{"nombre":"A","codigo":"3"},{"nombre":"B","codigo":"99"}],
		"zonas":[{"nombre":"Este","distritos":["La Molina"],"avenidas":["Javier Prado"]},{"nombre":"Centro","distritos":["Jesús María"],"avenidas":[]}]}`), &c)
	d, err := construir(xlsx, c, ahora)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := comun.JSON(d, "")
	uno := `{"id":"1","razon":"Uno & Cía","distrito":"ATE","direccion":"Av. Javier Prado 100","precio":21.46,"fecha":"2026-12-09","dias":1}`
	dos := `{"id":"2","razon":"Dos","distrito":"JESUS MARIA","direccion":"Jr. Dos","precio":19,"fecha":"2026-12-08","dias":2}`
	quiero := `{"generadoEn":"2026-12-10T12:00:00.000Z","fuente":"Osinergmin, últimos precios registrados por los grifos (SCOP/Facilito)","producto":"Gasohol premium","unidad":"galón","medianaLima":21.46,` +
		`"favoritos":[{"nombre":"A","id":"3","razon":"Vencido","distrito":"ATE","direccion":"Av. Tres","precio":18,"fecha":"2026-10-11","dias":60},{"nombre":"B","id":"99","sinPrecio":true}],` +
		`"zonas":[{"nombre":"Este","grifos":[` + uno + `]},{"nombre":"Centro","grifos":[` + dos + `]}],"lima":[` + dos + `,` + uno + `]}`
	if string(b) != quiero {
		t.Errorf("\nquiero %s\ntengo  %s", quiero, b)
	}
	if _, err := construir([]byte("<html>mantenimiento</html>"), c, ahora); err == nil {
		t.Error("algo que no es un xlsx debe fallar")
	}
}
