// Exportar un libro a EPUB 3 (AgSt 2.70), sin dependencias: XHTML a partir de
// los bloques y un ZIP sin compresión (el formato lo permite y los lectores de
// libros lo abren igual). Las notas de escritor no se exportan nunca.

import { normalizarBloques, aRomano } from './bloques.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inl = (s) => esc(s)
  .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
  .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
  .replace(/\n/g, '<br/>');

/** Bloques → XHTML (para EPUB). `imgName(imageId)` da el archivo de la ilustración o null. */
export function bloquesXhtml(bloques, imgName = () => null) {
  return normalizarBloques(bloques).map((b) => {
    switch (b.type) {
      case 'parrafo': return `<p>${inl(b.text)}</p>`;
      case 'dialogo': return `<p class="dialogo">—${inl(b.text)}</p>`;
      case 'escena': return `<h3>${inl(b.title)}</h3>`;
      case 'cita': return `<blockquote><p>${inl(b.text)}</p>${b.author ? `<p class="autor">— ${esc(b.author)}</p>` : ''}</blockquote>`;
      case 'separador': return b.espacio ? '<p class="espacio">&#160;</p>' : '<p class="sep">❦</p>';
      case 'ritmo': return `<div class="ritmo">${b.lines.map((l) => `<p>${inl(l)}</p>`).join('')}</div>`;
      case 'sistema': case 'revelacion':
        return `<div class="${b.type}${b.variant ? ` v${b.variant}` : ''}">${b.kicker ? `<p class="kicker">${esc(b.kicker)}</p>` : ''}${b.title ? `<p class="titulo">${inl(b.title)}</p>` : ''}${b.lines.map((l) => (/^\[-\]/.test(l) ? `<p>✗ <s>${inl(l.replace(/^\[-\]\s*/, ''))}</s></p>` : `<p>${inl(l.replace(/^\[x\]\s*/i, '✓ ').replace(/^\[ \]\s*/, ''))}</p>`)).join('')}</div>`;
      case 'imagen': {
        const src = b.imageId ? imgName(b.imageId) : null;
        if (!src) return b.caption ? `<p class="pie">[${esc(b.caption)}]</p>` : '';
        return `<div class="fig"><img src="${esc(src)}" alt="${esc(b.caption || 'Ilustración')}"/>${b.caption || b.credit ? `<p class="pie">${inl(b.caption)}${b.credit ? ` <span class="credito">${esc(b.credit)}</span>` : ''}</p>` : ''}</div>`;
      }
      default: return '';
    }
  }).join('\n');
}

// ── ZIP sin compresión ───────────────────────────────────────────────────

let CRC_TABLE = null;
function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** [{ name, data: Uint8Array|string }] → Uint8Array con un ZIP (método «store»). */
export function zip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(12, 33, true); // fecha DOS 1980-01-01 (0 no es una fecha válida)
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(14, 33, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

/** «data:image/webp;base64,…» → { ext, mime, bytes } */
export function dataUrlBytes(dataUrl) {
  const m = /^data:(image\/(webp|jpeg|png));base64,(.*)$/s.exec(String(dataUrl ?? ''));
  if (!m) return null;
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2], bytes };
}

const CSS = `body{font-family:serif;line-height:1.55;margin:0 5%}h1,h2{text-align:center}h3{text-align:center;font-variant:small-caps}
.num{text-align:center;letter-spacing:.2em;text-transform:uppercase;font-size:.85em}.sub{text-align:center;font-style:italic}
p{margin:0;text-indent:1.4em}p.dialogo{text-indent:1.4em}.sep{text-align:center;text-indent:0;margin:1em 0}
blockquote{font-style:italic;margin:1em 2em}.autor{text-align:right;text-indent:0}
.sistema,.revelacion{border:1px solid #888;padding:.6em 1em;margin:1em 0}.sistema p,.revelacion p{text-indent:0}
.kicker{font-size:.75em;letter-spacing:.2em;text-transform:uppercase}.titulo{font-weight:bold}
.ritmo p{text-indent:0;margin:.4em 0}.espacio{text-indent:0;margin:0}.v2,.v6{border-color:#b08a2e}.v3{border-style:dashed}.v5,.v9{border-color:#a33}.v7{border-color:#3a8a4f}.fig{text-align:center;margin:1em 0}.fig img{max-width:100%}.pie{text-indent:0;font-size:.85em;font-style:italic}.credito{opacity:.7}`;

/**
 * Arma el EPUB. `libro` = { title, subtitle, synopsis, campaign, lang },
 * `capitulos` = [{ chapter, part?, sections: [{ title, blocks, part }] }] en orden,
 * `imagenes` = Map(imageId → dataUrl), `portada` = dataUrl opcional.
 * → Uint8Array (application/epub+zip)
 */
export function crearEpub({ libro, capitulos, imagenes = new Map(), portada = null, id = `agarias-${Date.now()}` }) {
  const archivos = new Map();
  const imgName = (iid) => archivos.get(`img:${iid}`)?.href ?? null;
  for (const [iid, data] of imagenes) {
    const b = dataUrlBytes(data);
    if (b) archivos.set(`img:${iid}`, { href: `img/${iid}.${b.ext}`, mime: b.mime, bytes: b.bytes });
  }
  const cover = portada ? dataUrlBytes(portada) : null;
  const xhtml = (title, body) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${libro.lang ?? 'es'}"><head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" href="estilo.css"/></head><body>${body}</body></html>`;

  const docs = [];
  docs.push({ href: 'portada.xhtml', title: libro.title, body: `${cover ? '<div class="fig"><img src="img/portada.' + cover.ext + '" alt="Portada"/></div>' : ''}<h1>${esc(libro.title)}</h1>${libro.subtitle ? `<p class="sub">${esc(libro.subtitle)}</p>` : ''}${libro.campaign ? `<p class="sub">${esc(libro.campaign)}</p>` : ''}${libro.synopsis ? `<p>${inl(libro.synopsis)}</p>` : ''}` });
  capitulos.forEach((c, i) => {
    let partActual = null;
    const cuerpo = c.sections.map((s) => {
      let cab = '';
      if (s.part && s.part.partId !== partActual?.partId) {
        partActual = s.part;
        cab = `<p class="num">Parte ${aRomano(s.part.number)}</p><h2>${esc(s.part.title)}</h2>${s.part.subtitle ? `<p class="sub">${esc(s.part.subtitle)}</p>` : ''}`;
      }
      return `${cab}${s.title ? `<h3>${esc(s.title)}</h3>` : ''}${bloquesXhtml(s.blocks, imgName)}`;
    }).join('\n<p class="sep">❦</p>\n');
    const num = c.chapter.number ? `Capítulo ${aRomano(c.chapter.number)}` : 'Prólogo';
    docs.push({ href: `cap${i + 1}.xhtml`, title: `${num}: ${c.chapter.title}`, body: `<p class="num">${num}</p><h1>${esc(c.chapter.title)}</h1>${c.chapter.subtitle ? `<p class="sub">${esc(c.chapter.subtitle)}</p>` : ''}${cuerpo}` });
  });

  const nav = xhtml('Índice', `<nav epub:type="toc"><h1>Índice</h1><ol>${docs.map((d) => `<li><a href="${d.href}">${esc(d.title)}</a></li>`).join('')}</ol></nav>`);
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="estilo.css" media-type="text/css"/>',
    ...docs.map((d, i) => `<item id="d${i}" href="${d.href}" media-type="application/xhtml+xml"/>`),
    ...[...archivos.values()].map((a, i) => `<item id="i${i}" href="${a.href}" media-type="${a.mime}"/>`),
    ...(cover ? [`<item id="cover" href="img/portada.${cover.ext}" media-type="${cover.mime}" properties="cover-image"/>`] : []),
  ].join('\n    ');
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${libro.lang ?? 'es'}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${esc(id)}</dc:identifier>
    <dc:title>${esc(libro.title)}</dc:title>
    <dc:language>${libro.lang ?? 'es'}</dc:language>
    <dc:creator>${esc(libro.campaign || 'Stories of Agarias')}</dc:creator>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    ${manifest}
  </manifest>
  <spine>
    ${docs.map((_, i) => `<itemref idref="d${i}"/>`).join('\n    ')}
  </spine>
</package>`;

  return zip([
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/libro.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/libro.opf', data: opf },
    { name: 'OEBPS/nav.xhtml', data: nav },
    { name: 'OEBPS/estilo.css', data: CSS },
    ...docs.map((d) => ({ name: `OEBPS/${d.href}`, data: xhtml(d.title, d.body) })),
    ...[...archivos.values()].map((a) => ({ name: `OEBPS/${a.href}`, data: a.bytes })),
    ...(cover ? [{ name: `OEBPS/img/portada.${cover.ext}`, data: cover.bytes }] : []),
  ]);
}
