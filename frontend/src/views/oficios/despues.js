// Lo que pasa al cerrar la pantalla de recompensa (común a todos los oficios).
import { pasarLotesAlInventario } from './bolsas.js';

export async function trasRecompensa(app, oficio, eleccion, resumen) {
  if (eleccion === 'bolsa') return app.irA({ tab: 'bolsas', bolsa: oficio });
  if (eleccion === 'inventario' && resumen?.guardado?.length) return pasarLotesAlInventario(app, oficio, resumen.guardado);
  return null;
}
