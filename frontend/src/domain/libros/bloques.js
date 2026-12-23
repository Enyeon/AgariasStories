// Bloques de las secciones de un libro (AgSt 2.70): tipos, validación y la
// conversión entre la sintaxis de escritura y los bloques guardados.
//
// Sintaxis (lo que se escribe en el editor):
//   Un párrafo por bloque de texto (se separan con una línea en blanco).
//   —Diálogo                         → diálogo
//   @Rock Lee —No, gracias.          → diálogo con hablante
//   ## Título                        → escena (subtítulo dentro de la sección)
//   > Texto                          → cita o epígrafe (> — Autor en la última línea)
//   ***                              → separador
//   ___                              → espacio (una línea en blanco entre textos)
//   ![Pie](img:abc123 "Crédito")     → ilustración subida al libro
//   ![Pie](https://… "Crédito")      → ilustración por enlace
//   ::: sistema NOTIFICACIÓN DEL SISTEMA
//   ::: sistema 2 MISIÓN PRINCIPAL    → con número (1–9): el diseño del aviso (VARIANTES_SISTEMA)
//   Misión actualizada               → primera línea: título
//   Vengar al Fenrir Esqueleto.      → resto: líneas («[x]» cumplida ✓, «[-]» fallida ✗ tachada, ~~texto~~ tachado)
//   :::
//   ::: revelacion IDENTIDAD REVELADA … :::
//   ::: ritmo … :::                  → frases cortas, una por línea, con aire
//   ::: nota … :::                   → nota del autor o del DM (los lectores no la ven)
//   Dentro del texto: *cursiva* y **negrita**.

export const TIPOS_BLOQUE = {
  parrafo: { label: 'Párrafo' },
  dialogo: { label: 'Diálogo' },
  escena: { label: 'Escena' },
  cita: { label: 'Cita' },
  sistema: { label: 'Aviso del sistema' },
  revelacion: { label: 'Revelación' },
  ritmo: { label: 'Frases cortas' },
  imagen: { label: 'Ilustración' },
  nota: { label: 'Nota del autor' },
  separador: { label: 'Separador' },
};

/**
 * Diseños del aviso del sistema (AgSt 2.71). El número va tras «::: sistema».
 * `kicker` es el rótulo que se usa si no se escribe otro.
 */
export const VARIANTES_SISTEMA = {
  1: { label: 'Sistema', kicker: 'NOTIFICACIÓN DEL SISTEMA', icon: '🔔' },
  2: { label: 'Misión principal', kicker: 'MISIÓN PRINCIPAL', icon: '⚜' },
  3: { label: 'Misión oculta', kicker: 'MISIÓN OCULTA', icon: '👁' },
  4: { label: 'Misión especial', kicker: 'MISIÓN ESPECIAL', icon: '✦' },
  5: { label: 'Peligro', kicker: 'ADVERTENCIA', icon: '⚠' },
  6: { label: 'Logro o título', kicker: 'LOGRO DESBLOQUEADO', icon: '🏆' },
  7: { label: 'Recompensa', kicker: 'RECOMPENSA OBTENIDA', icon: '🎁' },
  8: { label: 'Anuncio mundial', kicker: 'ANUNCIO MUNDIAL', icon: '📣' },
  9: { label: 'Error del sistema', kicker: 'E̷R̷R̷O̷R̷ DEL SISTEMA', icon: '⛓' },
};
const variante = (v) => {
  const n = Math.trunc(Number(v));
  return n >= 1 && n <= 9 ? n : 1;
};

export const LIMITES_BLOQUES = { bloques: 3000, texto: 8000, linea: 400, lineas: 40, bytes: 200 * 1024 };

const t = (v, max = LIMITES_BLOQUES.texto) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '');
const lineas = (v) => (Array.isArray(v) ? v : []).map((l) => t(l, LIMITES_BLOQUES.linea)).filter(Boolean).slice(0, LIMITES_BLOQUES.lineas);
const ID_IMAGEN = /^[a-z0-9]{6,24}$/;
const URL_IMAGEN = /^https:\/\/[^\s"<>]{4,}$/;

/** Limpia un bloque (de la base, de un archivo o del editor). null si no sirve. */
export function normalizarBloque(b) {
  if (!b || typeof b !== 'object' || !Object.hasOwn(TIPOS_BLOQUE, b.type)) return null;
  switch (b.type) {
    case 'parrafo': case 'nota': {
      const text = t(b.text);
      return text ? { type: b.type, text } : null;
    }
    case 'dialogo': {
      const text = t(b.text);
      if (!text) return null;
      const speaker = t(b.speaker, 60);
      return speaker ? { type: 'dialogo', text, speaker } : { type: 'dialogo', text };
    }
    case 'escena': {
      const title = t(b.title ?? b.text, 160);
      return title ? { type: 'escena', title } : null;
    }
    case 'cita': {
      const text = t(b.text);
      if (!text) return null;
      const author = t(b.author, 120);
      return author ? { type: 'cita', text, author } : { type: 'cita', text };
    }
    case 'sistema': case 'revelacion': {
      const title = t(b.title, 160);
      const ls = lineas(b.lines);
      if (!title && !ls.length) return null;
      const v = b.type === 'sistema' ? variante(b.variant) : 1;
      // El diseño 1 no se guarda (así los avisos de antes quedan igual).
      return { type: b.type, kicker: t(b.kicker, 80), title, lines: ls, ...(v > 1 ? { variant: v } : {}) };
    }
    case 'ritmo': {
      const ls = lineas(b.lines);
      return ls.length ? { type: 'ritmo', lines: ls } : null;
    }
    case 'imagen': {
      const caption = t(b.caption, 300);
      const credit = t(b.credit, 200);
      if (ID_IMAGEN.test(b.imageId ?? '')) return { type: 'imagen', imageId: b.imageId, caption, credit };
      const url = t(b.url, 600);
      if (URL_IMAGEN.test(url)) return { type: 'imagen', url, caption, credit };
      return null;
    }
    case 'separador': return b.espacio ? { type: 'separador', espacio: true } : { type: 'separador' };
    default: return null;
  }
}

/** Lista de bloques válida (descarta lo que no sirve y recorta al límite). */
export function normalizarBloques(list) {
  const out = (Array.isArray(list) ? list : []).map(normalizarBloque).filter(Boolean).slice(0, LIMITES_BLOQUES.bloques);
  while (out.length && new TextEncoder().encode(JSON.stringify(out)).length > LIMITES_BLOQUES.bytes) out.pop();
  return out;
}

const RE_IMAGEN = /^!\[([^\]]*)\]\(\s*(img:([a-z0-9]{6,24})|https:\/\/[^\s)"]+)\s*(?:"([^"]*)")?\s*\)$/;
const RE_DIALOGO = /^(?:@([^—–-]{1,60}?)\s*)?[—–]\s*(.+)$/s;
const TIPOS_CAJA = ['sistema', 'revelacion', 'ritmo', 'nota'];

/** Texto con la sintaxis del editor → bloques. */
export function textoABloques(texto) {
  const out = [];
  const src = String(texto ?? '').replace(/\r\n?/g, '\n').split('\n');
  let parrafo = [];
  const cerrarParrafo = () => {
    if (!parrafo.length) return;
    const txt = parrafo.join(' ').replace(/\s+/g, ' ').trim();
    parrafo = [];
    if (!txt) return;
    const d = RE_DIALOGO.exec(txt);
    if (d && (d[1] || /^[—–]/.test(txt))) out.push(normalizarBloque({ type: 'dialogo', text: d[2].trim(), speaker: d[1]?.trim() ?? '' }));
    else out.push({ type: 'parrafo', text: txt });
  };
  for (let i = 0; i < src.length; i++) {
    const linea = src[i];
    const l = linea.trim();
    const caja = /^:::\s*([a-z]+)\s*(.*)$/i.exec(l);
    if (caja && TIPOS_CAJA.includes(caja[1].toLowerCase())) {
      cerrarParrafo();
      const tipo = caja[1].toLowerCase();
      const dentro = [];
      for (i += 1; i < src.length && src[i].trim() !== ':::'; i++) dentro.push(src[i].trim());
      const ls = dentro.filter(Boolean);
      if (tipo === 'nota') out.push(normalizarBloque({ type: 'nota', text: dentro.join('\n').trim() }));
      else if (tipo === 'ritmo') out.push(normalizarBloque({ type: 'ritmo', lines: ls }));
      else {
        // «::: sistema 3 MISIÓN OCULTA»: el número es el diseño; sin rótulo, el del diseño.
        const m = tipo === 'sistema' ? /^([1-9])(?:\s+(.*))?$/.exec(caja[2].trim()) : null;
        const v = m ? Number(m[1]) : 1;
        const kicker = m ? (m[2] ?? '').trim() || VARIANTES_SISTEMA[v].kicker : caja[2].trim();
        out.push(normalizarBloque({ type: tipo, variant: v, kicker, title: ls[0] ?? '', lines: ls.slice(1) }));
      }
      continue;
    }
    if (!l) { cerrarParrafo(); continue; }
    if (/^#{2,3}\s+/.test(l)) { cerrarParrafo(); out.push(normalizarBloque({ type: 'escena', title: l.replace(/^#+\s+/, '') })); continue; }
    if (/^(\*\s*){3}$|^❦$/.test(l)) { cerrarParrafo(); out.push({ type: 'separador' }); continue; }
    if (/^_{3,}$/.test(l)) { cerrarParrafo(); out.push({ type: 'separador', espacio: true }); continue; }
    const img = RE_IMAGEN.exec(l);
    if (img) {
      cerrarParrafo();
      out.push(normalizarBloque(img[3] ? { type: 'imagen', imageId: img[3], caption: img[1], credit: img[4] ?? '' } : { type: 'imagen', url: img[2], caption: img[1], credit: img[4] ?? '' }));
      continue;
    }
    if (l.startsWith('>')) {
      cerrarParrafo();
      const cita = [];
      for (; i < src.length && src[i].trim().startsWith('>'); i++) cita.push(src[i].trim().replace(/^>\s?/, ''));
      i -= 1;
      const ultima = cita.at(-1) ?? '';
      const autor = /^[—–-]\s*(.+)$/.exec(ultima);
      out.push(normalizarBloque({ type: 'cita', text: (autor ? cita.slice(0, -1) : cita).join(' '), author: autor?.[1] ?? '' }));
      continue;
    }
    parrafo.push(l);
  }
  cerrarParrafo();
  return normalizarBloques(out);
}

/** Bloques → texto con la sintaxis del editor (lo inverso de textoABloques). */
export function bloquesATexto(bloques) {
  return normalizarBloques(bloques).map((b) => {
    switch (b.type) {
      case 'parrafo': return b.text;
      case 'dialogo': return `${b.speaker ? `@${b.speaker} ` : ''}—${b.text.replace(/^[—–]\s*/, '')}`;
      case 'escena': return `## ${b.title}`;
      case 'cita': return [...b.text.split('\n').map((x) => `> ${x}`), ...(b.author ? [`> — ${b.author}`] : [])].join('\n');
      case 'separador': return b.espacio ? '___' : '***';
      case 'imagen': return `![${b.caption}](${b.imageId ? `img:${b.imageId}` : b.url}${b.credit ? ` "${b.credit.replace(/"/g, "'")}"` : ''})`;
      case 'nota': return `::: nota\n${b.text}\n:::`;
      case 'ritmo': return `::: ritmo\n${b.lines.join('\n')}\n:::`;
      default: return `::: ${b.type}${b.variant || (b.type === 'sistema' && /^[1-9](\s|$)/.test(b.kicker)) ? ` ${b.variant ?? 1}` : ''}${b.kicker ? ` ${b.kicker}` : ''}\n${[b.title, ...b.lines].filter(Boolean).join('\n')}\n:::`;
    }
  }).join('\n\n');
}

/** Palabras que lee un lector (sin notas). */
export function palabras(bloques) {
  let n = 0;
  for (const b of normalizarBloques(bloques)) {
    if (b.type === 'nota') continue;
    const txt = [b.text, b.title, b.caption, ...(b.lines ?? [])].filter(Boolean).join(' ').trim();
    if (txt) n += txt.split(/\s+/).length;
  }
  return n;
}

/** Minutos de lectura (unas 220 palabras por minuto, estimación propia). */
export const minutosDeLectura = (n) => Math.max(1, Math.round((Number(n) || 0) / 220));

/** Ilustraciones subidas que usa una lista de bloques. */
export const imagenesDe = (bloques) => [...new Set(normalizarBloques(bloques).filter((b) => b.type === 'imagen' && b.imageId).map((b) => b.imageId))];

// ── Números romanos (Capítulo I, Parte III) ──────────────────────────────

const ROMANOS = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

export function aRomano(n) {
  let v = Math.trunc(Number(n) || 0);
  if (v <= 0 || v > 3999) return String(v || '');
  let out = '';
  for (const [k, s] of ROMANOS) while (v >= k) { out += s; v -= k; }
  return out;
}

export function deRomano(s) {
  const txt = String(s ?? '').trim().toUpperCase();
  if (!/^[MDCLXVI]+$/.test(txt)) return null;
  const val = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 };
  let n = 0;
  for (let i = 0; i < txt.length; i++) {
    const a = val[txt[i]];
    const b = val[txt[i + 1]] ?? 0;
    n += a < b ? -a : a;
  }
  return aRomano(n) === txt ? n : null;
}
