/**
 * Pacificar (rasgo de nivel 1 del Adaptado): calmar a una criatura en vez de
 * derrotarla. Funciones puras: la vista sólo pinta y guarda.
 *
 * - La tirada: d20 + Carisma (Persuasión) + bonos, contra la CA de la
 *   criatura multiplicada (×1,5 si tiene más de la mitad de su vida, con
 *   desventaja; ×1,3 si tiene la mitad o menos, sin desventaja).
 * - El Aura crece con los JEFES pacificados (1 casilla por jefe hasta 5;
 *   después +2 casillas por jefe hasta 10) y sube de nivel (hasta el 20).
 * - El Vínculo: pacificar muchas veces a la misma criatura la hace más fácil
 *   (sólo a esa), hasta el nivel 20.
 * - Criaturas secretas (opcionales, fuera de la historia): dan Sellos, y
 *   cada Sello es un «Eco de calma» por descanso largo (repetir una tirada).
 * - Minijefes: tipo reservado; por ahora no cuentan para nada.
 *
 * Los números del Aura, del Vínculo y de los Sellos son PROPUESTA (AgSt 1.54).
 */

export const TIPOS = Object.freeze({
  normal: { nombre: 'Criatura', icono: '🐾', texto: 'Cualquier criatura. Cuenta para el Vínculo.' },
  jefe: { nombre: 'Jefe', icono: '👑', texto: 'Cuenta para el Aura (cada jefe distinto, una vez).' },
  minijefe: { nombre: 'Minijefe', icono: '🛡️', texto: 'Por ahora no cuenta para el Aura (reservado para más adelante).' },
  secreto: { nombre: 'Secreto', icono: '✦', texto: 'Especial y opcional, fuera de la historia: da un Sello (Eco de calma).' },
});

export const MULTIPLICADOR = Object.freeze({ entero: 1.5, herido: 1.3 });
export const NIVEL_MAX = 20;
export const CASILLAS_MAX = 10;

/** Beneficios del Aura por nivel (acumulativos). El 1 es narrativo. */
export const AURA = Object.freeze([
  { nivel: 1, nombre: 'Presencia serena', texto: 'Narrativo: quienes te ven en el aura se alegran y bajan la guardia (la gente sonríe, los animales se acercan).' },
  { nivel: 2, nombre: 'Calma compartida', texto: 'Tus aliados en el aura tienen ventaja en las salvaciones para no quedar asustados.' },
  { nivel: 3, nombre: 'Alivio', texto: 'Cuando curas a un aliado que está en el aura, recupera 1 PG más.', alivio: 1 },
  { nivel: 4, nombre: 'Voz de paz', texto: '+1 a tus tiradas de Pacificar.', paz: 1 },
  { nivel: 5, nombre: 'Refugio', texto: 'Tus invocaciones en el aura tienen +1 a la CA.', refugio: 1 },
  { nivel: 6, nombre: 'Alivio mayor', texto: 'La curación extra en el aura pasa a +2 PG.', alivio: 2 },
  { nivel: 7, nombre: 'Mente quieta', texto: 'Tus aliados en el aura tienen ventaja en las salvaciones para no quedar encantados.' },
  { nivel: 8, nombre: 'Voz de paz II', texto: '+2 a tus tiradas de Pacificar.', paz: 2 },
  { nivel: 9, nombre: 'Respiro', texto: 'Una vez por descanso corto, como acción adicional, un aliado en el aura recupera PG iguales a tu bonificador de competencia.', respiro: 1 },
  { nivel: 10, nombre: 'Refugio II', texto: 'Tus invocaciones en el aura tienen +2 a la CA.', refugio: 2 },
  { nivel: 11, nombre: 'Alivio III', texto: 'La curación extra en el aura pasa a +3 PG.', alivio: 3 },
  { nivel: 12, nombre: 'Voz de paz III', texto: '+3 a tus tiradas de Pacificar.', paz: 3 },
  { nivel: 13, nombre: 'Tregua', texto: 'Una criatura hostil que empieza su turno en el aura hace una salvación de Sabiduría contra tu CD de clase: si falla, su primer ataque de ese turno tiene desventaja.' },
  { nivel: 14, nombre: 'Respiro II', texto: 'Puedes usar Respiro dos veces por descanso corto.', respiro: 2 },
  { nivel: 15, nombre: 'Alivio IV', texto: 'La curación extra en el aura pasa a +4 PG.', alivio: 4 },
  { nivel: 16, nombre: 'Voz de paz IV', texto: '+4 a tus tiradas de Pacificar.', paz: 4 },
  { nivel: 17, nombre: 'Escudo de calma', texto: 'Tus aliados en el aura tienen resistencia al daño psíquico.' },
  { nivel: 18, nombre: 'Refugio III', texto: 'Tus invocaciones en el aura tienen +3 a la CA.', refugio: 3 },
  { nivel: 19, nombre: 'Alivio V', texto: 'La curación extra en el aura pasa a +5 PG.', alivio: 5 },
  { nivel: 20, nombre: 'Paz absoluta', texto: 'Una vez por descanso largo, como acción, cada criatura hostil en el aura hace una salvación de Sabiduría contra tu CD de clase: si falla, no puede atacar hasta el final de su siguiente turno.' },
]);

/** Hitos del Vínculo con una criatura concreta (además de +1 por nivel). */
export const VINCULO = Object.freeze([
  { nivel: 5, texto: 'Con ella ya no tiras con desventaja aunque tenga más de la mitad de su vida.' },
  { nivel: 10, texto: 'Con ella el multiplicador es ×1,3 aunque tenga más de la mitad de su vida.' },
  { nivel: 20, texto: 'Te reconoce: basta con igualar o superar su CA (×1).' },
]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ent = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };

export const pacificarVacio = () => ({ criaturas: [], ecosUsados: 0 });

/** Normaliza lo guardado (de un archivo, de otro dispositivo…). */
export function normalizePacificar(raw) {
  const src = isObj(raw) ? raw : {};
  const vistos = new Set();
  const criaturas = (Array.isArray(src.criaturas) ? src.criaturas : []).filter(isObj).slice(0, 300).map((x) => ({
    id: txt(x.id, 60) || `pz-${Math.random().toString(36).slice(2, 10)}`,
    nombre: txt(x.nombre, 80) || 'Criatura',
    tipo: Object.hasOwn(TIPOS, x.tipo) ? x.tipo : 'normal',
    ca: ent(x.ca, 1, 40, 10),
    veces: ent(x.veces, 0, 999, 0),
    notas: txt(x.notas, 500),
  })).filter((x) => !vistos.has(x.id) && vistos.add(x.id));
  return { criaturas, ecosUsados: ent(src.ecosUsados, 0, 50, 0) };
}

const pacificadas = (p, tipo) => (p?.criaturas ?? []).filter((x) => x.tipo === tipo && x.veces > 0).length;

/** Aura: jefes distintos pacificados → { jefes, nivel, casillas, pies, beneficios, siguiente } */
export function aura(p) {
  const jefes = pacificadas(p, 'jefe');
  const nivel = jefes ? Math.min(NIVEL_MAX, 1 + Math.max(0, jefes - 5)) : 0;
  const casillas = jefes <= 5 ? jefes : Math.min(CASILLAS_MAX, 5 + 2 * (jefes - 5));
  const beneficios = AURA.filter((b) => b.nivel <= nivel);
  const ultimo = (k) => beneficios.filter((b) => b[k]).at(-1)?.[k] ?? 0;
  return {
    jefes, nivel, casillas, pies: casillas * 5, beneficios,
    paz: ultimo('paz'), alivio: ultimo('alivio'), refugio: ultimo('refugio'), respiro: ultimo('respiro'),
    siguiente: nivel >= NIVEL_MAX ? null : AURA.find((b) => b.nivel === nivel + 1) ?? null,
    casillasSiguiente: jefes < 5 ? jefes + 1 : Math.min(CASILLAS_MAX, 5 + 2 * (jefes - 4)),
  };
}

/** Nivel de Vínculo con una criatura: aparece a las 3 pacificaciones y sube cada 2 (máx. 20). */
export const nivelVinculo = (veces) => (veces < 3 ? 0 : Math.min(NIVEL_MAX, 1 + Math.floor((veces - 3) / 2)));
/** Cuántas pacificaciones hacen falta para el siguiente nivel de Vínculo. */
export const vecesParaVinculo = (nivel) => (nivel <= 0 ? 3 : 3 + 2 * nivel);

/** Sellos de criaturas secretas = Ecos de calma por descanso largo. */
export function ecos(p) {
  const sellos = pacificadas(p, 'secreto');
  return { sellos, max: sellos, usados: Math.min(p?.ecosUsados ?? 0, sellos), libres: Math.max(0, sellos - (p?.ecosUsados ?? 0)) };
}

/**
 * Lo que hace falta para pacificar: { cd, multiplicador, desventaja, bono, partes, vinculo }.
 * `persuasion`: bono de Carisma (Persuasión) del PJ.
 */
export function objetivo({ ca, herido, criatura = null, p = null, persuasion = 0 }) {
  const v = nivelVinculo(criatura?.veces ?? 0);
  const a = aura(p);
  let multiplicador = herido ? MULTIPLICADOR.herido : MULTIPLICADOR.entero;
  let desventaja = !herido;
  if (v >= 5) desventaja = false;
  if (v >= 10) multiplicador = Math.min(multiplicador, MULTIPLICADOR.herido);
  if (v >= 20) multiplicador = 1;
  const cd = Math.round(ent(ca, 1, 40, 10) * multiplicador);
  const partes = [
    { nombre: 'Carisma (Persuasión)', valor: persuasion },
    ...(a.paz ? [{ nombre: 'Voz de paz (Aura)', valor: a.paz }] : []),
    ...(v ? [{ nombre: `Vínculo nivel ${v}`, valor: v }] : []),
  ];
  return { cd, multiplicador, desventaja, bono: partes.reduce((t, x) => t + x.valor, 0), partes, vinculo: v };
}

/** Tira (o evalúa una tirada dada) contra el objetivo. → { dados, natural, total, exito } */
export function tirar(obj, { rng = Math.random, natural = null } = {}) {
  const d = () => 1 + Math.floor(rng() * 20);
  const dados = natural != null ? [ent(natural, 1, 20, 1)] : obj.desventaja ? [d(), d()] : [d()];
  const nat = Math.min(...dados);
  const total = nat + obj.bono;
  return { dados, natural: nat, total, exito: nat !== 1 && (nat === 20 || total >= obj.cd) };
}

/**
 * Anota una pacificación. Si `criaturaId` no existe, la crea con `nueva`.
 * → { p, criatura, subeAura, subeVinculo }
 */
export function registrar(p0, { criaturaId = null, nueva = null }) {
  const p = normalizePacificar(p0);
  let c = p.criaturas.find((x) => x.id === criaturaId);
  if (!c) {
    c = normalizePacificar({ criaturas: [{ ...nueva, veces: 0 }] }).criaturas[0];
    p.criaturas.push(c);
  }
  const antesAura = aura(p);
  const antesV = nivelVinculo(c.veces);
  c.veces += 1;
  const despues = aura(p);
  return {
    p, criatura: c,
    subeAura: despues.nivel > antesAura.nivel || despues.casillas > antesAura.casillas ? despues : null,
    subeVinculo: nivelVinculo(c.veces) > antesV ? nivelVinculo(c.veces) : 0,
  };
}
