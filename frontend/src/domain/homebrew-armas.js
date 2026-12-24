// Armas y vehículos Homebrew (AgSt 2.73) puestos en juego: el arma que el DM
// da o la Tienda vende, y el vehículo que el DM entrega a un PJ.
//
// Un arma Homebrew llega al INVENTARIO (como las de la Tienda) con sus datos
// de ataque y su detalle; desde allí el jugador la pasa a «Armas y ataques».
// Así una caja de granadas se apila y se gasta de una en una.
//
// Los vehículos Homebrew están en domain/vehiculo-hb.js.

import { ARMA_CLASES, ARMA_PROPIEDADES, AREA_FORMAS, SALVACIONES } from '../content/armas-schema.js';
import { TIPOS_ARMA } from './arma-detalle.js';
import { computeSheet } from './rules.js';

const signo = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** Peso escrito («3 lb», «1,5 kg») → libras, o null (como los objetos Homebrew). */
export function pesoLb(text) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|kilos?|kilogramos?|lb|lbs|libras?)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const lb = /^k/i.test(m[2] ?? '') ? n * 2.2 : n;
  return lb > 0 && lb <= 9999 ? Math.round(lb * 100) / 100 : null;
}

/** Texto de daño («1d8+1 cortante»). */
export function danoArma(a) {
  const b = Number(a.bonoMagico) || 0;
  return `${a.dados}${b ? signo(b) : ''}${a.tipoDano ? ` ${a.tipoDano}` : ''}`.trim();
}

/** Texto de propiedades («Ligera, sutil · Alcance 80/320 · Cargador 12»). */
export function propsArma(a) {
  const partes = [];
  const props = (a.propiedades ?? []).map((k) => ARMA_PROPIEDADES[k]).filter(Boolean);
  if (a.versatil) props.push(`versátil (${a.versatil})`);
  if (props.length) partes.push(props.join(', ').replace(/^./, (c) => c.toUpperCase()));
  if (a.alcance) partes.push(`Alcance ${a.alcance}${a.alcanceMax ? `/${a.alcanceMax}` : ''}`);
  if (a.cargador) partes.push(`Cargador ${a.cargador}`);
  if (a.municion) partes.push(`Munición: ${a.municion}`);
  if (a.areaForma) partes.push(`${AREA_FORMAS[a.areaForma]?.split(' ')[0] ?? 'Área'} de ${a.areaTamano} pies, salvación de ${SALVACIONES[a.salvacion]} CD ${a.cd}${a.mitad ? ' (mitad si la supera)' : ''}`);
  if (a.requisitos) partes.push(`Requisitos: ${a.requisitos}`);
  return partes.join(' · ').slice(0, 200);
}

/** El detalle estructurado de la ficha (domain/arma-detalle.js) para un arma Homebrew. */
export function detalleArma(a) {
  const m = /^(\d+)d(\d+)$/.exec(a.dados ?? '');
  const tipo = ARMA_CLASES[a.clase]?.tipo ?? 'otra';
  const det = {
    tipo: Object.hasOwn(TIPOS_ARMA, tipo) ? tipo : 'otra',
    dados: m ? { n: Number(m[1]), cara: Number(m[2]) } : { n: 1, cara: 8 },
    bonoDano: Number(a.bonoMagico) || 0,
    tipoDano: a.tipoDano ?? '',
    requisitos: a.requisitos ?? '',
    extras: structuredClone(a.extras ?? []),
  };
  if (['fuego', 'energia', 'explosivo'].includes(det.tipo) || a.cargador || a.alcance) {
    det.fuego = { alcance: a.alcance ?? null, alcanceMax: a.alcanceMax ?? null, cargador: a.cargador ?? null, municion: a.municion ?? '', recarga: a.recarga ?? 'accion' };
  }
  if (a.areaForma) det.area = { forma: a.areaForma, tamano: a.areaTamano, salvacion: a.salvacion, cd: a.cd, mitad: a.mitad };
  return det;
}

/**
 * Bonificador de ataque para un personaje: Destreza a distancia (o la mejor si
 * es sutil), Fuerza para el resto, + competencia si es sencilla o marcial y la
 * tiene, + el bonificador mágico. Un arma de área no tira ataque: «CD 13».
 */
export function ataqueArma(a, sheet) {
  if (a.areaForma) return `CD ${a.cd}`;
  if (!sheet) return '';
  const fue = sheet.scores?.fuerza?.modifier ?? 0;
  const des = sheet.scores?.destreza?.modifier ?? 0;
  const distancia = ARMA_CLASES[a.clase]?.tipo !== 'cac' && a.clase !== 'otra';
  const sutil = (a.propiedades ?? []).includes('sutil');
  const mod = distancia ? des : sutil ? Math.max(fue, des) : fue;
  const nombres = (sheet.proficiencies?.armas ?? []).map((t) => String(t.name ?? '').toLowerCase());
  const tiene = (re) => nombres.some((n) => re.test(n));
  const fuego = ['fuego', 'energia', 'explosivo', 'pesada'].includes(a.clase);
  const comp = a.categoria === 'exotica' ? false
    : fuego ? tiene(/armas? de fuego/) || tiene(/armas? (de energ|explosiv)/)
      : a.categoria === 'sencilla' ? tiene(/sencillas?/) || tiene(/marcial/) : tiene(/marcial/);
  return signo(mod + (comp ? sheet.proficiency ?? 0 : 0) + (Number(a.bonoMagico) || 0));
}

/** Datos `arma` del inventario (los que «Pasar a Armas» copia a la ficha). */
export function armaDeInventario(a, sheet = null) {
  const props = propsArma(a);
  return { attackBonus: ataqueArma(a, sheet), damage: danoArma(a), ...(props ? { props } : {}), detalle: detalleArma(a) };
}

/** Hoja calculada sin romper si el personaje está a medias. */
export function hojaSegura(character) {
  try { return computeSheet(character); } catch { return null; }
}

/** Subcategoría de la Tienda para un arma Homebrew. */
export function subTienda(a) {
  if (['fuego', 'energia', 'explosivo', 'pesada'].includes(a.clase)) return 'fuego';
  const nivel = a.categoria === 'sencilla' ? 'sencilla' : 'marcial';
  return `${nivel}-${['distancia', 'arrojadiza'].includes(a.clase) ? 'dist' : 'cc'}`;
}

/** Nota corta del inventario. */
export function notaArma(a) {
  return ['Homebrew', ARMA_CLASES[a.clase]?.label.split(' (')[0], a.rarity, a.attunement ? 'requiere sintonía' : '', `Daño: ${danoArma(a)}`]
    .filter(Boolean).join(' · ').slice(0, 500);
}
