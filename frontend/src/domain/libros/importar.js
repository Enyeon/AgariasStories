// Asistente de importación (AgSt 2.70): divide un capítulo pegado en
// secciones y bloques. No guarda nada: devuelve una propuesta que la persona
// revisa (y corrige) antes de crearla en el libro.
//
// Reconoce el formato habitual de los resúmenes de la campaña:
//   CAPÍTULO I — EL DESPERTAR        → capítulo (número y título)
//   PARTE III                        → parte (número)
//   El Cazador de Lobos              → título de la parte (línea siguiente)
//   Desfiladero Rocoso · …           → subtítulo de la parte (si sigue otra línea corta)
//   I. Una tregua poco conveniente   → sección nueva
//   gamekult.com                     → crédito de una ilustración que falta subir (queda como nota)
//   NOTIFICACIÓN DEL SISTEMA         → aviso del sistema (hasta dos líneas en blanco)
//   IDENTIDAD REVELADA               → revelación
//   —Diálogo —respondió Tito.        → diálogo (con hablante si se reconoce el verbo)

import { normalizarBloque, normalizarBloques, deRomano, VARIANTES_SISTEMA } from './bloques.js';

const RE_CAPITULO = /^CAP[IÍ]TULO\s+([IVXLCDM]+|\d+)\s*(?:[—–:-]\s*(.+))?$/i;
const RE_PARTE = /^PARTE\s+([IVXLCDM]+|\d+)\s*(?:[—–:-]\s*(.+))?$/i;
const RE_SECCION = /^([IVXLCDM]+)\.\s+(\S.{0,150})$/;
const RE_DOMINIO = /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,10}(?:\/\S*)?$/i;
const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const CAJAS = [
  { re: /^NOTIFICACI[OÓ]N DEL SISTEMA$/i, type: 'sistema' },
  // AgSt 2.71: rótulos de los otros diseños («MISIÓN PRINCIPAL» → diseño 2…).
  ...Object.entries(VARIANTES_SISTEMA).filter(([n]) => n !== '1' && n !== '9').map(([n, v]) => ({
    test: (l) => sinTildes(l) === sinTildes(v.kicker), type: 'sistema', variant: Number(n),
  })),
  { re: /^(?:IDENTIDAD REVELADA|T[IÍ]TULO OBTENIDO|LOGRO DESBLOQUEADO|NUEVO T[IÍ]TULO)$/i, type: 'revelacion' },
];
const VERBOS = 'comentó|respondió|preguntó|exclamó|dijo|ordenó|gritó|murmuró|añadió|contestó|susurró|replicó|insistió|bromeó|protestó|explicó|advirtió';
const RE_HABLANTE = new RegExp(`[—–]\\s*(?:${VERBOS})\\s+((?:el|la)\\s+)?([A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+(?:\\s+[A-ZÁÉÍÓÚÑ][\\wáéíóúñ]+)?)`, 'u');

const numero = (s) => (/^\d+$/.test(s) ? Number(s) : deRomano(s));
const titulo = (s) => {
  const x = String(s ?? '').trim();
  // «EL DESPERTAR» → «El despertar» (sólo si viene todo en mayúsculas).
  return x && x === x.toUpperCase() ? x.charAt(0) + x.slice(1).toLowerCase() : x;
};

/** Hablante de un diálogo («—No hay nada —comentó Tito.» → Tito). Sólo si se nombra con el verbo. */
export function hablanteDe(texto) {
  const m = RE_HABLANTE.exec(String(texto ?? '').slice(1));
  return m && !m[1] ? m[2] : '';
}

/**
 * Texto pegado → { chapter, part, sections: [{ title, blocks }], avisos, portadaCredito }.
 * Nada se descarta en silencio: lo que no se reconoce queda como párrafo.
 */
export function importarCapitulo(texto) {
  const lines = String(texto ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const avisos = [];
  let chapter = null;
  let part = null;
  const sections = [];
  let actual = null;
  let parrafo = [];
  let ilustraciones = 0;
  let portadaCredito = '';
  const nueva = (title) => { actual = { title, blocks: [] }; sections.push(actual); };
  const push = (b) => {
    const nb = normalizarBloque(b);
    if (!nb) return;
    if (!actual) nueva('');
    actual.blocks.push(nb);
  };
  const cerrar = () => {
    if (!parrafo.length) return;
    const txt = parrafo.join(' ').replace(/\s+/g, ' ').trim();
    parrafo = [];
    if (!txt) return;
    if (/^[—–]/.test(txt)) push({ type: 'dialogo', text: txt.replace(/^[—–]\s*/, ''), speaker: hablanteDe(txt) });
    else push({ type: 'parrafo', text: txt });
  };

  let i = 0;
  // Cabecera: capítulo, parte, título y subtítulo de la parte (antes de la primera sección).
  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    if (!l) continue;
    const c = RE_CAPITULO.exec(l);
    if (c && !chapter) { chapter = { number: numero(c[1]) ?? 1, title: titulo(c[2] ?? '') }; continue; }
    const p = RE_PARTE.exec(l);
    if (p && !part) {
      part = { number: numero(p[1]) ?? 1, title: titulo(p[2] ?? ''), subtitle: '' };
      continue;
    }
    if (RE_SECCION.test(l)) break;
    if (RE_DOMINIO.test(l)) { portadaCredito = portadaCredito || l; continue; }
    if (part && !part.title) { part.title = l.slice(0, 120); continue; }
    if (part && !part.subtitle && l.length <= 200) { part.subtitle = l; continue; }
    if (chapter && !chapter.title) { chapter.title = l.slice(0, 120); continue; }
    break;
  }

  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    const sec = RE_SECCION.exec(l);
    if (sec && deRomano(sec[1])) { cerrar(); nueva(`${sec[1]}. ${sec[2].trim()}`); continue; }
    const caja = CAJAS.find((c) => (c.re ? c.re.test(l) : c.test(l)));
    if (caja) {
      cerrar();
      const dentro = [];
      let blancos = 0;
      for (i += 1; i < lines.length; i++) {
        const x = lines[i].trim();
        if (!x) { blancos += 1; if (blancos >= 2 && dentro.length) break; continue; }
        if (RE_SECCION.test(x) || RE_DOMINIO.test(x)) { i -= 1; break; }
        blancos = 0;
        dentro.push(x);
      }
      push({ type: caja.type, variant: caja.variant ?? 1, kicker: l.toUpperCase(), title: dentro[0] ?? '', lines: dentro.slice(1) });
      continue;
    }
    if (RE_DOMINIO.test(l) && !l.includes(' ')) {
      cerrar();
      ilustraciones += 1;
      push({ type: 'nota', text: `🖼 Ilustración pendiente de subir (crédito: ${l}).` });
      continue;
    }
    if (!l) { cerrar(); continue; }
    parrafo.push(l);
  }
  cerrar();

  const limpias = sections.map((s) => ({ title: s.title.slice(0, 160), blocks: normalizarBloques(s.blocks) })).filter((s) => s.title || s.blocks.length);
  if (!limpias.length) avisos.push('No se encontró texto para importar.');
  if (!chapter) avisos.push('No se reconoció la línea «CAPÍTULO …»: elige el capítulo a mano.');
  if (ilustraciones) avisos.push(`Hay ${ilustraciones} ${ilustraciones === 1 ? 'ilustración' : 'ilustraciones'} con crédito pero sin imagen: quedaron como notas para que las subas.`);
  const grandes = limpias.filter((s) => new TextEncoder().encode(JSON.stringify(s.blocks)).length > 180 * 1024);
  if (grandes.length) avisos.push(`${grandes.length} sección${grandes.length === 1 ? ' es' : 'es son'} muy larga${grandes.length === 1 ? '' : 's'}: conviene dividirla${grandes.length === 1 ? '' : 's'}.`);
  if (portadaCredito) avisos.push(`La portada tenía una ilustración (crédito: ${portadaCredito}): súbela en la portada del capítulo.`);
  return { chapter, part, sections: limpias, avisos, portadaCredito };
}
