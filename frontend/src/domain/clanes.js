// «Clanes» (AgSt 2.79): el nombre visible de las Alianzas de jugadores.
//
// Por dentro todo sigue llamándose «alianza» (tablas, funciones, rutas): sólo
// cambia el texto. Los registros que escribió el servidor antes del cambio
// («… deja la Alianza.») se muestran pasados por textoClan().

const REGLAS = [
  [/\b([Dd])e la Alianza\b/g, '$1el Clan'],
  [/\b([Aa]) la Alianza\b/g, '$1l Clan'],
  [/\b([Tt])oda la Alianza\b/g, '$1odo el Clan'],
  [/\b([Tt])odas las Alianzas\b/g, '$1odos los Clanes'],
  [/\bla Alianza\b/g, 'el Clan'], [/\bLa Alianza\b/g, 'El Clan'],
  [/\blas Alianzas\b/g, 'los Clanes'], [/\bLas Alianzas\b/g, 'Los Clanes'],
  [/\buna Alianza\b/g, 'un Clan'], [/\bUna Alianza\b/g, 'Un Clan'],
  [/\b([Ee])sta Alianza\b/g, '$1ste Clan'],
  [/\b([Oo])tra Alianza\b/g, '$1tro Clan'],
  [/\b([Nn])ueva Alianza\b/g, '$1uevo Clan'],
  [/\bninguna Alianza\b/g, 'ningún Clan'],
  [/\bAlianzas\b/g, 'Clanes'], [/\bAlianza\b/g, 'Clan'],
];

/** Texto con «Alianza(s)» → «Clan(es)», con artículos y concordancia básicos. */
export function textoClan(texto) {
  if (typeof texto !== 'string' || !texto.includes('Alianza')) return texto;
  let t = texto;
  for (const [re, to] of REGLAS) t = t.replace(re, to);
  return t;
}
