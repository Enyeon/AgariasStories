// Orden de lectura de un libro (AgSt 2.70). El índice llega del servidor en el
// orden guardado (capítulos, partes y secciones por su campo «orden»).
// En cada capítulo se leen primero las secciones sin parte (una introducción
// del capítulo) y después cada parte con las suyas.

/** Índice → [{ section, chapter, part, abreCapitulo, abreParte, palabrasAntes }] */
export function ordenLectura(book) {
  const chapters = book?.chapters ?? [];
  const parts = book?.parts ?? [];
  const sections = book?.sections ?? [];
  const out = [];
  let antes = 0;
  for (const chapter of chapters) {
    const delCap = sections.filter((s) => s.chapterId === chapter.chapterId);
    const partesCap = parts.filter((p) => p.chapterId === chapter.chapterId);
    const grupos = [
      { part: null, list: delCap.filter((s) => !s.partId || !partesCap.some((p) => p.partId === s.partId)) },
      ...partesCap.map((part) => ({ part, list: delCap.filter((s) => s.partId === part.partId) })),
    ];
    let primeraDelCap = true;
    for (const g of grupos) {
      g.list.forEach((section, i) => {
        out.push({ section, chapter, part: g.part, abreCapitulo: primeraDelCap, abreParte: Boolean(g.part) && i === 0, palabrasAntes: antes });
        antes += Number(section.words) || 0;
        primeraDelCap = false;
      });
    }
  }
  return out;
}

export const palabrasTotales = (orden) => orden.reduce((a, x) => a + (Number(x.section.words) || 0), 0);

/** Porcentaje leído (0–1) estando en la entrada `i` con `offset` (0–1) de su sección. */
export function porcentaje(orden, i, offset = 0) {
  const total = palabrasTotales(orden);
  if (!orden.length) return 0;
  if (!total) return Math.min(1, (i + offset) / orden.length);
  const x = orden[i];
  return Math.min(1, (x.palabrasAntes + (Number(x.section.words) || 0) * Math.max(0, Math.min(1, offset))) / total);
}

/** Árbol para el índice lateral: capítulos con sus partes y secciones (con el índice de lectura). */
export function arbolIndice(book, orden) {
  const pos = new Map(orden.map((x, i) => [x.section.sectionId, i]));
  return (book?.chapters ?? []).map((c) => {
    const items = orden.filter((x) => x.chapter.chapterId === c.chapterId);
    const sueltas = items.filter((x) => !x.part).map((x) => ({ ...x.section, i: pos.get(x.section.sectionId) }));
    const partes = (book.parts ?? []).filter((p) => p.chapterId === c.chapterId).map((p) => ({
      ...p, sections: items.filter((x) => x.part?.partId === p.partId).map((x) => ({ ...x.section, i: pos.get(x.section.sectionId) })),
    }));
    return { ...c, sections: sueltas, parts: partes };
  });
}
