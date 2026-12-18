/**
 * Servicio de los Oficios: une las actividades con lo que ya existe.
 *
 *   - PJ: los mismos personajes de la app (y sus copias de campaña).
 *   - Día: el del mercado de la Tienda (los días pasan con los de la Tienda;
 *     en campaña los avanza el DM).
 *   - Lord 100: con la progresión por pisos activa, sólo se baja hasta el piso alcanzado.
 *   - Campaña: la regla «Oficios» (libres / con sesión abierta / desactivados)
 *     y el registro, que anota cada actividad.
 *   - Guardar: como la Tienda (ficha + copia de campaña + copia en línea).
 */
import { ajustesForja } from '../domain/shop/forja-dm.js';
import { createMarketRepository, marketScope } from './shop-market.js';
import { hasSupabase } from './api.js';
import { createAlianzas } from './alianzas.js';
import EDIFICIOS_ALIANZA from '../data/alianzas/construcciones.json';
import { progressOf } from '../domain/shop/floors.js';
import { pisoActualDe } from '../domain/shop/piso-actual.js';
import { permissionsFor } from '../content/rules.js';
import { computeSheet } from '../domain/rules.js';
import worldData from '../data/shop/world.json';
import { alquimiaMundo as alquimiaMundoDe } from '../domain/shop/alquimia-dm.js';
import { nivelDe, efectoTerreno } from '../domain/oficios/construccion/mejoras.js';

const PREF_PJ = 'agarias-dnd:oficios-pj';
const SHOP_PREFS = 'agarias-dnd:shop-prefs';

const readPref = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const writePref = (k, v) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* no crítico */ } };
const localWorld = () => { try { return JSON.parse(readPref(SHOP_PREFS) ?? '{}').localWorld ?? 'agarias'; } catch { return 'agarias'; } };

/** El día de trabajo empieza al amanecer (6:00). */
export const HORA_INICIO = 6;
/** Franjas del día de la Tienda (mañana, tarde, anochecer, noche) con sus horas. */
export const FRANJAS = (worldData.phases ?? []).map((p) => ({ id: p.id, label: p.label, icon: p.icon, from: p.from, to: p.to }));
/** Franja en la que cae una hora del día (6–30). */
export const franjaDeHora = (hora) => Math.max(0, FRANJAS.findIndex((f) => hora >= f.from && hora < f.to));
/** Horas de trabajo ya «gastadas» al empezar una franja (en la tarde ya pasaron las de la mañana). */
export const horasAlEmpezar = (fase) => Math.max(0, (FRANJAS[fase]?.from ?? HORA_INICIO) - HORA_INICIO);

export function createOficiosService({ characters, homebrew, play, market = createMarketRepository() }) {
  let tiendaSvc = null;
  let tiendaPj = null;
  const alianzas = homebrew ? createAlianzas({ homebrew, characters }) : null;
  return {
    /** PJ que puede elegir este dispositivo. */
    async personajes() {
      const records = await characters.list();
      return records.map((r) => ({
        id: r.id,
        nombre: r.summary?.name || 'Personaje sin nombre',
        detalle: [r.summary?.race, r.summary?.classes].filter(Boolean).join(' · '),
        campana: r.pc ? r.pc.campaignName || 'Campaña' : null,
        retrato: r.summary?.portrait ?? null,
      }));
    },
    ultimoPj: () => readPref(PREF_PJ),

    /** Abre un PJ (trayendo antes lo que cambió el DM si es de campaña). */
    async abrir(id) {
      const rec = await characters.open(id);
      if (rec?.record?.pc) await characters.refreshCopy?.(id).catch(() => null);
      const opened = await characters.open(id);
      if (!opened) return null;
      writePref(PREF_PJ, id);
      return { record: opened.record, character: opened.character, sheet: computeSheet(opened.character) };
    },

    /**
     * Contexto de juego del PJ → { dia, pisoMax, regla, sesion, puede, razon, campana, avisos }
     * `puede` = puede jugar con recompensas (la práctica siempre se puede).
     */
    async contexto(character, pjId = null) {
      const avisos = [];
      let dia = 1;
      let fase = 0;
      let pisoMax = null;
      let piso = null;
      let torre = null;
      let forjaMundo = { solicitudes: [], ajustes: {} };
      let investigacion = [];
      let alquimiaMundo = { inventadas: [], recetas: {}, biomancia: { activa: false, proyectos: [] } };
      let enTorre = false;
      let establos = 0;
      let corralExtra = 0;
      let posada = false;
      try {
        const scope = marketScope(character, homebrew?.memberships?.() ?? [], hasSupabase(), localWorld());
        // Mundo de la Torre aunque todavía no se haya abierto la Tienda (1.86).
        enTorre = scope.kind === 'local' && scope.world === 'lord100';
        const { world } = await market.load(scope);
        if (world) {
          dia = Math.max(1, Math.trunc(Number(world.day) || 1));
          fase = Math.max(0, Math.min(FRANJAS.length - 1, Math.trunc(Number(world.phase) || 0)));
          const prog = progressOf(world);
          if (prog.enabled) pisoMax = Math.max(1, Math.trunc(Number(prog.current) || 1));
          // 2.30: el piso donde está el PJ (lo elige él; si el grupo sube, pasa al nuevo).
          if (prog.enabled) piso = pisoActualDe(world, pjId);
          // Lord 100: estado de los pisos (Explotación y Confianza) y Maestros.
          enTorre = enTorre || world.mode === 'torre';
          if (world.mode === 'torre') torre = { lord100: world.lord100 ?? { pisos: {} }, maestros: world.maestros ?? { aprendidos: {} } };
          // Forja (1.64): efectos inventados aprobados por el DM y ajustes del mundo.
          forjaMundo = { solicitudes: world.forja?.solicitudes ?? [], ajustes: ajustesForja(world) };
          // Investigador (1.81): hallazgos relevantes y lo que decidió el DM.
          investigacion = world.investigacion?.hallazgos ?? [];
          // Alquimista (1.85): recetas inventadas y las que enseñaron los maestros.
          alquimiaMundo = alquimiaMundoDe(world);
          // Ganadero (2.28): cada terreno propio con Establo construido suma lugares al corral.
          if (pjId) establos = Object.values(world.estate?.properties ?? {}).filter((p) => p?.owner === pjId && (p.buildings ?? []).includes('establo')).length;
          // 2.57: un Establo mejorado (Construcción) suma más lugares.
          if (pjId) {
            for (const p of Object.values(world.estate?.properties ?? {})) {
              if (p?.owner !== pjId) continue;
              (p.buildings ?? []).forEach((id, i) => { if (id === 'establo') corralExtra += (nivelDe(p.niveles?.[i]) - 1) * (efectoTerreno('establo')?.lugares ?? 0); });
            }
          }
          // Cocinero (2.31): con una Posada propia, el PJ tiene cocina.
          if (pjId) posada = Object.values(world.estate?.properties ?? {}).some((p) => p?.owner === pjId && (p.buildings ?? []).includes('posada'));
        }
      } catch {
        avisos.push('No se pudo leer el día del mercado: se usa el día 1.');
      }
      const perms = permissionsFor(character);
      const regla = perms.rules?.oficios ?? 'libres';
      let sesion = null;
      let puede = true;
      let razon = '';
      if (perms.campaign) {
        if (regla === 'no') { puede = false; razon = 'El DM desactivó los Oficios en esta campaña: sólo puedes practicar.'; }
        if (regla === 'sesion') {
          try {
            const res = await play.sessions(perms.campaign.id);
            sesion = res?.current ?? null;
          } catch { /* sin conexión */ }
          if (!sesion) { puede = false; razon = 'En esta campaña los Oficios sólo se usan con una sesión abierta. Mientras tanto, puedes practicar.'; }
        }
      }
      // En una campaña, el reloj del mercado es del DM; fuera de ellas, de este dispositivo.
      const controlaTiempo = !perms.campaign;
      return { piso, establos, corralExtra, posada, dia, fase, franja: FRANJAS[fase], horaInicio: horasAlEmpezar(fase), controlaTiempo, pisoMax, torre, forjaMundo, investigacion, alquimiaMundo, enTorre, regla, sesion, puede, razon, campana: perms.campaign, avisos };
    },

    /**
     * Reloj compartido con la Tienda (su propio servicio, cargado sólo cuando
     * hace falta): pasar el día o adelantar la franja tras una actividad.
     */
    async tienda(pjId) {
      if (!tiendaSvc || tiendaPj !== pjId) {
        const { createShopService } = await import('./shop.js');
        tiendaSvc = await createShopService({ characters, homebrew }).init(pjId);
        tiendaPj = pjId;
      }
      return tiendaSvc;
    },
    /**
     * Acceso rápido (AgSt 2.09): dónde se vende cada cosa que pide un oficio.
     * → [{ id, item, proveedores }] o { error }
     */
    async suministros(pjId, ids) {
      const shop = await this.tienda(pjId);
      return ids.map((id) => ({ id, item: shop.ctx?.item?.(id) ?? null, proveedores: shop.proveedores(id) })).filter((x) => x.item);
    },
    /** Compra desde el oficio, en la tienda elegida. → { ledger } o { error } */
    async comprarSuministro(pjId, shopId, itemId, qty) {
      const shop = await this.tienda(pjId);
      return shop.comprarLejos(shopId, itemId, qty);
    },
    /**
     * Forja (1.64): pide al DM que apruebe los efectos inventados de un diseño.
     * → { message, forjaMundo } o { error }
     */
    async forjaSolicitar(pjId, { disenoId, nombre, otros }) {
      const shop = await this.tienda(pjId);
      const res = await shop.forja.solicitar({ disenoId, nombre, otros });
      return res.error ? res : { ...res, forjaMundo: { solicitudes: shop.state?.world?.forja?.solicitudes ?? [], ajustes: ajustesForja(shop.state?.world) } };
    },
    /**
     * Investigador (1.81): manda un hallazgo relevante a la bandeja del DM.
     * → { message, investigacion } o { error }
     */
    async investigacionEnviar(pjId, hallazgo) {
      const shop = await this.tienda(pjId);
      const res = await shop.investigacion.enviar(hallazgo);
      return res.error ? res : { ...res, investigacion: shop.state?.world?.investigacion?.hallazgos ?? [] };
    },
    /**
     * Alquimista (1.85): propone una receta inventada al DM.
     * → { message, alquimiaMundo } o { error }
     */
    async alquimiaProponer(pjId, propuesta) {
      const shop = await this.tienda(pjId);
      const res = await shop.alquimia.proponer(propuesta);
      return res.error ? res : { ...res, alquimiaMundo: alquimiaMundoDe(shop.state?.world) };
    },
    /**
     * Biomancia (1.87): proponer, comenzar, nacer o recibir un proyecto.
     * → { message, alquimiaMundo } o { error }
     */
    async alquimiaBiomancia(pjId, accion, datos) {
      const shop = await this.tienda(pjId);
      const res = await shop.alquimia.biomancia(accion, datos);
      return res.error ? res : { ...res, alquimiaMundo: alquimiaMundoDe(shop.state?.world) };
    },
    /**
     * Construcción (2.55): las obras en marcha en los Terrenos del PJ.
     * → { dia, obras: [{ plotId, terreno, lugar, edificio, icono, works }] } o { error }
     */
    async obrasConstruccion(pjId) {
      const shop = await this.tienda(pjId);
      await shop.refresh?.();
      const lista = shop.myProperties?.() ?? [];
      return {
        dia: shop.state?.world?.day ?? null,
        obras: lista.filter((p) => p.prop?.works).map((p) => {
          const b = shop.ctx?.estate?.buildings?.get?.(p.prop.works.buildingId);
          const w = p.prop.works;
          return {
            tipo: 'terreno', plotId: p.plot.id, terreno: p.plot.name ?? p.plot.id, lugar: p.location?.name ?? '',
            edificio: w.mejora !== undefined ? `Mejorar ${b?.label ?? 'edificio'} a nivel ${w.nivel}` : w.repair !== undefined ? `Reparar: ${b?.label ?? 'estructura'}` : b?.label ?? w.buildingId, icono: b?.icon ?? '🏗️',
            works: structuredClone(w),
          };
        }),
      };
    },
    /**
     * Construcción (2.57): las obras y mejoras en marcha en los terrenos de las
     * Alianzas del PJ (sólo PJ de campaña). → { dia, obras: [...] } (mismo formato que obrasConstruccion)
     */
    async obrasAlianza(record) {
      const pc = record?.pc;
      if (!pc?.campaignId || !pc?.pcId || !alianzas) return { dia: null, obras: [] };
      const res = await alianzas.terrenos(pc.campaignId);
      const defs = new Map(EDIFICIOS_ALIANZA.edificios.map((e) => [e.id, e]));
      const obras = [];
      for (const site of res?.sites ?? []) {
        for (const b of site.layout?.buildings ?? []) {
          const w = b.state === 'obra' ? b : b.state === 'operativa' && b.mejora ? b.mejora : null;
          if (!w) continue;
          const def = defs.get(b.id);
          obras.push({
            tipo: 'alianza', campaignId: pc.campaignId, pcId: pc.pcId, allianceId: site.allianceId, plotId: site.plotId, uid: b.uid,
            terreno: String(site.plot?.name ?? site.plotId).split(' · ')[0], lugar: '🛡️ Alianza',
            edificio: b.mejora ? `Mejorar ${def?.label ?? b.id} a nivel ${b.mejora.nivel}` : b.repair ? `Reparar: ${def?.label ?? b.id}` : def?.label ?? b.id, icono: def?.icon ?? '🏗️',
            works: { start: w.start, ends: w.ends, dias0: w.dias0, ayuda: w.ayuda, quality: w.calidad ?? 'comun' },
          });
        }
      }
      return { dia: res?.day ?? null, obras };
    },
    /**
     * Construcción (2.60): a quién puede entregar un vehículo un PJ de campaña
     * (sus grupos y sus Alianzas). → [{ tipo: 'grupo'|'alianza', id, nombre }]
     */
    async destinosVehiculo(record) {
      const pc = record?.pc;
      if (!pc?.campaignId || !pc?.pcId || !alianzas) return [];
      const ov = await alianzas.overview(pc.campaignId);
      return [
        ...(ov?.groups ?? []).filter((g) => (g.pcs ?? []).includes(pc.pcId)).map((g) => ({ tipo: 'grupo', id: g.groupId, nombre: g.name })),
        ...(ov?.alliances ?? []).filter((a) => (a.members ?? []).some((m) => m.pcId === pc.pcId)).map((a) => ({ tipo: 'alianza', id: a.allianceId, nombre: a.name })),
      ];
    },
    /** Construcción (2.60): entrega un vehículo (vacío) al grupo o a la Alianza. → { result } o { error } */
    async entregarVehiculo(record, { uid, destino }) {
      const pc = record?.pc;
      if (!pc?.campaignId || !alianzas) return { error: 'Sólo un PJ de campaña puede entregarlo.' };
      try {
        return { result: await alianzas.entregarVehiculo(pc.campaignId, { pcId: pc.pcId, uid, allianceId: destino.tipo === 'alianza' ? destino.id : null, groupId: destino.tipo === 'grupo' ? destino.id : null }) };
      } catch (err) {
        return { error: err?.userMessage ?? 'No se pudo entregar.' };
      }
    },
    /** Construcción (2.57): una jornada en una obra de la Alianza (la tirada ya se hizo). → resultado o { error } */
    async trabajarObraAlianza(o, { quitar, exito }) {
      try {
        return { result: await alianzas.trabajarObra(o.campaignId, { pcId: o.pcId, allianceId: o.allianceId, plotId: o.plotId, uid: o.uid, quitar, exito }) };
      } catch (err) {
        return { error: err?.userMessage ?? 'No se pudo guardar en la Alianza.' };
      }
    },
    /** Construcción (2.55): guarda en el mercado una jornada en una obra propia. → { result } o { error } */
    async trabajarObra(pjId, plotId, { quitar, exito }) {
      const shop = await this.tienda(pjId);
      return shop.estate('work', { plotId, quitar, exito });
    },
    /**
     * Lord 100: anota los Puntos de Presión que causó una actividad en el piso
     * (lo guarda el mercado de la Tienda). `lista` = [{ pp, motivo }].
     * → { avisos: [texto] } (subidas de IE) o { error }
     */
    async presion(pjId, piso, lista) {
      if (!piso || !lista?.length) return { avisos: [] };
      const shop = await this.tienda(pjId);
      const res = await shop.torre.presion(piso, lista);
      return res.error ? res : { ...res, lord100: shop.state?.world?.lord100 ?? null };
    },
    /** El PJ pasa a otro piso ya alcanzado de Lord 100 (2.30). → { piso, viaje } o { error } */
    async irAPiso(pjId, n) {
      const shop = await this.tienda(pjId);
      return shop.irAPiso(n);
    },
    /** Pasa un día del mercado → { dia, eventos: [{ icon, name, notice }] } o { error } */
    async pasarDia(pjId) {
      const shop = await this.tienda(pjId);
      if (!shop.canControlTime) return { error: 'En esta campaña los días los pasa el DM desde la Tienda.' };
      const res = await shop.advanceDays(1);
      if (res.error) return res;
      const eventos = (res.report ?? []).filter((r) => r.type === 'event-start')
        .map((r) => shop.ctx.events.get(r.eventId)).filter(Boolean)
        .map((ev) => ({ icon: ev.icon ?? '🔔', name: ev.name, notice: ev.notice ?? '' }));
      return { dia: shop.clock.day, eventos, novedades: (res.report ?? []).length };
    },
    /** Lleva la franja de la Tienda hasta la hora a la que terminó el trabajo (nunca pasa de día). */
    async alcanzarFranja(pjId, fase) {
      const shop = await this.tienda(pjId);
      if (!shop.canControlTime) return null;
      let guard = 0;
      while ((shop.clock.phaseIndex ?? 0) < fase && fase < FRANJAS.length - 1 && guard < FRANJAS.length) {
        const res = await shop.advancePhase();
        if (res.error || res.newDay) break;
        guard += 1;
      }
      return shop.clock.phaseIndex ?? 0;
    },

    /**
     * Guarda la ficha (y su copia de campaña, con eventos para el registro).
     * `publicar: false` deja la copia en línea para el siguiente guardado (los
     * pasos intermedios de una veta no la suben cada vez).
     * → { record, character, nube: 'none'|'synced'|'pending' }
     */
    async guardar(record, character, events = [], { publicar = true } = {}) {
      let next = await characters.save(record, character, { events });
      let ch = character;
      if (next.remoteMerged) ch = (await characters.open(next.id))?.character ?? character;
      let nube = 'none';
      if (next.cloud && publicar) {
        try { next = await characters.publish(next, ch); nube = 'synced'; } catch { nube = 'pending'; }
      }
      return { record: next, character: ch, nube };
    },
  };
}
