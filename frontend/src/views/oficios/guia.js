// Guía de los Oficios: cómo funciona cada uno, qué hace falta y de dónde
// salen los recursos. Las tablas se generan de los datos (si se equilibra un
// oficio editando su JSON, la guía cambia sola).
import CICLO_G from '../../data/oficios/ciclotecnia.json';
import { html, setHtml } from '../../ui/dom.js';
import { openDialog } from '../../ui/feedback.js';
import { RANGOS } from '../../domain/oficios/core/maestria.js';
import { HORAS_DIA, HORAS_MAX } from '../../domain/oficios/core/estado.js';
import { MINERIA as M, DEF as DEF_M } from '../../domain/oficios/mineria/datos.js';
import { PESCA as P, DEF as DEF_P } from '../../domain/oficios/pesca/datos.js';
import { AGRICULTURA as A, DEF as DEF_A } from '../../domain/oficios/agricultura/datos.js';
import { FRANJAS, HORA_INICIO } from '../../services/oficios.js';
import { aplicarColores, gema, signo } from './comun.js';
import { disponibles, DEFS } from './registro.js';
import { FORJA as FORJA_DATOS } from '../../domain/oficios/forja/datos.js';
import SABERES_DATOS from '../../data/oficios/forja-saberes.json';
import { CAZA as CZ, DEF as DEF_C } from '../../domain/oficios/caza/datos.js';
import { INVESTIGADOR as INV } from '../../domain/oficios/investigador/datos.js';
import { dondeSuministros, SUMINISTROS } from './alquimia/donde.js';
import { pisosQueVenden } from '../../content/lord100.js';
import ITEMS_TIENDA from '../../data/shop/items.json';
import MOLDES_GUIA from '../../data/oficios/forja-moldes.json';
import { ALQUIMIA as ALQ } from '../../domain/oficios/alquimia/datos.js';
import { GANADERO as GA, DEF as DEF_G, cdDe as cdGanado } from '../../domain/oficios/ganadero/datos.js';
import { COCINA as CO, DEF as DEF_CO, cdReceta, textoEfecto as efectoPlato } from '../../domain/oficios/cocinero/datos.js';
import { SASTRE as SA, DEF as DEF_SA } from '../../domain/oficios/sastreria/datos.js';
import { CARP as CA, DEF as DEF_CA, MADERAS_LISTA } from '../../domain/oficios/carpinteria/datos.js';
import { CONS as CN, DEF as DEF_CN, textoMateriales } from '../../domain/oficios/construccion/datos.js';
import { MEJ as MEJ_G } from '../../domain/oficios/construccion/mejoras.js';
import { DOM as DMS, cdDoma, sesionesDe } from '../../domain/oficios/domesticador/datos.js';
import { ART, producto as productoArt, cdReceta as cdArt } from '../../domain/oficios/artesania/datos.js';
import { formatCp } from '../../domain/money.js';

const po = (n) => `${Number.isInteger(n) ? n : n.toFixed(1).replace('.', ',')} PO`;

function tablaCalidades(def) {
  return html`<table class="ofi-table"><thead><tr><th>Calidad</th><th>Valor</th><th>Cómo se consigue</th></tr></thead><tbody>
    ${Object.entries(def.calidades).map(([id, c]) => html`<tr><td><b class="ofi-q" data-c="${c.color}">${c.nombre}</b></td><td>×${String(c.mult).replace('.', ',')}</td><td>${{
      pobre: 'Tiradas falladas.',
      comun: 'Tiradas acertadas.',
      fina: 'Aciertos por 5 o más (o un 20 natural).',
      excepcional: { faena: 'Al subir la calidad con una técnica cuidadosa o con un 20 natural.', mineria: 'Sólo del núcleo de una veta (Minar Yo).', pesca: 'Sólo con una picada excelente en Pescar Yo (aciertas por 10 o más, o un 20 natural).', agricultura: 'Sólo en tu huerto: planta abonada, con salud completa y una cosecha excelente (o un 20 natural).', ganadero: 'Cuidar a un animal gordo con un resultado excelente (aciertas por 10 o más, o un 20 natural).' }[def.id],
    }[id]}</td></tr>`)}
  </tbody></table>`;
}

function tablaBolsas(def) {
  return html`<ul class="ofi-list">${def.bolsas.map((b) => html`<li><b>${b.nombre}</b>: ${b.casillas} casillas${b.tienda ? ' (se compra en la Tienda)' : ' (la tienen todos)'}.</li>`)}</ul>`;
}

function tablaMaestria(esp) {
  return html`<table class="ofi-table"><thead><tr><th>Rango</th><th>Maestría</th><th>Qué da</th></tr></thead><tbody>
    ${RANGOS.map((r) => html`<tr><td><b>${r.nombre}</b></td><td>${r.xp} XP</td><td>${r.texto}</td></tr>`)}
  </tbody></table>
  <p><b>Especialidades</b> (una en Oficial, otra en Maestro y una tercera en Leyenda; son para siempre):</p>
  <ul class="ofi-list">${Object.values(esp).map((s) => html`<li>${s.icono} <b>${s.nombre}</b>: ${s.texto}</li>`)}</ul>`;
}

// ── General ───────────────────────────────────────────────────────────────

function general() {
  return html`
    <section><h3>¿Qué son los Oficios?</h3>
      <p>Trabajos de rol para los días tranquilos de tu personaje: bajar a la mina, salir a pescar… Usan <b>su ficha real</b> (atributos, competencias, PG, dinero y herramientas del inventario) y todo lo que consigue se guarda en ella.</p>
      <ol class="ofi-steps">
        <li>Elige tu personaje arriba.</li>
        <li>Entra en un oficio y elige el lugar.</li>
        <li>Juega: <b>«Yo»</b> (tú decides cada paso) o <b>«Rápido»</b> (una tirada para toda la jornada).</li>
        <li>Mira la recompensa: va sola a la <b>bolsa del oficio</b>.</li>
        <li>Vende al comprador del día o pasa lo conseguido al inventario.</li>
      </ol></section>
    <section><h3>⏳ El tiempo</h3>
      <ul class="ofi-list">
        <li>El día de trabajo empieza a las ${HORA_INICIO}:00. Tienes <b>${HORAS_DIA} horas</b>; puedes forzar hasta <b>${HORAS_MAX}</b>, pero cada hora de más pide una salvación de Constitución (CD 10 + horas de más) o quedas <b>agotado</b> (desventaja hasta el día siguiente).</li>
        <li>Los días son los del mercado de la <b>Tienda</b>: comparten el mismo reloj. Las franjas son ${FRANJAS.map((f) => `${f.icon} ${f.label.toLowerCase()} (${f.from}–${f.to % 24} h)`).join(', ')}.</li>
        <li>Al trabajar, el reloj avanza: si terminas por la tarde, en la Tienda también es la tarde (los puestos siguen sus horarios). Y si en el mercado ya es la tarde, tu día empieza a esa hora.</li>
        <li><b>🌙 Pasar el día</b> (arriba): amanece el día siguiente, recuperas las horas y el mercado avanza como con su propio botón. No cura PG.</li>
        <li>En una <b>campaña</b>, el reloj lo lleva el DM: él pasa las franjas y los días desde la Tienda.</li>
      </ul></section>
    <section><h3>🪨 Bolsas de oficio (no son la mochila)</h3>
      <ul class="ofi-list">
        <li>Cada oficio tiene su bolsa: lo que consigues entra solo, apilado y ordenado (lo más valioso primero). <b>No pesa</b>.</li>
        <li>Cada casilla guarda una pila (por ejemplo, 20 cargas de una mena o 15 peces). Las calidades no se mezclan.</li>
        <li>Si la bolsa se llena, lo que no cabe se lo queda el comprador a <b>mitad de precio</b> (nada se pierde sin avisar). Las bolsas grandes se compran en la Tienda.</li>
        <li><b>🎒 Al inventario</b>: pasa materiales a la ficha (pestaña Equipo). Allí sí pesan. <b>A la bolsa</b>: los devuelve.</li>
      </ul></section>
    <section><h3>💰 Vender</h3>
      <p>Cada día hay un comprador distinto (otra raza, personalidad y experiencia). Paga el precio de la tabla, como mucho un <b>5 % más o menos</b>. Puedes <b>regatear una vez al día</b> (Persuasión o Engaño): si aciertas mejora un poco; si fallas, baja.</p></section>
      <section><h3>✨ Inspiración y 🎯 encargos</h3>
      <p>Si tu PJ tiene <b>Inspiración</b> (se marca en la ficha), puedes <b>prepararla</b> en la tarjeta de la herramienta: la próxima tirada de oficio que falle se repite una vez y vale la nueva (también al regatear). Se gasta al usarla. En la Tienda hay el mismo botón junto al comerciante.</p>
      <p>Con <b>«Seguir un encargo»</b> eliges algo que quieras fabricar (por ahora, recetas de la Forja) y la barra te dice qué minerales te faltan según lo que tienes en tus bolsas.</p></section>
    <section><h3>🏅 Maestría</h3>
      <p>Cada oficio tiene su propia experiencia (no da PX de D&D): de <b>Novato</b> a <b>Leyenda</b>, con bonificadores y especialidades.</p></section>
    <section><h3>✦ Oficio de origen</h3>
      <p>Si tu PJ ya domina las herramientas de un oficio (herramientas de minero, aparejos de pesca, de granjero, de alfarero, de herrero…) o tiene un rasgo de ese oficio, llega con su <b>esencia</b>: su competencia cuenta en las tiradas y empieza <b>un rango de maestría más arriba</b> (un Novato cuenta como Aprendiz). Lo ves como «✦ Tu oficio de origen» en su tarjeta.</p></section>
    <section><h3>🔦 Luz y visión en la oscuridad</h3>
      <ul class="ofi-list">
        <li>Bajo tierra (Minería) y en las aguas oscuras (el abismo marino) hace falta luz.</li>
        <li>Si llevas una <b>antorcha, vela, lámpara o linterna</b> en el inventario, se usa sola. Al terminar puede gastarse y desaparecer (las velas y antorchas más a menudo; las linternas casi nunca; la luz mágica, jamás).</li>
        <li>Con <b>visión en la oscuridad</b> no necesitas luz y no gastas ninguna.</li>
        <li>A oscuras, las tiradas que dependen de la vista van con <b>desventaja</b>.</li>
      </ul></section>
    <section><h3>🎯 Práctica y campañas</h3>
      <ul class="ofi-list">
        <li><b>Práctica</b>: juegas igual, pero sin gastar horas, PG ni dinero, y sin botín ni maestría.</li>
        <li>En campaña, el DM decide en la regla «Oficios»: libres, sólo con una sesión abierta, o desactivados (sólo práctica). Cada actividad queda en el registro de la campaña.</li>
        <li>Las tiradas tienen semilla: recargar la página no cambia el resultado.</li>
      </ul></section>`;
}

// ── Minería ───────────────────────────────────────────────────────────────

function mineria() {
  return html`
    <section><h3>⛏️ En pocas palabras</h3>
      <p>Bajas por los estratos de la mina, encuentras vetas y decides cuánto arriesgar: cuanto más excavas, más sacas… y más cruje la galería.</p></section>
    <section><h3>Qué necesitas</h3>
      <ul class="ofi-list">
        <li><b>Bonificador de minería</b>: el mejor modificador entre Fuerza y Constitución + tu BC si tienes competencia con <b>herramientas de minero</b> + tu maestría.</li>
        <li><b>Prospección</b> («leer la roca»): la mejor de Percepción, Investigación, Supervivencia o herramientas de minero.</li>
        <li><b>Un pico</b> en el inventario. Su bono suma cargas y su <b>dureza</b> dice hasta qué estrato rompe bien la roca (más abajo rinde la mitad). Durabilidad 5: cada pifia (1 natural) y cada mella le anotan una muesca; con 5 se rompe (repararlo cuesta ¼ de su precio).</li>
      </ul>
      <table class="ofi-table"><thead><tr><th>Herramienta</th><th>Bono</th><th>Dureza</th><th>Precio</th></tr></thead><tbody>
        ${M.herramientas.map((h) => html`<tr><td>${h.nombre}</td><td>${signo(h.bono)}</td><td>${h.dureza} (hasta ${M.estratos[Math.min(6, h.dureza) - 1]?.id})</td><td>${h.precio ? po(h.precio) : '—'}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Herramientas de minero, picos y bolsas: en la Tienda, en el <b>Puesto de Piedra de Thrain</b>.</small></p>
      ${tablaBolsas(DEF_M)}</section>
    <section><h3>⛏️ Minar Yo: la veta</h3>
      <ol class="ofi-steps">
        <li><b>Elige estrato y piso.</b> Cada piso tiene pocas vetas (1d4): cuando se acaban, baja a otro.</li>
        <li><b>Prospecta</b> (1 hora): encuentras de 1 a 3 frentes. Con mejor tirada, más información (perfil, reservas, rasgos). Volver a buscar el mismo día en el mismo piso sube la CD en 2.</li>
        <li><b>Excava</b>: cada acción es 1 hora.
          <ul>
            <li><b>Golpe controlado</b>: d20 + B contra la CD; 1d4 + pico cargas.</li>
            <li><b>Golpe fuerte</b>: ×1,5 cargas, pero si fallas la galería pierde Estabilidad.</li>
            <li><b>Leer la roca</b>: ventaja en los 2 próximos golpes (y con un gran éxito, más reservas y un presentimiento).</li>
            <li><b>Apuntalar</b>: un entibo (${M.entibo.precioPc / 10} pp) devuelve Estabilidad.</li>
            <li><b>Seguir el instinto</b> (gratis, una vez): ventaja y, si aciertas el camino, +1 carga.</li>
            <li><b>Retirarse</b>: sales con todo.</li>
          </ul></li>
        <li><b>El núcleo</b> aparece al sacar la mitad de las reservas: es la única fuente de calidad <b>Excepcional</b>.</li>
        <li><b>Derrumbe</b>: si la Estabilidad llega a 0, recibes daño, conservas lo extraído y la veta queda sellada (desescombrarla cuesta 8 horas).</li>
      </ol>
      <p>Los frentes que no excavas quedan anotados en su piso para retomarlos otro día.</p></section>
    <section><h3>⏱️ Minar Rápido: la jornada</h3>
      <p>Eliges estrato y horas: una sola tirada (d20 + B contra la CD) decide cantidad y calidad. Nunca sale Excepcional. Con un 1 natural hay un incidente; con un 20, un hallazgo (a veces, una veta para Minar Yo).</p></section>
    <section><h3>De dónde sale cada mineral</h3>
      <table class="ofi-table"><thead><tr><th>Estrato</th><th>Pisos</th><th>CD</th><th>Minerales (precio por carga Común)</th></tr></thead><tbody>
        ${M.estratos.map((e) => html`<tr><td><b>${e.id}</b> ${e.nombre}</td><td>${e.pisos[0]}–${e.pisos[1]}</td><td>${e.cd}</td><td class="ofi-table__res">${[...new Set(e.lista)].map((id) => {
          if (M.tiradaEspecial[id]) return html`<span class="ofi-res">${M.tiradaEspecial[id].texto}</span>`;
          const m = M.minerales[id];
          return html`<span class="ofi-res">${gema(m.color, m.brillo, { size: 16, forma: m.categoria })} ${m.nombre} <small>${po(m.precio)}</small></span>`;
        })}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Una carga son unos 10 kg (${M.unidad.pesoLb} lb en el inventario). Con la progresión de Lord 100 activa, sólo se baja hasta el piso alcanzado.</small></p>
      ${tablaCalidades(DEF_M)}</section>
    <section><h3>Peligros</h3>
      <ul class="ofi-list">${M.eventos.map((e) => html`<li class="${e.bueno ? 'is-good' : ''}"><b>${e.nombre}</b>: ${e.texto}</li>`)}</ul>
      <p>Si tus PG llegan a 0, caes inconsciente y te sacan con lo que llevabas.</p></section>
    <section><h3>Maestría</h3>
      <p>Una veta da ${M.xp.vetaBase} + ${M.xp.vetaPorEstrato} × estrato (más ${M.xp.nucleo} por el núcleo y ${M.xp.agotada} si la agotas). La jornada da ${M.xp.jornadaPorHoraYEstrato} por hora y estrato.</p>
      ${tablaMaestria(M.especialidades)}</section>
    <section><h3>Afinidades de raza</h3>
      <ul class="ofi-list">${M.afinidades.map((a) => html`<li><b>${a.nombre}</b> (${a.patron.replace(/[\^$]/g, '').split('|').join(', ')}): ${a.texto}</li>`)}</ul></section>
    <section><h3>💡 Consejos</h3>
      <ul class="ofi-list">
        <li>Empieza por los estratos I y II: con un pico de minero rompes bien hasta el III.</li>
        <li>Apuntala antes de que la Estabilidad baje a 1: un derrumbe hace mucho daño en los estratos hondos.</li>
        <li>Lee la roca antes de ir al núcleo: un fallo allí desperdicia una carga Excepcional.</li>
      </ul></section>`;
}

// ── Pesca ─────────────────────────────────────────────────────────────────

function pesca() {
  return html`
    <section><h3>🎣 En pocas palabras</h3>
      <p>Eliges dónde pescar, lees el agua para que pique algo y peleas con el pez: tiras para acercarlo sin romper el sedal.</p></section>
    <section><h3>Qué necesitas</h3>
      <ul class="ofi-list">
        <li><b>Bonificador de pesca</b>: el mejor modificador entre Destreza y Sabiduría + tu BC si tienes competencia con <b>aparejos de pesca</b> + tu maestría.</li>
        <li><b>Leer el agua</b> (la picada): la mejor de Supervivencia, Naturaleza, Percepción o aparejos de pesca.</li>
        <li><b>Una caña</b> en el inventario. Su bono ayuda en la pelea y su <b>resistencia</b> dice hasta qué zona aguanta bien: más allá, el sedal soporta 2 menos de tensión (y la jornada rinde la mitad). Durabilidad 5: gana una muesca con cada pifia (1 natural) y cuando se rompe el sedal; con 5 se parte.</li>
        <li>El <b>sedal</b> aguanta ${P.sedal.base} de tensión (más con especialidades o afinidades).</li>
      </ul>
      <table class="ofi-table"><thead><tr><th>Caña</th><th>Bono</th><th>Resistencia</th><th>Precio</th></tr></thead><tbody>
        ${P.herramientas.map((h) => html`<tr><td>${h.nombre}</td><td>${signo(h.bono)}</td><td>${h.resistencia} (hasta ${P.zonas[Math.min(6, h.resistencia) - 1]?.id})</td><td>${h.precio ? po(h.precio) : '—'}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Aparejos, cañas y bolsas: en la Tienda, en el <b>Almacén de la Gaviota</b>.</small></p>
      ${tablaBolsas(DEF_P)}</section>
    <section><h3>🎣 Pescar Yo: la salida</h3>
      <ol class="ofi-steps">
        <li><b>Elige la zona</b> y sal a pescar.</li>
        <li><b>Lanza</b> (1 hora): a veces pasa algo (un chubasco, una corriente, un banco de peces…). Después, la <b>picada</b>: d20 + leer el agua contra la CD de la zona.
          <ul>
            <li>Fallas por 5 o más: no pica nada.</li>
            <li>Con un <b>1 natural</b>, a veces se engancha algo que no es un pez: casi siempre basura (una bota raída…), y muy de vez en cuando algo bueno que un anzuelo pueda enganchar (una bolsa por el cordón, un anillo por el aro…). Va a tu inventario al volver.</li>
            <li>Fallas: un pez <b>Pequeño</b>. Aciertas: <b>Normal</b>. Por 5 o más: <b>Grande</b>. Por 10 o más (o 20 natural): <b>Trofeo</b>.</li>
          </ul></li>
        <li><b>La pelea</b> (no gasta horas): el pez está lejos y tira. Cada ronda ves <b>qué hace</b>, y eso cambia qué conviene:
          <ul>
            <li>💨 <b>Corre</b>: tira fuerte y arrastra el sedal (+1 de tensión pase lo que pase). Tirar ahora es peligroso. <b>Dar sedal</b> baja la tensión 3 y lo cansa.</li>
            <li>🪨 <b>Quieto</b>: descansa. Recoger o tirar acercan 1 más. Dar sedal es un error: se aleja 2.</li>
            <li>〰️ <b>Sacude la cabeza</b>: intenta soltarse. Si el sedal queda flojo (tensión 1 o menos), puede escupir el anzuelo.</li>
            <li>😮‍💨 <b>Agotado</b>: ya no lucha; recoger tiene ventaja.</li>
          </ul>
          <ul>
            <li><b>Recoger sedal</b>: d20 + B + caña contra la CD; lo acerca 1 (+1 con un gran éxito). Tensión +1.</li>
            <li><b>Tirón fuerte</b>: lo acerca 2, pero la tensión sube 2 aunque falles (4 si el pez corre).</li>
            <li><b>Dar sedal</b>: bueno si corre; si no, el pez se aleja.</li>
            <li><b>Cortar</b>: lo dejas ir.</li>
          </ul>
          Si la tensión <b>pasa</b> de lo que aguanta el sedal, se rompe: pierdes el pez y la caña gana una muesca. Alternar tirones y sedal a ciegas pierde muchos peces: hay que leer al pez.</li>
        <li><b>Vuelve a tierra</b> cuando quieras: te llevas todo lo pescado.</li>
      </ol></section>
    <section><h3>⏱️ Pescar Rápido: la jornada</h3>
      <p>Eliges zona y horas: una tirada (d20 + B contra la CD) decide cuánto y de qué tamaño. Nunca salen Trofeos. Con un 1 natural hay un incidente; con un 20, un hallazgo (una pieza grande, un cardumen o una perla).</p></section>
    <section><h3>Qué se pesca en cada zona</h3>
      <table class="ofi-table"><thead><tr><th>Zona</th><th>CD</th><th>Especies (precio por pieza Normal · fuerza)</th></tr></thead><tbody>
        ${P.zonas.map((z) => html`<tr><td><b>${z.id}</b> ${z.nombre}<br><small class="muted">${z.barca ? 'en barca' : 'desde la orilla'}</small></td><td>${z.cd}</td><td class="ofi-table__res">${[...new Set(z.lista)].map((id) => {
          const sp = P.especies[id];
          return html`<span class="ofi-res">${gema(sp.color, sp.brillo, { size: 16, forma: sp.categoria })} ${sp.nombre} <small>${po(sp.precio)} · ${'●'.repeat(sp.fuerza)}</small></span>`;
        })}<span class="ofi-res ofi-res--rare">✦ ${P.especies[z.hallazgo].nombre} <small>(hallazgo, ${po(P.especies[z.hallazgo].precio)})</small></span>${z.especial && !z.lista.includes(z.especial) ? html`<span class="ofi-res ofi-res--rare">✦ ${P.especies[z.especial].nombre} <small>(con un 20 natural, ${po(P.especies[z.especial].precio)})</small></span>` : ''}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>En la bolsa no pesa; en el inventario, cada especie pesa lo suyo (de 0,1 lb una perla a ${P.especies['serpiente-marina'].pesoLb} lb una serpiente marina).</small></p>
      ${tablaCalidades(DEF_P)}</section>
    <section><h3>Peligros y sorpresas</h3>
      <ul class="ofi-list">${P.eventos.map((e) => html`<li class="${e.bueno ? 'is-good' : ''}"><b>${e.nombre}</b>: ${e.texto}</li>`)}</ul>
      <p>Cuanto más lejos de la orilla, más a menudo pasa algo. Si tus PG llegan a 0, caes inconsciente y te sacan del agua con lo que llevabas.</p></section>
    <section><h3>Maestría</h3>
      <p>Cada pez que sacas con la caña da ${P.xp.capturaBase} + ${P.xp.capturaPorZona} × zona (y ${P.xp.trofeo} más si es un Trofeo). La jornada da ${P.xp.jornadaPorHoraYZona} por hora y zona.</p>
      ${tablaMaestria(P.especialidades)}</section>
    <section><h3>Afinidades de raza</h3>
      <ul class="ofi-list">${P.afinidades.map((a) => html`<li><b>${a.nombre}</b> (${a.patron.split('|').join(', ')}): ${a.texto}</li>`)}</ul></section>
    <section><h3>💡 Consejos</h3>
      <ul class="ofi-list">
        <li>Mira la barra de tensión: cuando está en ámbar, <b>da sedal</b> antes de tirar.</li>
        <li>Los peces fuertes (●●●●) se cansan si les das sedal: espera a que se agoten y recoge con ventaja.</li>
        <li>Con una caña de pesca normal, quédate hasta los lagos de montaña (zona III); para el mar, mejor una de calidad o de maestro.</li>
      </ul></section>`;
}


// ── Agricultura ───────────────────────────────────────────────────────────

function agricultura() {
  return html`
    <section><h3>🌾 En pocas palabras</h3>
      <p>Tienes un huerto con parcelas. Siembras, riegas y cuidas tus plantas; crecen con los <b>días del mercado</b> y, cuando están maduras, las cosechas. También puedes ganarte un jornal en granjas ajenas.</p></section>
    <section><h3>Qué necesitas</h3>
      <ul class="ofi-list">
        <li><b>Bonificador de agricultura</b>: el mejor modificador entre Sabiduría y Constitución + tu BC si tienes competencia con <b>herramientas de granjero</b> (o jardinería/herboristería) + tu maestría.</li>
        <li><b>Cuidar plagas</b>: la mejor de Naturaleza, Supervivencia o tus herramientas.</li>
        <li><b>Aperos</b> en el inventario (azada…): su bono suma a la cosecha y su <b>nivel</b> dice hasta qué tierra rinden bien (más allá, la cosecha da la mitad).</li>
        <li><b>Dinero</b> para las semillas y el abono.</li>
        <li><b>Parcelas</b>: empiezas con ${A.parcelas.base} y ganas una por cada rango de maestría (hasta ${A.parcelas.max}).</li>
      </ul>
      <table class="ofi-table"><thead><tr><th>Aperos</th><th>Bono</th><th>Nivel</th><th>Precio</th></tr></thead><tbody>
        ${A.herramientas.map((h) => html`<tr><td>${h.nombre}</td><td>${signo(h.bono)}</td><td>${h.nivel} (hasta ${A.tierras[Math.min(6, h.nivel) - 1]?.id})</td><td>${h.precio ? po(h.precio) : '—'}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Herramientas de granjero, azadas, semillas y bolsas: en la Tienda (la Feria y la Intendencia).</small></p>
      ${tablaBolsas(DEF_A)}</section>
    <section><h3>🌱 Cultivar Yo: tu huerto</h3>
      <ol class="ofi-steps">
        <li><b>Siembra</b> (1 hora): elige una parcela libre y un cultivo. Pagas sus semillas. Al sembrar, la riegas.</li>
        <li><b>Riega</b> (1 hora para todo el huerto): cada noche, una planta que no se regó ese día pierde 1 de salud (2 con sequía). Si llueve, se riega sola.</li>
        <li><b>Cuídala</b> (1 hora cada cosa):
          <ul>
            <li><b>Desbrozar</b>: cada mata de maleza quita 1 medida a la cosecha.</li>
            <li><b>Abonar</b>: +1 medida y +1 a la tirada de la cosecha (cuesta ${A.abono.precioCpPorTierra} pc por nivel de la tierra).</li>
            <li><b>Tratar la plaga</b>: mientras haya plaga, pierde 1 de salud cada noche.</li>
          </ul></li>
        <li><b>Pasa el día</b> (🌙 arriba, o el del mercado): cada noche la planta crece un día.</li>
        <li><b>Cosecha</b> (1 hora) cuando está madura: d20 + B + aperos contra la CD de la tierra decide la calidad. Una pifia (1 natural) le anota una muesca a los aperos (durabilidad 5). La salud y la maleza deciden cuánto sacas.</li>
      </ol>
      <p>Si la salud llega a 0, la planta se marchita: arráncala para liberar la parcela.</p></section>
    <section><h3>🪴 Columnas de goteo</h3>
      <p>Desde el rango <b>Oficial</b> puedes instalar en una parcela libre un caño de barro cocido apoyado en la cerca, con agujeros a lo largo y un cántaro boca abajo que gotea. Caben muchas más plantas en el mismo trozo de tierra.</p>
      <ul class="ofi-list">${A.torre.niveles.map((n) => html`<li><b>${n.nombre}</b> (desde ${RANGOS[n.rango]?.nombre}): cosecha ×${n.mult} · ${formatCp(n.precioCp)}.</li>`)}</ul>
      <p class="muted"><small>${A.torre.nota}</small></p></section>
    <section><h3>🎒 Semillas de tu inventario</h3>
      <p>Si llevas un objeto que se llame «semilla», «simiente», «bulbo», «esqueje» o «espora», aparece al sembrar. La primera vez rellenas su ficha con lo que te diga el DM: qué planta da, de qué tipo es, si se riega, dónde se planta y su nivel (I–VI). El nivel fija la CD, los días, las medidas y el precio: la media de esa tierra.</p>
      <ul>
        <li>Sembrarla gasta 1 semilla del inventario (no cuesta dinero).</li>
        <li><b>Agua</b>: nunca hay que regarla. <b>Aire</b>: no le sale maleza. <b>«No se riega»</b>: no pierde salud por sed.</li>
        <li>La ficha se guarda: las siguientes semillas iguales ya no la preguntan (puedes corregirla con ✏️).</li>
      </ul></section>
    <section><h3>⏱️ Cultivar Rápido: el jornal</h3>
      <p>Trabajas en la tierra de otro: eliges la tierra y las horas, una tirada (d20 + B contra la CD) y te pagan en especie. Nunca sale calidad Premiada. Con un 1 natural hay un incidente; con un 20, un regalo del dueño.</p></section>
    <section><h3>Qué crece en cada tierra</h3>
      <table class="ofi-table"><thead><tr><th>Tierra</th><th>CD</th><th>Cultivos (días · medidas · PO por medida Buena · semilla)</th></tr></thead><tbody>
        ${A.tierras.map((t) => html`<tr><td><b>${t.id}</b> ${t.nombre}${t.invernadero ? html`<br><small class="muted">sin heladas</small>` : ''}</td><td>${t.cd}</td><td class="ofi-table__res">${t.lista.map((id) => {
          const c = A.cultivos[id];
          return html`<span class="ofi-res">${gema(c.color, c.brillo, { size: 16, forma: c.categoria })} ${c.nombre} <small>${c.dias} d · ${c.rendimiento} · ${po(c.precio)} · ${c.semillaCp >= 100 ? po(c.semillaCp / 100) : `${c.semillaCp} pc`}</small></span>`;
        })}</td></tr>`)}
      </tbody></table>
      ${tablaCalidades(DEF_A)}</section>
    <section><h3>Lo que pasa por la noche</h3>
      <ul class="ofi-list">${A.eventos.map((e) => html`<li class="${e.bueno ? 'is-good' : ''}"><b>${e.nombre}</b>: ${e.texto}</li>`)}</ul>
      <p>Las tierras más ricas tienen más sorpresas (buenas y malas).</p></section>
    <section><h3>Maestría</h3>
      <p>Cada cosecha da ${A.xp.cosechaBase} + ${A.xp.cosechaPorTierra} × tierra (y ${A.xp.premiada} más si es Premiada). El jornal da ${A.xp.jornadaPorHoraYTierra} por hora y tierra.</p>
      ${tablaMaestria(A.especialidades)}</section>
    <section><h3>Afinidades de raza</h3>
      <ul class="ofi-list">${A.afinidades.map((a) => html`<li><b>${a.nombre}</b> (${a.razas}): ${a.texto}</li>`)}</ul></section>
    <section><h3>💡 Consejos</h3>
      <ul class="ofi-list">
        <li>Empieza con lechugas y zanahorias: crecen en 2 días y las semillas son baratas.</li>
        <li>Riega todo antes de pasar el día: es una sola hora para todo el huerto.</li>
        <li>Abona lo caro (azafrán, mandrágora…): la calidad Premiada triplica el precio.</li>
      </ul></section>`;
}

/** Guía de un oficio de faena (Leñador, Cantera, Alfarería): sale de su tabla. */
function faena(id) {
  const def = DEFS[id];
  const c = def.cfg;
  const u = c.unidad;
  return html`
    <section><h3>${{ lenador: '🪓', cantera: '🪨', alfareria: '🏺', recolector: '🍄' }[id]} En pocas palabras</h3>
      <p>${c.$comment.replace(/PROPUESTA.*$/, '')}</p>
      <p>Trabajas en seis ${c.verbo.zonas.toLowerCase()} (I a VI), de más fácil a más difícil. Cada ${c.verbo.zona} da sus recursos; en Lord 100, además, los del piso donde estás.</p></section>
    <section><h3>Qué necesitas</h3>
      <ul class="ofi-list">
        <li><b>Bonificador del oficio</b>: el mejor modificador entre ${c.atributos.map((a) => ({ fuerza: 'Fuerza', destreza: 'Destreza', constitucion: 'Constitución', sabiduria: 'Sabiduría' }[a])).join(' y ')} + tu BC si eres competente (herramientas del oficio u oficio de origen) + tu maestría.</li>
        <li><b>${c.pericia.texto}</b>: ${c.pericia.habilidad} (o tu bonificador, si es mejor). Si aciertas, la próxima tarea a mano va con ventaja.</li>
        <li><b>Herramienta</b> en el inventario: su bono suma rendimiento y su nivel dice hasta qué ${c.verbo.zona} rinde bien (más allá, la mitad). Durabilidad 5: cada pifia le anota una muesca; con 5 se rompe.</li>
        ${c.insumos?.length ? html`<li><b>Insumos</b>: ${c.insumos.map((x) => x.texto).join(' ')}</li>` : ''}
      </ul>
      <table class="ofi-table"><thead><tr><th>Herramienta</th><th>Bono</th><th>Nivel</th><th>Precio</th></tr></thead><tbody>
        ${c.herramientas.map((h) => html`<tr><td>${h.nombre}</td><td>${signo(h.bono)}</td><td>${h.dureza}</td><td>${h.precio ? po(h.precio) : '—'}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Herramientas y bolsas: en la Tienda, en la <b>Casa de los Oficios</b>.</small></p>
      ${tablaBolsas(def)}</section>
    <section><h3>Cómo se trabaja</h3>
      <ul class="ofi-list">
        <li><b>${c.verbo.tarea}</b> (1 hora): eliges la técnica, puedes «${c.pericia.texto.toLowerCase()}» antes y ves la tirada al momento.</li>
        <li><b>${c.verbo.jornada}</b> (varias horas): una tirada para toda la jornada.</li>
        <li><b>Técnica</b>: ${Object.values(c.tecnicas).map((t) => `${t.nombre} (${t.texto.toLowerCase()})`).join(' · ')}.</li>
        <li><b>Pifia</b> (1 natural): la herramienta gana una muesca y pasa un incidente (${c.incidentes.map((x) => x.nombre.toLowerCase()).join(', ')}).</li>
        <li><b>Hallazgo</b> (20 natural): ${c.hallazgos.map((x) => x.texto.toLowerCase()).join(' o ')} En Lord 100, el hallazgo es lo único que da el recurso único del piso.</li>
      </ul></section>
    <section><h3>${c.verbo.zonas}</h3>
      <table class="ofi-table"><thead><tr><th></th><th>${c.verbo.zona[0].toUpperCase()}${c.verbo.zona.slice(1)}</th><th>CD</th><th>Recursos (PO por ${u.singular} Común)</th></tr></thead><tbody>
        ${c.zonas.map((z) => html`<tr><td>${z.id}</td><td>${z.nombre}</td><td>${z.cd}</td><td>${z.lista.map(([r]) => `${def.nombreDe(r)} ${po(def.recurso(r).precio)}`).join(' · ')}</td></tr>`)}
      </tbody></table>
      ${tablaCalidades({ ...def, id: 'faena' })}</section>
    ${c.troncos ? html`<section><h3>🌲 Troncos especiales</h3>
      <p>Además de las maderas de cada bosque, cada tala con éxito tiene una pequeña probabilidad de dar un tronco especial (el doble con un hallazgo). Si salen varios, te quedas con el más raro. En la Torre, cada tronco crece en los pisos que encajan con él y el DM puede abrirlo o cerrarlo en cada piso; fuera de la Torre son troncos raros de ver.</p>
      <table class="ofi-table"><thead><tr><th>Tronco</th><th>Por tala</th><th>Desde</th><th>PO</th></tr></thead><tbody>
        ${c.troncos.lista.map((t) => html`<tr><td>${def.nombreDe(t.recurso)}${t.haces > 1 ? ` (${t.haces} haces)` : ''}</td><td>${String(t.pct).replace('.', ',')} %</td><td>${c.zonas.find((z) => z.n === t.zonaMin)?.id ?? t.zonaMin}${t.pisoMin ? ` · piso ${t.pisoMin}+` : ''}</td><td>${po(def.recurso(t.recurso).precio)}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>Sus propiedades al usarlos en la Forja están en el 📖 Libro de materiales.</small></p></section>` : ''}
    <section><h3>Maestría</h3>${tablaMaestria(c.especialidades)}</section>`;
}

function caza() {
  return html`
    <section><h3>🏹 En pocas palabras</h3>
      <p>Dos formas de cazar: la <b>cacería</b> (presas vivas o muertas) y la <b>caza de recompensas</b> (los contratos del tablón). Todas las tiradas suman tu maestría.</p></section>
    <section><h3>🏹 Cacería</h3>
      <ol class="ofi-steps">
        <li><b>Rastrear</b> (1 hora, Supervivencia contra la CD del coto): encuentras una presa (con un éxito por 5, la sorprendes: ventaja).</li>
        <li><b>Acechar</b> (Sigilo): ventaja en el siguiente tiro. Si fallas, la presa huye… y un depredador ataca.</li>
        <li><b>Abatir</b> (el mejor de Fuerza o Destreza + competencia): carne, pieles y trofeos, además de su <b>sangre</b> y una de sus <b>partes</b> (cabeza, torso, patas, alas o cola; cada vez otra) para la Biomancia del Alquimista. Con éxito por 5, calidad Fina; con 20, Excepcional.</li>
        <li><b>Capturar viva</b> (Supervivencia, CD +2): vale más. Necesitas en el inventario un <b>lazo o cuerda</b> (presas menores), una <b>red</b> (también mayores) o una <b>trampa de caza</b> (también depredadores). Algunas bestias no se pueden capturar.</li>
        <li><b>Volver</b> cuando quieras con lo cazado. Si llegas a 0 PG, te traen de vuelta.</li>
      </ol>
      <p>En Lord 100, en el coto de tu nivel aparecen también las criaturas del piso; su dominante (👑) es la presa más dura y deja un trofeo único.</p>
      <table class="ofi-table"><thead><tr><th></th><th>Coto</th><th>CD</th><th>Presas</th></tr></thead><tbody>
        ${CZ.zonas.map((z) => html`<tr><td>${z.id}</td><td>${z.nombre}</td><td>${z.cd}</td><td>${z.presas.map((p) => `${p.icono} ${p.nombre}${p.vivo ? ` (viva ${p.vivo} PO)` : ''}`).join(' · ')}</td></tr>`)}
      </tbody></table></section>
    <section><h3>📜 Caza de recompensas</h3>
      <ol class="ofi-steps">
        <li>Cada día hay <b>tres contratos</b> en el tablón. Pagan más vivo que muerto; algunos sólo pagan vivo.</li>
        <li><b>Investigar</b> (1 hora, Investigación): pistas. Con dos pistas sabes si el buscado es culpable, si hay dudas o si lo están inculpando (no todos los «criminales» lo son: deudores, desertores, herejes…).</li>
        <li><b>Rastrear</b> (1 hora): sin pistas, con desventaja; con dos o más, con ventaja.</li>
        <li><b>Confrontar</b>: pedir la rendición (Persuasión o Intimidación), reducirlo (Atletismo), matarlo o <b>dejarlo ir</b>.</li>
        <li><b>Entregarlo</b> y cobrar. Entregar a un inocente queda anotado en tu historial.</li>
      </ol>
      <p>Pagos por zona: ${CZ.recompensas.pagos.map((x, i) => `${['I', 'II', 'III', 'IV', 'V', 'VI'][i]} ${x} PO`).join(' · ')}.</p></section>
    <section><h3>Calidades</h3>${tablaCalidades({ ...DEF_C, id: 'faena' })}</section>
    <section><h3>Maestría</h3>${tablaMaestria(CZ.especialidades)}</section>`;
}

/** Guía de la Forja (AgSt 1.60). */
function forja() {
  const F = FORJA_DATOS;
  return html`
    <section><h3>🔨 En pocas palabras</h3>
      <p>No hay recetas cerradas: <b>escribes lo que quieres fabricar</b> («unas gafas para ver de noche», «una espada de mithril +1», «unas botas mecánicas que me hagan más rápido») y la Forja lo entiende, te pregunta lo que falte y calcula la dificultad, el tiempo, las etapas, los riesgos y el valor.</p></section>
    <section><h3>Cómo se diseña</h3>
      <ol class="ofi-steps">
        <li><b>¿Qué es?</b> Una forma: gafas, botas, anillo, engranaje, reloj, cualquier arma o armadura de la Tienda… o «otra cosa» que describes (tamaño y material).</li>
        <li><b>¿Qué tipo?</b> Normal, con componentes mecánicos, especial (con un efecto) o las dos cosas.</li>
        <li><b>Función</b>: efectos de la lista (ver de noche, detectar magia, +10 pies de velocidad, resistencia, arma +1…) u «otro efecto» que escribes tú. Algunos se consiguen con un mecanismo; otros sólo con magia.</li>
        <li><b>Materiales</b> por parte: de tus bolsas (Minería, Leñador, Cantera, Caza) o del inventario. Cada material tiene dureza, peso y afinidad con la magia (el mithril pesa la mitad; el hierro rúnico o la piedra arcana bajan la CD del encantamiento).</li>
        <li><b>Magia</b>: si no lanzas conjuros, usa un grimorio, un pergamino o un encantador (tarda más).</li>
      </ol></section>
    <section><h3>Complejidad, CD y tiempo</h3>
      <table class="ofi-table"><thead><tr><th>Nivel</th><th>Desde</th><th>CD</th><th>Rango cómodo</th></tr></thead><tbody>
        ${F.niveles.map((n) => html`<tr><td>${n.nombre}</td><td>${n.desde} PC</td><td>${n.cd}</td><td>${['Novato', 'Aprendiz', 'Oficial', 'Experto', 'Maestro', 'Gran Maestro', 'Leyenda'][n.comodo]}</td></tr>`)}
      </tbody></table>
      <p>Cada nivel por encima de tu rango cómodo: <b>+${F.penalizacionNivel.cd} a la CD</b> y +${Math.round(F.penalizacionNivel.tiempo * 100)} % de tiempo. Puedes intentarlo igual.</p>
      <p>Ejemplos: gafas simples, 30 minutos · gafas con mecanismo, unas 4 horas · gafas de visión nocturna, unas 2 jornadas · una máquina compleja, unas 10 jornadas.</p></section>
    <section><h3>Cómo se forja</h3>
      <ul class="ofi-list">
        <li>Cada obra tiene sus <b>etapas</b> (una espada: preparar, calentar, martillar, templar, afilar; unas gafas: cristal, pulir lentes, montura, ajuste). Trabajas las horas que quieras de tu jornada; el resto del tiempo puedes hacer otra cosa.</li>
        <li>En cada etapa eliges el <b>método</b>: ${Object.values(F.metodos).map((m) => `${m.nombre.toLowerCase()} (${m.texto.toLowerCase()})`).join(' · ')}</li>
        <li>Al terminar la etapa se tira: atributo de la etapa + competencia con las herramientas + rango (+1 con las mejores herramientas). Éxito por 5 o 10, mejor calidad; fallo por poco, más horas; fallo, peor calidad; <b>pifia</b>: muesca en tu herramienta y material que reponer. Con dos pifias, la pieza queda inutilizable (recuperas la mitad como chatarra).</li>
        <li>Algunas etapas <b>reposan</b> días (fijar la magia).</li>
      </ul></section>
    <section><h3>🎮 Minijuegos</h3>
      <p>Al cerrar algunas etapas, antes de la tirada, puedes jugar (o tirar sin más):</p>
      <ul class="ofi-list">
        <li>🌡️ <b>Temperatura</b> (calentar, templar, fundir): para el marcador en el color justo. La zona depende del método: con cuidado, rojo cereza; arriesgado, blanco.</li>
        <li>🔨 <b>Ritmo</b> (martillar, batir, coser, canalizar la magia): cinco golpes, justo cuando el anillo toca el yunque.</li>
        <li>🎚️ <b>Calibrado</b> (pulir, calibrar, filigrana, runas): ajusta tres diales hasta que la aguja se llene, con poco tiempo.</li>
      </ul>
      <p>Resultado: ¡Perfecto! +3 · Muy bien +2 · Bien +1 · Justo +0 · Mal −1 a esa tirada. «Tirar sin minijuego» es +0, y puedes apagarlos en el Taller. Cuanto más alta la CD, más rápido y más estrecho.</p></section>
    <section><h3>Taller</h3>
      <p><b>Tu forja</b> es gratis (gasta carbón o leña; si no tienes, lo compras), pero tienes que montarla y llevar tus herramientas. <b>Una forja alquilada</b> cuesta por cada día que trabajas e incluye las herramientas.</p></section>
    <section><h3>Calidad y valor</h3>
      <table class="ofi-table"><thead><tr><th>Calidad</th><th>Valor</th><th></th></tr></thead><tbody>
        ${F.calidades.map((c) => html`<tr><td>${'★'.repeat(c.estrellas)} ${c.nombre}</td><td>×${c.mult}</td><td>${c.texto}</td></tr>`)}
      </tbody></table>
      <p>El valor sugerido suma los materiales, tu mano de obra y los efectos (nunca menos que en la Tienda); puedes cambiarlo antes de llevarte la obra. Los efectos de lo que forjas (o compras con efectos) se aplican solos a tu ficha mientras lo llevas equipado, o sintonizado si es mágico.</p></section>
    <section><h3>📚 Saberes</h3>
      <p>Cada diseño pide unos <b>saberes</b> (armas, óptica, metales exóticos, encantamiento…). Si te falta alguno puedes intentarlo igual: <b>+${SABERES_DATOS.penalizacion.cd} a la CD por saber</b> (máximo +${SABERES_DATOS.penalizacion.max}). Con un encantador no hace falta saber encantar.</p>
      <table class="ofi-table"><thead><tr><th>Rango</th><th>Saberes</th></tr></thead><tbody>
        ${['Novato', 'Aprendiz', 'Oficial', 'Experto', 'Maestro', 'Gran Maestro', 'Leyenda'].map((r, i) => html`<tr><td>${r}</td><td>${SABERES_DATOS.saberes.filter((x) => x.rango === i).map((x) => `${x.icono} ${x.nombre}`).join(' · ')}</td></tr>`)}
      </tbody></table>
      <ul class="ofi-list">
        <li>Los de <b>Novato</b> los sabe cualquiera que ya sea Novato.</li>
        <li>En la Torre, un <b>Maestro de forja</b> del Gremio enseña los de su rango o menos (Belmor, todos, con permiso del DM). Sólo puedes aprender hasta un rango por encima del tuyo.</li>
        <li>A fuerza de <b>práctica</b>: tras ${SABERES_DATOS.practica} obras terminadas que lo pedían, lo aprendes si tu rango ya llega al del saber.</li>
      </ul></section>
    <section><h3>🧱 Moldes, planos y descubrimientos</h3>
      <ul class="ofi-list">
        <li><b>Mesa de fabricación:</b> arrastra cada material de «Tus materiales» a su parte (en el móvil, tócalo y luego toca la parte) o elígelo en la lista.</li>
        <li><b>Molde:</b> herramienta que no se gasta. Si una pieza se puede fundir, eliges «A mano» o «Fundir con molde»: ${MOLDES_GUIA.fundicion.cd} a la CD y ×${MOLDES_GUIA.fundicion.tiempo} de tiempo. Cada pieza le quita durabilidad (pequeña ${MOLDES_GUIA.desgaste.pequeno}, mediana ${MOLDES_GUIA.desgaste.mediano}, grande ${MOLDES_GUIA.desgaste.grande}, extraordinaria ${MOLDES_GUIA.desgaste.extraordinario}); sin durabilidad no se usa hasta repararlo (📚 Biblioteca, 1 h, Destreza).</li>
        <li>La durabilidad sale del material del molde: ${Object.entries(MOLDES_GUIA.nombresMaterial).map(([k, n]) => `${n} ${MOLDES_GUIA.durabilidad[k]}`).join(' · ')}. Los comunes y poco comunes se compran en la Casa de los Oficios; todos se fabrican en la Forja («molde de daga»…).</li>
        <li><b>Plano:</b> un conocimiento. Se estudia en la Biblioteca (1 h, con el rango que pida su rareza) y el papel se consume; aunque vendas el molde, lo sigues sabiendo. Lo de siempre no pide plano: sólo los moldes raros o mejores y las recetas especiales (hacha rúnica enana, coraza dracónica, astrolabio celestial).</li>
        <li><b>Dos ramas:</b> ⚒️ herrería pesada (armas, armaduras, herramientas, moldes) y 💍 herrería delicada (joyas, óptica, mecanismos y 🔩 ajustar el cuerpo de Forjados y Autómatas). Es el mismo oficio y el mismo rango.</li>
        <li><b>Material:</b> el de la primera parte da virtudes y defectos (✦/⚠️) que la ficha aplica sola con el objeto equipado: más o menos daño, ataque, CA, iniciativa, velocidad, resistencias…</li>
        <li><b>⚙️ Armamentística:</b> armas de fuego (de la pistola de chispa al lanzacohetes; las más fuertes piden metal duro o raro), armaduras mecánicas, la <b>Polvorería</b> (pólvora negra con salitre, carbón y azufre en un bol de piedra; la blanca, con lino, salitre, azufre y resina en un bol de piedra noble) y la <b>Cartuchería</b> (balas por calibre con plomo, cobre y la pólvora). Minijuegos: dosificar la mezcla y montar el cartucho. Aquí está también el Manual de armas de fuego.</li>
        <li><b>♻️ Deshuesadero:</b> desarma armas, armaduras, munición y moldes que no uses (1 h, Fuerza o Juego de Manos). Recuperas parte de su material en tus bolsas: más cuanto mejor la tirada; con un 1 se rompe sin sacar nada.</li>
        <li><b>Descubrimientos:</b> la primera vez que haces una forma con un material queda registrada; algunas combinaciones (con buena calidad) te enseñan un plano. La Biblioteca da pistas.</li>
      </ul></section>
    <section><h3>💰 Vender y el DM</h3>
      <ul class="ofi-list">
        <li><b>Vender</b> (pestaña Obras): cada día atiende un comprador distinto. Paga el ${Math.round(FORJA_DATOS.venta.factor * 100)} % del valor <b>sugerido</b> según la calidad (no del que escribiste a mano), ±5 % según quién sea. Puedes regatear una vez al día (Persuasión o Engaño).</li>
        <li><b>Efectos inventados</b> («otro efecto»): el DM tiene que aprobarlos antes de forjar, y fija su rareza (que decide la dificultad, el tiempo y el valor). Se piden desde el diseño; el DM los ve en la Tienda → 🌍 Mundo → 🔨 Forja.</li>
        <li>El DM también puede cambiar el precio de la forja alquilada y el ritmo del trabajo de su mundo.</li>
        <li>Los objetos que forjas o compras con efectos (también algunos mágicos de la Tienda, como el Anillo de protección) los aplican solos a la ficha mientras los llevas equipados, o sintonizados si lo piden. Los bonos a la CA se muestran junto a tu CA.</li>
      </ul></section>
    <section><h3>Rango inicial</h3>
      <p>Enanos, Artífices y quien tenga un trasfondo o herramientas de herrero empiezan como <b>Novato</b>. Los demás, <b>Sin formación</b>: practicando (${F.sinFormacion.xpNovato} XP) o con un Maestro llegan a Novato. En la Torre, la Herrería se aprende con un Maestro del Gremio.</p></section>`;
}

/** Guía del Investigador (AgSt 1.81). */
function investigador() {
  const t = INV.tabla;
  return html`
    <section><h3>🔎 En pocas palabras</h3>
      <p>Una vez al día, el investigador rebusca donde está: en la Torre, en una zona del piso; fuera de ella, en uno de seis lugares (de Camino a Lugar olvidado). Tira <b>Investigación</b> o <b>Percepción</b> (las de tu ficha, más la maestría del oficio) contra la CD del lugar. Gasta ${INV.horas} horas de tu jornada.</p>
      <p>La <b>lupa</b> da ventaja en Investigación y el <b>catalejo</b> en Percepción.</p></section>
    <section><h3>Qué puede pasar</h3>
      <table class="ofi-table"><thead><tr><th>Tirada</th><th>Resultado</th></tr></thead><tbody>
        <tr><td>1 natural</td><td>${INV.incidentes.map((i) => i.nombre).join(', ')}.</td></tr>
        <tr><td>Fallo</td><td>Nada que valga la pena.</td></tr>
        <tr><td>Éxito</td><td>1d6: ${t.chatarra[0]}–${t.chatarra[1]} chatarra o curiosidades (se venden al Anticuario); ${t.rumor[0]}–${t.rumor[1]} un rumor, que puede ser falso.</td></tr>
        <tr><td>Éxito por ${t.relevante.margen} o más</td><td>Además, con ${t.relevante.d6}–6 en 1d6: algo <b>relevante</b>.</td></tr>
        <tr><td>20 natural</td><td>Siempre algo relevante.</td></tr>
      </tbody></table></section>
    <section><h3>Hallazgos relevantes</h3>
      <p>${Object.values(INV.relevantes).map((r) => `${r.icono} ${r.nombre}`).join(' · ')}.</p>
      <p>Llegan con un texto genérico a la <b>bandeja del DM</b> (Tienda → 🔎 Hallazgos). El DM decide si es real y qué es, si era poca cosa o si no había nada. Lo verás en tu diario de investigación.</p></section>
    <section><h3>Lugares fuera de la Torre</h3>
      <table class="ofi-table"><thead><tr><th>Lugar</th><th>CD</th><th>Qué suele salir</th></tr></thead><tbody>
        ${INV.zonas.map((z) => html`<tr><td>${z.id} · ${z.nombre}</td><td>${z.cd}</td><td>${z.lista.map(([id]) => INV.recursos[id].nombre).join(', ')}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>En la Torre, la CD sube con el piso: pisos ${INV.torre.tramos.map(([desde, n], i) => `${desde}${INV.torre.tramos[i + 1] ? `–${INV.torre.tramos[i + 1][0] - 1}` : '+'}: CD ${INV.zonas[n - 1].cd}`).join(' · ')}.</small></p></section>
    <section><h3>Maestría</h3>${tablaMaestria(INV.especialidades)}</section>`;
}

/** Guía del Alquimista (AgSt 1.84, fase E1). */
function alquimia(app = null) {
  const E = ALQ.esencias;
  const fam = (id) => ALQ.familias[id];
  return html`
    <section><h3>⚗️ En pocas palabras</h3>
      <p>El alquimista trabaja en dos pasos. Primero <b>extrae</b> la esencia de un ingrediente y la guarda en un <b>frasco</b>. Después <b>prepara</b> recetas con frascos: una receta pide esencias, no ingredientes concretos, así que sirve cualquier cosa que tenga esa esencia.</p>
      <p>Necesitas <b>suministros de alquimista</b> y un <b>laboratorio</b>: el tuyo (se compra en la Casa de los Oficios) o la mesa del boticario, que se alquila por día (${(ALQ.laboratorio.alquilado.cpPorDia / 100).toString().replace('.', ',')} po).</p>
      <p>Tiras INT + competencia con los suministros + maestría + la calidad de tus suministros.</p></section>
    ${sinSuministros(app)}
    <section><h3>🧪 Extraer (1 hora)</h3>
      <p>Gasta 1 unidad del ingrediente. CD ${ALQ.extraer.cdBase} + ${ALQ.extraer.cdPorNivel} por cada nivel del ingrediente (los caros cuestan más).</p>
      <table class="ofi-table"><thead><tr><th>Tirada</th><th>Frasco</th></tr></thead><tbody>
        <tr><td>1 natural o fallo por 5+</td><td>Nada (con un 1, un accidente)</td></tr>
        <tr><td>Fallo por menos</td><td>Turbio</td></tr>
        <tr><td>Éxito</td><td>La calidad del ingrediente (Pobre → Turbia, Común → Común, Fina → Pura, Excepcional → Perfecta)</td></tr>
        <tr><td>Éxito por 10+ o 20 natural</td><td>Un grado mejor (nunca más de un grado)</td></tr>
      </tbody></table>
      <p>Esencias: ${Object.values(E).map((e) => `${e.icono} ${e.nombre}`).join(' · ')}. El 📖 Libro de materiales dice qué esencias tiene cada ingrediente.</p></section>
    <section><h3>📜 Preparar</h3>
      <p>Elige receta y tanda (más dosis a la vez según tu rango: ${ALQ.tanda.slice(0, 4).join(', ')}…). En la mesa trabajas como mucho ${ALQ.preparar.horasMax} h; cada dosis de más suma un ${Math.round(ALQ.preparar.tandaHoras * 100)} %. Se usan primero tus frascos más puros.</p>
      <ol class="ofi-steps">
        <li><b>Reactivos:</b> pagas el ${Math.round(ALQ.preparar.reactivos * 100)} % del valor de una poción Común por dosis (sales, aceites, vidrio). Se pagan al empezar, salga bien o mal.</li>
        <li><b>Alambique:</b> si la mezcla sale bien, reposa en un alambique. Cuantos más días vale la tanda, más reposa: ${(ALQ.preparar.cpPorDia / 100).toString().replace('.', ',')} po de valor por día (+${Math.round(ALQ.preparar.porRango * 100)} % por cada rango), hasta ${ALQ.preparar.reposoMax} días. Tienes ${ALQ.preparar.alambiques.alquilado} alambique con la mesa alquilada y ${ALQ.preparar.alambiques.propio} con laboratorio propio.</li>
        <li><b>Embotellar:</b> cuando llega el día, pulsa 🍶 Embotellar en el laboratorio y las pociones pasan al inventario. No hace falta estar en el laboratorio ese día.</li>
      </ol>
      <p>Calidad: ${ALQ.calidades.map((c) => c.nombre).join(' · ')}. Éxito = Común; +1 por éxito por 5 y por 10; frascos casi todos Perfectos suman 1 y frascos Turbios restan 1. Fallar por poco da pociones Flojas; fallar por 5 o más pierde los frascos. Obra maestra: desde Experto o con un 20.</p>
      <table class="ofi-table"><thead><tr><th>Receta</th><th>Esencias</th><th>CD</th><th>Tiempo</th><th>Rango</th></tr></thead><tbody>
        ${ALQ.recetas.map((r) => html`<tr><td>${fam(r.familia).icono} ${r.nombre}${r.inicial ? ' ✦' : ''}</td><td>${r.esencias.map((e) => E[e].nombre).join(' + ')}${r.vital ? ' + 🩸 esencia vital' : ''}</td><td>${r.cd}</td><td>${r.horas} h</td><td>${RANGOS[r.rango].nombre}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>✦ = la sabes desde el principio. Las demás se aprenden experimentando, estudiando recetarios o con un Maestro alquimista.</small></p></section>
    <section><h3>🔬 Experimentar (1 hora)</h3>
      <p>Pon 2 frascos (3 desde Oficial) en la mesa y tira contra CD ${ALQ.experimentar.cd}. Si la mezcla es una receta que no conoces y aciertas, la aprendes y te sale una dosis. Si no es nada, pierdes los frascos y la app recuerda que ya la probaste. Con un 1 (o fallando por 5 en una mezcla inútil), un accidente: ${ALQ.accidentes.map((a) => a.nombre.toLowerCase()).join(', ')}.</p></section>
    <section><h3>📚 Aprender recetas</h3>
      <p>Además de experimentar, puedes aprenderlas de cuatro formas. En todas aprendes recetas de hasta <b>un rango por encima del tuyo</b>; para prepararlas necesitas llegar a su rango.</p>
      <ul>
        <li><b>Recetarios</b> (Casa de los Oficios, grupo ⚗️ Alquimista): se estudian ${ALQ.ensenanza.estudiar.horas} h en el Recetario y el libro no se gasta. ${ALQ.recetarios.map((l) => `${l.icono} ${l.nombre}`).join(' · ')}.</li>
        <li><b>Maestro alquimista</b> (Torre): hay uno en el Gremio de cada piso. Cobra por receta o pide un favor o ver una poción tuya; en esos casos decide el DM. La alquimia no necesita maestro para empezar.</li>
        <li><b>El DM</b> puede enseñarte una receta desde sus herramientas de campaña.</li>
        <li><b>Recetas inventadas</b>: propón nombre, ${ALQ.inventadas.esencias[0]}–${ALQ.inventadas.esencias[1]} esencias y efecto. El DM la aprueba y fija rango, CD, tiempo y valor. Sólo la sabes tú; puedes copiarla en una hoja de papel o pergamino (${ALQ.ensenanza.copiar.horas} h) y dársela a otro alquimista, que la estudia. También pueden descubrirla experimentando con la misma mezcla.</li>
      </ul></section>
    <section><h3>🧬 Biomancia: crear vida</h3>
      <p>Desde <b>${RANGOS[ALQ.biomancia.rangoMinimo].nombre}</b> y sólo si el DM la activó (Tienda → 🌍 Mundo → ⚗️ Alquimia). Siempre pasa por el DM dos veces: al empezar y al nacer.</p>
      <ol class="ofi-steps">
        <li><b>Materiales:</b> cada presa que abates en la Caza deja su <b>sangre</b> y una <b>parte</b>. De la sangre se extrae su <b>esencia vital</b> en 🧪 Extraer (CD +${ALQ.biomancia.cdVital}). <b>Caduca a los ${ALQ.biomancia.caducidad} días</b>: la Estantería te avisa y se gastan primero las más viejas. Al caducar se convierte en un <b>🫙 frasco de esencia caducada</b>: ya no sirve para la Biomancia, pero se guarda para otros experimentos.</li>
        <li><b>Diseño</b> (mesa 🧬 Biomancia): cabeza, torso y patas obligatorios; alas y cola opcionales; y de 1 a ${Math.max(...ALQ.biomancia.vitalesMax)} esencias vitales según tu rango. Las características salen de las especies (el torso pesa el doble) ±2; PG y CA del torso; velocidad de las patas; vuelo de las alas. Las habilidades salen del repertorio de las esencias vitales.</li>
        <li><b>Inestabilidad:</b> especies distintas, partes exóticas (grifo, osolechuza, ankheg, wyvern, basilisco, mamut, dominantes), varias esencias vitales o tamaños que no encajan. CD = ${ALQ.biomancia.cdBase} + inestabilidad. Si el VD pasa tu tope (Experto 1/4, Maestro 1, Gran Maestro 2), tiras con desventaja.</li>
        <li><b>El DM aprueba</b> el proyecto. Lo empiezas (${ALQ.biomancia.horas} h, gasta las piezas) y esperas la gestación (días).</li>
        <li><b>Nace:</b> con éxito, mansa contigo (con poco margen, con un defecto) y con 1 a 5 habilidades (6 si sale perfecta). El DM la revisa, la guarda en su Homebrew y la recibes como <b>vínculo</b>. Fallando por poco, no nace. Fallando por 5 o con un 1: una <b>abominación</b> hostil que el DM puede guardar como enemigo.</li>
      </ol>
      </section>
    <section><h3>🩹 Modificar: mutágenos e injertos</h3>
      <p><b>Mutágenos</b> (temporales, desde ${RANGOS[3].nombre}): recetas de la familia 🧬 que piden además una <b>esencia vital</b> por dosis. Se beben y duran horas: ${ALQ.recetas.filter((r) => r.familia === 'mutageno').map((r) => r.nombre.replace('Mutágeno de ', '')).join(', ')}.</p>
      <p><b>Injertos</b> (permanentes, desde ${RANGOS[ALQ.modificar.rangoMinimo].nombre}, con la Biomancia activa): gastan una parte de presa del hueco que piden y una esencia vital. CD ${ALQ.modificar.cdBase} (+${ALQ.modificar.cdPorRango} los de ${RANGOS[5].nombre}, +${ALQ.modificar.cdExotico} si la presa es exótica), ${ALQ.modificar.horas} h.</p>
      <ul>${ALQ.modificar.injertos.map((x) => html`<li><b>${x.nombre}</b> (${ALQ.biomancia.huecos[x.hueco].nombre.toLowerCase()}${x.rango > ALQ.modificar.rangoMinimo ? `, ${RANGOS[x.rango].nombre}` : ''}): ${x.texto}</li>`)}</ul>
      <p>Se hacen <b>a ti</b>, a uno de tus <b>vínculos</b> o a <b>otro PJ</b>: la oferta aparece en la pantalla de Oficios de los demás y quien la acepta da su consentimiento. Siempre pasa por el DM. Lo permanente trae siempre un <b>efecto secundario</b> (sale al azar; el DM puede cambiarlo): ${ALQ.modificar.secundarios.map((x) => x.n.toLowerCase()).join(', ')}. Queda en la ficha como un <b>Rasgo</b> con sus efectos.</p>
      <p>Si falla, se pierden las piezas; fallando por 5 o con un 1, el cuerpo lo rechaza (2d6 de daño si te lo hacías a ti).</p>
      <p class="muted"><small>Experimentar con seres inteligentes: lo decide el DM más adelante.</small></p></section>
    <section><h3>Maestría</h3>${tablaMaestria(ALQ.especialidades)}</section>`;
}

/** Alquimista: qué pasa sin suministros y dónde se compran (AgSt 1.86). */
function sinSuministros(app) {
  const d = dondeSuministros(app?.state?.ctx ?? null);
  const torre = pisosQueVenden(SUMINISTROS);
  return html`<section><h3>🧰 Si no tienes suministros de alquimista</h3>
    <p>Sin ellos <b>no puedes extraer, preparar ni experimentar</b> de verdad. Sí puedes usar <b>🎯 Práctica</b> (no gasta ni da nada), <b>estudiar recetarios</b>, <b>inventar recetas</b> y aprender recetas de un Maestro.</p>
    <p><b>Dónde se compran</b> (${(ITEM_SUMINISTROS?.price ?? 5000) / 100} po):</p>
    <ul>
      <li><b>Fuera de la Torre:</b> Casa de los Oficios (grupo ⚗️ Alquimista) y Gabinete de Curiosidades Arcanas.</li>
      <li><b>En la Torre:</b> en la tienda «Suministros de oficios» de los pisos ${torre.join(', ')}.${d.torre ? html` <b>El más cercano a ti: piso ${d.cercano}.</b>` : ''}</li>
    </ul>
    <p class="muted"><small>Si están agotados, vuelven a llegar con los días. Con suministros de calidad o de maestro tiras con +1 o +2.</small></p></section>`;
}

const ITEM_SUMINISTROS = (ITEMS_TIENDA.items ?? ITEMS_TIENDA).find((x) => x.id === SUMINISTROS);
function ciclotecnia() {
  return html`
    <section><h3>⭕ En pocas palabras</h3>
      <p>La Ciclotecnia construye estructuras mágicas con <b>círculos dentro de círculos</b>. Los círculos no son hechizos: ordenan, dirigen y controlan energía. No hace falta ser mago para trazarlos.</p>
      <p>Cada círculo se ve sólo con su carácter y nadie te dice qué hace: se aprende probando. Lo que un trazo bien hecho te enseña queda en «📘 Tu Guía».</p>
      <p>Todo el mundo conoce los <b>diseños cotidianos</b> (lavar y secar la ropa, encender fuego, iluminar…): no dan poder, sirven para el día a día y se llevan a la Mesa desde tu Guía. Otros diseños, más poderosos, esperan a ser descubiertos: cientos, de simples a complejos.</p>
      <p>🔒 Algunos círculos no aparecen en la lista hasta que descubres cierta cantidad de diseños (${CICLO_G.circulos.filter((c) => c.requiere).map((c) => c.requiere).join(', ')}).</p>
      <p>🧙 En «📘 Tu Guía», ${CICLO_G.maestro.nombre} vende guías: cada una explica un grupo de círculos, que quedan como aprendidos sin tener que probarlos.</p></section>
    <section><h3>📐 La Mesa</h3>
      <ol class="ofi-steps">
        <li>Elige un <b>Tema base</b> (ᛝ Creación o ᚺ Destrucción) y tócalo en la hoja: es el círculo grande, el que ejecuta todo.</li>
        <li>Enchufa un <b>ᛚ Canal</b> al base: es la única entrada de la energía. Sin Canal no entra nada; con dos o más, el base no la sostiene.</li>
        <li>Elige otros círculos de la lista y tócalos en un hueco «+»: en el <b>centro</b>, <b>sobre la línea</b> (Externo) o <b>dentro</b> (Interno). Ningún círculo tiene un lugar fijo: ser Externo o Interno es sólo su relación con el círculo que lo contiene. Tocar un círculo de la hoja con otro elegido se lo pone donde diga «Al tocar un círculo».</li>
        <li><b>Niveles</b>: base → círculo → círculo 2. Al círculo 2 sólo se le pueden montar círculos sobre su línea, y ahí se termina.</li>
        <li>ᛰ <b>Mejora</b> amplía el círculo donde la pongas con un anillo más: le hace sitio.</li>
        <li>ᛥ <b>Posición</b> lleva una dirección (ᛥ+ᛋ adelante, ᛥ+ᚣ arriba…) y no ocupa lugar.</li>
        <li><b>Carreteras</b>: ᛖ Conectar, ᛠ Puente, ᛣ Direccional, ᛩ Condicional y ᛡ Desconectar no son círculos. Elige una, toca el círculo de donde sale y después el círculo al que llega (el carácter del base también vale). Una Condicional pasa sólo cuando se cumple algo de la propia hoja: tócala para elegir qué.</li>
        <li>Toca un círculo de la hoja para verlo con la 🔍 <b>lupa</b>: ahí se ven y se tocan los círculos pequeños. Tocar una carretera permite quitarla.</li>
        <li>La hoja de borrador es gratis. Desde la lupa puedes mover un círculo antes o después, o quitarlo.</li>
      </ol></section>
    <section><h3>🔗 Diagramar</h3>
      <p>Cuando otro círculo completo encaja con el de la Mesa, aparece <b>«🔗 Diagramar»</b> arriba, junto a «⚡ Ver la energía». El círculo diagramado se <b>apoya sobre un Externo</b> del de la Mesa (o de otro diagramado) y recibe por ahí la energía, cuando ese Externo se activa.</p>
      <ul>
        <li>Encaja si tiene su propio Tema y un ᛚ Canal, y si queda algún Externo libre donde apoyarlo. Si no encaja, se puede armar para que encaje.</li>
        <li>La unión: ᛖ Conectar y ᛣ Direccional le pasan la energía y las funciones; ᛠ Puente, sólo la energía.</li>
        <li>Salen de tus grimorios o de los diseños de tu Guía. Se pueden diagramar todos los que quieras, uno sobre otro, y se prueban juntos: cuesta lo de todos y la CD de Trazar sube con cada uno.</li>
        <li>Diagramar mal tampoco tiene techo: en un diagrama grande, un fallo corre por las uniones y lo arrastra todo.</li>
      </ul></section>
    <section><h3>⭕ Probar</h3>
      <p>La energía entra por el Canal y recorre la hoja <b>pulso a pulso</b>: cada círculo se energiza, junta lo que necesita y se activa en su momento. El Tema base se activa último, cuando la energía vuelve a él. Si algo no recibe energía, no le alcanza o se activa antes de tiempo, la hoja no funciona.</p>
      <p>Probar gasta: <b>1 hora cada ${CICLO_G.costos.circulosPorHora} círculos</b>, <b>1 tinta arcana cada ${CICLO_G.costos.circulosPorTinta}</b>, el <b>soporte</b> (hoja de papel o pergamino) y <b>energía</b>: más cuanto más pide la hoja. La energía sale de un espacio de conjuro (de nivel igual o mayor), de la Energía del Taller del Ingeniero o de Canalizar Divinidad (un uso cada 3 unidades). El maná oscuro no sirve.</p>
      <p>Tiras dos veces con la mejor de <b>Inteligencia o Sabiduría</b> (más tu competencia con útiles de calígrafo o de cartógrafo, si los llevas): <b>Trazar</b> (si fallas, el trazo sale mal y no sabes si el diseño era bueno) y, si no funciona, <b>Entender el fallo</b> (si aciertas, ves qué tipo de fallo fue y <b>por qué</b>). Poner piezas al azar, sin sentido, sube mucho la CD de Trazar.</p>
      <p>Un mismo diseño funciona siempre igual, lo trace quien lo trace: tu rango sólo ayuda a trazar y a entender.</p>
      <table class="ofi-table"><thead><tr><th>Fallo</th><th>Qué pasa</th></tr></thead><tbody>
        ${Object.values(CICLO_G.fallos).map((f) => html`<tr><td>${f.icono} ${f.nombre}</td><td>${f.texto}</td></tr>`)}
      </tbody></table>
      <p>Un fallo catastrófico destruye el soporte, se lleva la energía y te hace daño. Si la hoja «reacciona de forma extraña», el DM decide qué pasó.</p></section>
    <section><h3>📖 El grimorio</h3>
      <p>Al entrar recibes el <b>Grimorio I</b>: ${CICLO_G.grimorio.paginas} páginas con dos secciones, <b>Fracasos</b> y <b>Éxitos</b>. Después de cada intento eliges si anotarlo (con nombre y notas). Lo que no anotes se pierde.</p>
      <p>Al entrar al oficio recibes de regalo el <b>Grimorio de lo cotidiano</b>, con los diseños que conoce todo el mundo. Cada diseño que descubres se escribe solo como página de Éxitos en tu grimorio.</p>
      <p>Lleno, se guarda en tu inventario (en la ficha: «📖 Abrir»). Compra otro en la Tienda para seguir. Puedes <b>mover</b> páginas de un grimorio a otro (liberan sitio) o <b>copiarlas</b> (gasta tinta arcana).</p>
      <p>Lo que funciona queda en su soporte como un objeto de tu inventario, con su efecto si se conoce. Si nadie sabe qué hace, el DM te lo dirá.</p></section>
    <section><h3>⭕ Usar lo trazado</h3>
      <ul>
        ${CICLO_G.soportes.map((s) => html`<li><b>${s.nombre}</b>: ${s.texto}</li>`)}
      </ul>
      <p>Una página de Éxitos se puede <b>pasar a un soporte</b> desde el Grimorio («📜 Pasar a»): se copia sin tirada, gasta el soporte y la tinta, y va a tu inventario. Se usan con «⭕ Usar» en el inventario de la ficha (los cristales, con «⚡ Recargar»). La energía sale de un <b>Cristal energizador</b> (Tienda; se recarga con las otras fuentes), de un espacio de conjuro, de la Energía del Taller o de Canalizar Divinidad. Un tatuaje o un lugar fijo no se pueden dar ni vender.</p></section>`;
}

function ganadero() {
  const usos = { montura: '🐎 montura', guardian: '🛡️ guardián', companero: '🐾 compañero' };
  const prods = (e) => e.productos.map((p) => `${GA.recursos[p.recurso].nombre.toLowerCase()} (${p.n}${p.cada === 1 ? ' al día' : ` cada ${p.cada} días`})`).join(', ') || '—';
  const fila = (e) => html`<tr><td>${e.icono} <b>${e.nombre}</b>${e.uso ? html`<br><small class="muted">${usos[e.uso]}</small>` : ''}</td><td>${e.lugares}</td><td>${e.comida || '—'}</td><td>${cdGanado(e)}</td><td>${po(e.precio)}</td><td><small>${prods(e)}</small></td><td><small>${e.cria ? `${e.cria.gestacion} días · ${e.cria.camada[0]}–${e.cria.camada[1]} · adulto en ${e.cria.crece}` : '—'}</small></td></tr>`;
  const cabecera = html`<thead><tr><th>Animal</th><th>Lugares</th><th>Raciones/día</th><th>CD</th><th>Precio</th><th>Produce</th><th>Crías</th></tr></thead>`;
  return html`
    <section><h3>🐄 En pocas palabras</h3>
      <p>Tienes un <b>corral</b> en tu terreno. Compras animales al <b>Tratante de ganado</b>, les das de comer y los cuidas; viven con los <b>días del mercado</b> y, bien atendidos, dan leche, huevos, lana, miel… que <b>recoges</b> y van a tu ${DEF_G.bolsas[0].nombre.toLowerCase()}. También puedes engordarlos y venderlos vivos, o sacrificarlos.</p>
      <p>En el mapa del terreno ves a cada animal como un puntito de su color. Los que están en el corral se quedan dentro de su cerca; los <b>sueltos</b> pastan por todo el terreno.</p></section>
    <section><h3>Qué necesitas</h3>
      <ul class="ofi-list">
        <li><b>Bonificador para cuidar</b>: tu <b>Trato con animales</b> (o Sabiduría + BC si es tu oficio de origen) + tu maestría.</li>
        <li><b>Lugares</b>: tu corral tiene ${GA.corral.lugares} (un animal grande ocupa más).</li>
        <li><b>Forraje</b>: ${GA.forraje.nota}</li>
        <li><b>Dinero</b> para los animales y el forraje.</li>
      </ul>
      ${tablaBolsas(DEF_G)}</section>
    <section><h3>📅 Cada día (1 hora cada cosa)</h3>
      <ol class="ofi-steps">
        <li><b>Alimentar</b>: gasta las raciones de los que aún no comieron hoy.</li>
        <li><b>Cuidar</b>: una tirada (d20 + tu bonificador) para todos los que no cuidaste hoy; cada animal tiene su CD. El cuidado los deja atendidos ${GA.cuidado.dura} días. Si aciertas, engordan, se curan si estaban enfermos y lo próximo que den sale mejor (aciertas por 5: Selecta). Con un 1 natural te llevas una coz o un picotazo.</li>
        <li><b>Recoger</b>: lo que produjeron va a la despensa. Cada animal guarda hasta ${GA.pendienteMax} tandas sin recoger.</li>
        <li><b>Pasa el día</b> (🌙 arriba, o el del mercado).</li>
      </ol></section>
    <section><h3>⚠️ El descuido</h3>
      <p>Cada noche que un animal no comió o no está atendido suma descuido (y si no comió, adelgaza):</p>
      <ul class="ofi-list">
        <li><b>${GA.descuido.sinProducir} noche</b>: deja de producir.</li>
        <li><b>${GA.descuido.enfermo} noches</b>: enferma. Sólo se cura cuidándolo con éxito; enfermo no produce y lo que tenga sale Pobre.</li>
        <li><b>${GA.descuido.perdida} noches</b>: cada noche puede morir o escaparse.</li>
      </ul>
      <p><b>Sueltos</b>: los que pastan comen la mitad. Bien atendidos no se van; pero si un suelto pasa la noche con hambre o sin atender y no hay un guardián (un perro, lobo o huargo domado en tu Campo del Domesticador), puede escaparse (1 en ${GA.descuido.escapeSuelto}).</p></section>
    <section><h3>💰 El Tratante de ganado</h3>
      <p>Vende los animales de donde estás. En Agarias, según la región de tu granja; en Lord 100, sólo las criaturas criables de los biomas del piso (si el piso no tiene ninguna, no vende animales). Te compra los vivos según lo gordos que estén (×${GA.gordura.venta.map((x) => String(x).replace('.', ',')).join(' / ×')}; la mitad si están enfermos). Sacrificar (1 hora) da sus partes: más carne cuanto más gordo.</p></section>
    <section><h3>🐣 Crías</h3>
      <p>${GA.crias.nota} La preñez dura unos días según la especie; al parir nacen entre una y varias crías (ves cuántas en la tabla de abajo). Al comprar eliges si quieres <b>♀ hembra</b> o <b>♂ macho</b>.</p>
      <ul class="ofi-list">
        <li>Una <b>cría</b> ocupa la mitad de lugares, come la mitad, no produce ni cría, vale la mitad y crece en unos días.</li>
        <li>Si al parir no hay lugar en el corral, la madre espera hasta que lo haya; las crías que no caben no sobreviven.</li>
        <li>Las colmenas no crían en el corral.</li>
      </ul></section>
    <section><h3>🎒 De tus otros oficios</h3>
      <ul class="ofi-list">
        <li><b>Caza</b>: un animal cazado vivo que se pueda criar (cabras, jabalíes, lobos, osos, grifos…) puede ir de tu morral al corral. Llega flaco, sin comer y sin atender: ocúpate de él ese día.</li>
        <li><b>Agricultura</b>: las hortalizas y cereales de tu bolsa de cosecha van al pajar. Cada medida da tantas raciones como pc vale.</li>
        <li><b>Tienda</b>: cada «Forraje (1 día)» del inventario da ${GA.fuentesForraje.tienda} raciones.</li>
        <li><b>Criaturas</b>: un animal adulto puede irse contigo a «Criaturas» de tu ficha (montura, compañero o mascota), con su bloque de estadísticas. No vuelve al corral.</li>
        <li><b>Forja</b>: el cuero, el pelaje, las escamas y la quitina de tus animales sirven como material.</li>
        <li><b>Alquimia</b>: venenos, miel, jalea real, seda, escamas y plumas raras dan esencias.</li>
      </ul></section>
    <section><h3>🌲 Crías salvajes</h3>
      <p>Puedes robar una cría a las criaturas salvajes de donde estás (las mismas que vende el Tratante y que crían). Te lleva ${GA.robo.horas} horas: tirada de Sigilo o Supervivencia (la mejor) contra la CD del animal + ${GA.robo.cdExtra}.</p>
      <ul class="ofi-list">
        <li>Si fallas, la madre te ataca (nivel del animal × ${GA.robo.dano}); si fallas por ${GA.robo.perderSiFallasPor} o más, además te quedas sin la cría.</li>
        <li>${GA.robo.nota}</li>
        <li>La cría llega <b>asustada</b>: necesita ${GA.robo.asustada} noches seguidas de comida y cuidado; si una noche le falta, muere.</li>
      </ul></section>
    <section><h3>🏅 Animales de raza</h3><p>${GA.raza.nota}</p></section>
    <section><h3>🐖 Calidad de los cerdos</h3><p>${GA.calidadAnimal.texto}</p><p>Hay cuatro tipos: ${GA.especies.filter((e) => e.calidades).map((e) => `${e.nombre} (${e.lugares} ${e.lugares === 1 ? 'lugar' : 'lugares'}, ${e.sacrificio[0][1]} de carne)`).join(', ')}.</p></section>
    <section><h3>👑 Porte y atributos</h3><p>Cada animal tiene sus propios atributos: los de su especie con un poco de azar (±${GA.porte.variacion}). Los ⭐ Élite y 👑 Alfa tienen mucho más alto su atributo principal (Élite +${GA.porte.portes.elite.principal.join('–')}, Alfa +${GA.porte.portes.alfa.principal.join('–')}) y más PG cuando pasan a tus Criaturas.</p><p>${GA.porte.texto}</p></section>
    <section><h3>🐎 Establos</h3><p>Cada terreno tuyo con un <b>Establo</b> construido (Terrenos) suma ${GA.establo.lugares} lugares a tu corral.</p></section>
    <section><h3>🌾 Agarias</h3>
      ${GA.regiones.map((r) => html`<p><b>${r.icono} ${r.nombre}</b>: ${GA.especies.filter((e) => e.regiones?.includes(r.id)).map((e) => `${e.icono} ${e.nombre}`).join(', ')}</p>`)}
      <table class="ofi-table">${cabecera}<tbody>${GA.especies.filter((e) => e.regiones).map(fila)}</tbody></table></section>
    <section><h3>🗼 Lord 100</h3>
      <table class="ofi-table">${cabecera}<tbody>${GA.especies.filter((e) => !e.regiones).map(fila)}</tbody></table>
      <p class="muted"><small>También se crían en la Torre, en los pisos con esos biomas: ${GA.especies.filter((e) => e.biomas?.length).map((e) => `${e.icono} ${e.nombre}`).join(', ')}.</small></p></section>
    <section><h3>🦄 Productos valiosos</h3><p>Algunos productos sirven para otros oficios: ${Object.values(GA.recursos).filter((r) => r.usos?.length).map((r, i) => html`${i ? ', ' : ''}<b>${r.nombre}</b>`)}. En la bolsa, cada uno dice para qué sirve. La <b>Carne Prime</b> cuenta como un punto más de calidad en la Cocina.</p></section>
    <section><h3>Calidades y maestría</h3>${tablaCalidades(DEF_G)}${tablaMaestria(GA.especialidades)}</section>`;
}

function cocinero() {
  const cp = (n) => (n % 100 ? `${n} pc` : po(n / 100));
  const tipos = (r) => r.ingredientes.map((i) => `${i.n} ${CO.tipos[i.tipo].nombre.toLowerCase()}`).join(', ');
  const fila = (r) => html`<tr><td>${r.icono} <b>${r.nombre}</b></td><td>${CO.tecnicas[r.tecnica].icono} ${CO.tecnicas[r.tecnica].nombre}</td><td><small>${tipos(r)}</small></td><td>${cdReceta(r)}</td><td>${CO.rangos[r.nivel]}–${CO.rangos[r.tope]}</td><td><small>${CO.efectos[r.efecto].icono} ${CO.efectos[r.efecto].nombre}</small></td>${r.fuente === 'inicial' ? html`<td>${RANGOS[r.maestria ?? 0]?.nombre ?? ''}</td>` : ''}</tr>`;
  const cab = (conMaestria) => html`<thead><tr><th>Receta</th><th>Técnica</th><th>Ingredientes</th><th>CD</th><th>Rango</th><th>Beneficio</th>${conMaestria ? html`<th>Desde</th>` : ''}</tr></thead>`;
  return html`
    <section><h3>🍲 En pocas palabras</h3>
      <p>Cocinas en una <b>cocina medieval</b>: el hogar con su caldero, la olla y el espetón, el brasero, la sartén, la plancha, el horno de barro, el ahumadero y la mesa. Tocas un puesto de la cocina para ver sus recetas, eliges los ingredientes y cocinas. Cada plato sale de un <b>rango de F a SSS</b> y va a tu ${DEF_CO.bolsas[0].nombre.toLowerCase()}: lo comes, lo vendes en la taberna o lo llevas como ración de viaje.</p></section>
    <section><h3>🏠 Dónde cocinas</h3>
      <ul class="ofi-list">${Object.values(CO.cocinas).map((k) => html`<li><b>${k.icono} ${k.nombre}</b>${k.cpPorDia ? ` (${cp(k.cpPorDia)} al día)` : ''}: ${k.texto}</li>`)}</ul></section>
    <section><h3>🔥 Técnicas y combustible</h3>
      <table class="ofi-table"><thead><tr><th>Técnica</th><th>Horas</th><th>Fuego</th><th>Necesita</th></tr></thead><tbody>
        ${Object.values(CO.tecnicas).map((t) => html`<tr><td>${t.icono} <b>${t.nombre}</b><br><small class="muted">${t.texto}</small></td><td>${t.horas}</td><td>${t.fuego === 'ninguno' ? '—' : t.fuego === 'cualquiera' ? 'Leña o carbón' : CO.combustible[t.fuego].nombre}${t.consumo > 1 ? ' (×2)' : ''}</td><td>${t.utensilio ? CO.utensilios[t.utensilio].nombre : '—'}</td></tr>`)}
      </tbody></table>
      <ul class="ofi-list">${Object.values(CO.combustible).map((f) => html`<li><b>${f.icono} ${f.nombre}</b>: ${f.texto}</li>`)}
        <li>Cuando sirve cualquiera, se gasta primero la leña (es más barata).</li></ul></section>
    <section><h3>🧰 Utensilios</h3>
      <ul class="ofi-list">${Object.values(CO.utensilios).map((u) => html`<li><b>${u.icono} ${u.nombre}</b>: ${u.texto} Comprar ${cp(u.precioCp)}, alquilar un día ${cp(u.alquilerCp)}.</li>`)}
        <li>La <b>sartén</b> y la <b>olla de hierro</b> de la Tienda, si las llevas, te dejan freír y guisar a fuego lento en la fogata.</li></ul></section>
    <section><h3>🥕 Ingredientes</h3>
      <p>Salen de las bolsas de tus otros oficios. Lo venenoso no se cocina.</p>
      <ul class="ofi-list">${Object.values(CO.tipos).map((t) => html`<li><b>${t.icono} ${t.nombre}</b>${t.texto ? `: ${t.texto}` : ''}</li>`)}</ul></section>
    <section><h3>🎲 El rango del plato</h3>
      <ol class="ofi-steps">
        <li>Tiras d20 + tu <b>bonificador de cocina</b> (Sabiduría + BC si eres competente con los «Utensilios de cocinero» o es tu oficio de origen + maestría + cuchillos) contra la CD de la receta (${CO.cd.base} + ${CO.cd.porNivel} por nivel).</li>
        <li>Rango = nivel de la receta + calidad media de los ingredientes (Pobre −1, Buena 0, Selecta +1, la mejor +2) + la tirada: fallar −2; acertar 0; por 5 o más +1; por 10 o más +2; un 20 natural +3 (y una porción más).</li>
        <li>No pasa del tope de la receta ni del de la cocina (la fogata, como mucho C).</li>
        <li>Un 1 natural o fallar por ${CO.puntos.arruinaSiFallasPor} o más lo quema: pierdes los ingredientes.</li>
      </ol></section>
    <section><h3>🍽️ Comer</h3>
      <p>Comer un plato lo convierte en tu <b>comida del día</b>; otro plato la reemplaza. Los PG temporales no se suman a los que ya tengas: te quedas con los mayores.</p>
      <table class="ofi-table"><thead><tr><th>Rango</th>${CO.rangos.map((r) => html`<th>${r}</th>`)}</tr></thead><tbody>
        <tr><td>Dura</td>${CO.duracion.map((d) => html`<td><small>${d}</small></td>`)}</tr>
        <tr><td>💪 Vigor</td>${CO.efectos.vigor.valores.map((v) => html`<td>${v}</td>`)}</tr>
        <tr><td>❤️ Reparador</td>${CO.efectos.reparador.valores.map((v) => html`<td>${v}</td>`)}</tr>
        <tr><td>Valor</td>${CO.rangoMult.map((m) => html`<td>×${String(m).replace('.', ',')}</td>`)}</tr>
      </tbody></table>
      <ul class="ofi-list">${Object.entries(CO.efectos).filter(([, e]) => e.tipo === 'texto').map(([id, e]) => html`<li><b>${e.icono} ${e.nombre}</b>: ${efectoPlato(id, e.desde)} (desde rango ${CO.rangos[e.desde]}; antes, sólo vigor).</li>`)}</ul></section>
    <section><h3>✨ Platos Únicos</h3>
      <p>Un plato Único no se repite: no puedes preparar otro igual mientras tengas uno sin comer (o sin vender).</p>
      <ul class="ofi-list">
        <li><b>Experimentando</b> con un ingrediente exótico y acertando por ${CO.experimentar.unicaMargen} o más: ${Object.values(CO.unicas).map((u) => `${u.icono} ${u.nombre}`).join(', ')}.</li>
        <li><b>Recetas de maestro</b> (del recetario «Secretos de un maestro cocinero»).</li>
        <li><b>Un SSS con 20 natural</b>: además, una porción de leyenda.</li>
      </ul></section>
    <section><h3>🍺 Bebidas y bodega</h3>
      <ul class="ofi-list">
        <li><b>Exprimir</b> (jugos y zumos), <b>fermentar</b> en el barril (cerveza, vino, sidra, hidromiel) y <b>destilar</b> en el alambique (aguardiente y licores, a partir de algo fermentado de tu Despensa: cuanto mejor su rango, mejor sale).</li>
        <li>${CO.recipientes.texto}</li>
        <li>Beber es tu <b>bebida del día</b>: va aparte de la comida, así que puedes tener una de cada.</li>
        <li><b>Alquimia</b>: de los destilados se extraen esencias (aguardiente: fuego y limpieza; licor de hierbas: mente y calma; licor de frutas: agilidad y vigor).</li>
        <li><b>Forja</b>: usa el mismo carbón y la misma leña que tu cocina.</li>
        <li>En el Mercado venden ${CO.recipientes.jarras.nombre.toLowerCase()} y ${CO.aguaTienda.nombre.toLowerCase()} (${CO.recipientes.jarras.n} por ${cp(CO.recipientes.jarras.precioCp)} y ${CO.aguaTienda.n} por ${cp(CO.aguaTienda.precioCp)}).</li>
      </ul></section>
    <section><h3>🧪 Experimentar</h3><p>${CO.experimentar.texto}</p></section>
    <section><h3>📖 Recetario inicial</h3><table class="ofi-table">${cab(true)}<tbody>${CO.recetas.filter((r) => r.fuente === 'inicial').map(fila)}</tbody></table></section>
    <section><h3>📚 Recetarios</h3>
      ${CO.recetarios.map((rr) => html`<p><b>${rr.icono} ${rr.nombre}</b> · ${cp(rr.precioCp)}${rr.maestria ? ` · desde ${RANGOS[rr.maestria]?.nombre}` : ''}</p>
        <table class="ofi-table">${cab(false)}<tbody>${rr.recetas.map((id) => CO.recetas.find((r) => r.id === id)).map(fila)}</tbody></table>`)}
      <p class="muted"><small>Hay ${CO.recetas.filter((r) => r.fuente === 'descubrir').length} recetas más que sólo se descubren experimentando.</small></p></section>
    <section>${tablaBolsas(DEF_CO)}</section>
    <section><h3>Maestría</h3>${tablaMaestria(CO.especialidades)}</section>`;
}


function sastreria() {
  const cp = (n) => (n % 100 ? `${n} pc` : po(n / 100));
  const piezas = (p) => p.piezas.map((x) => `${x.n} ${SA.tipos[x.tipo].nombre.toLowerCase()}`).join(', ');
  return html`
    <section><h3>🧵 En pocas palabras</h3>
      <p>Del vellón a la capa: <b>hilas</b> la fibra en la rueca, <b>tejes</b> el hilo en el telar, <b>tiñes</b> la tela en la tina y, con un <b>patrón</b>, la <b>cortas y coses</b> en la mesa y el bastidor. El cuero y el pelaje de la Caza y del Ganadero se cortan y se cosen directamente. Todo va a tu ${DEF_SA.bolsas[0].nombre.toLowerCase()}; las prendas pasan al inventario con su calidad, su color y sus propiedades.</p></section>
    <section><h3>🏠 El taller</h3>
      <ul class="ofi-list">${Object.values(SA.estaciones).map((e) => html`<li><b>${e.icono} ${e.nombre}</b>: ${e.texto}${e.fija ? '' : ` Se compra (${cp(e.precioCp)}) o se alquila por un día (${cp(e.alquilerCp)}) en el Mercado.`}</li>`)}</ul>
      <p>🧶 <b>Materiales en el Mercado</b>: hilos y telas de lana y lino (y hilo de seda) van al Costurero; la lana, el lino, la seda, el cuero, las pieles, las plumas y el hierro de los avíos, a la bolsa de su oficio. Cuestan ×${String(SA.mercado.recargo).replace('.', ',')} su valor: sale más barato sacarlos tú.</p></section>
    <section><h3>🎲 Tiradas</h3>
      <ul class="ofi-list">
        <li>Tiras d20 + tu <b>bonificador de costura</b> (Destreza + BC si eres competente con las «Herramientas de tejedor» o «de curtidor», o es tu oficio de origen + maestría).</li>
        <li><b>Hilar, tejer y teñir</b>: lo que sale tiene la calidad de lo que entra; baja un punto si fallas y sube uno con un éxito por 10. Un 1 natural o fallar por 5 o más pierde la mitad. CD: lana y lino ${SA.fibras.lana.cd}, seda ${SA.fibras.seda.cd}, teñir ${SA.tenir.cd}.</li>
        <li><b>Coser</b>: CD del patrón. La calidad de la prenda (${SA.calidadesPrenda.map((c) => c.nombre).join(', ')}) es Común + la calidad media de los materiales + la tirada (−1 si fallas, +1 por 5, +2 por 10 o con un 20 natural). Un 1 natural o fallar por 5 o más estropea los materiales.</li>
        <li><b>🪡 Minijuego de puntadas</b>: la aguja recorre la costura y das cada puntada cuando pasa por la marca dorada. Suma de −1 a +3 a la tirada. Se puede desactivar y coser sin jugar (+0).</li>
        <li><b>Ropa fina y de gala</b> desde Excelente: ${SA.gala.texto.charAt(0).toLowerCase()}${SA.gala.texto.slice(1)} Una <b>armadura de maestro</b> da +1 a la CA.</li>
      </ul></section>
    <section><h3>🎨 Tintes</h3>
      <ul class="ofi-list">${Object.values(SA.colores).map((c) => html`<li><b>${c.nombre}</b>: ${c.tienda ? `${c.tienda.nombre} (Mercado, ${cp(c.tienda.precioCp)})` : c.de.map((d) => d.replace(':', ' → ')).join(' o ')}</li>`)}</ul></section>
    <section><h3>✨ Propiedades</h3>
      <p>Al coser puedes añadir un material más que le da una propiedad a la prenda:</p>
      <ul class="ofi-list">${Object.values(SA.propiedades).map((x) => html`<li>${x.icono} <b>${x.nombre}</b> (${x.de.map((d) => d.split(':')[1]).join(' o ')}): ${x.texto}</li>`)}</ul></section>
    <section><h3>🪡 Arreglos</h3>
      <ul class="ofi-list"><li>${SA.arreglos.remendar.texto} Remendar: 1 h, una pieza de tela, cuero o pelaje y una madeja de hilo (CD ${SA.arreglos.remendar.cd}, armaduras ${SA.arreglos.remendar.cdArmadura}).</li>
        <li>${SA.arreglos.ajustar.texto} 1 h y una madeja de hilo (CD ${SA.arreglos.ajustar.cd}).</li>
        <li>Sirve para lo de la Tienda también. Una prenda se marca «rota» cuando se rompe en juego: la marcas tú o el DM desde su panel («🧵 Prendas rotas»), que también puede tirar el desgaste tras un combate (${SA.desgaste.texto.charAt(0).toLowerCase()}${SA.desgaste.texto.slice(1)})</li>
        <li><b>Bordar</b>: ${SA.emblemas.texto} CD ${SA.emblemas.cd}, ${SA.emblemas.horas} h.</li></ul></section>
    <section><h3>📐 Patrones nuevos</h3>
      <ul class="ofi-list">
        <li><b>Probar en la mesa</b>: ${SA.experimentar.texto} Hay ${SA.patrones.filter((p) => p.fuente === 'descubrir').length} patrones que sólo se descubren así.</li>
        <li><b>Patronarios de ${SA.maestra.nombre}</b> (en el Mercado): ${SA.patronarios.map((x) => `${x.icono} ${x.nombre} (${cp(x.precioCp)}, desde ${RANGOS[x.maestria]?.nombre})`).join(', ')}.</li>
        <li><b>Prendas únicas</b> (los «Secretos de ${SA.maestra.nombre}»): sólo salen si la tirada sale (si no, se pierden los materiales) y no puedes coser otra igual mientras conserves la primera.</li>
      </ul></section>
    <section><h3>📏 Tallas, monturas y mascotas</h3>
      <ul class="ofi-list">${Object.values(SA.tallas).filter((t) => t.texto).map((t) => html`<li><b>${t.nombre}</b>: ${t.texto}</li>`)}
        <li>Las sillas, mantas y bardas para monturas y los collares y abrigos para mascotas no tienen talla.</li></ul></section>
    <section><h3>🗼 Pieles y telas de la Torre</h3>
      <p>En la Torre, el Mercado tiene el puesto del piso donde estás, con las pieles y telas del piso (${po(SA.torre.precioCp.abundante / 100)} lo abundante, ${po(SA.torre.precioCp.comun / 100)} lo común, ${po(SA.torre.precioCp.escaso / 100)} lo escaso y ${po(SA.torre.precioCp.unico / 100)} lo único). Cubren su pieza y, puestas como material extra, dan propiedades más fuertes:</p>
      <ul class="ofi-list">${Object.values(SA.propiedades).filter((x) => x.torre).map((x) => html`<li>${x.icono} <b>${x.nombre}</b>: ${x.texto}</li>`)}</ul></section>
    <section><h3>📜 Encargos</h3>
      <p>Cada día llegan ${SA.encargos.ofertas} clientes con un pedido (un patrón que conoces, una calidad mínima, a veces un color) y un plazo de ${SA.encargos.plazo[0]} a ${SA.encargos.plazo[1]} días. Pagan bastante más que el Sastre del gremio, y un 20 % más por cada calidad por encima de lo pedido. Puedes tener ${SA.encargos.max} a la vez; si el plazo vence, el cliente se va sin pagar.</p></section>
    <section><h3>✂️ Patrones</h3><table class="ofi-table"><thead><tr><th>Patrón</th><th>Piezas</th><th>Horas</th><th>CD</th><th>Valor (común)</th><th>Cómo</th></tr></thead><tbody>
      ${SA.patrones.filter((p) => p.fuente !== 'descubrir').map((p) => html`<tr><td>${p.icono} <b>${p.nombre}</b>${p.ca ? html`<br><small class="muted">CA ${p.ca}</small>` : ''}</td><td><small>${piezas(p)}</small></td><td>${p.horas}</td><td>${p.cd}</td><td>${po(p.valor)}</td><td>${p.fuente === 'patronario' ? '📚 Patronario' : p.fuente === 'maestro' ? '✨ Única' : RANGOS[p.maestria]?.nombre ?? ''}</td></tr>`)}
    </tbody></table></section>
    <section>${tablaBolsas(DEF_SA)}</section>
    <section><h3>Maestría</h3>${tablaMaestria(SA.especialidades)}</section>`;
}

/** 2.51: Carpintería. */
function carpinteria() {
  const cp = (n) => (n % 100 ? `${n} pc` : po(n / 100));
  const piezas = (p) => p.piezas.map((x) => `${x.n} ${CA.tipos[x.tipo].nombre.toLowerCase()}`).join(', ');
  return html`
    <section><h3>🪚 En pocas palabras</h3>
      <p>Del tronco al cofre: <b>secas</b> los haces del Leñador en el secadero (${CA.secar.dias} días), los <b>aserras</b> en tablas (Fuerza), las <b>cepillas</b> y, con un patrón, <b>ensamblas</b> la obra en el banco. Al final le puedes dar un <b>acabado</b>. Todo va a tu ${DEF_CA.bolsas[0].nombre.toLowerCase()}; las obras pasan al inventario con su madera, su calidad y su acabado (las armas, con su daño).</p></section>
    <section><h3>🏠 El taller</h3>
      <ul class="ofi-list">${Object.values(CA.estaciones).map((e) => html`<li><b>${e.icono} ${e.nombre}</b>: ${e.texto}${e.fija ? '' : ` Se compra (${cp(e.precioCp)}) o se alquila por un día (${cp(e.alquilerCp)}) en el Mercado.`}</li>`)}</ul></section>
    <section><h3>🎲 Tiradas</h3>
      <ul class="ofi-list">
        <li>Tiras d20 + Destreza (al aserrar, Fuerza) + BC si eres competente con las «Herramientas de carpintero» o es tu oficio de origen + maestría + el bono de la herramienta.</li>
        <li><b>Aserrar</b>: CD ${CA.aserrar.cdBase} + ${CA.aserrar.cdPorDureza} × dureza; cada haz da ${CA.aserrar.tablas} tablas. <b>Cepillar</b>: CD ${CA.cepillar.cdBase} + dureza; con un éxito por 5, la tabla sale un punto mejor. Si fallas, baja un punto; un 1 natural o fallar por 5 o más pierde la mitad.</li>
        <li>Si la madera es más dura que tu herramienta, vas con desventaja. Cada 1 natural le hace una muesca a la herramienta que usabas.</li>
        <li><b>Ensamblar</b>: CD del patrón. La calidad (${CA.calidadesObra.map((c) => c.nombre).join(', ')}) es Común + la calidad media de los materiales + la tirada (−1 si fallas, +1 por 5, +2 por 10 o con un 20 natural). Un 1 natural o fallar por 5 o más raja la obra. Las piezas 🌀 necesitan el torno; las 🔪, gubias (si no, desventaja).</li>
        <li><b>🔨 Minijuego de encaje</b>: encajas cada espiga cuando pasa sobre la mortaja. Suma de −1 a +3 a la tirada. Se puede desactivar.</li>
        <li><b>Acabado</b>: CD ${CA.acabar.cd}. ${Object.values(CA.acabados).map((a) => `${a.icono} ${a.nombre} (×${String(a.valor).replace('.', ',')} al valor): ${a.texto}`).join(' ')}</li>
      </ul></section>
    <section><h3>🌲 Las maderas</h3>
      <p>🪨 Dureza (las tablas duras, 3 o más, sirven para lo que recibe golpes), 🎋 flexibilidad (las flexibles, 3 o más, para arcos y ballestas) y ⚖️ peso. Las nobles sirven para los muebles finos. Una madera de flexibilidad 4–5 alarga el alcance de un arco; una de dureza 4–5 da +1 al daño de un arma de golpe. Los troncos especiales le pasan su propiedad a la obra.</p>
      <table class="ofi-table"><thead><tr><th>Madera</th><th>🪨</th><th>🎋</th><th>⚖️</th><th>Propiedad</th></tr></thead><tbody>
      ${MADERAS_LISTA.map((m) => html`<tr><td>${m.nombre}${m.noble ? ' ✨' : ''}</td><td>${m.dureza}</td><td>${m.flex}</td><td>×${String(m.peso).replace('.', ',')}</td><td><small>${m.prop?.texto ?? ''}</small></td></tr>`)}
      </tbody></table></section>
    <section><h3>🔨 Patrones</h3><table class="ofi-table"><thead><tr><th>Patrón</th><th>Piezas</th><th>Horas</th><th>CD</th><th>Desde</th></tr></thead><tbody>
      ${CA.patrones.map((p) => html`<tr><td>${p.icono} <b>${p.nombre}</b>${p.torno ? ' 🌀' : ''}${p.talla ? ' 🔪' : ''}</td><td><small>${piezas(p)}</small></td><td>${p.horas}</td><td>${p.cd}</td><td>${RANGOS[p.maestria]?.nombre ?? ''}</td></tr>`)}
    </tbody></table></section>
    <section><h3>🏠 Muebles</h3>
      <p>Los muebles se venden y decoran, y en una campaña se <b>colocan en la base de una Alianza</b> (en 🎒 Inventarios → 🪑 Muebles): salen de tu ficha y quedan al lado de los inventarios de la Alianza. Se recogen cuando están vacíos. También se colocan en <b>tu Casa</b> (Tienda › Propiedades › 🪑 Muebles y tu Casa), donde los de guardar son inventarios de la Casa. Los de guardar suman casillas con la calidad (Buena +${CA.muebles.extra.buena}, Excelente +${CA.muebles.extra.excelente}, De maestro +${CA.muebles.extra.maestra}).</p>
      <ul class="ofi-list">${Object.values(CA.muebles.tipos).map((t) => html`<li>${t.icono} <b>${t.nombre}</b>: ${t.texto.replace('{objetos}', 'N').replace('{armas}', '')}</li>`)}</ul></section>
    <section><h3>📜 Encargos</h3>
      <p>Cada día llegan ${CA.encargos.ofertas} clientes con un pedido (un patrón que conoces, una calidad mínima y a veces un acabado) y un plazo de ${CA.encargos.plazo[0]} a ${CA.encargos.plazo[1]} días. Pagan bastante más que el Carpintero del gremio, y un 20 % más por cada calidad por encima de lo pedido. Puedes tener ${CA.encargos.max} a la vez; si el plazo vence, el cliente se va sin pagar.</p></section>
    <section>${tablaBolsas(DEF_CA)}</section>
    <section><h3>Maestría</h3>${tablaMaestria(CA.especialidades)}</section>`;
}

/** 2.55: Construcción. */
function construccion() {
  const cp = (n) => (n % 100 ? `${n} pc` : po(n / 100));
  const P = CN.preparar;
  const O = CN.obras;
  return html`
    <section><h3>🏗️ En pocas palabras</h3>
      <p>Preparas los materiales de obra (<b>sillares</b>, <b>vigas</b> y <b>argamasa</b>), <b>trabajas en las obras de tus Terrenos</b> para que terminen antes y mejor, y aceptas <b>encargos</b> de obra de los clientes. Lo preparado va a tu ${DEF_CN.bolsas[0].nombre.toLowerCase()}.</p></section>
    <section><h3>🎲 Tiradas</h3>
      <ul class="ofi-list">
        <li>Tiras d20 + Fuerza + BC si eres competente con las «Herramientas de albañil» o es tu oficio de origen + maestría + el bono de tus herramientas (sin ellas, ${CN.herramientas.albanil.lista[0].bono}). Cada 1 natural es un golpe (en las obras, 1d${O.golpe} de daño) y una muesca en las herramientas.</li>
        <li><b>🏗️ Minijuego «A plomo»</b>: la grúa pasea un sillar y lo sueltas encima de la hilada de abajo; lo que sobresale se cae y el muro se estrecha. Suma de −1 a +3 a la tirada de obra. Se puede desactivar.</li>
      </ul></section>
    <section><h3>🧱 Preparar materiales</h3>
      <ul class="ofi-list">
        <li>${P.sillar.icono} <b>Sillar</b> (banco de cantero, ${P.sillar.horas} h): ${P.sillar.gasta} piedras de la Cantera (caliza, arenisca o granito).</li>
        <li>${P.viga.icono} <b>Viga</b> (${P.viga.horas} h): ${P.viga.gasta} maderas del Leñador (pino o roble).</li>
        <li>${P.argamasa.icono} <b>Argamasa</b> (artesa, ${P.argamasa.horas} h): 1 caliza + 1 yeso o arcilla → ${P.argamasa.rinde} baldes.</li>
        <li>La calidad es la de lo que entra: baja un punto si fallas y sube uno con un éxito por ${P.subeCon}. Un 1 natural o fallar por 5 o más pierde la mitad.</li>
        <li><b>En las obras de tus Terrenos</b> (Tienda › Terrenos) se usan solos: cada sillar o viga cuenta como ${P.cuenta} unidades de su piedra o madera y suma +${P.puntosExtra} de calidad; con ${CN.argamasaObra.n} baldes de argamasa, la obra dura un ${Math.round(CN.argamasaObra.reduce * 100)} % menos.</li>
      </ul>
      <table class="ofi-table"><thead><tr><th>Preparado</th><th>CD</th><th>Valor</th></tr></thead><tbody>
      ${Object.values(CN.recursos).map((r) => html`<tr><td>${r.nombre}</td><td>${r.cd}</td><td>${po(r.precio)}</td></tr>`)}
      </tbody></table></section>
    <section><h3>🏠 Trabajar en tus obras</h3>
      <ul class="ofi-list">
        <li>Cada jornada de ${O.horas} h es una tirada contra CD ${O.cdBase} + ${O.cdPor10Dias} por cada 10 días de obra. Si sale bien, la obra termina 1 día antes (2 si aciertas por ${O.margenDoble} o más). Cada ${O.calidadCada} éxitos, la obra sube un punto de calidad (hasta Excelente).</li>
        <li>Entre todos se puede adelantar como mucho la mitad de los días de la obra, y cada uno ${O.porPjDia} días por día. La obra termina, como pronto, al amanecer siguiente.</li>
        <li>Las obras de más de ${O.andamioDias} días necesitan un andamio.</li>
      </ul></section>
    <section><h3>🛡️ Las obras de tu Alianza</h3>
      <p>En una campaña, las obras y mejoras de los terrenos de tu Alianza también salen en 🏗️ Obras: trabajas igual, con los mismos límites, y lo adelantado se guarda para todos.</p></section>
    <section><h3>⬆️ Mejorar edificios</h3>
      <ul class="ofi-list">
        <li>Un edificio terminado sube a nivel 2 y luego a 3. Cuesta ${MEJ_G.coste.map((x) => `${Math.round(x * 100)} %`).join(' y luego el ')} de lo que costó y dura la mitad de sus días. Mientras dura, puedes acelerarla trabajando en ella.</li>
        <li>Quien la encarga necesita ser ${RANGOS[MEJ_G.maestria[0]].nombre} en Construcción para el nivel 2 y ${RANGOS[MEJ_G.maestria[1]].nombre} para el 3.</li>
        <li><b>Tus Terrenos</b> (Tienda › Terrenos › ⬆️ Mejorar…): ${Object.values(MEJ_G.terrenos).map((e) => `${e.nombre}: ${e.texto}`).join('; ')}, por nivel.</li>
        <li><b>Tu Alianza</b> (en el mapa del terreno, al tocar un edificio): los que tienen inventario, ${MEJ_G.alianzas.texto}. El edificio sigue funcionando mientras se mejora.</li>
      </ul></section>
    <section><h3>🪑 Muebles en tu Casa</h3>
      <ul class="ofi-list">
        <li>En un terreno tuyo con Vivienda, Casa familiar o Mansión puedes colocar muebles de la Tienda o de la Carpintería (Tienda › Propiedades › 🪑 Muebles y tu Casa).</li>
        <li>Huecos: los del tamaño del terreno (6, 10 o 16), +${CN.hogar.porEdificio.casa} por cada Casa familiar, +${CN.hogar.porEdificio.mansion} por la Mansión y lo que sumen sus niveles.</li>
        <li>Cada mueble de guardar (cofre, baúl, armario, estantería) es un inventario de la Casa, aparte y al lado de los demás. Para recogerlo, primero vacíalo.</li>
        <li>El banco de trabajo y el escritorio colocados en tu Casa dan su +1 a los oficios, como en la Alianza.</li>
      </ul></section>
    <section><h3>🛞 Carretas y barcos</h3>
      <p>En 🛞 Vehículos encargas uno: pide piezas de la Carpintería (ruedas, ejes, cuadernas y mástiles), madera del Leñador y hierro (lo que falte de madera y hierro se compra con recargo). Es una obra: la aceleras en 🏗️ Obras y sube de calidad como las demás. Terminado, es un inventario tuyo (más casillas con más calidad: Precaria ×${String(CN.vehiculos.calidad.precaria).replace('.', ',')}, Buena ×${String(CN.vehiculos.calidad.buena).replace('.', ',')}, Excelente ×${String(CN.vehiculos.calidad.excelente).replace('.', ',')}). En una campaña, vacío, lo puedes entregar a tu grupo o a tu Alianza como inventario compartido, y recuperarlo vacío.</p>
      <table class="ofi-table"><thead><tr><th>Vehículo</th><th>Piezas</th><th>Días</th><th>Casillas</th><th>Desde</th></tr></thead><tbody>
      ${CN.vehiculos.tipos.map((t) => html`<tr><td>${t.icono} ${t.nombre}${t.pesca ? ` <small>(🎣 +${t.pesca})</small>` : ''}</td><td><small>${t.piezas.map((p) => `${p.n} × ${(CA.patrones.find((x) => x.id === p.patron)?.nombre ?? p.patron).toLowerCase()}`).join(', ')}</small></td><td>${t.dias}</td><td>${t.objetos} + ${t.armas} ⚔️</td><td>${RANGOS[t.maestria]?.nombre ?? ''}</td></tr>`)}
      </tbody></table>
      <p class="muted"><small>🎣 Con un barco tuyo terminado, sumas su bono a la picada en las zonas de la Pesca que se pescan en barca.</small></p></section>
    <section><h3>🛤️ Caminos y puentes</h3>
      <p>En Tienda › Terrenos puedes construir un <b>Camino empedrado</b> (más popularidad para tu negocio y −1 al peligro) y, después, un <b>Puente de piedra</b> (sólo en terrenos con río: más popularidad y otro −1 al peligro).</p></section>
    <section><h3>🛒 Para la obra</h3>
      <ul class="ofi-list">${Object.values(CN.estaciones).map((e) => html`<li><b>${e.icono} ${e.nombre}</b>: ${e.texto}${e.fija ? '' : ` Se compra (${cp(e.precioCp)}) o se alquila por un día (${cp(e.alquilerCp)}) en el Mercado.`}</li>`)}</ul></section>
    <section><h3>📜 Encargos</h3>
      <p>Cada día llegan ${CN.encargos.ofertas} clientes con un trabajo de varios días. La primera jornada te pide llevar los materiales; cada jornada que sale bien avanza un día (dos si aciertas por ${O.margenDoble}). Pagan el jornal × días × ${String(CN.encargos.pago).replace('.', ',')} más los materiales: sin ninguna jornada mala, +${Math.round(CN.encargos.extra.excelente * 100)} %; con una, +${Math.round(CN.encargos.extra.buena * 100)} %. Puedes tener ${CN.encargos.max} a la vez; si vence el plazo, el cliente se va sin pagar.</p>
      <table class="ofi-table"><thead><tr><th>Trabajo</th><th>Días</th><th>CD</th><th>Lleva</th><th>Desde</th></tr></thead><tbody>
      ${CN.encargos.trabajos.map((t) => html`<tr><td>${t.icono} ${t.nombre}${t.andamio ? ' 🪜' : ''}</td><td>${t.dias[0] === t.dias[1] ? t.dias[0] : `${t.dias[0]}–${t.dias[1]}`}</td><td>${t.cd}</td><td><small>${textoMateriales(t.materiales)}</small></td><td>${RANGOS[t.maestria]?.nombre ?? ''}</td></tr>`)}
      </tbody></table></section>
    <section>${tablaBolsas(DEF_CN)}</section>
    <section><h3>Maestría</h3>${tablaMaestria(CN.especialidades)}</section>`;
}

function domesticador() {
  const usos = { montura: '🐎 montura', guardian: '🛡️ guardián', companero: '🐾 compañero' };
  const fila = (e) => html`<tr><td>${e.icono} <b>${e.nombre}</b>${e.uso ? html`<br><small class="muted">${usos[e.uso]}</small>` : ''}</td><td>${DMS.familias[e.familia].icono} ${DMS.familias[e.familia].titulo}</td><td>${cdDoma(e)}</td><td>${sesionesDe(e)}</td><td>${e.lugares}</td><td>${e.comida}</td><td>${po(e.precio)}</td></tr>`;
  return html`
    <section><h3>🐾 En pocas palabras</h3>
      <p>Tienes un <b>Campo</b> donde viven tus criaturas. Las consigues <b>salvajes</b> (del <b>Tratante de bestias</b> o vivas de tu <b>Caza</b>) y las <b>domas</b> sesión a sesión, con un minijuego distinto para cada familia. Domadas, se sueltan por el Campo, crían, te acompañan en tu ficha o se venden. Las <b>indomables</b> no se doman nunca: van a una <b>jaula</b>.</p>
      <p>El Campo funciona como el corral del Ganadero: comen cada día, se cuidan (1 h), enferman y pueden escaparse si las descuidas. Lo que producen y lo que dejan al sacrificarlas va a la despensa del Ganadero.</p></section>
    <section><h3>🤝 La doma</h3>
      <ol class="ofi-steps">
        <li>Dale de <b>comer</b>: con hambre no se deja domar.</li>
        <li>Elige la criatura y toca <b>🤝 Sesión de doma</b> (1 h, una por día y criatura).</li>
        <li>Juega el <b>minijuego</b> de su familia (de −1 a +3 a la tirada) o doma sin él (+0).</li>
        <li>Tirada: tu Trato con animales (o Sabiduría + BC si es tu oficio de origen) + maestría + el minijuego, contra <b>CD ${DMS.doma.cdBase} + ${DMS.doma.cdPorNivel} por nivel + su miedo</b>.</li>
      </ol>
      <ul class="ofi-list">
        <li><b>Éxito</b>: +1 de confianza (+2 si superas por ${DMS.doma.exitoPor}) y se le pasa un poco el miedo.</li>
        <li><b>Fallo</b>: pierde 1 de confianza y gana miedo (hasta ${DMS.doma.miedoMax}). Si fallas por ${DMS.doma.hiereSiFallasPor} o más, te hiere (nivel × d6). Con un 1 natural o fallando por ${DMS.doma.escapaSiFallasPor} o más, rompe la cuerda y escapa.</li>
        <li>Con la <b>confianza</b> que pide su especie, queda <b>domada</b>. Las crías de tus criaturas domadas nacen con media confianza.</li>
        <li>Sin domar no se sueltan, no crían y valen la mitad.</li>
      </ul></section>
    <section><h3>🎮 Un minijuego por familia</h3>
      <ul class="ofi-list">${Object.values(DMS.familias).map((f) => html`<li>${f.icono} <b>${f.titulo}</b> (${f.nombre.toLowerCase()}): ${f.texto}</li>`)}</ul>
      <p class="muted"><small>Cuanto más nivel tiene la criatura, más rápido y difícil es el minijuego. Se puede desactivar en el panel de la criatura.</small></p></section>
    <section><h3>🔒 Jaulas</h3>
      <p>Tienes ${DMS.jaulas.max} jaulas (+${DMS.jaulas.porEstablo} por cada terreno con Establo). ${DMS.jaulas.nota} Puedes <b>liberarla</b>, <b>venderla</b> al Tratante de bestias o <b>matarla</b> (1 h): sus piezas van al morral de la Caza (quitina, glándulas, cuero de monstruo, aguijones…).</p>
      <p>Indomables: ${DMS.indomables.map((e) => `${e.icono} ${e.nombre}`).join(', ')}.</p></section>
    <section><h3>🏞️ El Campo y el Ganadero</h3>
      <ul class="ofi-list">
        <li>Lugares: ${DMS.campo.lugares}, +${DMS.campo.porEstablo} por cada terreno con Establo.</li>
        <li>Un <b>guardián domado</b> (perro, lobo, huargo…) también cuida el corral del Ganadero: sus sueltos no se escapan.</li>
        <li>Las monturas de silla, los guardianes y los compañeros que tenías en el Ganadero se mudaron solos a tu Campo, ya domados.</li>
      </ul></section>
    <section><h3>📋 Las criaturas</h3>
      <div class="ofi-table-wrap"><table class="ofi-table"><thead><tr><th>Criatura</th><th>Minijuego</th><th>CD</th><th>Confianza</th><th>Lugares</th><th>Raciones/día</th><th>Precio</th></tr></thead>
      <tbody>${DMS.especies.map(fila)}</tbody></table></div></section>
    <section><h3>Maestría</h3>${tablaMaestria(DMS.especialidades)}</section>`;
}

function artesania() {
  const fila = (r) => {
    const p = productoArt(r.sale.recurso);
    return html`<tr><td>${r.icono} <b>${r.nombre}</b><br><small class="muted">${ART.puestos[r.puesto].nombre}</small></td><td>${RANGOS[r.rango]?.nombre}</td><td>${cdArt(r)}</td><td>${r.ingredientes.map((i) => `${i.n} ${i.nombre}`).join(' + ')}</td><td>${r.sale.n} × ${p.nombre.toLowerCase()}${r.curado ? html`<br><small class="muted">cava ${r.curado} d${r.anejo ? ` · añejo +${r.anejo} d` : ''}</small>` : ''}</td><td>${formatCp(Math.round(p.precio * 100))}</td></tr>`;
  };
  const efectos = Object.values(ART.productos).filter((p) => p.efecto);
  return html`
    <section><h3>🧀 En pocas palabras</h3>
      <p>Tres muebles, cada uno con sus baldas. En la <b>🫙 Despensa</b>, la comida que dura: quesos, mantequilla, mermeladas, conservas, encurtidos, salazones y ahumados. En el <b>🪵 Taller</b>, cosas útiles: velas, jabones y tallas de hueso, asta y madera (botones, peines, flautas, figuras, el cuerno de llamada). En el <b>💍 Joyero</b>, joyas, amuletos y figuras de valor de nácar, perla, marfil, colmillo y cornamenta.</p><p>Toca un objeto de una balda para ver sus ingredientes y elaborarlo: brillan los que ya puedes hacer.</p>
      <p>Lo que haces va a la <b>Despensa del artesano</b>: se vende al Tendero, se entrega en <b>encargos</b>, se lleva en el inventario (las conservas cuentan como raciones que no se echan a perder) o lo usa tu <b>Cocina</b> como ingrediente de un punto más de calidad.</p></section>
    <section><h3>🛠️ Cómo se elabora</h3>
      <ol class="ofi-steps">
        <li>Ten los ingredientes en las bolsas de tus oficios (Ganadero, Agricultura, Caza, Pesca, Recolector, Leñador) y los insumos del <b>Mercado</b> (sal, vinagre, lejía, mechas).</li>
        <li>Elige la receta y, si quieres, qué montón usar en cada ingrediente.</li>
        <li>Juega el minijuego del taller (de −1 a +3) o trabaja sin él (+0).</li>
        <li>Tirada: <b>Sabiduría</b> en la Despensa o <b>Destreza</b> en el Banco (+ BC si eres competente: oficio de origen, útiles de cocinero o de cervecero, herramientas de tallista) + maestría, contra <b>CD ${ART.cd.base} + ${ART.cd.porNivel} por nivel</b>.</li>
      </ol>
      <ul class="ofi-list">
        <li><b>Calidad</b> = Común + la calidad media de los ingredientes + la tirada (fallar −1; superar por 5 +1; por 10 o con un 20 natural +2).</li>
        <li>Con un 1 natural o fallando por ${ART.puntos.arruinaSiFallasPor} o más, se echa a perder.</li>
        <li>Lo que se <b>cura o madura</b> va a un estante de la <b>🏚️ Cava</b> y está listo a los días que pide. Lo que admite añejado gana un punto de calidad si lo dejas los días de más.</li>
      </ul></section>
    <section><h3>🎮 Minijuegos</h3>
      <ul class="ofi-list">${Object.values(ART.talleres).map((t) => html`<li>${t.icono} <b>${t.juego.titulo}</b> (${t.nombre}): ${t.juego.texto}</li>`)}</ul>
      <p class="muted"><small>Las recetas de más nivel lo hacen más rápido y estrecho. Se puede desactivar al elaborar.</small></p></section>
    <section><h3>🏪 Puestos y cava</h3>
      <ul class="ofi-list">${Object.values(ART.puestos).map((p) => html`<li>${p.icono} <b>${p.nombre}</b>: ${p.texto}${p.fija ? '' : ` (${formatCp(p.precioCp)})`}</li>`)}</ul>
      <p>La cava tiene ${ART.cava.estantes} estantes (Maestro de cava: +${ART.cava.especialidad}).</p></section>
    <section><h3>✨ Efectos</h3>
      <ul class="ofi-list">${efectos.map((p) => html`<li>${p.icono} <b>${p.nombre}</b>: ${p.efecto}</li>`)}</ul></section>
    <section><h3>📋 Recetas</h3>
      <div class="ofi-table-wrap"><table class="ofi-table"><thead><tr><th>Receta</th><th>Desde</th><th>CD</th><th>Ingredientes</th><th>Sale</th><th>Precio</th></tr></thead>
      <tbody>${ART.recetas.map(fila)}</tbody></table></div></section>
    <section><h3>Maestría</h3>${tablaMaestria(ART.especialidades)}</section>`;
}

const SECCIONES = { forja: { render: forja }, ciclotecnia: { render: ciclotecnia }, lenador: { render: () => faena('lenador') }, cantera: { render: () => faena('cantera') }, alfareria: { render: () => faena('alfareria') }, recolector: { render: () => faena('recolector') }, investigador: { render: investigador }, alquimia: { render: (app) => alquimia(app) }, caza: { render: caza }, general: { icono: '⚒️', nombre: 'Cómo funcionan', render: general }, mineria: { render: mineria }, pesca: { render: pesca }, agricultura: { render: agricultura }, ganadero: { render: ganadero }, cocinero: { render: cocinero }, sastreria: { render: sastreria }, carpinteria: { render: carpinteria }, construccion: { render: construccion }, domesticacion: { render: domesticador }, artesania: { render: artesania } };

/** Abre la guía (de un oficio, o la general con `null`). */
export function abrirGuia(oficio = null, app = null) {
  const pestañas = [{ id: 'general', icono: '⚒️', nombre: 'Cómo funcionan' }, ...disponibles().filter((o) => SECCIONES[o.id]).map((o) => ({ id: o.id, icono: o.icono, nombre: o.nombre }))];
  let actual = oficio && SECCIONES[oficio] ? oficio : 'general';
  return openDialog({
    title: '📖 Guía de los Oficios',
    size: 'lg',
    className: 'dialog--oficio-guia',
    render(body) {
      const pintar = () => {
        setHtml(body, html`<div class="ofi-guide">
          <div class="tabs ofi-guide__tabs" role="tablist">${pestañas.map((p) => html`<button type="button" class="tab" role="tab" data-g="${p.id}" aria-selected="${p.id === actual}">${p.icono} ${p.nombre}</button>`)}</div>
          <div class="ofi-guide__body" tabindex="0">${SECCIONES[actual].render(app)}</div>
        </div>`);
        aplicarColores(body);
      };
      pintar();
      body.addEventListener('click', (e) => {
        const g = e.target.closest('[data-g]')?.dataset.g;
        if (!g || g === actual) return;
        actual = g;
        pintar();
        body.querySelector('.ofi-guide__body')?.scrollTo?.({ top: 0 });
      });
    },
  });
}
