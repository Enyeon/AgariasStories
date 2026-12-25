// Tablón de empleo (AgSt 2.74: se mudó de Terrenos a la Tienda › Gremio).
// Es el mismo tablón de siempre (service.jobBoard / service.estate('hire')):
// candidatos del lugar que cambian cada semana. En los mundos con Gremio
// (Lord 100) está en la pestaña del Gremio; en los demás, en «🏛️ Gremios».
import { h } from './dom.js';
import { formatCp } from '../../domain/money.js';
import { PERIODS } from '../../domain/shop/staff.js';

const select = (label, options, value) => h('select', { class: 'sort-select', 'aria-label': label }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, text)));

/**
 * @param {object} service  servicio de la Tienda
 * @param {{ toast: Function, rerender: Function }} opts
 */
export function jobBoardSection(service, { toast, rerender }) {
  if (!service.state.characterId) return h('p', { class: 'muted small' }, 'Elige un personaje para contratar.');
  const hire = async (params) => {
    const res = await service.estate('hire', params);
    if (res.error) return toast(res.error, 'error');
    toast(res.result?.text ?? 'Contratado.', 'success');
    rerender();
  };
  const cands = service.jobBoard();
  const props = service.myProperties();
  return h('fieldset', { class: 'job-board' }, h('legend', {}, `📋 Tablón de empleo · ${service.location?.name ?? ''}`),
    cands.length
      ? h('ul', { class: 'talk-list' }, cands.map((c) => {
        const period = select('Pago', Object.entries(PERIODS), 'dia');
        const assign = select('Destino', [['', 'Sin destino'], ...props.map((p) => [p.plot.id, p.plot.name])]);
        const role = service.staffRoles().find((r) => r.id === c.role);
        return h('li', { class: 'talk-favor' },
          h('div', {}, h('b', {}, `${c.icon ?? '👤'} ${c.name}`), h('small', { class: 'muted' }, ` · ${c.roleLabel} · habilidad ${Math.round(c.skill * 100)} % · pide ${formatCp(c.wage)}/día`),
            role?.description ? h('p', { class: 'small muted' }, role.description) : null),
          h('div', { class: 'talk-controls' }, period, assign,
            h('button', { class: 'btn btn-sm', onclick: () => hire({ candidateKey: c.key, period: period.value, assignment: assign.value || null }) }, 'Contratar')));
      }))
      : h('p', { class: 'muted small' }, 'Nadie busca trabajo aquí esta semana.'),
    h('p', { class: 'small muted' }, 'Los candidatos cambian cada semana. Sueldo, forma de pago, comisiones y duración se ajustan después en 🏠 Propiedades › Empleados.'));
}
