package dhn

// Puntos que el DHN usa como límites de tramo. Son los mismos de site/js/lugares.js (que la página sigue usando, con
// sus latitudes); TestLugaresIguales falla si las dos listas se separan.
var lugares = map[string]bool{
	"tumbes": true, "paita": true, "salaverry": true, "chimbote": true, "huarmey": true, "supe": true,
	"huacho": true, "chancay": true, "ancon": true, "callao": true, "pucusana": true, "cerro azul": true,
	"pisco": true, "san juan de marcona": true, "mollendo": true, "ilo": true, "tacna": true,
}
