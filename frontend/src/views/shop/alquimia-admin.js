/**
 * Pestaña «⚗️ Alquimia» del panel Mundo del DM (AgSt 1.85): la bandeja de
 * recetas inventadas. El DM aprueba (fijando rango, CD, horas y valor, y
 * corrigiendo el efecto si quiere) o rechaza con una respuesta.
 */
import { h } from './dom.js';
import { ESTADOS_RECETA, ESTADOS_PROYECTO, ESTADOS_INJERTO } from '../../domain/shop/alquimia-dm.js';
import { criaturaHomebrew, especieBio, HUECOS, HUECO_IDS } from '../../domain/oficios/alquimia/biomancia.js';
import { SECUNDARIOS } from '../../domain/oficios/alquimia/modificar.js';
import { ALQUIMIA as CFG, ESENCIAS } from '../../domain/oficios/alquimia/datos.js';
import { sugerencia } from '../../domain/oficios/alquimia/ensenanza.js';
import { RANGOS } from '../../domain/oficios/core/maestria.js';
import { formatCp } from '../../domain/money.js';

export function renderAlquimiaAdmin(service, { toast, rerender }) {
    const v = service.alquimia.view();
    const run = async (p, ok) => {
        const res = await p;
        if (res?.error) toast(res.error, 'error');
        else { toast(res?.message ?? ok, 'success'); rerender(); }
    };
    const lista = v.inventadas ?? [];
    const pendientes = lista.filter((x) => x.estado === 'pendiente').reverse();
    const resueltas = lista.filter((x) => x.estado !== 'pendiente').slice(-30).reverse();
    const mezcla = (x) => x.esencias.map((e) => `${ESENCIAS[e]?.icono ?? ''} ${ESENCIAS[e]?.nombre ?? e}`).join(' + ');

    const num = (label, value, min, max, extra = {}) => {
        const input = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: String(min), max: String(max), value: String(value), ...extra });
        return { input, el: h('label', { class: 'field' }, h('span', { class: 'field__label' }, label), input) };
    };

    const tarjeta = (x) => {
        const s = sugerencia(1, x.esencias.length);
        const rango = h('select', { class: 'select', 'aria-label': 'Rango' }, RANGOS.map((r, i) => h('option', { value: String(i), ...(i === s.rango ? { selected: true } : {}) }, r.nombre)));
        const cd = num('CD', s.cd, 5, 30);
        const horas = num('Horas', s.horas, 1, 48);
        const valor = num('Valor (pc, dosis Común)', s.valorCp, 1, 10_000_000);
        const ayuda = h('small', { class: 'muted' }, `Sugerido: ${formatCp(s.valorCp)}`);
        // Al cambiar el rango, se proponen CD, horas y valor (se pueden tocar después).
        rango.addEventListener('change', () => {
            const n = sugerencia(Number(rango.value), x.esencias.length);
            cd.input.value = String(n.cd);
            horas.input.value = String(n.horas);
            valor.input.value = String(n.valorCp);
            ayuda.textContent = `Sugerido: ${formatCp(n.valorCp)}`;
        });
        const efecto = h('textarea', { class: 'input', rows: '3', maxlength: String(CFG.inventadas.efectoMax), 'aria-label': 'Efecto' });
        efecto.value = x.efecto;
        const respuesta = h('textarea', { class: 'input', rows: '2', maxlength: '300', placeholder: 'Respuesta para el jugador (opcional): por qué sí, por qué no, qué cambiaste…', 'aria-label': 'Respuesta para el jugador' });
        const decidir = (aprobar) => run(service.alquimia.resolver(x.id, {
            aprobar, rango: Number(rango.value), cd: Number(cd.input.value), horas: Number(horas.input.value), valorCp: Number(valor.input.value), efecto: efecto.value, respuesta: respuesta.value,
        }), 'Hecho.');
        return h('li', { class: 'admin-item' },
            h('p', {}, h('b', {}, `⚗️ ${x.nombre}`), h('small', { class: 'muted' }, ` · ${x.charName || 'PJ'} · día ${x.dia} · ${CFG.familias[x.familia]?.icono ?? ''} ${CFG.familias[x.familia]?.nombre ?? x.familia}`)),
            h('p', { class: 'small' }, mezcla(x)),
            x.nota ? h('p', { class: 'small muted' }, `Nota: «${x.nota}»`) : null,
            h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Efecto (puedes corregirlo)'), efecto),
            h('div', { class: 'alq-dm-grid' }, h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Rango para prepararla'), rango), cd.el, horas.el, valor.el),
            ayuda,
            respuesta,
            h('div', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-primary', onclick: () => decidir(true) }, '✅ Aprobar'),
                h('button', { class: 'btn btn-sm', onclick: () => decidir(false) }, '✕ Rechazar')));
    };

    return h('div', {}, recetasSection(), biomanciaSection(service, { toast, rerender }));

    function recetasSection() {
    return h('section', { class: 'world-section' },
        h('h3', {}, '⚗️ Recetas inventadas'),
        h('p', { class: 'small muted' }, 'Los alquimistas proponen mezclas nuevas. Si la apruebas, fijas el rango que pide, la CD, las horas y lo que vale una dosis Común (las demás calidades suben o bajan desde ahí). Sólo la sabe su inventor; otros pueden descubrirla experimentando con la misma mezcla o estudiando una copia que él les dé. Para enseñar una receta del oficio a un PJ, usa «⚗️ Conceder receta» en las herramientas de la campaña.'),
        pendientes.length ? h('ul', { class: 'admin-list' }, pendientes.map(tarjeta)) : h('p', { class: 'muted' }, 'No hay recetas pendientes.'),
        resueltas.length ? h('details', {}, h('summary', {}, `Resueltas (${resueltas.length})`),
            h('ul', { class: 'small' }, resueltas.map((x) => h('li', {},
                `${ESTADOS_RECETA[x.estado]?.icono ?? ''} ${x.nombre} · ${x.charName || 'PJ'} · ${mezcla(x)}${x.estado === 'aprobada' ? ` · ${RANGOS[x.rango]?.nombre} · CD ${x.cd} · ${formatCp(x.valorCp)}` : ''}${x.respuesta ? ` · «${x.respuesta}»` : ''} `,
                h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.alquimia.resolver(x.id, { aprobar: null }), 'Vuelve a la bandeja.') }, '↩ Reabrir'))))) : null);
    }
}


/** Bloque de una criatura nacida (lo que verá el jugador). */
const objetivoTxt = (x) => (x.objetivo?.tipo === 'yo' ? 'a sí mismo' : x.objetivo?.tipo === 'vinculo' ? `a su vínculo ${x.objetivo.nombre || ''}` : `a ${x.targetName || 'otro PJ'} (aceptó la oferta)`);

function bloque(b) {
    const A = ['FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
    return h('div', { class: 'alq-bloque' },
        h('p', {}, h('b', {}, b.nombre), h('small', { class: 'muted' }, ` · ${b.tam} · VD ${b.vd}`)),
        h('p', { class: 'small' }, `CA ${b.ca} · ${b.pg} PG · ${b.vel}${b.sentidos ? ` · ${b.sentidos}` : ''}`),
        h('p', { class: 'small' }, Object.values(b.abilities).map((v, i) => `${A[i]} ${v}`).join(' · ')),
        b.rasgos.length ? h('ul', { class: 'small' }, b.rasgos.map((x) => h('li', {}, h('b', {}, `${x.n}. `), x.t))) : null,
        b.acciones.length ? h('ul', { class: 'small' }, b.acciones.map((x) => h('li', {}, h('b', {}, `⚔️ ${x.n}. `), x.t))) : null);
}

/** Biomancia (AgSt 1.87): activar, aprobar proyectos, revisar lo que nace y guardar enemigos. */
function biomanciaSection(service, { toast, rerender }) {
    const B = service.alquimia.view().biomancia ?? { activa: false, proyectos: [] };
    const run = async (p, ok) => {
        const res = await p;
        if (res?.error) toast(res.error, 'error');
        else { toast(res?.message ?? ok, 'success'); rerender(); }
        return res;
    };
    const piezas = (p) => [
        ...HUECO_IDS.filter((k) => p.partes?.[k]).map((k) => `${HUECOS[k].nombre}: ${especieBio(p.partes[k])?.nombre ?? p.partes[k]}`),
        ...(p.vitales ?? []).map((v) => `🩸 ${especieBio(v)?.nombre ?? v}`),
    ].join(' · ');
    const guardarHomebrew = async (p, enemigo) => {
        const data = criaturaHomebrew(p.resultado.bloque, { creador: p.charName, enemigo });
        const res = await service.saveWorld('criatura', data);
        if (res?.error || !res?.ref) { toast(res?.error ?? 'No se pudo guardar la criatura en tu Homebrew.', 'error'); return; }
        await run(service.alquimia.biomancia(enemigo ? 'abominacion' : 'revisar', enemigo ? { id: p.id, guardar: true, ref: res.ref } : { id: p.id, aprobar: true, ref: res.ref }), 'Hecho.');
    };
    const injertos = service.alquimia.view().injertos ?? [];
    function injertosDm() {
        const pend = injertos.filter((x) => x.estado === 'propuesta');
        const otros = injertos.filter((x) => x.estado !== 'propuesta').slice(-20).reverse();
        if (!pend.length && !otros.length) return null;
        return h('div', {},
            h('h4', {}, `🩹 Injertos permanentes${pend.length ? ` por aprobar (${pend.length})` : ''}`),
            pend.length ? h('ul', { class: 'admin-list' }, pend.map((x) => {
                const n = nota();
                const actual = SECUNDARIOS.findIndex((y) => y.n === x.secundario?.n);
                const sec = h('select', { class: 'select', 'aria-label': 'Efecto secundario' }, SECUNDARIOS.map((y, i) => h('option', { value: String(i), ...(i === actual ? { selected: true } : {}) }, `${y.n}: ${y.t}`)));
                return h('li', { class: 'admin-item' },
                    h('p', {}, h('b', {}, `🩹 ${x.nombre}`), h('small', { class: 'muted' }, ` · ${x.charName || 'PJ'} ${objetivoTxt(x)} · CD ${x.cd}`)),
                    h('p', { class: 'small' }, x.texto),
                    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Efecto secundario (salió al azar; puedes cambiarlo)'), sec),
                    n,
                    h('div', { class: 'talk-controls' },
                        h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.alquimia.biomancia('injerto-resolver', { id: x.id, aprobar: true, secundario: SECUNDARIOS[Number(sec.value)], nota: n.value }), 'Hecho.') }, '✅ Aprobar'),
                        h('button', { class: 'btn btn-sm', onclick: () => run(service.alquimia.biomancia('injerto-resolver', { id: x.id, aprobar: false, nota: n.value }), 'Hecho.') }, '✕ Rechazar')));
            })) : null,
            otros.length ? h('details', {}, h('summary', {}, `Injertos (${otros.length})`), h('ul', { class: 'small' }, otros.map((x) => h('li', {}, `${ESTADOS_INJERTO[x.estado]?.icono ?? ''} ${x.nombre} · ${x.charName || 'PJ'} ${objetivoTxt(x)} · ${ESTADOS_INJERTO[x.estado]?.nombre ?? x.estado}${x.secundario ? ` · ${x.secundario.n}` : ''}`)))) : null);
    }
    const propuestas = B.proyectos.filter((p) => p.estado === 'propuesta');
    const revision = B.proyectos.filter((p) => p.estado === 'revision');
    const abominaciones = B.proyectos.filter((p) => p.estado === 'abominacion');
    const resto = B.proyectos.filter((p) => !['propuesta', 'revision', 'abominacion'].includes(p.estado)).slice(-30).reverse();
    const toggle = h('input', { type: 'checkbox', ...(B.activa ? { checked: true } : {}) });
    toggle.addEventListener('change', () => run(service.alquimia.biomancia('activar', { activa: toggle.checked }), 'Hecho.'));
    const nota = () => h('input', { type: 'text', class: 'input', maxlength: '300', placeholder: 'Nota para el jugador (opcional)', 'aria-label': 'Nota para el jugador' });
    return h('section', { class: 'world-section' },
        h('h3', {}, '🧬 Biomancia'),
        h('p', { class: 'small muted' }, 'Crear vida: un alquimista Experto junta esencias vitales (de la sangre de las presas) y un cuerpo hecho de partes de criaturas. Tú apruebas el proyecto antes de que gaste nada y, cuando nace, revisas la criatura: si la apruebas se guarda en tu Homebrew y pasa a ser su vínculo; si sale una abominación, puedes guardarla en tu Homebrew como enemigo.'),
        h('label', { class: 'checkbox' }, toggle, ' Biomancia activa en esta campaña'),
        propuestas.length ? h('div', {}, h('h4', {}, `Proyectos por aprobar (${propuestas.length})`), h('ul', { class: 'admin-list' }, propuestas.map((p) => {
            const n = nota();
            const r = p.resumen ?? {};
            return h('li', { class: 'admin-item' },
                h('p', {}, h('b', {}, `🧬 ${p.nombre}`), h('small', { class: 'muted' }, ` · ${p.charName || 'PJ'} · día ${p.dia}`)),
                h('p', { class: 'small' }, piezas(p)),
                h('p', { class: 'small muted' }, `${r.tam ?? ''} · VD ${r.vd ?? '?'} · CD ${r.cd ?? '?'} · inestabilidad ${r.inestabilidad ?? '?'} · gestación ${r.gestacion ?? '?'} días${r.repertorio?.length ? ` · habilidades posibles: ${r.repertorio.join(', ')}` : ''}`),
                n,
                h('div', { class: 'talk-controls' },
                    h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.alquimia.biomancia('resolver', { id: p.id, aprobar: true, nota: n.value }), 'Hecho.') }, '✅ Aprobar'),
                    h('button', { class: 'btn btn-sm', onclick: () => run(service.alquimia.biomancia('resolver', { id: p.id, aprobar: false, nota: n.value }), 'Hecho.') }, '✕ Rechazar')));
        }))) : null,
        revision.length ? h('div', {}, h('h4', {}, `Criaturas nacidas por revisar (${revision.length})`), h('ul', { class: 'admin-list' }, revision.map((p) => {
            const n = nota();
            return h('li', { class: 'admin-item' },
                h('p', {}, h('b', {}, `🐣 ${p.nombre}`), h('small', { class: 'muted' }, ` · de ${p.charName || 'PJ'} · nació el día ${p.nacio ?? '?'}`)),
                bloque(p.resultado.bloque),
                n,
                h('div', { class: 'talk-controls' },
                    h('button', { class: 'btn btn-sm btn-primary', onclick: () => guardarHomebrew(p, false) }, '✅ Aprobar (se guarda en tu Homebrew)'),
                    h('button', { class: 'btn btn-sm', onclick: () => run(service.alquimia.biomancia('revisar', { id: p.id, aprobar: false, nota: n.value }), 'Hecho.') }, '🪦 No sobrevive')));
        }))) : null,
        abominaciones.length ? h('div', {}, h('h4', {}, `Abominaciones (${abominaciones.length})`), h('ul', { class: 'admin-list' }, abominaciones.map((p) => h('li', { class: 'admin-item' },
            h('p', {}, h('b', {}, `💀 ${p.resultado.bloque.nombre}`), h('small', { class: 'muted' }, ` · experimento de ${p.charName || 'PJ'} · hostil`)),
            bloque(p.resultado.bloque),
            h('div', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-primary', onclick: () => guardarHomebrew(p, true) }, '👹 Guardar como enemigo en tu Homebrew'),
                h('button', { class: 'btn btn-sm', onclick: () => run(service.alquimia.biomancia('abominacion', { id: p.id, guardar: false }), 'Hecho.') }, '🗑️ Descartar'))))) ) : null,
        injertosDm(),
        resto.length ? h('details', {}, h('summary', {}, `Historial (${resto.length})`), h('ul', { class: 'small' }, resto.map((p) => h('li', {}, `${ESTADOS_PROYECTO[p.estado]?.icono ?? ''} ${p.nombre} · ${p.charName || 'PJ'} · ${ESTADOS_PROYECTO[p.estado]?.nombre ?? p.estado}`)))) : null);
}
