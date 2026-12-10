// «📖 Abrir Grimorio N» desde el inventario de la ficha (AgSt 2.07): el libro
// en sólo lectura. Mover, copiar o anotar se hace en la Ciclotecnia.
import { setHtml } from '../../../ui/dom.js';
import { openDialog } from '../../../ui/feedback.js';
import { normalizarGrimorio, nombreGrimorio } from '../../../domain/oficios/ciclotecnia/grimorio.js';
import { libroHtml } from './libro.js';

export function abrirGrimorio(item) {
  const g = normalizarGrimorio(item?.grimorio);
  const vista = { seccion: g.paginas.some((p) => p.tipo === 'fracaso') || !g.paginas.length ? 'fracaso' : 'exito', idx: 0 };
  return openDialog({
    title: `📖 ${g.n ? nombreGrimorio(g.n, g.cotidiano) : item?.name ?? 'Grimorio'}`,
    size: 'lg',
    render(body) {
      const pintar = () => setHtml(body, libroHtml(g, vista));
      pintar();
      body.addEventListener('click', (ev) => {
        const sec = ev.target.closest('[data-cl-sec]')?.dataset.clSec;
        if (sec) { vista.seccion = sec; vista.idx = 0; pintar(); return; }
        const pag = ev.target.closest('[data-cl-pag]')?.dataset.clPag;
        if (pag) { vista.idx = Math.max(0, vista.idx + Number(pag)); pintar(); }
      });
    },
  });
}
