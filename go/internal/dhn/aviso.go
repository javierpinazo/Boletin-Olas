package dhn

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"boletin-olas/internal/comun"
)

// NoEntendido es un aviso con una redacción que no sabemos leer. Se publica como tal; no es un fallo del programa.
type NoEntendido struct{ Motivo string }

func (e *NoEntendido) Error() string { return e.Motivo }

func noEntiendo(formato string, args ...any) error {
	return &NoEntendido{fmt.Sprintf(formato, args...)}
}

type Punto struct {
	Nivel string `json:"nivel"`
	Desde string `json:"desde"`
}

type Tramo struct {
	Nombre         string  `json:"nombre"`
	Desde          string  `json:"desde"`
	Hasta          string  `json:"hasta"`
	DesdeExclusivo bool    `json:"desdeExclusivo"`
	Linea          []Punto `json:"linea"`
}

type Aviso struct {
	Numero      string  `json:"numero"`
	EmitidoEn   string  `json:"emitidoEn"`
	ValidoDesde string  `json:"validoDesde"`
	ValidoHasta string  `json:"validoHasta"`
	URL         string  `json:"url"`
	Tramos      []Tramo `json:"tramos"`
	FaseLunar   *string `json:"faseLunar"`
	TextoCrudo  string  `json:"textoCrudo"`
}

const urlAvisos = "https://www.dhn.mil.pe/portal/avisos-especiales"

func urlDeAviso(id string) string {
	if id == "" {
		return urlAvisos
	}
	return urlAvisos + "/" + id
}

var horaParte = map[string]int{"madrugada": 0, "manana": 6, "tarde": 12, "noche": 18}

var reNumeroAviso = comun.Regex(`(?i)\bn(?:ro|\.?\s*[°º])\.?\s*(\d+)\s*-\s*(\d+)`)

// "NRO. 39-26", "NRO. 25 - 26", "N° 45-25", "N.° 52-26" -> "39-26" y orden (año·1000 + número), que sirve para elegir
// el aviso más nuevo. Sin número reconocible, orden es -1.
func numeroDeTitulo(titulo string) (num string, orden int) {
	m := reNumeroAviso.FindStringSubmatch(titulo)
	if m == nil {
		return "", -1
	}
	return m[1] + "-" + m[2], numero(m[2])*1000 + numero(m[1])
}

var reValidez = regexp.MustCompile(`valido del (\d{1,2})(?: de ([a-z]+))? al? (\d{1,2}) de ([a-z]+)(?: del?)? (\d{4})`)

// "Válido del 08 al 12 de octubre del 2026", "del 09 a 13 de setiembre", "del 07 al 11 de agosto 2026",
// "del 29 al 06 de mayo 2026" (arranca el mes anterior), "del 30 de diciembre al 02 de enero 2027".
func leerValidez(titulo string) (desde, hasta string, err error) {
	m := reValidez.FindStringSubmatch(sinTildes(titulo))
	if m == nil {
		return "", "", noEntiendo(`No entiendo la validez del título: "%s"`, titulo)
	}
	d1, d2 := numero(m[1]), numero(m[3])
	m2 := comun.Meses[m[4]]
	m1 := m2
	if m[2] != "" {
		m1 = comun.Meses[m[2]]
	} else if m2 != 0 && d1 > d2 {
		m1 = m2 - 1
		if m2 == 1 {
			m1 = 12
		}
	}
	if m1 == 0 || m2 == 0 {
		return "", "", noEntiendo(`Mes desconocido en "%s"`, titulo)
	}
	anioHasta := numero(m[5])
	anioDesde := anioHasta
	if m1 > m2 {
		anioDesde--
	}
	return comun.FechaIso(anioDesde, m1, d1), comun.FechaIso(anioHasta, m2, d2), nil
}

var reEmision = comun.Regex(`callao,\s*(\d{1,2}) de ([a-z]+)\s*(?:del? )?(\d{4})`)

func leerEmision(texto, validoDesde string) string {
	m := reEmision.FindStringSubmatch(sinTildes(texto))
	if m == nil || comun.Meses[m[2]] == 0 {
		return validoDesde
	}
	return comun.FechaIso(numero(m[3]), comun.Meses[m[2]], numero(m[1]))
}

// Busca la fecha civil cuyo día (y día de semana, si viene) coincide, cerca de la emisión.
func resolverDia(dia int, semana, emision string) (string, error) {
	for i := -2; i <= 14; i++ {
		f := comun.SumarDias(emision, i)
		if numero(f[8:]) == dia && (semana == "" || comun.DiaSemana(f) == semana) {
			return f, nil
		}
	}
	return "", noEntiendo("No ubico el día %d cerca de %s", dia, emision)
}

// "jueves" sin número de día: el primer jueves desde la fecha de referencia (ella incluida).
func resolverSemana(semana, referencia string) (string, error) {
	for i := 0; i <= 7; i++ {
		if f := comun.SumarDias(referencia, i); comun.DiaSemana(f) == semana {
			return f, nil
		}
	}
	return "", noEntiendo("No ubico el %s desde %s", semana, referencia)
}

const (
	parte      = `(madrugada|manana|tarde|noche)`
	semanaRe   = `(lunes|martes|miercoles|jueves|viernes|sabado|domingo)`
	referencia = `(?: del?)?(?: ` + semanaRe + `\b)?(?: (\d{1,2})\b)?(?: de [a-z]+\b)?( ?(?:del )?mismo dia)?`
	duraParte  = 6 // horas
)

var (
	// "Condiciones normales" también es un estado válido de un tramo y la vuelta a la calma en una línea de tiempo.
	reNivel = regexp.MustCompile(`\b(muy fuerte|ligero|moderado|fuerte|condiciones normales)\b`)
	// Momento de inicio: "desde la noche del sábado 06", "a partir de la tarde martes 14", "en la mañana del domingo
	// 07", "en la noche del mismo día". "en" es muy común, así que solo vale si trae algo útil: ver momentoDeInicio.
	reInicio = comun.Regex(`(?:desde|a partir de|en) (?:la |el )?` + parte + `?(?: del?)?\s*(?:` + semanaRe + `\b\s*)?(?:(\d{1,2})|(mismo dia))?`)

	reNarrativa     = regexp.MustCompile(`\bdurante la (?:madrugada|manana|tarde|noche)\b|episodios de|\bentre la (?:madrugada|manana|tarde|noche)\b`)
	reMomento       = regexp.MustCompile(`\b(desde|a partir de|durante|en|entre) (?:la |el )?` + parte + `\b` + referencia)
	reFinDeRango    = regexp.MustCompile(`^ y (?:la |el )?` + parte + `\b` + referencia)
	reDia           = regexp.MustCompile(`\b` + semanaRe + ` (\d{1,2})\b`)
	reConIntermiten = regexp.MustCompile(`^\W*con intermiten`)
	nivelNormal     = "condiciones normales"
	antesIntermiten = 40 // letras antes del nivel donde se busca "intermiten…"
)

func nombreDeNivel(s string) string {
	if s == nivelNormal {
		return "normal"
	}
	return s
}

// Con "en", la parte del día sola ("moderado en la noche") es ambigua: ¿de qué día? Solo vale con una referencia de
// día; con "desde"/"a partir de" basta la parte del día.
func momentoDeInicio(segmento string) []string {
	for _, m := range reInicio.FindAllStringSubmatch(segmento, -1) {
		if m[2] != "" || m[3] != "" || m[4] != "" || (m[1] != "" && !strings.HasPrefix(m[0], "en ")) {
			return m
		}
	}
	return nil
}

// Redacción narrativa (desde el 52-26): "…incrementándose a moderado durante la tarde", "…episodios de fuerte
// intensidad entre la tarde del mismo día y la madrugada del miércoles 2". Una hora sin número de día se refiere al
// último día mencionado antes en el texto (no a la emisión). Ante cualquier duda se rechaza el aviso: mejor decir que
// no se pudo leer que adivinar una hora.
func parsearNarrativa(t, emision, clausula string) ([]Punto, error) {
	rechazar := func(motivo string) error { return noEntiendo(`%s: "%s"`, motivo, clausula) }
	marcas := reNivel.FindAllStringIndex(t, -1)

	resolver := func(semana, dia string, posicion int) (string, error) {
		if dia != "" {
			return resolverDia(numero(dia), semana, emision)
		}
		// Último día con número escrito antes de la posición.
		dias := reDia.FindAllStringSubmatch(t[:posicion], -1)
		if len(dias) == 0 {
			return "", rechazar("Hora sin día conocido")
		}
		ultimo := dias[len(dias)-1]
		anterior, err := resolverDia(numero(ultimo[2]), ultimo[1], emision)
		if err != nil || semana == "" {
			return anterior, err
		}
		return resolverSemana(semana, anterior)
	}

	linea := []Punto{}
	agregar := func(nivel, desde string) error {
		if n := len(linea); n > 0 && desde < linea[n-1].Desde {
			return rechazar("Línea de tiempo desordenada")
		}
		linea = append(linea, Punto{nivel, desde})
		return nil
	}

	var finDeRango *Punto // al acabar un "entre … y …" se vuelve al nivel anterior
	for i, marca := range marcas {
		inicio, finSegmento := marca[1], len(t)
		if i+1 < len(marcas) {
			finSegmento = marcas[i+1][0]
		}
		segmento := t[inicio:finSegmento]
		palabra := t[marca[0]:marca[1]]
		nivel := nombreDeNivel(palabra)

		// "Persiste el oleaje …" ya está presente al emitirse: una hora que venga después es de lo que sigue.
		var idx []int
		if persiste := i == 0 && strings.Contains(t[:marca[0]], "persist"); !persiste {
			idx = reMomento.FindStringSubmatchIndex(segmento)
		}
		if idx == nil {
			if i > 0 {
				return nil, rechazar(fmt.Sprintf(`Nivel "%s" sin momento de inicio`, palabra))
			}
			if err := agregar(nivel, comun.InstanteLima(emision, 0)); err != nil {
				return nil, err
			}
			continue
		}
		m := grupos(segmento, idx)
		posicion := inicio + idx[0]
		fecha, err := resolver(m[3], m[4], posicion)
		if err != nil {
			return nil, err
		}
		desde := comun.InstanteLima(fecha, horaParte[m[2]])
		if finDeRango != nil && desde > finDeRango.Desde {
			if err := agregar(finDeRango.Nivel, finDeRango.Desde); err != nil {
				return nil, err
			}
		}
		finDeRango = nil
		previo := ""
		if n := len(linea); n > 0 {
			previo = linea[n-1].Nivel
		}
		if err := agregar(nivel, desde); err != nil {
			return nil, err
		}
		if m[1] != "entre" {
			continue
		}
		fin := reFinDeRango.FindStringSubmatch(segmento[idx[1]:])
		if fin == nil || previo == "" {
			return nil, rechazar("Rango de horas que no entiendo")
		}
		fechaFin := fecha
		if fin[3] != "" {
			fechaFin, err = resolver(fin[2], fin[3], inicio+idx[1])
		} else if fin[2] != "" {
			fechaFin, err = resolverSemana(fin[2], fecha)
		}
		if err != nil {
			return nil, err
		}
		horaFin := horaParte[fin[1]] + duraParte
		hasta := comun.InstanteLima(fechaFin, horaFin)
		if horaFin == 24 {
			hasta = comun.InstanteLima(comun.SumarDias(fechaFin, 1), 0)
		}
		if hasta <= desde {
			return nil, rechazar("Rango de horas al revés")
		}
		finDeRango = &Punto{previo, hasta}
	}
	if finDeRango != nil {
		if err := agregar(finDeRango.Nivel, finDeRango.Desde); err != nil {
			return nil, err
		}
	}
	return linea, nil
}

func grupos(s string, idx []int) []string {
	g := make([]string, len(idx)/2)
	for i := range g {
		if idx[2*i] >= 0 {
			g[i] = s[idx[2*i]:idx[2*i+1]]
		}
	}
	return g
}

// "con intermitencias de fuerte el jueves 24 y decreciendo a …": un solo día, con su número. Lo que siga debe ser el fin
// de la frase o el cambio siguiente; con otra fecha ("el jueves 24 y viernes 25") no se reconoce.
var reIntermitenciaDeUnDia = comun.Regex(`^ (?:durante )?(?:el )?(?:` + semanaRe + ` )?(\d{1,2})\b(?: de [a-z]+\b)?\s*(?:$|[.;]|,?\s*(?:[ye] )?[a-z]+(?:ando|iendo)(?:se)?\b)`)

// Ese día, sin empezar antes que el nivel anterior; ok es false si no se reconoce o la fecha no cuadra.
func diaDeIntermitencia(segmento, desdeAnterior, emision string) (fecha, desde, hasta string, ok bool) {
	m := reIntermitenciaDeUnDia.FindStringSubmatch(segmento)
	if m == nil {
		return "", "", "", false
	}
	fecha, err := resolverDia(numero(m[2]), m[1], emision)
	if err != nil {
		return "", "", "", false
	}
	desde = max(comun.InstanteLima(fecha, 0), desdeAnterior)
	hasta = comun.InstanteLima(comun.SumarDias(fecha, 1), 0)
	return fecha, desde, hasta, hasta > desdeAnterior
}

// ParsearLinea: "Persistencia de oleaje ligero ... incrementando a moderado desde la noche del mismo día y decreciendo
// a ligero desde la tarde del viernes 09 de octubre" -> línea de tiempo de niveles. Devuelve nil sin error si la
// cláusula no menciona niveles de oleaje.
func ParsearLinea(clausula, emision string) ([]Punto, error) {
	t := sinTildes(clausula)
	marcas := reNivel.FindAllStringIndex(t, -1)
	if len(marcas) == 0 {
		return nil, nil
	}
	if reNarrativa.MatchString(t) {
		return parsearNarrativa(t, emision, clausula)
	}
	segmentoDe := func(k int) string {
		if k+1 < len(marcas) {
			return t[marcas[k][1]:marcas[k+1][0]]
		}
		return t[marcas[k][1]:]
	}
	var linea []Punto
	fechaPrevia := emision
	var volver *Punto // al acabar una intermitencia de un solo día se vuelve al nivel anterior
	for i, marca := range marcas {
		palabra := t[marca[0]:marca[1]]
		segmento := segmentoDe(i)
		m := momentoDeInicio(segmento)
		// "incrementando a moderado, con intermitencia de fuerte, desde la tarde del viernes 08": la hora llega
		// después de la intermitencia y vale para los dos niveles.
		if m == nil && i+1 < len(marcas) && reConIntermiten.MatchString(segmento) {
			m = momentoDeInicio(segmentoDe(i + 1))
		}
		var desde string
		var volverLuego *Punto
		switch {
		case m != nil:
			fecha := fechaPrevia // "del mismo día" o solo "desde la tarde"
			var err error
			if m[3] != "" {
				fecha, err = resolverDia(numero(m[3]), m[2], emision)
			} else if m[2] != "" {
				fecha, err = resolverSemana(m[2], fechaPrevia)
			}
			if err != nil {
				return nil, err
			}
			fechaPrevia = fecha
			desde = comun.InstanteLima(fecha, horaParte[m[1]])
		case i == 0: // "Persistencia de oleaje ligero": ya presente al emitirse el aviso
			desde = comun.InstanteLima(emision, 0)
		case strings.Contains(ultimasLetras(t[:marca[0]], antesIntermiten), "intermiten"):
			// "ligero con intermitencia de moderado": sin fecha, se asume moderado todo el periodo (lado seguro: la
			// página toma el último punto con la misma hora de inicio).
			anterior := linea[len(linea)-1]
			desde = anterior.Desde
			if fecha, inicio, hasta, ok := diaDeIntermitencia(segmento, anterior.Desde, emision); ok {
				fechaPrevia, desde = fecha, inicio
				volverLuego = &Punto{anterior.Nivel, hasta}
			}
		default:
			return nil, noEntiendo(`Nivel "%s" sin momento de inicio: "%s"`, palabra, clausula)
		}
		if volver != nil && desde > volver.Desde {
			linea = append(linea, *volver)
		}
		volver = volverLuego
		if n := len(linea); n > 0 && desde < linea[n-1].Desde {
			return nil, noEntiendo(`Línea de tiempo desordenada: "%s"`, clausula)
		}
		linea = append(linea, Punto{nombreDeNivel(palabra), desde})
	}
	if volver != nil {
		linea = append(linea, *volver)
	}
	return linea, nil
}

func ultimasLetras(s string, n int) string {
	r := []rune(s)
	return string(r[max(0, len(r)-n):])
}

var (
	reLitoral = regexp.MustCompile(`^litoral \w+ \((?:zona )?|^litoral \w+ zona `)
	reZona    = regexp.MustCompile(`^\(?zona `)
	reLimites = regexp.MustCompile(`^(al sur de |de )?([a-z ]+?) hasta ([a-z ]+?)\)?$`)
)

func leerLimites(etiqueta string) (desde, hasta string, exclusivo bool, err error) {
	t := comun.Recortar(reEspacios.ReplaceAllString(sinTildes(etiqueta), " "))
	t = reLitoral.ReplaceAllString(t, "")
	t = reZona.ReplaceAllString(t, "")
	if i := strings.Index(t, "al sur de "); i > 0 {
		t = t[i:] // "Arribo Al sur de Salaverry…" (errata del DHN en 36-26)
	}
	m := reLimites.FindStringSubmatch(t)
	if m == nil {
		return "", "", false, noEntiendo(`No entiendo el tramo: "%s"`, etiqueta)
	}
	return comun.Recortar(m[2]), comun.Recortar(m[3]), m[1] == "al sur de ", nil
}

var reHorizonte = regexp.MustCompile(`presentes en nuestro litoral hasta (?:el )?(?:[a-z]+ )?(\d{1,2}) de ([a-z]+)(?: del? (\d{4}))?`)

// "Estos oleajes estarán presentes en nuestro litoral hasta el viernes 26 de junio" -> "2026-06-26"; "" si no lo dice.
func leerHorizonte(texto, emision, validoTitulo string) string {
	m := reHorizonte.FindStringSubmatch(sinTildes(texto))
	if m == nil || comun.Meses[m[2]] == 0 {
		return ""
	}
	mes, dia := comun.Meses[m[2]], numero(m[1])
	if m[3] != "" {
		return comun.FechaIso(numero(m[3]), mes, dia)
	}
	anio := numero(validoTitulo[:4])
	if f := comun.FechaIso(anio, mes, dia); f >= emision {
		return f
	}
	return comun.FechaIso(anio+1, mes, dia) // cruce de año
}

var reNota = comun.Regex(`nota\s*:?\s*clasificacion`)

// La nota final ("Nota: Clasificación del estado de mar…") define los niveles con frases como "hasta el doble de sus
// condiciones normales": no es pronóstico y no debe leerse como tramo.
func sinNota(texto string) string {
	plano := sinTildes(texto)
	i := reNota.FindStringIndex(plano)
	if i == nil {
		return texto
	}
	// Quitar tildes cambia los bytes pero no el número de letras: se corta por letras.
	letras := len([]rune(plano[:i[0]]))
	return string([]rune(texto)[:letras])
}

var (
	// Viñeta: "a)" o cualquier símbolo (el portal entrega "?" por un problema de codificación; si lo corrigen puede
	// aparecer "▪", "•" o un glifo privado de Wingdings). O, sin viñeta, "Al sur de…" / "Litoral…".
	reTramo       = comun.Regex(`(?i)^\s*(?:(?:[a-z][).]|o\s|[^\p{L}\p{N}\s])\s*(.+?)|((?:al sur de|litoral)\b.*?)):\s*(.*)$`)
	pareceTramo   = comun.Regex(`(al sur de|zona de|litoral)\b.*\bhasta\b`)
	mencionaNivel = regexp.MustCompile(`\b(ligero|moderado|fuerte)\b`)
	reLuna        = regexp.MustCompile(`(?i)fase lunar de ([^,.]+?)(?: orbitando|[,.])`)
)

func ParseAviso(it Item) (*Aviso, error) {
	num, _ := numeroDeTitulo(it.Titulo)
	if num == "" {
		return nil, noEntiendo(`Sin número de aviso en "%s"`, it.Titulo)
	}
	validoDesde, validoTitulo, err := leerValidez(it.Titulo)
	if err != nil {
		return nil, err
	}
	emitidoEn := leerEmision(it.Texto, validoDesde)

	var tramos []Tramo
	for _, renglon := range strings.Split(sinNota(it.Texto), "\n") {
		m := reTramo.FindStringSubmatch(renglon)
		if m == nil {
			// Un tramo con niveles que no sabemos leer jamás se descarta en silencio: la playa podría quedar con el
			// nivel de un tramo más ancho (verde sin respaldo).
			if t := sinTildes(renglon); pareceTramo.MatchString(t) && mencionaNivel.MatchString(t) {
				return nil, noEntiendo(`Línea de tramo no reconocida: "%s"`, comun.Recortar(renglon))
			}
			continue
		}
		linea, err := ParsearLinea(m[3], emitidoEn)
		if err != nil {
			return nil, err
		}
		if linea == nil {
			continue // encabezado sin niveles (p. ej. "Litoral Centro (...):")
		}
		etiqueta := m[1] + m[2] // solo una de las dos alternativas trae texto
		desde, hasta, exclusivo, err := leerLimites(etiqueta)
		if err != nil {
			return nil, err
		}
		tramos = append(tramos, Tramo{comun.Recortar(etiqueta), desde, hasta, exclusivo, linea})
	}
	if len(tramos) == 0 {
		return nil, noEntiendo("No encontré ningún tramo con niveles de oleaje")
	}

	// El título a veces queda corto (24-26: "del 21 al 23" pero pronostica hasta el 24 y dice "presentes hasta el
	// viernes 26"): el aviso rige hasta el último de esos tres momentos.
	finales := []string{validoTitulo, leerHorizonte(it.Texto, emitidoEn, validoTitulo)}
	for _, t := range tramos {
		for _, p := range t.Linea {
			finales = append(finales, p.Desde[:10])
		}
	}
	a := &Aviso{
		Numero: num, EmitidoEn: emitidoEn, ValidoDesde: validoDesde, ValidoHasta: slices.Max(finales),
		URL: urlDeAviso(it.ID), Tramos: tramos, TextoCrudo: it.Texto,
	}
	if l := reLuna.FindStringSubmatch(it.Texto); l != nil {
		s := comun.Recortar(l[1])
		a.FaseLunar = &s
	}
	return a, nil
}
