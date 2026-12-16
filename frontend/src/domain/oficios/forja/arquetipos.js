/**
 * Forja · planos para el minijuego de ensamblado (AgSt 2.47).
 *
 * Cada arquetipo es un plano (viewBox 400 × 160) con sus piezas: un id, un
 * nombre, el orden de montaje, el color (material) y la figura (rect, poly o
 * circle). La pantalla dibuja el plano con las ranuras punteadas y la bandeja
 * con las piezas (más algunas de otros planos que sobran).
 */

const P = (id, nombre, orden, color, figura) => Object.freeze({ id, nombre, orden, color, ...figura });
const rect = (x, y, w, h) => ({ rect: [x, y, w, h] });
const poly = (puntos) => ({ poly: puntos });
const circle = (cx, cy, r) => ({ circle: [cx, cy, r] });

export const ARQUETIPOS = Object.freeze({
  rifle: { nombre: 'Rifle', piezas: [
    P('cajon', 'Cajón de mecanismos', 1, 'metal', rect(120, 58, 80, 26)),
    P('canon', 'Cañón', 2, 'oscuro', rect(200, 64, 185, 10)),
    P('culata', 'Culata', 3, 'madera', poly('18,72 120,60 120,86 70,90 22,112')),
    P('cargador', 'Cargador', 4, 'metal', poly('140,84 160,84 164,120 146,120')),
    P('mira', 'Mira', 5, 'oscuro', rect(130, 42, 60, 12)),
  ] },
  pistola: { nombre: 'Pistola', piezas: [
    P('armazon', 'Armazón', 1, 'metal', rect(140, 70, 150, 16)),
    P('corredera', 'Corredera', 2, 'oscuro', rect(140, 50, 180, 20)),
    P('canon', 'Cañón', 3, 'oscuro', rect(320, 55, 40, 10)),
    P('empunadura', 'Empuñadura', 4, 'madera', poly('140,86 192,86 178,138 128,138')),
    P('cargador', 'Base del cargador', 5, 'metal', rect(126, 140, 54, 10)),
  ] },
  revolver: { nombre: 'Revólver', piezas: [
    P('armazon', 'Armazón', 1, 'metal', rect(150, 58, 80, 32)),
    P('tambor', 'Tambor', 2, 'oscuro', rect(230, 54, 42, 40)),
    P('canon', 'Cañón', 3, 'metal', rect(272, 62, 110, 12)),
    P('cachas', 'Cachas', 4, 'madera', poly('150,90 192,90 176,146 130,142')),
    P('martillo', 'Martillo', 5, 'metal', poly('132,50 150,42 158,58 146,62')),
  ] },
  escopeta: { nombre: 'Escopeta', piezas: [
    P('cajon', 'Cajón', 1, 'metal', rect(110, 62, 70, 26)),
    P('canon', 'Cañón', 2, 'oscuro', rect(180, 60, 205, 10)),
    P('culata', 'Culata', 3, 'madera', poly('15,76 110,64 110,88 60,92 20,114')),
    P('tubo', 'Depósito tubular', 4, 'metal', rect(180, 72, 120, 8)),
    P('bomba', 'Guardamanos (bomba)', 5, 'madera', rect(300, 70, 70, 16)),
  ] },
  subfusil: { nombre: 'Subametralladora', piezas: [
    P('cajon', 'Cajón', 1, 'metal', rect(130, 56, 110, 26)),
    P('canon', 'Cañón', 2, 'oscuro', rect(240, 63, 120, 10)),
    P('cargador', 'Cargador', 3, 'oscuro', poly('200,82 220,82 232,142 212,142')),
    P('empunadura', 'Empuñadura', 4, 'madera', poly('142,82 172,82 162,128 138,128')),
    P('culata', 'Culata plegable', 5, 'metal', poly('30,60 130,60 130,70 52,76 42,98 30,98')),
  ] },
  ametralladora: { nombre: 'Ametralladora', piezas: [
    P('cajon', 'Cajón', 1, 'metal', rect(120, 48, 100, 36)),
    P('camisa', 'Camisa del cañón', 2, 'metal', rect(220, 50, 72, 30)),
    P('canon', 'Cañón', 3, 'oscuro', rect(292, 60, 95, 12)),
    P('culata', 'Culata', 4, 'madera', poly('28,58 120,52 120,82 38,94')),
    P('bipode', 'Bípode', 5, 'metal', poly('300,72 312,72 292,142 280,142')),
    P('cinta', 'Cinta de munición', 6, 'laton', rect(140, 84, 44, 44)),
  ] },
  lanzador: { nombre: 'Lanzador', piezas: [
    P('tubo', 'Tubo', 1, 'oscuro', rect(40, 56, 330, 30)),
    P('empunadura', 'Disparador', 2, 'metal', poly('180,86 206,86 198,132 174,132')),
    P('mira', 'Mira', 3, 'metal', rect(150, 38, 50, 18)),
    P('hombrera', 'Hombrera', 4, 'cuero', rect(90, 86, 60, 12)),
  ] },
  espada: { nombre: 'Espada', piezas: [
    P('hoja', 'Hoja', 1, 'metal', poly('160,72 360,74 388,80 360,86 160,88')),
    P('guarda', 'Guarda', 2, 'laton', rect(144, 50, 16, 60)),
    P('empunadura', 'Empuñadura', 3, 'cuero', rect(70, 74, 74, 12)),
    P('pomo', 'Pomo', 4, 'laton', circle(56, 80, 13)),
  ] },
  daga: { nombre: 'Daga', piezas: [
    P('hoja', 'Hoja', 1, 'metal', poly('186,72 300,76 326,80 300,84 186,88')),
    P('guarda', 'Guarda', 2, 'laton', rect(170, 58, 16, 44)),
    P('mango', 'Mango', 3, 'madera', rect(112, 74, 58, 12)),
    P('pomo', 'Pomo', 4, 'laton', circle(100, 80, 11)),
  ] },
  hacha: { nombre: 'Hacha', piezas: [
    P('mango', 'Mango', 1, 'madera', rect(40, 74, 252, 12)),
    P('cabeza', 'Cabeza', 2, 'metal', poly('300,40 362,26 374,134 300,120')),
    P('cuna', 'Cuña', 3, 'oscuro', rect(292, 68, 8, 24)),
    P('agarre', 'Agarre', 4, 'cuero', rect(48, 71, 70, 18)),
  ] },
  maza: { nombre: 'Maza', piezas: [
    P('mango', 'Mango', 1, 'madera', rect(62, 74, 232, 12)),
    P('cabeza', 'Cabeza', 2, 'metal', circle(330, 80, 36)),
    P('pomo', 'Pomo', 3, 'metal', circle(50, 80, 11)),
    P('agarre', 'Agarre', 4, 'cuero', rect(72, 71, 70, 18)),
  ] },
  asta: { nombre: 'Arma de asta', piezas: [
    P('asta', 'Asta', 1, 'madera', rect(32, 76, 298, 8)),
    P('punta', 'Punta', 2, 'metal', poly('330,66 392,80 330,94')),
    P('regaton', 'Regatón', 3, 'metal', poly('8,80 32,72 32,88')),
    P('agarre', 'Agarre', 4, 'cuero', rect(140, 72, 60, 16)),
  ] },
  arco: { nombre: 'Arco', piezas: [
    P('pala-sup', 'Pala superior', 1, 'madera', poly('196,8 212,10 224,62 208,62')),
    P('empunadura', 'Empuñadura', 2, 'cuero', rect(206, 62, 20, 36)),
    P('pala-inf', 'Pala inferior', 3, 'madera', poly('208,98 224,98 212,150 196,152')),
    P('cuerda', 'Cuerda', 4, 'oscuro', rect(180, 8, 8, 144)),
  ] },
  ballesta: { nombre: 'Ballesta', piezas: [
    P('tablero', 'Tablero', 1, 'madera', rect(60, 74, 236, 14)),
    P('arco', 'Arco', 2, 'metal', poly('296,28 310,28 310,132 296,132')),
    P('nuez', 'Nuez y disparador', 3, 'metal', rect(176, 88, 22, 18)),
    P('estribo', 'Estribo', 4, 'metal', poly('310,62 340,62 340,98 310,98')),
    P('culata', 'Culata', 5, 'madera', poly('18,70 60,72 60,90 22,102')),
  ] },
  cartucho: { nombre: 'Cartucho metálico', piezas: [
    P('casquillo', 'Casquillo', 1, 'laton', rect(110, 55, 150, 50)),
    P('fulminante', 'Fulminante', 2, 'metal', rect(88, 66, 22, 28)),
    P('polvora', 'Carga de pólvora', 3, 'polvora', rect(262, 62, 36, 36)),
    P('proyectil', 'Proyectil', 4, 'plomo', poly('300,58 350,58 384,80 350,102 300,102')),
  ] },
  'cartucho-papel': { nombre: 'Cartucho de papel', piezas: [
    P('papel', 'Papel', 1, 'papel', rect(120, 55, 160, 50)),
    P('polvora', 'Carga de pólvora', 2, 'polvora', rect(60, 62, 52, 36)),
    P('bala', 'Bala', 3, 'plomo', circle(330, 80, 26)),
    P('atado', 'Atado', 4, 'oscuro', rect(286, 62, 14, 36)),
  ] },
  nunchaku: { nombre: 'Nunchaku', piezas: [
    P('palo-1', 'Primer palo', 1, 'madera', poly('40,70 170,62 172,78 42,88')),
    P('cadena', 'Cadena', 2, 'metal', rect(172, 66, 56, 8)),
    P('palo-2', 'Segundo palo', 3, 'madera', poly('228,62 360,70 358,88 230,78')),
    P('puntas', 'Remates', 4, 'laton', rect(26, 70, 14, 18)),
  ] },
  mecanismo: { nombre: 'Mecanismo', piezas: [
    P('base', 'Placa base', 1, 'metal', rect(60, 112, 280, 20)),
    P('rueda', 'Engranaje grande', 2, 'laton', circle(150, 68, 40)),
    P('pinon', 'Piñón', 3, 'laton', circle(242, 58, 24)),
    P('muelle', 'Muelle', 4, 'metal', rect(284, 44, 40, 48)),
    P('tapa', 'Tapa', 5, 'oscuro', rect(60, 10, 280, 14)),
  ] },
});

// ── Qué plano le toca a cada cosa ──────────────────────────────────────

const POR_FAMILIA = {
  'pistola-chispa': 'pistola', derringer: 'pistola', 'pistola-semiautomatica': 'pistola', 'pistola-automatica': 'pistola', 'carabina-pistola': 'pistola',
  revolver: 'revolver', trabuco: 'escopeta', escopeta: 'escopeta',
  subametralladora: 'subfusil', 'defensa-personal': 'subfusil',
  'ametralladora-ligera': 'ametralladora', 'ametralladora-mediana': 'ametralladora', 'ametralladora-pesada': 'ametralladora', gatling: 'ametralladora', rotativa: 'ametralladora',
  lanzagranadas: 'lanzador', lanzacohetes: 'lanzador', 'pistola-bengalas': 'pistola',
  'lanza-pistola': 'asta',
};
const POR_NOMBRE = [
  [/nunchak|nunchac/, 'nunchaku'],
  // Primero el hacha: el hacha-espada y el hacha cargada son hachas.
  [/hacha|segur/, 'hacha'],
  [/espada|sable|estoque|cimitarra|katana|mandoble|alfanje|florete|claymore|hoja colosal/, 'espada'],
  [/daga|punal|cuchill|estilete/, 'daga'],
  [/maza|martillo|lucero|mangual|clava|baston|garrote|pico de guerra/, 'maza'],
  [/lanza|alabarda|pica|tridente|guja|jabalina|bisarma|partesana/, 'asta'],
  [/ballesta/, 'ballesta'],
  [/arco/, 'arco'],
  [/pistola/, 'pistola'],
  [/rifle|mosquete|fusil|carabina|arcabuz/, 'rifle'],
];
const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** El plano para una forma de la Forja (o null si no hay uno que encaje). */
export function arquetipoDe(forma) {
  if (!forma) return null;
  const fam = /^af:([a-z0-9-]+)/.exec(forma.fuego ?? '')?.[1];
  if (fam) return POR_FAMILIA[fam] ?? 'rifle';
  const t = norm(`${forma.id} ${forma.nombre}`);
  for (const [re, a] of POR_NOMBRE) if (re.test(t)) return a;
  if (forma.categoria === 'arma') return 'espada';
  if (forma.proceso === 'mecanismo') return 'mecanismo';
  return null;
}

/** El plano de un cartucho según su bala. */
export const arquetipoCartucho = (bala) => (bala === 'papel' || bala === 'redonda' ? 'cartucho-papel' : 'cartucho');
