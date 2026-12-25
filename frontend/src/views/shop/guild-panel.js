/**
 * Pestaña «Gremio» (Lord 100): tablón de misiones, tablón de empleo (2.74), licencia de aventurero,
 * servicios y publicación de misiones PJ. El DM además cierra misiones y
 * concede o retira licencias.
 *
 * Sólo habla con el servicio (service.guild); todo el texto entra como
 * textContent (ver dom.js).
 */

import { EVENTOS } from '../../domain/lord100/eventos.js';
import { h, replace, coins } from './dom.js';
import { jobBoardSection } from './job-board.js';
import LENADOR from '../../data/oficios/lenador.json';
import { troncosDelPiso, pctTexto } from '../../domain/oficios/faena/troncos.js';
import { formatCp, coinValues, displayCurrency } from '../../domain/money.js';

// Los importes se escriben en piezas de oro del sistema monetario activo (100 pc en D&D, 1000 en Lord 100).
const PO = () => coinValues(displayCurrency()).gp;
const STATUS = {
    abierta: ['Abierta', 'ok'],
    aceptada: ['En curso', 'info'],
    vencida: ['Vencida', 'warn'],
    completada: ['Completada', 'ok'],
    fallida: ['Fallida', 'bad'],
    cancelada: ['Retirada', 'muted'],
};

const SECTIONS = [
    ['tablon', '📋 Tablón'],
    ['empleo', '🧑‍💼 Empleo'],
    ['licencia', '🪪 Licencia'],
    ['servicios', '🤝 Servicios'],
    ['maestros', '🎓 Maestros'],
    ['piso', '🗼 Piso'],
    ['publicar', '✍️ Publicar misión'],
];

/**
 * @param {HTMLElement} container
 * @param {{ service: object, shopId: string, ui: object, toast: Function, rerender: Function, root: HTMLElement }} opts
 */
export function renderGuild(container, { service, shopId, ui, toast, rerender, root }) {
    const view = service.guild.view(shopId);
    if (!view) return replace(container);
    ui.guildTab ??= 'tablon';
    const ranks = service.guild.ranks();
    const rankLabel = (id) => ranks.find((r) => r.id === id)?.label ?? 'Sin licencia';
    const kinds = service.guild.kinds();
    const kindOf = (id) => kinds.find((k) => k.id === id) ?? { icon: '📜', label: id };

    const run = async (promise, ok) => {
        const res = await promise;
        if (res.error) {
            toast(res.error, 'error');
            return null;
        }
        toast(res.message ?? ok ?? 'Hecho.', 'success');
        rerender();
        return res;
    };

    const header = h('div', { class: 'guild-head' },
        h('span', { class: 'guild-emblem', 'aria-hidden': 'true' }, view.prestige.icon),
        h('div', {},
            h('h3', {}, view.name),
            view.profile.head ? h('p', { class: 'small guild-head__jefe' }, `👑 ${view.profile.head.nombre} · ${view.profile.head.texto}`) : null,
            h('p', { class: 'small muted' }, `${view.profile.realm} · ${view.prestige.staff}. Encargos habituales: ${rankLabel(ranks[view.profile.rankMin].id)} a ${rankLabel(ranks[view.profile.rankMax].id)}. Comisión por publicar: ${Math.round(view.prestige.commission * 100)} %.`),
            h('details', { class: 'guild-norms' }, h('summary', {}, 'Normas de este Gremio'), h('ul', {}, view.norms.map((n) => h('li', {}, n))))),
        h('div', { class: 'guild-license-badge', title: 'Tu licencia y reputación' },
            h('b', {}, view.license.rank ? `🪪 ${view.license.rank}` : '🪪 —'),
            h('small', {}, view.license.reputation)));

    const sections = [...SECTIONS, ...(view.isDm ? [['dm', '👑 DM']] : [])];
    const nav = h('div', { class: 'chips guild-nav', role: 'tablist' }, sections.map(([id, label]) => h('button', {
        class: ['chip', ui.guildTab === id && 'active'], role: 'tab', 'aria-selected': String(ui.guildTab === id),
        onclick: () => { ui.guildTab = id; rerender(); },
    }, label)));

    const body = ui.guildTab === 'empleo' ? jobBoardSection(service, { toast, rerender })
        : ui.guildTab === 'licencia' ? licenseSection()
        : ui.guildTab === 'servicios' ? servicesSection()
            : ui.guildTab === 'maestros' ? mastersSection()
            : ui.guildTab === 'piso' ? floorSection()
            : ui.guildTab === 'publicar' ? publishSection()
                : ui.guildTab === 'dm' && view.isDm ? dmSection()
                    : boardSection();

    replace(container, h('div', { class: 'guild' }, header,
        view.hasCharacter ? null : h('p', { class: 'callout small' }, view.isDm ? 'Entraste como DM: puedes cerrar misiones y gestionar licencias. Para aceptar o publicar misiones elige un personaje.' : 'Elige un personaje para usar el Gremio.'),
        nav, body));

    // ── Tablón ──
    function questCard(q) {
        const [label, tone] = STATUS[q.status] ?? [q.status, 'muted'];
        const k = kindOf(q.kind);
        const actions = [];
        if (q.claims.length) actions.push(h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.guild.claim(q.id)) }, `Cobrar ${formatCp(q.claims.reduce((n, c) => n + c.amount, 0))}`));
        if (q.canTake) actions.push(h('button', { class: 'btn btn-sm btn-primary', disabled: !view.hasCharacter, onclick: () => run(service.guild.accept(shopId, q.id)) }, 'Aceptar'));
        if (q.taken && ['aceptada', 'abierta', 'vencida'].includes(q.status)) actions.push(h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.guild.abandon(q.id)) }, 'Abandonar'));
        if (q.canResolve) {
            actions.push(h('button', { class: 'btn btn-sm', onclick: () => run(service.guild.resolve(q.id, 'completada')) }, '✔ Completada'));
            actions.push(h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.guild.resolve(q.id, 'fallida')) }, '✘ Fallida'));
        }
        if (q.canCancel) actions.push(h('button', { class: 'btn btn-sm btn-ghost', onclick: () => run(service.guild.cancel(q.id)) }, 'Retirar'));
        return h('li', { class: ['guild-quest', `rank-${q.rank.toLowerCase()}`] },
            h('div', { class: 'guild-quest-rank', title: rankLabel(q.rank) }, q.rank),
            h('div', { class: 'guild-quest-main' },
                h('p', { class: 'guild-quest-title' }, h('b', {}, `${k.icon} ${q.title}`), ' ', h('span', { class: ['guild-status', tone] }, label)),
                h('p', { class: 'small' }, q.description),
                h('dl', { class: 'guild-quest-facts small' },
                    h('dt', {}, 'Recompensa'), h('dd', {}, coins(q.reward, { size: 'sm' }), q.rewardItems ? ` + ${q.rewardItems}` : '', q.maxTakers > 1 ? h('small', { class: 'muted' }, ` (a repartir entre ${q.takers.length || 'los'} aventureros)`) : null),
                    q.requirements ? [h('dt', {}, 'Requisitos'), h('dd', {}, q.requirements)] : null,
                    q.conditions ? [h('dt', {}, 'Condiciones'), h('dd', {}, q.conditions)] : null,
                    h('dt', {}, 'Plazas'), h('dd', {}, `${q.takers.length}/${q.maxTakers}${q.takers.length ? ` · ${q.takers.map((t) => t.name).join(', ')}` : ''}`),
                    h('dt', {}, 'Publica'), h('dd', {}, `${q.posterName ?? 'El Gremio'} · día ${q.postedDay}${q.deadlineDays ? ` · plazo hasta el día ${q.postedDay + q.deadlineDays}` : ''}`)),
                q.blockedBy ? h('p', { class: 'small warn' }, q.blockedBy) : null),
            h('div', { class: 'guild-quest-actions' }, actions));
    }

    function boardSection() {
        const filter = ui.guildFilter ?? 'all';
        const list = view.board.filter((q) => filter === 'all' || (filter === 'mine' ? q.mine || q.taken || q.claims.length : filter === 'available' ? q.canTake : true));
        const tools = h('div', { class: 'chips' }, [['all', 'Todas'], ['available', 'Puedo aceptar'], ['mine', 'Las mías']].map(([id, label]) =>
            h('button', { class: ['chip', filter === id && 'active'], onclick: () => { ui.guildFilter = id; rerender(); } }, label)));
        return h('section', { class: 'guild-section' }, tools,
            list.length ? h('ul', { class: 'guild-board' }, list.map(questCard))
                : h('p', { class: 'muted small' }, 'No hay misiones que mostrar. El tablón del Gremio se renueva cada semana.'));
    }

    // ── Licencia ──
    function licenseSection() {
        const l = view.license;
        const next = view.exams.find((e) => e.ok) ?? null;
        return h('section', { class: 'guild-section' },
            h('div', { class: 'guild-license' },
                h('p', {}, h('b', {}, l.rank ? `Licencia del Gremio: ${rankLabel(l.rank)}` : 'Sin licencia'), l.since ? h('small', { class: 'muted' }, ` · desde el día ${l.since}${l.floor ? `, piso ${l.floor}` : ''}`) : null),
                h('p', { class: 'small' }, `Reputación: ${l.reputation} (${l.points} puntos) · misiones completadas: ${l.completed}`),
                h('p', { class: 'small muted' }, 'Las misiones de rango F no piden licencia. Para las demás necesitas una licencia de su rango o superior. La primera evaluación puede ser de cualquier rango que permita tu nivel; después se asciende de uno en uno, con misiones completadas.')),
            h('table', { class: 'guild-ranks' },
                h('thead', {}, h('tr', {}, h('th', {}, 'Rango'), h('th', {}, 'Qué misiones'), h('th', {}, 'Nivel'), h('th', {}, 'Examen'))),
                h('tbody', {}, view.exams.map((e) => h('tr', { class: [l.rank === e.id && 'current'] },
                    h('td', {}, h('b', {}, e.id)),
                    h('td', { class: 'small' }, e.summary),
                    h('td', {}, String(e.minLevel)),
                    h('td', {}, e.ok
                        ? h('button', { class: 'btn btn-sm btn-primary', disabled: !view.hasCharacter, onclick: () => openExam(e.id) }, `Examinarse (${formatCp(e.fee)})`)
                        : h('small', { class: 'muted' }, l.rank === e.id ? 'Tu rango' : e.reason)))))),
            next ? null : h('p', { class: 'small muted' }, 'Ahora mismo no puedes examinarte de ningún rango.'));
    }

    function openExam(rankId) {
        const exam = service.guild.evaluation(rankId);
        if (!exam) return;
        const manual = service.state.prefs.rollMode === 'manual';
        const answers = exam.questions.map(() => null);
        let approach = 0;
        const rollInputs = manual ? [0, 1, 2].map((i) => h('input', { type: 'number', min: '1', max: '20', class: 'qty-input', placeholder: 'd20', 'aria-label': `Tirada ${i + 1}` })) : [];
        const out = h('div', { class: 'guild-exam-result', 'aria-live': 'polite' });
        const submit = h('button', { class: 'btn btn-primary' }, `Presentarse (${formatCp(exam.fee)})`);
        const dialog = h('dialog', { class: 'shop-dialog world-dialog', 'aria-label': `Examen de ${rankLabel(rankId)}` },
            h('header', {}, h('h2', {}, `🪪 Examen de ${rankLabel(rankId)}`), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
            h('div', { class: 'world-dialog-body guild-exam' },
                h('p', { class: 'small muted' }, `Apruebas con al menos 1 de 2 preguntas bien y 2 de 3 pruebas superadas (CD ${exam.dc}). Si suspendes, podrás repetirlo en una semana.`),
                exam.questions.map((q, qi) => h('fieldset', {}, h('legend', {}, `Pregunta ${qi + 1}`), h('p', {}, q.text),
                    q.options.map((o, oi) => h('label', { class: 'guild-option' }, h('input', { type: 'radio', name: `gq${qi}`, onchange: () => { answers[qi] = oi; } }), ` ${o}`)))),
                h('fieldset', {}, h('legend', {}, 'Pruebas'), h('ul', {}, exam.tests.map((t) => h('li', {}, `${t.skill} contra CD ${t.dc}`)))),
                h('fieldset', {}, h('legend', {}, 'Situación'), h('p', {}, exam.situation.text),
                    exam.situation.options.map((o, oi) => h('label', { class: 'guild-option' }, h('input', { type: 'radio', name: 'gs', checked: oi === 0, onchange: () => { approach = oi; } }), ` ${o.label} (${o.skill}, CD ${o.dc})`))),
                manual ? h('p', { class: 'small' }, '🎲 Tus tiradas de d20 (pruebas 1 y 2 y la situación): ', rollInputs) : null,
                h('div', { class: 'talk-controls' }, submit),
                out));
        submit.addEventListener('click', async () => {
            if (answers.some((a) => a === null)) return toast('Responde las dos preguntas.', 'error');
            const rolls = rollInputs.map((i) => Number(i.value)).map((n) => (Number.isInteger(n) && n >= 1 && n <= 20 ? n : undefined));
            if (manual && rolls.some((r) => r === undefined)) return toast('Escribe tus tres tiradas de d20.', 'error');
            submit.disabled = true;
            const res = await service.guild.takeEvaluation(shopId, rankId, { answers, approach, rolls });
            if (res.error) {
                submit.disabled = false;
                return toast(res.error, 'error');
            }
            replace(out,
                h('p', { class: res.result.passed ? 'ok' : 'warn' }, h('b', {}, res.message)),
                h('ul', { class: 'small' }, res.result.checks.map((c) => h('li', {}, c.text))),
                h('p', { class: 'small muted' }, `Preguntas correctas: ${res.result.correct}/2.`));
            toast(res.message, res.result.passed ? 'success' : 'info');
            rerender();
        });
        dialog.addEventListener('close', () => dialog.remove());
        (root.querySelector('.shop-root') ?? root).append(dialog);
        dialog.showModal();
    }

    // ── Servicios ──
    function servicesSection() {
        return h('section', { class: 'guild-section' },
            h('p', { class: 'small muted' }, 'Profesionales que buscan clientes en este Gremio esta semana. Se paga por adelantado; lo que hagan por ti lo narra el DM.'),
            h('ul', { class: 'guild-services' }, view.offers.map((o) => {
                const units = h('input', { type: 'number', min: '1', max: '30', value: '1', class: 'qty-input', 'aria-label': `Cantidad de ${o.unit}s` });
                return h('li', { class: 'guild-service' },
                    h('span', { class: 'guild-service-icon', 'aria-hidden': 'true' }, o.icon),
                    h('div', {}, h('b', {}, o.label), h('small', { class: 'muted' }, ` · ${o.npc} (${o.race}) · rango ${o.rank}`), h('p', { class: 'small' }, o.text)),
                    h('div', { class: 'talk-controls' }, coins(o.price, { size: 'sm' }), h('small', {}, `/${o.unit}`), units,
                        h('button', { class: 'btn btn-sm btn-primary', disabled: !view.hasCharacter, onclick: () => run(service.guild.hire(shopId, o.id, Number(units.value))) }, 'Contratar')));
            })),
            view.hires.length ? h('div', {}, h('h4', {}, 'Tus contrataciones en este piso'), h('ul', { class: 'small' }, view.hires.map((x) => h('li', {},
                `${x.npc} · ${x.label} · ${x.units} ${x.unit}${x.units === 1 ? '' : 's'} (${formatCp(x.total)}) · ${x.unit === 'día' ? `días ${x.start}–${x.until}` : `día ${x.start}`}`, x.active ? h('span', { class: 'guild-status ok' }, ' activo') : null)))) : null);
    }

    // ── Maestros ──
    function mastersSection() {
        const mv = service.maestros.view(shopId);
        if (!mv) return h('section', { class: 'guild-section' });
        ui.masterFilter ??= '';
        const q = ui.masterFilter.trim().toLowerCase();
        const list = mv.lista.filter((m) => !q || `${m.nombre} ${m.prof.nombre} ${m.titulo} ${m.rangoInfo.nombre}`.toLowerCase().includes(q));
        const search = h('input', { type: 'search', class: 'input', placeholder: 'Buscar por oficio o nombre…', value: ui.masterFilter, 'aria-label': 'Buscar maestros' });
        search.addEventListener('change', () => { ui.masterFilter = search.value; rerender(); });
        const learned = Object.entries(mv.aprendidos);
        const condition = (m) => {
            const c = service.maestros.condiciones[m.condicion];
            return h('p', { class: 'small' }, `${c.icono} ${c.nombre}`,
                m.condicion === 'pago' && m.precio ? h('span', {}, ': ', coins(m.precio, { size: 'sm' })) : m.condicion === 'pago' && m.recetas ? h('span', { class: 'muted' }, ' (cada receta tiene su precio)') : null,
                m.favor ? h('span', { class: 'muted' }, ` · ${m.favor}`) : null,
                m.obra ? h('span', { class: 'muted' }, ` · ${m.obra}`) : null);
        };
        const action = (m) => {
            if (m.recetas) return null; // el alquimista enseña recetas, una por una (abajo)
            if (m.lore) return h('span', { class: 'guild-status info', title: 'Este oficio no necesita maestro: te cuenta sus secretos.' }, '📖 Te cuenta secretos');
            if (m.aprendido) return h('span', { class: 'guild-status ok' }, '✅ Aprendido');
            if (m.innato) return h('span', { class: 'guild-status info', title: 'Tu raza o tu clase ya te da acceso a esta profesión.' }, '✦ Ya la conoces');
            if (!m.ensena) return h('span', { class: 'guild-status muted' }, 'Aún no puede enseñar');
            if (m.solicitud) return h('span', { class: 'guild-status warn' }, '⏳ Solicitud pendiente');
            if (!view.hasCharacter) return null;
            if (m.condicion === 'pago') return h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.maestros.aprender(shopId, m.id)) }, 'Pagar y aprender');
            const label = m.condicion === 'dm' ? 'Pedir permiso al DM' : m.condicion === 'obra' ? 'Mostrarle mi obra' : 'Ya cumplí el favor';
            return h('button', { class: 'btn btn-sm', onclick: () => askNote(m, label) }, label);
        };
        // Fase 2 de la Forja: lo que enseña un maestro de forja, saber por saber.
        function knowledge(m) {
            const f = mv.forja;
            const row = (sb) => {
                let act = null;
                if (sb.sabe) act = h('span', { class: 'guild-status ok' }, '✅ Lo sabes');
                else if (sb.solicitud) act = h('span', { class: 'guild-status warn' }, '⏳ Pendiente');
                else if (!view.hasCharacter || !f?.acceso.ok) act = null;
                else if (!sb.alcance) act = h('span', { class: 'guild-status muted', title: 'Sólo puedes aprender saberes de hasta un rango por encima del tuyo.' }, 'Te queda grande');
                else if (m.condicion === 'pago') act = h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.maestros.aprenderSaber(shopId, m.id, sb.id)) }, 'Aprender');
                else act = h('button', { class: 'btn btn-sm', onclick: () => askNote(m, 'Pedírselo', sb) }, 'Pedírselo');
                return h('li', { class: 'guild-saber' },
                    h('span', {}, `${sb.icono} `, h('b', {}, sb.nombre), h('small', { class: 'muted' }, ` · ${sb.rangoNombre}`)),
                    sb.precio && !sb.sabe ? coins(sb.precio, { size: 'sm' }) : null,
                    act);
            };
            return h('details', { class: 'guild-saberes' },
                h('summary', {}, `📚 Saberes de forja que enseña (${m.saberes.length})`),
                f && !f.acceso.ok ? h('p', { class: 'small muted' }, 'Primero tienes que aprender Herrería.') : f ? h('p', { class: 'small muted' }, `Eres ${f.rango.nombre} en la forja: puedes aprender saberes de hasta un rango por encima del tuyo.`) : null,
                h('ul', { class: 'guild-saber-list' }, m.saberes.map(row)));
        }
        // Alquimista (1.85): recetas que enseña un maestro alquimista.
        function recipes(m) {
            const a = mv.alquimia;
            const row = (r) => {
                let act = null;
                if (r.sabe) act = h('span', { class: 'guild-status ok' }, '✅ La sabes');
                else if (r.solicitud) act = h('span', { class: 'guild-status warn' }, '⏳ Pendiente');
                else if (!view.hasCharacter) act = null;
                else if (!r.alcance) act = h('span', { class: 'guild-status muted', title: 'Sólo puedes aprender recetas de hasta un rango por encima del tuyo.' }, 'Te queda grande');
                else if (m.condicion === 'pago') act = h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.maestros.aprenderReceta(shopId, m.id, r.id)) }, 'Aprender');
                else act = h('button', { class: 'btn btn-sm', onclick: () => askNote(m, 'Pedírsela', null, r) }, 'Pedírsela');
                return h('li', { class: 'guild-saber' },
                    h('span', {}, h('b', {}, r.nombre), h('small', { class: 'muted' }, ` · ${r.rangoNombre} · CD ${r.cd}`)),
                    r.precio && !r.sabe ? coins(r.precio, { size: 'sm' }) : null,
                    act);
            };
            return h('details', { class: 'guild-saberes' },
                h('summary', {}, `⚗️ Recetas que enseña (${m.ensenaRecetas.length})`),
                a ? h('p', { class: 'small muted' }, `Eres ${a.rango.nombre} en alquimia: puedes aprender recetas de hasta un rango por encima del tuyo.`) : null,
                h('ul', { class: 'guild-saber-list' }, m.ensenaRecetas.map(row)));
        }
        function askNote(m, label, saber = null, receta = null) {
            const note = h('textarea', { class: 'input', rows: '3', maxlength: '300', placeholder: m.condicion === 'dm' ? '¿Por qué quieres que te enseñe? (opcional)' : 'Cuéntale al DM qué hiciste o qué obra le muestras.' });
            const dialog = h('dialog', { class: 'modal' },
                h('header', {}, h('h2', {}, `${m.retrato} ${m.nombre}`), h('button', { class: 'btn btn-icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, '✕')),
                saber ? h('p', {}, h('b', {}, `${saber.icono} ${saber.nombre}`), ` · ${saber.texto}`) : null,
                receta ? h('p', {}, h('b', {}, `⚗️ ${receta.nombre}`), ` · ${receta.esencias.length} esencias · CD ${receta.cd}`) : null,
                h('p', { class: 'small' }, service.maestros.condiciones[m.condicion].texto),
                note,
                h('div', { class: 'talk-controls' },
                    h('button', { class: 'btn btn-ghost', onclick: () => dialog.close() }, 'Cancelar'),
                    h('button', { class: 'btn btn-primary', onclick: async () => { dialog.close(); await run(receta ? service.maestros.solicitarReceta(shopId, m.id, receta.id, note.value) : saber ? service.maestros.solicitarSaber(shopId, m.id, saber.id, note.value) : service.maestros.solicitar(shopId, m.id, note.value)); } }, label)));
            dialog.addEventListener('close', () => dialog.remove());
            (root ?? document.body).append(dialog);
            dialog.showModal();
        }
        return h('section', { class: 'guild-section' },
            h('p', { class: 'small muted' }, 'En la Torre, las profesiones (Herrería, Carpintería, Alfarería, Sastrería, Cacería, Domesticación) se aprenden con un Maestro. Un Novato o un Aprendiz todavía no puede enseñar. Algunas razas y clases ya las conocen sin maestro. En cada piso viven los maestros de los oficios cuyos materiales hay ahí, y cada uno enseña sobre todo algo distinto: busca el que necesitas. Los alquimistas enseñan recetas; los de oficios que no necesitan maestro (minería, pesca…) sólo te cuentan sus secretos.'),
            search,
            list.length ? h('ul', { class: 'guild-services' }, list.map((m) => h('li', { class: 'guild-service' },
                h('span', { class: 'guild-service-icon', 'aria-hidden': 'true' }, m.retrato),
                h('div', {},
                    h('b', {}, m.nombre), h('small', { class: 'muted' }, ` · ${m.prof.icono} ${m.titulo}${m.raza ? ` (${m.raza})` : ''}`),
                    h('p', { class: 'small' }, h('span', { class: ['guild-status', m.ensena ? 'ok' : 'muted'] }, m.rangoInfo.nombre), m.texto ? ` ${m.texto}` : ''),
                    m.ensena && !m.lore ? condition(m) : null,
                    m.materiales?.length ? h('p', { class: 'small muted' }, `Materiales del piso: ${m.materiales.join(', ')}.`) : null,
                    m.saberes?.length ? knowledge(m) : null,
                    m.ensenaRecetas?.length ? recipes(m) : null),
                h('div', { class: 'talk-controls' }, action(m)))))
                : h('p', { class: 'muted small' }, 'Ningún maestro coincide con la búsqueda.'),
            learned.length ? h('div', {}, h('h4', {}, 'Tus profesiones aprendidas'), h('ul', { class: 'small' }, learned.map(([id, a]) => h('li', {}, `${service.maestros.profesion(id)?.icono ?? ''} ${service.maestros.profesion(id)?.nombre ?? id} · te enseñó ${a.nombre} (día ${a.dia})`)))) : null,
            mv.solicitudes.length ? h('div', {}, h('h4', {}, view.isDm ? 'Solicitudes de aprendiz (todas)' : 'Tus solicitudes'),
                h('ul', { class: 'small' }, mv.solicitudes.map((x) => h('li', {},
                    `${x.charName} → ${x.maestro} (${service.maestros.profesion(x.profesion)?.nombre ?? x.profesion}${x.receta ? ' · receta' : x.saber ? ' · saber' : ''}), día ${x.dia}${x.texto ? ` · ${x.texto}` : ''}${x.nota ? ` · «${x.nota}»` : ''} `,
                    view.isDm ? h('span', { class: 'talk-controls' },
                        h('button', { class: 'btn btn-sm btn-primary', onclick: () => run(service.maestros.resolver(x.id, true)) }, 'Aprobar'),
                        h('button', { class: 'btn btn-sm', onclick: () => run(service.maestros.resolver(x.id, false)) }, 'Rechazar')) : null)))) : null);
    }

    // ── Troncos especiales del Leñador en este piso (AgSt 1.78) ──
    function troncosDm() {
        if (!service.troncos) return null;
        const lista = troncosDelPiso(LENADOR, view.floor, service.troncos.lord100());
        const zona = (n) => LENADOR.zonas.find((z) => z.n === n)?.id ?? n;
        const n = lista.filter((t) => t.abierto).length;
        const det = h('details', { class: 'guild-troncos' },
            h('summary', {}, h('b', {}, `🌲 Troncos especiales del Leñador (${n} abierto${n === 1 ? '' : 's'})`)),
            h('p', { class: 'small muted' }, 'Por defecto aparece cada tronco en los pisos cuyo bioma encaja con él. Aquí puedes abrirlo o cerrarlo sólo en este piso. Sale desde la zona indicada del bosque, con su probabilidad por tala.'),
            h('ul', { class: 'guild-troncos__list' }, lista.map((t) => {
                const sel = h('select', { class: 'select select--sm', 'aria-label': `Tronco ${LENADOR.recursos[t.recurso].nombre}` },
                    h('option', { value: '' }, `Según el piso (${t.porDefecto ? 'abierto' : 'cerrado'})`),
                    h('option', { value: 'si' }, 'Abierto'),
                    h('option', { value: 'no' }, 'Cerrado'));
                sel.value = t.dm === true ? 'si' : t.dm === false ? 'no' : '';
                sel.addEventListener('change', () => run(service.troncos.decidir(view.floor, t.id, sel.value === 'si' ? true : sel.value === 'no' ? false : null), 'Tronco actualizado.'));
                return h('li', { class: 'small' },
                    h('span', {}, `${t.abierto ? '✅' : '⛔'} ${LENADOR.recursos[t.recurso].nombre} · ${pctTexto(t.pct)} · zona ${zona(t.zonaMin)}+${t.pisoMin ? ` · piso ${t.pisoMin}+` : ''}`),
                    sel);
            })));
        // Que no se cierre al cambiar un tronco (el panel se vuelve a pintar).
        det.open = Boolean(ui.troncosAbiertos);
        det.addEventListener('toggle', () => { ui.troncosAbiertos = det.open; });
        return det;
    }

    // ── Eventos del piso (AgSt 2.68) ──
    function eventoBanner(ev) {
        const det = h('details', { class: 'guild-evento' },
            h('summary', {}, h('b', {}, `${ev.icono} Evento: ${ev.nombre}`), ev.desde ? h('span', { class: 'small muted' }, ` · desde el día ${ev.desde}`) : null),
            h('p', { class: 'small' }, ev.texto),
            h('ul', { class: 'small' }, (ev.reglas ?? []).map((r) => h('li', {}, r))),
            ev.criaturas?.length ? h('p', { class: 'small' }, 'En el Bestiario: ', ev.criaturas.map((c, i) => [i ? ', ' : '', h('a', { href: `/bestiario/${c.id}`, 'data-link': '' }, c.nombre)])) : null);
        det.open = Boolean(ui.eventoAbierto ?? true);
        det.addEventListener('toggle', () => { ui.eventoAbierto = det.open; });
        return det;
    }
    function eventoDm(e) {
        const sel = h('select', { class: 'select select--sm', 'aria-label': 'Evento del piso' },
            h('option', { value: '' }, 'Sin evento'),
            Object.entries(EVENTOS).map(([id, ev]) => h('option', { value: id }, `${ev.icono} ${ev.nombre}`)));
        sel.value = e.evento?.id ?? '';
        sel.addEventListener('change', () => run(service.torre.dm(view.floor, 'evento', sel.value), sel.value ? 'Evento activado en el piso.' : 'Evento terminado.'));
        return h('div', { class: 'talk-controls' }, h('label', { class: 'small' }, '🎭 Evento del piso: ', sel));
    }

    // ── Estado del piso: Explotación y Confianza ──
    function floorSection() {
        const e = service.torre.piso(view.floor);
        if (!e) return h('section', { class: 'guild-section' });
        const pctTxt = (x) => `${x > 0 ? '+' : ''}${Math.round(x * 100)} %`;
        const bar = (value, min, max) => {
            const span = h('span', { class: 'guild-bar__fill' });
            span.style.width = `${Math.round(((value - min) / (max - min)) * 100)}%`;
            return h('span', { class: 'guild-bar', 'aria-hidden': 'true' }, span);
        };
        const dm = view.isDm ? (() => {
            const amount = h('input', { type: 'number', class: 'qty-input', value: '1', min: '-100', max: '100', 'aria-label': 'Cantidad' });
            const reason = h('input', { type: 'text', class: 'input', maxlength: '80', placeholder: 'Motivo (opcional)', 'aria-label': 'Motivo' });
            const act = (accion) => run(service.torre.dm(view.floor, accion, Number(amount.value) || 0, reason.value), 'Hecho.');
            return h('div', { class: 'guild-section' },
                h('h4', {}, '👑 Controles del DM'),
                h('p', { class: 'small muted' }, 'Puntos de Presión: talar o cazar por encima de la cuota +1; minería intensiva o sobrepesca +2; recurso único por encima de la cuota +3; contaminar +3; saquear +4 (y −40 de confianza); magia descontrolada +1d6. Replantar −2 por jornada; veda −1 por semana; limpiar −3. Confianza: misión local +5 a +15; resolver un problema grave +20; romper un acuerdo −25.'),
                h('div', { class: 'talk-controls' }, amount, reason),
                h('div', { class: 'talk-controls' },
                    h('button', { class: 'btn btn-sm', onclick: () => act('pp') }, '± Puntos de Presión'),
                    h('button', { class: 'btn btn-sm', onclick: () => act('confianza') }, '± Confianza'),
                    h('button', { class: 'btn btn-sm', disabled: e.ie === 0, onclick: () => act('hito') }, '🏗️ Hito de recuperación'),
                    h('button', { class: 'btn btn-sm', onclick: () => act('dominante') }, '⚔️ Dominante abatido (+5 PP)'),
                    h('button', { class: 'btn btn-sm', disabled: e.ie < 5, title: 'Sólo en Colapso (IE 5)', onclick: () => act('colapso') }, '🎲 Tirada de Colapso')),
                eventoDm(e),
                troncosDm(),
                (() => {
                    const log = service.torre.log(view.floor).slice(0, 10);
                    return log.length ? h('ul', { class: 'small muted' }, log.map((l) => h('li', {}, `Día ${l.dia}: ${l.texto}`))) : null;
                })());
        })() : null;
        return h('section', { class: 'guild-section' },
            h('p', { class: 'small muted' }, `Escala ${e.escala.nombre.toLowerCase()}: cada ${e.escala.capacidad} Puntos de Presión sube un nivel de explotación. La naturaleza se recupera ${e.escala.regen} PP por temporada (30 días) mientras el piso no pase de «Presión».`),
            h('div', { class: 'guild-floor' },
                h('div', {}, h('h4', {}, `${e.estado.icono} Explotación: ${e.estado.nombre} (IE ${e.ie})`),
                    bar(e.pp, 0, e.escala.capacidad * 6),
                    h('p', { class: 'small' }, `${e.pp} PP${e.ie < 5 ? ` · ${e.siguiente} para el siguiente nivel` : ''} · producción ${Math.round(e.produccion * 100)} % · precios ${e.estado.precio === null ? 'comercio cerrado' : pctTxt(e.estado.precio)}`),
                    h('p', { class: 'small muted' }, e.estado.texto),
                    e.techo < 100 ? h('p', { class: 'small' }, `Techo de recuperación: ${e.techo} % (${e.colapsos} colapso${e.colapsos === 1 ? '' : 's'}).`) : null,
                    e.perdidos.length ? h('p', { class: 'small' }, `Perdido para siempre: ${e.perdidos.join(', ')}.`) : null),
                h('div', {}, h('h4', {}, `${e.confianzaNivel.icono} Confianza: ${e.confianzaNivel.nombre} (${e.confianza > 0 ? '+' : ''}${e.confianza})`),
                    bar(e.confianza, -100, 100),
                    h('p', { class: 'small' }, `Precios ${e.confianzaNivel.precio === null ? 'sin comercio' : pctTxt(e.confianzaNivel.precio)}`),
                    h('p', { class: 'small muted' }, e.confianzaNivel.texto))),
            e.evento ? eventoBanner(e.evento) : null,
            e.comercioCerrado ? h('p', { class: 'callout small' }, `⛔ ${e.comercioCerrado}`) : null,
            dm);
    }

    // ── Publicar ──
    function publishSection() {
        const draft = (ui.guildDraft ??= { title: '', kind: 'explorar', rank: 'F', reward: '', rewardItems: '', description: '', requirements: '', conditions: '', maxTakers: '1', deadlineDays: '' });
        const bind = (el, key) => { el.addEventListener('input', () => { draft[key] = el.value; update(); }); return el; };
        const field = (label, control) => h('label', { class: 'field' }, label, control);
        const input = (key, props = {}) => bind(h('input', { value: draft[key], ...props }), key);
        const area = (key, props = {}) => bind(h('textarea', { rows: '3', ...props }, draft[key]), key);
        const select = (key, options) => {
            const el = h('select', {}, options.map(([v, l]) => h('option', { value: v, selected: draft[key] === v }, l)));
            el.addEventListener('change', () => {
                draft[key] = el.value;
                // Al cambiar de rango, la recompensa se ajusta a la habitual si estaba vacía o por debajo del mínimo.
                if (key === 'rank' && toCp(draft.reward) < service.guild.minReward(draft.rank)) {
                    draft.reward = String(cpToPo(ranks.find((r) => r.id === draft.rank)?.reward ?? 0));
                    rewardInput.value = draft.reward;
                }
                update();
            });
            return el;
        };
        const toCp = (v) => Math.round(Number(v || 0) * PO());
        const cpToPo = (cp) => Math.round((cp / PO()) * 100) / 100;
        if (draft.reward === '') draft.reward = String(cpToPo(ranks.find((r) => r.id === draft.rank)?.reward ?? 0));
        const summary = h('div', { class: 'small', 'aria-live': 'polite' });
        const commission = view.prestige.commission;
        const funds = view.funds;
        let publishBtn = null;
        function update() {
            const reward = toCp(draft.reward);
            const rank = ranks.find((r) => r.id === draft.rank);
            const min = service.guild.minReward(draft.rank);
            const fee = Math.ceil(reward * commission);
            const problems = [];
            if (reward < min) problems.push(`La recompensa es menor que el mínimo para ${rankLabel(draft.rank)} (${formatCp(min)}). Súbela o elige un rango más bajo.`);
            if (reward + fee > funds) problems.push(`Te faltan ${formatCp(reward + fee - funds)}: tienes ${formatCp(funds)}.`);
            replace(summary,
                h('p', {}, `Se te cobra ahora: `, h('b', {}, formatCp(reward + fee)), ` (recompensa en depósito ${formatCp(reward)} + comisión del ${Math.round(commission * 100)} %: ${formatCp(fee)}).`),
                h('p', { class: 'muted' }, `${rankLabel(draft.rank)}: mínimo ${formatCp(min)} · lo habitual, unas ${formatCp(rank?.reward ?? 0)}.`),
                problems.map((t) => h('p', { class: 'warn' }, `⚠ ${t}`)));
            if (publishBtn) publishBtn.disabled = !view.hasCharacter || problems.length > 0;
        }
        const rewardInput = input('reward', { type: 'number', min: '0', step: '0.01' });
        publishBtn = h('button', { class: 'btn btn-primary', onclick: () => submit() }, 'Publicar en el tablón');
        update();
        const submit = async () => {
            const res = await run(service.guild.publish(shopId, { ...draft, reward: toCp(draft.reward) }));
            if (res) { ui.guildDraft = null; ui.guildTab = 'tablon'; rerender(); }
        };
        return h('section', { class: 'guild-section guild-publish' },
            h('p', { class: 'small muted' }, 'Tu misión aparece en el tablón de este piso. La recompensa queda en depósito en el Gremio: los aventureros la cobran aquí cuando la marques como completada. Si nadie la acepta (o vence), puedes retirarla y recuperar el depósito; la comisión no se devuelve.'),
            field('Título', input('title', { maxlength: '80', placeholder: 'Ej.: Escolta hasta la Pradera' })),
            h('div', { class: 'field-row' },
                field('Tipo', select('kind', kinds.map((k) => [k.id, `${k.icon} ${k.label}`]))),
                field('Rango (dificultad)', select('rank', ranks.map((r) => [r.id, `${r.id} · ${r.summary}`]))),
                field('Plazas', input('maxTakers', { type: 'number', min: '1', max: '6' })),
                field('Plazo (días, opcional)', input('deadlineDays', { type: 'number', min: '0', max: '90' }))),
            h('div', { class: 'field-row' },
                field('Recompensa (po)', rewardInput),
                field('Además (objetos, favores…)', input('rewardItems', { maxlength: '300', placeholder: 'Opcional: los entregas tú en persona' }))),
            field('Descripción', area('description', { maxlength: '1500', placeholder: 'Qué hay que hacer, dónde y por qué.' })),
            field('Requisitos', area('requirements', { maxlength: '400', rows: '2', placeholder: 'Ej.: alguien con Supervivencia; al menos dos aventureros.' })),
            field('Condiciones especiales', area('conditions', { maxlength: '400', rows: '2', placeholder: 'Ej.: sin matar a la criatura; entregar antes del anochecer.' })),
            summary,
            h('div', { class: 'talk-controls' }, publishBtn));
    }

    // ── DM ──
    function dmSection() {
        const holders = view.holders;
        const rankSelect = (charId, name, current) => {
            const el = h('select', { 'aria-label': `Rango de ${name}` }, [h('option', { value: '' }, 'Sin licencia'), ...ranks.map((r) => h('option', { value: r.id, selected: current === r.id }, r.label))]);
            el.addEventListener('change', () => run(service.guild.setRank(charId, el.value || null, name, view.floor)));
            return el;
        };
        const me = service.state.characterId && !holders.some((x) => x.charId === service.state.characterId)
            ? [{ charId: service.state.characterId, name: service.state.character?.identity?.name || 'Personaje', rank: null, reputation: '', completed: 0, points: 0 }] : [];
        return h('section', { class: 'guild-section' },
            h('p', { class: 'small muted' }, 'Como DM decides cuándo una misión del Gremio está cumplida (botones del tablón) y puedes conceder o retirar licencias sin examen. Aquí aparecen los aventureros que ya pasaron por algún Gremio.'),
            [...holders, ...me].length
                ? h('table', { class: 'guild-ranks' }, h('thead', {}, h('tr', {}, h('th', {}, 'Aventurero'), h('th', {}, 'Reputación'), h('th', {}, 'Rango'))),
                    h('tbody', {}, [...holders, ...me].map((x) => h('tr', {}, h('td', {}, x.name), h('td', { class: 'small' }, `${x.reputation} · ${x.completed} misiones`), h('td', {}, rankSelect(x.charId, x.name, x.rank))))))
                : h('p', { class: 'muted small' }, 'Todavía nadie se registró en el Gremio.'));
    }
}
