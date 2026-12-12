// Dónde se consiguen los suministros de alquimista (AgSt 1.86): para el aviso
// de la pantalla y para la Guía. En la Torre se venden en la tienda
// «Suministros de oficios» de algunos pisos; fuera de ella, en la Casa de los
// Oficios y en el Gabinete de Curiosidades Arcanas.
import { pisosQueVenden, pisoMasCercano } from '../../../content/lord100.js';

export const SUMINISTROS = 'herr-alquimista';

/** → { torre, piso, cercano, pisos, texto } */
export function dondeSuministros(ctx) {
  if (ctx?.torre || ctx?.enTorre) {
    const piso = Math.max(1, Number(ctx.piso ?? ctx.pisoMax) || 1);
    const pisos = pisosQueVenden(SUMINISTROS);
    const cercano = pisoMasCercano(SUMINISTROS, piso);
    const texto = cercano === piso
      ? `Se venden en este piso (${piso}): tienda «Suministros de oficios · Piso ${piso}».`
      : `El más cercano: piso ${cercano}, tienda «Suministros de oficios · Piso ${cercano}».`;
    return { torre: true, piso, cercano, pisos, texto };
  }
  return { torre: false, piso: null, cercano: null, pisos: [], texto: 'Se venden en la Tienda: Casa de los Oficios (grupo ⚗️ Alquimista) y Gabinete de Curiosidades Arcanas.' };
}
