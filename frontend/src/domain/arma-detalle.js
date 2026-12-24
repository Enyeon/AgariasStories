// Detalle estructurado de un arma (AgSt 2.69).
//
// Las armas siguen teniendo sus campos de texto de siempre (nombre, bonificador,
// «1d8+3 cortante», propiedades). El detalle es OPCIONAL y vive aparte en
// `weapon.detalle`, así que ninguna ficha vieja cambia:
//
//   { tipo, dados: { n, cara }, bonoDano, tipoDano, requisitos,
//     extras: [{ n, cara, bono, tipoDano, condicion, frecuencia }],
//     fuego: { alcance, alcanceMax, cargador, municion, recarga } }
//
// Si el arma tiene detalle con dados, el analizador usa SÓLO el detalle (no
// suma también el texto: nada se cuenta dos veces). Los daños extra sólo
// cuentan como permanentes con frecuencia «siempre»; los demás (una vez por
// turno, con condición, por descanso, por cargas) se muestran como potencial.

export const TIPOS_ARMA = {
  cac: { label: 'Cuerpo a cuerpo', distancia: false },
  distancia: { label: 'A distancia', distancia: true },
  arrojadiza: { label: 'Arrojadiza', distancia: true },
  fuego: { label: 'Arma de fuego', distancia: true },
  // AgSt 2.73: láser, plasma… y granadas, bazucas, minas. Usan el mismo bloque de disparo que las de fuego.
  energia: { label: 'Arma de energía', distancia: true },
  explosivo: { label: 'Explosiva', distancia: true },
  sin_armas: { label: 'Golpe sin armas', distancia: false },
  otra: { label: 'Otra', distancia: false },
};

export const TIPOS_DANO = ['cortante', 'perforante', 'contundente', 'fuego', 'frío', 'relámpago', 'trueno', 'ácido', 'veneno', 'necrótico', 'radiante', 'psíquico', 'fuerza'];
export const CARAS = [1, 4, 6, 8, 10, 12, 20];

export const FRECUENCIAS = {
  siempre: { label: 'En cada impacto', permanente: true },
  turno: { label: 'Una vez por turno', permanente: false },
  condicion: { label: 'Sólo si se cumple la condición', permanente: false },
  corto: { label: 'Por descanso corto', permanente: false },
  largo: { label: 'Por descanso largo', permanente: false },
  cargas: { label: 'Gasta cargas o usos', permanente: false },
};

export const RECARGAS = { accion: 'Una acción', adicional: 'Acción adicional', libre: 'Sin coste (al disparar)' };

/** Tipos con bloque de disparo (`fuego`: alcance, cargador, munición, recarga). */
export const CON_DISPARO = Object.freeze(['fuego', 'energia', 'explosivo']);
export const FORMAS_AREA = Object.freeze({ esfera: 'Esfera', cono: 'Cono', linea: 'Línea', cubo: 'Cubo' });
export const SALVA_AREA = Object.freeze({ des: 'DES', con: 'CON', fue: 'FUE', sab: 'SAB' });

const int = (v, min, max, fb = null) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && v !== '' && v !== null ? Math.min(max, Math.max(min, n)) : fb;
};
const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const cara = (v) => (CARAS.includes(Number(v)) ? Number(v) : null);
const tipoDano = (v) => (TIPOS_DANO.includes(v) ? v : '');

/** Un detalle nuevo, a partir del texto que ya tenga el arma («1d8+3 cortante»). */
export function detalleDesdeTexto(w = {}) {
  const d = String(w.damage ?? '');
  const m = /(\d+)\s*d\s*(\d+)\s*([+-−]\s*\d+)?/i.exec(d);
  const props = `${w.name ?? ''} ${w.props ?? ''}`.toLowerCase();
  const tipo = /pistola|rifle|mosquete|escopeta|arcabuz|rev[oó]lver|ca[ñn][oó]n de mano/.test(props) ? 'fuego'
    : /arrojadiza/.test(props) ? 'arrojadiza'
      : /munici[oó]n|arco|ballesta|honda/.test(props) ? 'distancia' : 'cac';
  return normalizarDetalle({
    tipo,
    dados: m ? { n: Number(m[1]), cara: Number(m[2]) } : { n: 1, cara: 8 },
    bonoDano: m?.[3] ? Number(m[3].replace(/\s/g, '').replace('−', '-')) : 0,
    tipoDano: TIPOS_DANO.find((t) => d.toLowerCase().includes(t)) ?? '',
    extras: [],
  });
}

/** Limpia un detalle (de la ficha, de un archivo o de un formulario). null si no es válido. */
export function normalizarDetalle(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const tipo = Object.hasOwn(TIPOS_ARMA, raw.tipo) ? raw.tipo : 'cac';
  const n = int(raw.dados?.n, 0, 40, 1);
  const out = {
    tipo,
    dados: { n, cara: cara(raw.dados?.cara) ?? 8 },
    bonoDano: int(raw.bonoDano, -20, 50, 0),
    tipoDano: tipoDano(raw.tipoDano),
    requisitos: txt(raw.requisitos, 160),
    extras: (Array.isArray(raw.extras) ? raw.extras : []).slice(0, 6).map((x) => (x && typeof x === 'object' ? {
      n: int(x.n, 0, 40, 1),
      cara: cara(x.cara) ?? 6,
      bono: int(x.bono, -20, 50, 0),
      tipoDano: tipoDano(x.tipoDano),
      condicion: txt(x.condicion, 160),
      frecuencia: Object.hasOwn(FRECUENCIAS, x.frecuencia) ? x.frecuencia : 'condicion',
    } : null)).filter(Boolean),
  };
  if (CON_DISPARO.includes(tipo)) {
    const f = raw.fuego && typeof raw.fuego === 'object' ? raw.fuego : {};
    out.fuego = {
      alcance: int(f.alcance, 0, 9999, null),
      alcanceMax: int(f.alcanceMax, 0, 9999, null),
      cargador: int(f.cargador, 0, 999, null),
      municion: txt(f.municion, 80),
      recarga: Object.hasOwn(RECARGAS, f.recarga) ? f.recarga : 'accion',
    };
  }
  // Área (granadas, bazucas, alientos…): sin tirada de ataque, salvación con CD.
  const a = raw.area && typeof raw.area === 'object' ? raw.area : null;
  if (a && Object.hasOwn(FORMAS_AREA, a.forma)) {
    out.area = {
      forma: a.forma,
      tamano: int(a.tamano, 5, 500, 20),
      salvacion: Object.hasOwn(SALVA_AREA, a.salvacion) ? a.salvacion : 'des',
      cd: int(a.cd, 5, 30, 13),
      mitad: a.mitad !== false,
    };
  }
  return out;
}

const medio = (n, c) => (n * (c + 1)) / 2;

/**
 * Daño de un arma con detalle → { porImpacto, potencial, tipos, distancia, texto } o null si no tiene.
 * `porImpacto`: dados + bono + extras «siempre». `potencial`: extras que no son de cada impacto.
 */
export function danoDetalle(w) {
  if (!w?.detalle?.dados) return null;
  const d = normalizarDetalle(w.detalle);
  const siempre = d.extras.filter((x) => FRECUENCIAS[x.frecuencia]?.permanente);
  const otros = d.extras.filter((x) => !FRECUENCIAS[x.frecuencia]?.permanente);
  const porImpacto = Math.max(0, medio(d.dados.n, d.dados.cara) + d.bonoDano + siempre.reduce((a, x) => a + medio(x.n, x.cara) + x.bono, 0));
  const potencial = otros.reduce((a, x) => a + Math.max(0, medio(x.n, x.cara) + x.bono), 0);
  const tipos = [...new Set([d.tipoDano, ...siempre.map((x) => x.tipoDano)].filter(Boolean))];
  return {
    porImpacto, potencial, tipos,
    tiposPotenciales: [...new Set(otros.map((x) => x.tipoDano).filter(Boolean))],
    distancia: TIPOS_ARMA[d.tipo]?.distancia ?? false,
    texto: `${d.dados.n}d${d.dados.cara}${d.bonoDano ? (d.bonoDano > 0 ? `+${d.bonoDano}` : d.bonoDano) : ''}${d.tipoDano ? ` ${d.tipoDano}` : ''}`,
  };
}

/** Qué falta en un arma para poder analizarla (lista vacía = completa). */
export function faltaEnArma(w) {
  const falta = [];
  const tieneDano = Boolean(w?.detalle?.dados?.n) || /\d+\s*d\s*\d+|^\s*\d+/i.test(String(w?.damage ?? ''));
  if (!tieneDano) falta.push('daño');
  // Un arma de área no tira ataque: basta con la CD.
  if (!w?.detalle?.area && !/[+-−]?\s*\d+/.test(String(w?.attackBonus ?? ''))) falta.push('bonificador de ataque');
  return falta;
}
