// Búsqueda de texto para los buscadores de las tablas.
//
// Antes cada pantalla comparaba el texto entero contra cada campo por separado
// (firstName, lastName...). Escribir "LILIANA YAMILETH DELGADO CHÁVEZ" no
// encontraba a nadie, porque el nombre está partido en dos campos y ninguno de
// los dos contiene el texto completo. Tampoco encontraba "chavez" sin tilde.
//
// Ahora: se juntan todos los campos, se quitan tildes y mayúsculas, y tienen
// que aparecer TODAS las palabras escritas, en cualquier orden y en cualquier
// campo ("delgado liliana", "liliana manta", "chavez" encuentran a la misma
// persona).

/** Minúsculas, sin tildes (la Ñ queda como n) y con los espacios colapsados. */
export function normalizarBusqueda(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** true si cada palabra de `termino` aparece en alguno de los `campos`. Término vacío = todo coincide. */
export function coincideBusqueda(termino: string, campos: unknown[]): boolean {
  const palabras = normalizarBusqueda(termino).split(' ').filter(Boolean);
  if (palabras.length === 0) return true;
  const texto = campos.map(normalizarBusqueda).join(' ');
  return palabras.every((p) => texto.includes(p));
}
