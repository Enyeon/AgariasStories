// Clase de Armadura calculada (AgSt 2.69).
//
// La CA de la ficha sigue siendo manual. Esto calcula la que corresponde con lo
// que el personaje lleva EQUIPADO y con sus rasgos, para sugerirla en la ficha
// y para que el analizador del grupo no tenga que adivinar:
//
//   · Con armadura: la base de la armadura (+ DES, con su máximo si es
//     intermedia; sin DES si es pesada). Las Defensas sin armadura no cuentan.
//   · Sin armadura: la mejor fórmula disponible. 10 + DES siempre; además las
//     de los rasgos (efecto ca_sin_armadura: Bárbaro 10 + DES + CON, Monje
//     10 + DES + SAB, rasgos de especie o de subclase…). Las fórmulas no se
//     suman entre sí: se elige una.
//   · Escudo: suma su bono (sólo uno), salvo con una fórmula que no lo admita
//     (el Monje): entonces se compara con y sin escudo y se queda la mejor.
//   · Bonos de objetos y rasgos (efecto «ca», p. ej. un anillo): aparte, en
//     `bonos`, igual que en la ficha (la CA escrita no los incluye).
//
// La regla de cada fórmula la pone el dato de la clase o especie (la edición
// de las reglas que usa esa clase), no un valor fijo del código.

import catalogo from '../data/shop/items.json';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const POR_ID = new Map(catalogo.items.map((it) => [it.id, it]));
const POR_NOMBRE = new Map(catalogo.items.filter((it) => it.props?.CA || it.props?.Bono).map((it) => [norm(it.name), it]));

/** «14 + Des (máx. 2)», «16», «11 + Des», «+2», «+3 en total» → pieza. null si no es CA. */
export function leerCa(texto) {
  const s = norm(texto);
  if (!s) return null;
  let m = /^\+\s*(\d+)/.exec(s);
  if (m) return { tipo: 'escudo', bono: Number(m[1]) };
  m = /^(\d+)\s*(?:\+\s*des(?:treza)?(?:\s*\(\s*max\.?\s*(\d+)\s*\))?)?/.exec(s);
  if (!m) return null;
  const des = /\+\s*des/.test(s);
  return { tipo: 'armadura', base: Number(m[1]), des, maxDes: m[2] != null ? Number(m[2]) : null };
}

const SUB_A_TIPO = { ligera: 'ligera', intermedia: 'intermedia', pesada: 'pesada', escudo: 'escudo' };

/** Qué pieza de armadura es un objeto del inventario (o null). */
export function piezaDe(it) {
  const def = (it.ref && POR_ID.get(it.ref)) || POR_NOMBRE.get(norm(it.name)) || null;
  let confianza = def ? (it.ref && POR_ID.has(it.ref) ? 'alta' : 'media') : 'media';
  let ca = def?.props?.CA ? leerCa(def.props.CA) : null;
  // Objetos mágicos genéricos («Armadura +1»): un bono sobre la armadura que se lleve.
  if (!ca && def?.props?.Bono && /ca/i.test(def.props.Bono)) {
    const b = /\+\s*(\d+)/.exec(def.props.Bono);
    if (b) return { nombre: it.name || def.name, tipo: 'bono', bono: Number(b[1]), confianza };
  }
  // Escrito a mano o sin catálogo: las notas de la Tienda guardan «CA: …».
  if (!ca) {
    const n = /(?:^|·|\b)CA:\s*([^·]+)/i.exec(String(it.notes ?? ''));
    if (n) { ca = leerCa(n[1]); confianza = 'media'; }
  }
  if (!ca) return null;
  let tipo = ca.tipo === 'escudo' ? 'escudo' : SUB_A_TIPO[def?.sub] ?? null;
  if (!tipo) tipo = !ca.des ? 'pesada' : ca.maxDes != null ? 'intermedia' : 'ligera';
  if (tipo === 'escudo' && ca.tipo !== 'escudo') return null;
  return { nombre: it.name || def?.name || 'Armadura', ...ca, tipo, confianza };
}

const firma = (n) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * CA calculada. `sheet` = computeSheet(character) (scores, unarmoredDefense, acBonus).
 * → { valor, base, escudo, bonos, total, formula, armadura, opciones, avisos, confianza, piezas }
 *   `valor` es comparable con la CA escrita (sin bonos de objetos); `total` = valor + bonos.
 */
export function caCalculada(character, sheet) {
  const des = sheet.scores?.destreza?.modifier ?? 0;
  const items = (character.equipment?.items ?? []).filter((it) => Number(it.quantity) > 0);
  const equipadas = [];
  const sinEquipar = [];
  for (const it of items) {
    const p = piezaDe(it);
    if (!p) continue;
    (it.equipped ? equipadas : sinEquipar).push(p);
  }
  const avisos = [];
  const armaduras = equipadas.filter((p) => ['ligera', 'intermedia', 'pesada'].includes(p.tipo));
  const escudos = equipadas.filter((p) => p.tipo === 'escudo');
  const magicas = equipadas.filter((p) => p.tipo === 'bono');

  const valorArmadura = (a) => a.base + (a.des ? (a.maxDes != null ? Math.min(des, a.maxDes) : des) : 0);
  const armadura = armaduras.length ? [...armaduras].sort((x, y) => valorArmadura(y) - valorArmadura(x))[0] : null;
  if (armaduras.length > 1) avisos.push(`Tiene ${armaduras.length} armaduras equipadas: sólo cuenta una (${armadura.nombre}).`);
  const escudo = escudos.length ? [...escudos].sort((x, y) => y.bono - x.bono)[0] : null;
  if (escudos.length > 1) avisos.push('Tiene más de un escudo equipado: sólo cuenta uno.');
  const bonoMagico = magicas.length ? Math.max(...magicas.map((m) => m.bono)) : 0;
  if (magicas.length && !armadura) avisos.push(`«${magicas[0].nombre}» suma a la armadura, pero no hay ninguna armadura base equipada: no se contó.`);

  // Fórmulas sin armadura: 10 + DES siempre; las de los rasgos, si hay.
  const opciones = [
    { label: 'Sin armadura', valor: 10 + des, formula: '10 + DES', escudo: true },
    ...(sheet.unarmoredDefense ?? []).map((u) => ({
      label: u.label, valor: u.value, escudo: u.escudo !== false,
      formula: `${u.base} + ${u.atributos.map((a) => a.slice(0, 3).toUpperCase()).join(' + ')}`,
    })),
  ];

  let valor;
  let formula;
  let base;
  let usaEscudo = false;
  if (armadura) {
    base = valorArmadura(armadura) + (magicas.length ? bonoMagico : 0);
    formula = `${armadura.nombre}: ${armadura.base}${armadura.des ? ` + DES${armadura.maxDes != null ? ` (máx. ${armadura.maxDes})` : ''}` : ''}${magicas.length ? ` ${firma(bonoMagico)} mágica` : ''}`;
    valor = base + (escudo ? escudo.bono : 0);
    usaEscudo = Boolean(escudo);
  } else {
    // La mejor combinación: con escudo sólo las fórmulas que lo admiten; sin escudo, todas.
    const cands = opciones.flatMap((o) => [
      { o, conEscudo: false, v: o.valor },
      ...(escudo && o.escudo ? [{ o, conEscudo: true, v: o.valor + escudo.bono }] : []),
    ]);
    const mejor = cands.sort((x, y) => y.v - x.v || Number(y.conEscudo) - Number(x.conEscudo))[0];
    base = mejor.o.valor;
    valor = mejor.v;
    usaEscudo = mejor.conEscudo;
    formula = mejor.o.label === 'Sin armadura' ? '10 + DES (sin armadura)' : `${mejor.o.label}: ${mejor.o.formula}`;
    if (escudo && !usaEscudo) avisos.push(`El escudo no se suma: «${mejor.o.label}» no lo admite y sale mejor sin él.`);
  }
  if (usaEscudo) formula += ` + escudo ${firma(escudo.bono)}`;
  if (!equipadas.length && sinEquipar.some((p) => p.tipo !== 'escudo' && p.tipo !== 'bono')) {
    avisos.push('Tiene armadura en el inventario, pero no está marcada como equipada.');
  }

  const bonos = Number(sheet.acBonus) || 0;
  const conf = [armadura, usaEscudo ? escudo : null].filter(Boolean).map((p) => p.confianza);
  return {
    valor, base, bonos, total: valor + bonos, formula,
    armadura: armadura ? { nombre: armadura.nombre, tipo: armadura.tipo } : null,
    escudo: usaEscudo ? { nombre: escudo.nombre, bono: escudo.bono } : null,
    opciones, avisos,
    confianza: conf.includes('media') ? 'media' : 'alta',
  };
}
