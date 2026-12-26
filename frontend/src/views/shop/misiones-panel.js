// Misiones principales por piso (AgSt 2.77).
//
//   renderMisionesAdmin(service, { toast, rerender, root })  pestaña «⚔️ Misiones» del Mundo (DM)
//   openMisiones(root, service, { toast })                   jugador: las del piso y entregar materiales
//
// La lógica está en domain/shop/misiones-principales.js; aquí sólo se pinta.
import { h, replace } from './dom.js';
import { TIPOS_PASO, claveMaterial } from '../../domain/shop/misiones-principales.js';
import { catalogoMateriales, criaturasBestiario } from '../../domain/shop/misiones-materiales.js';

let pisoElegido = null; // piso que mira el DM (sobrevive al repintado)
const ESTADO = { hecho: '✅', actual: '▶️', bloqueado: '🔒' };

/** Texto corto de un paso: «⚔️ Derrotar a 1 × Lobo de élite (para Bruna)». */
function textoPaso(p) {
    const t = TIPOS_PASO[p.tipo];
    if (p.tipo === 'materiales') return `${t.icon} ${p.texto || 'Entregar materiales'}`;
    const quien = p.criatura ? `${p.cantidad > 1 ? `${p.cantidad} × ` : ''}${p.criatura}` : '';
    return `${t.icon} ${p.texto || (p.tipo === 'jefe' ? `Derrotar al jefe ${quien}` : `Derrotar a ${quien}`)}${p.texto && quien ? ` (${quien})` : ''}${p.npc ? ` · para ${p.npc}` : ''}`;
}

function filaMateriales(fila) {
    return h('ul', { class: 'small mp-mats' }, fila.paso.materiales.map((m) => {
        const n = Math.min(m.n, fila.entregado?.[m.clave] ?? 0);
        return h('li', { class: n >= m.n ? 'is-done' : '' }, `${n >= m.n ? '✅' : '⬜'} ${m.nombre}: ${n}/${m.n}`, m.origen ? h('small', { class: 'muted' }, ` · ${m.origen}`) : null);
    }));
}

function misionCard(e, { dm, onMark, onDeliver, onEdit, onDelete }) {
    return h('article', { class: ['mp-card', e.cumplida && 'is-done'] },
        h('header', { class: 'mp-card__head' }, h('b', {}, `${e.cumplida ? '✅' : '⚔️'} ${e.mision.titulo}`),
            dm ? h('span', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-ghost', onclick: onEdit }, '✏️ Editar'),
                h('button', { class: 'btn btn-sm btn-ghost', onclick: onDelete }, '🗑')) : null),
        e.mision.descripcion ? h('p', { class: 'small muted' }, e.mision.descripcion) : null,
        h('ol', { class: 'mp-steps' }, e.pasos.map((fila) => h('li', { class: `mp-step is-${fila.estado}` },
            h('div', {}, `${ESTADO[fila.estado]} ${textoPaso(fila.paso)}`,
                dm && fila.paso.tipo !== 'materiales' && fila.estado !== 'bloqueado'
                    ? h('button', { class: 'btn btn-sm btn-ghost', onclick: () => onMark(fila.paso.id, fila.estado !== 'hecho') }, fila.estado === 'hecho' ? 'Desmarcar' : '✔ Cumplido') : null),
            fila.paso.tipo === 'materiales' ? filaMateriales(fila) : null,
            fila.paso.tipo === 'materiales' && fila.estado === 'actual' && onDeliver
                ? h('button', { class: 'btn btn-sm', onclick: () => onDeliver(fila.paso.id) }, '🚪 Entregar lo que llevo') : null))));
}

/** Pestaña del DM. */
export function renderMisionesAdmin(service, { toast, rerender, root }) {
    const p = service.progress;
    if (!p.enabled) return h('p', { class: 'muted small admin-intro' }, 'Las misiones principales van por piso: activa primero la progresión por pisos en la pestaña «🏰 Pisos».');
    const piso = pisoElegido ?? p.current;
    const run = async (promise, ok) => {
        const res = await promise;
        if (res.error) toast(res.error, 'error'); else if (ok) toast(ok, 'success');
        rerender();
    };
    const definidos = service.mainQuestFloors();
    const opciones = [...new Set([...definidos, ...Array.from({ length: p.current + 3 }, (_, i) => i + 1)])].sort((a, b) => a - b);
    const sel = h('select', { class: 'sort-select', 'aria-label': 'Piso', onchange: () => { pisoElegido = Number(sel.value); rerender(); } },
        opciones.map((f) => h('option', { value: f, selected: f === piso }, `Piso ${f}${f === p.current ? ' (actual)' : ''}${definidos.includes(f) ? ' ⚔️' : ''}`)));
    const lista = service.mainQuests(piso);
    return h('div', { class: 'mp-admin' },
        h('p', { class: 'muted small admin-intro' }, 'Las misiones principales de un piso son las que hay que cumplir para subir al siguiente: mientras falte alguna, el botón «Llegaron al piso…» queda bloqueado (puedes subir igualmente si lo decides). Cada misión tiene pasos en orden: derrotar a una criatura para un PNJ, entregar materiales en una puerta, derrotar al jefe… Los pasos de derrotar los marcas tú; los de materiales se cumplen cuando el grupo los entrega.'),
        h('div', { class: 'talk-controls' }, sel, h('button', { class: 'btn btn-sm btn-primary', onclick: () => editarMision(root, service, { piso, toast, onSaved: rerender }) }, '＋ Nueva misión principal')),
        lista.length ? lista.map((e) => misionCard(e, {
            dm: true,
            onMark: (pasoId, hecho) => run(service.markMainQuestStep(piso, e.mision.id, pasoId, hecho), hecho ? 'Paso cumplido.' : 'Paso pendiente otra vez.'),
            onEdit: () => editarMision(root, service, { piso, mision: e.mision, toast, onSaved: rerender }),
            onDelete: () => { if (globalThis.confirm(`¿Borrar «${e.mision.titulo}» y lo entregado en ella?`)) run(service.deleteMainQuest(piso, e.mision.id), 'Misión borrada.'); },
        })) : h('p', { class: 'small muted' }, `El piso ${piso} no tiene misiones principales: se puede subir cuando quieras.`));
}

/** Editor de una misión (diálogo). */
function editarMision(root, service, { piso, mision = null, toast, onSaved }) {
    const mats = catalogoMateriales(piso);
    const criaturas = criaturasBestiario();
    const listId = `mp-mats-${Math.random().toString(36).slice(2, 7)}`;
    const critId = `mp-crit-${Math.random().toString(36).slice(2, 7)}`;
    const datalists = [
        h('datalist', { id: listId }, mats.map((m) => h('option', { value: m.nombre }, `${m.grupo} · ${m.origen}`))),
        h('datalist', { id: critId }, criaturas.map((c) => h('option', { value: c.nombre }, `VD ${c.vd}`))),
    ];
    const datos = structuredClone(mision ?? { titulo: '', descripcion: '', pasos: [{ tipo: 'derrotar', texto: '', cantidad: 1 }] });
    const body = h('div', { class: 'mp-editor' });
    const dialog = h('dialog', { class: 'shop-dialog world-dialog', 'aria-label': 'Misión principal' },
        h('header', {}, h('h2', {}, mision ? '✏️ Misión principal' : '＋ Misión principal'), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
        h('div', { class: 'world-dialog-body' }, body, datalists));
    dialog.addEventListener('close', () => dialog.remove());

    const buscarMat = (nombre) => mats.find((m) => m.nombre.toLowerCase() === String(nombre ?? '').trim().toLowerCase()) ?? null;
    const input = (value, attrs, onInput) => h('input', { class: 'qty-input wide', value: value ?? '', ...attrs, oninput: (e) => onInput(e.target.value) });

    const paint = () => {
        const pasos = datos.pasos.map((p, i) => {
            const tipo = h('select', { class: 'sort-select', 'aria-label': 'Tipo de paso', onchange: (e) => { p.tipo = e.target.value; if (p.tipo === 'materiales') p.materiales ??= [{ nombre: '', n: 1 }]; paint(); } },
                Object.entries(TIPOS_PASO).map(([k, t]) => h('option', { value: k, selected: k === p.tipo }, `${t.icon} ${t.label}`)));
            const quitar = h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': 'Quitar paso', disabled: datos.pasos.length < 2, onclick: () => { datos.pasos.splice(i, 1); paint(); } }, '✕');
            const mover = h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': 'Subir paso', disabled: i === 0, onclick: () => { [datos.pasos[i - 1], datos.pasos[i]] = [datos.pasos[i], datos.pasos[i - 1]]; paint(); } }, '↑');
            const filas = [h('div', { class: 'talk-controls' }, h('b', {}, `${i + 1}.`), tipo, mover, quitar),
                input(p.texto, { placeholder: p.tipo === 'materiales' ? 'La puerta del jefe pide…' : p.tipo === 'jefe' ? 'Vencer al Guardián del Piso 3' : 'Qué hay que hacer', maxlength: 200, 'aria-label': 'Descripción del paso' }, (v) => { p.texto = v; })];
            if (p.tipo === 'derrotar' || p.tipo === 'jefe') {
                filas.push(h('div', { class: 'talk-controls' },
                    input(p.criatura, { list: critId, placeholder: 'Criatura del Bestiario (o escríbela)', maxlength: 60, 'aria-label': 'Criatura' }, (v) => { p.criatura = v; }),
                    p.tipo === 'derrotar' ? h('input', { class: 'qty-input', type: 'number', min: '1', max: '99', value: String(p.cantidad ?? 1), 'aria-label': 'Cantidad', oninput: (e) => { p.cantidad = Number(e.target.value); } }) : null,
                    input(p.npc, { placeholder: 'Para qué PNJ (opcional)', maxlength: 60, 'aria-label': 'PNJ' }, (v) => { p.npc = v; })));
            }
            if (p.tipo === 'materiales') {
                p.materiales ??= [];
                filas.push(h('ul', { class: 'mp-mat-edit' }, p.materiales.map((m, j) => {
                    const info = buscarMat(m.nombre);
                    const origen = h('small', { class: 'muted' }, info ? ` · ${info.origen}` : m.nombre ? ' · objeto escrito a mano (cuenta cualquier objeto con ese nombre)' : '');
                    return h('li', { class: 'talk-controls' },
                        h('input', { class: 'qty-input wide', list: listId, value: m.nombre ?? '', placeholder: 'Material (Oficios o botín)', maxlength: 80, 'aria-label': 'Material',
                            oninput: (e) => { m.nombre = e.target.value; const x = buscarMat(m.nombre); m.ref = x?.ref; m.origen = x?.origen; origen.textContent = x ? ` · ${x.origen}` : m.nombre ? ' · objeto escrito a mano (cuenta cualquier objeto con ese nombre)' : ''; } }),
                        h('input', { class: 'qty-input', type: 'number', min: '1', max: '999', value: String(m.n ?? 1), 'aria-label': 'Cantidad', oninput: (e) => { m.n = Number(e.target.value); } }),
                        h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': 'Quitar material', onclick: () => { p.materiales.splice(j, 1); paint(); } }, '✕'), origen);
                }), h('li', {}, h('button', { class: 'btn btn-sm btn-ghost', onclick: () => { p.materiales.push({ nombre: '', n: 1 }); paint(); } }, '＋ Material'))));
            }
            return h('fieldset', { class: 'mp-step-edit' }, filas);
        });
        replace(body,
            h('label', { class: 'small mp-field' }, 'Título', input(datos.titulo, { maxlength: 100, placeholder: 'La guarida del Lobo de élite' }, (v) => { datos.titulo = v; })),
            h('label', { class: 'small mp-field' }, 'Descripción (la ven los jugadores)', h('textarea', { class: 'qty-input wide', rows: 2, maxlength: 600, oninput: (e) => { datos.descripcion = e.target.value; } }, datos.descripcion ?? '')),
            h('p', { class: 'small muted' }, 'Los pasos van en orden: uno no cuenta hasta que se cumplen los anteriores. Los materiales de Oficio dicen en qué pisos se consiguen; el botín, qué criatura lo suelta.'),
            pasos,
            h('div', { class: 'talk-controls' },
                h('button', { class: 'btn btn-sm btn-ghost', disabled: datos.pasos.length >= 12, onclick: () => { datos.pasos.push({ tipo: 'derrotar', texto: '', cantidad: 1 }); paint(); } }, '＋ Paso'),
                h('button', { class: 'btn btn-sm btn-primary', onclick: async () => {
                    for (const p of datos.pasos) for (const m of p.materiales ?? []) { const x = buscarMat(m.nombre); if (x) { m.ref = x.ref; m.origen = x.origen; } m.clave = claveMaterial(m); }
                    const res = await service.saveMainQuest(piso, datos);
                    if (res.error) return toast(res.error, 'error');
                    toast('Misión guardada.', 'success');
                    dialog.close();
                    return onSaved();
                } }, 'Guardar')));
    };
    paint();
    root.querySelector('.shop-root').append(dialog);
    dialog.showModal();
}

/** Jugador: misiones principales del piso actual. */
export function openMisiones(root, service, { toast }) {
    const body = h('div', { class: 'mp-player' });
    const dialog = h('dialog', { class: 'shop-dialog world-dialog', 'aria-label': 'Misiones principales' },
        h('header', {}, h('h2', {}, '⚔️ Misiones principales'), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
        h('div', { class: 'world-dialog-body' }, body));
    dialog.addEventListener('close', () => dialog.remove());
    const render = () => {
        const piso = service.progress.current;
        const lista = service.mainQuests(piso);
        replace(body,
            h('p', { class: 'small muted' }, `Piso ${piso}. ${lista.length ? (lista.every((e) => e.cumplida) ? '¡Todas cumplidas! El DM puede abrir el piso siguiente.' : 'Hasta cumplirlas todas no se puede subir al piso siguiente.') : 'Este piso no tiene misiones principales.'}`),
            lista.map((e) => misionCard(e, {
                dm: false,
                onDeliver: async (pasoId) => {
                    const res = await service.deliverMainQuest(piso, e.mision.id, pasoId);
                    if (res.error) toast(res.error, 'error'); else toast(res.result?.text ?? 'Entregado.', 'success');
                    render();
                },
            })));
    };
    render();
    root.querySelector('.shop-root').append(dialog);
    dialog.showModal();
}
