-- AgSt 1.74 · Alianzas fase 8: auditoría de permisos y arreglos contra abusos.
-- Requiere las migraciones de Alianzas 20261202 … 20261207.
--
-- Lo que se encontró y se cierra aquí (detalle en claude/alianzas-auditoria.md):
--   1. Comprar terrenos para la Alianza: el precio y los datos del terreno los mandaba el
--      dispositivo. Un jugador podía pagar 1 pc por un terreno caro, o declarar un terreno
--      «enorme» para tener un mapa más grande. Ahora el servidor tiene el catálogo de terrenos
--      (precio, piso, tamaño, seguridad, especial, disponibilidad): no se compran terrenos que
--      no existen o del sistema anterior, ni pisos cerrados o con condición sin cumplir, ni por
--      debajo del mínimo posible (estado más barato y el mejor regateo). Los datos del terreno
--      salen del catálogo. Se corrigen los datos de los terrenos de Alianza ya comprados.
--   2. Retiros «en rodajas»: con varios retiros pequeños se esquivaba el valor que exige
--      aprobación. Ahora cuenta lo que el mismo PJ retiró de la Alianza en las últimas 24 h.
--   3. Mesa redonda: un administrador podía quitar miembros o su derecho a voto y así
--      decidir las votaciones. En Mesa redonda los miembros los gestiona sólo el DM; en modo
--      Líder, nadie salvo el DM agrega PNJ ni cambia quién vota.
--   4. Propuestas sin límite: cualquier miembro podía llenar la lista. Ahora, como mucho
--      10 abiertas por autor y 50 por Alianza (todas las vías: retiros, terrenos, obras…).
--   5. Propuesta de editor del mapa: el elegido tiene que ser miembro de la Alianza. Título y
--      plazo se validan.

-- ─────────────────────────── 1. catálogo de terrenos ───────────────────────────

-- CATALOGO:INICIO (copia exacta de catalogoTerrenosServidor() en frontend/src/services/land-catalog.js)
create or replace function agarias.land_catalog()
returns jsonb language sql immutable set search_path = pg_catalog as $fn$
  select $cat${"plots":{"plaza-esquina":{"price":60000,"size":"pequeño","parcelas":2},"plaza-patio":{"price":90000,"size":"mediano","parcelas":4},"fraguas-nave":{"price":75000,"size":"grande","parcelas":8},"fraguas-cobertizo":{"price":25000,"size":"pequeño","parcelas":2},"puerta-almacen":{"price":50000,"size":"grande","parcelas":8},"callejon-trastienda":{"price":15000,"size":"pequeño","parcelas":2},"karak-puesto":{"price":40000,"size":"pequeño","parcelas":2},"veta-solar":{"price":12000,"size":"mediano","parcelas":4},"fuerte-barracon":{"price":30000,"size":"mediano","parcelas":4},"salitre-muelle":{"price":35000,"size":"pequeño","parcelas":2},"campo-veta":{"price":45000,"size":"grande","parcelas":8},"puerta-campos":{"price":140000,"size":"enorme","parcelas":16},"l100-p1-t1":{"price":93400,"floor":1,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p1-pequeno":{"price":60000,"floor":1,"size":"pequeño","parcelas":2,"legacy":true},"l100-p1-mediano":{"price":120000,"floor":1,"size":"mediano","parcelas":4,"legacy":true},"l100-p1-grande":{"price":204000,"floor":1,"size":"grande","parcelas":8,"legacy":true},"l100-p1-enorme":{"price":336000,"floor":1,"size":"enorme","parcelas":16,"legacy":true},"l100-p2-t1":{"price":46700,"floor":2,"size":"pequeño","parcelas":2,"seguridad":3,"disp":"si"},"l100-p2-t2":{"price":66400,"floor":2,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p2-t3":{"price":86400,"floor":2,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"si"},"l100-p2-t4":{"price":45300,"floor":2,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p3-t1":{"price":93600,"floor":3,"size":"pequeño","parcelas":2,"seguridad":4,"disp":"limitado"},"l100-p3-t2":{"price":112700,"floor":3,"size":"pequeño","parcelas":2,"seguridad":4,"disp":"limitado"},"l100-p4-t1":{"price":86200,"floor":4,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p4-t2":{"price":50300,"floor":4,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p4-t3":{"price":66900,"floor":4,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p5-t1":{"price":96100,"floor":5,"size":"pequeño","parcelas":2,"seguridad":3,"disp":"si"},"l100-p5-t2":{"price":140100,"floor":5,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p5-pequeno":{"price":84000,"floor":5,"size":"pequeño","parcelas":2,"legacy":true},"l100-p5-mediano":{"price":168000,"floor":5,"size":"mediano","parcelas":4,"legacy":true},"l100-p5-grande":{"price":285600,"floor":5,"size":"grande","parcelas":8,"legacy":true},"l100-p5-enorme":{"price":470400,"floor":5,"size":"enorme","parcelas":16,"legacy":true},"l100-p6-t1":{"price":337000,"floor":6,"size":"mediano","parcelas":4,"seguridad":2,"especial":"campamento-fortificado","disp":"mision"},"l100-p7-t1":{"price":203200,"floor":7,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"si"},"l100-p7-t2":{"price":187700,"floor":7,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"si"},"l100-p8-t1":{"price":219100,"floor":8,"size":"mediano","parcelas":4,"seguridad":2,"especial":"ruinas","disp":"si"},"l100-p8-t2":{"price":257000,"floor":8,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p8-t3":{"price":250100,"floor":8,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p9-t1":{"price":270600,"floor":9,"size":"grande","parcelas":8,"seguridad":1,"disp":"limitado"},"l100-p9-pequeno":{"price":91800,"floor":9,"size":"pequeño","parcelas":2,"legacy":true},"l100-p9-mediano":{"price":183600,"floor":9,"size":"mediano","parcelas":4,"legacy":true},"l100-p9-grande":{"price":302400,"floor":9,"size":"grande","parcelas":8,"legacy":true},"l100-p9-enorme":{"price":475200,"floor":9,"size":"enorme","parcelas":16,"legacy":true},"l100-p10-t1":{"price":325000,"floor":10,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p11-t1":{"price":762100,"floor":11,"size":"mediano","parcelas":4,"seguridad":2,"especial":"cripta","disp":"jefe"},"l100-p12-t1":{"price":808800,"floor":12,"size":"pequeño","parcelas":2,"seguridad":3,"especial":"castillo","disp":"si"},"l100-p12-t2":{"price":798300,"floor":12,"size":"pequeño","parcelas":2,"seguridad":3,"disp":"si"},"l100-p13-t1":{"price":1026200,"floor":13,"size":"mediano","parcelas":4,"seguridad":2,"especial":"torre","disp":"si"},"l100-p13-t2":{"price":988000,"floor":13,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p13-pequeno":{"price":112200,"floor":13,"size":"pequeño","parcelas":2,"legacy":true},"l100-p13-mediano":{"price":224400,"floor":13,"size":"mediano","parcelas":4,"legacy":true},"l100-p13-grande":{"price":369600,"floor":13,"size":"grande","parcelas":8,"legacy":true},"l100-p13-enorme":{"price":580800,"floor":13,"size":"enorme","parcelas":16,"legacy":true},"l100-p14-t1":{"price":1206400,"floor":14,"size":"pequeño","parcelas":2,"seguridad":2,"especial":"capilla","disp":"limitado"},"l100-p15-t1":{"price":1016500,"floor":15,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p16-t1":{"price":2166800,"floor":16,"size":"enorme","parcelas":16,"seguridad":1,"disp":"mision"},"l100-p17-t1":{"price":1556700,"floor":17,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p17-t2":{"price":1956400,"floor":17,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p17-pequeno":{"price":132600,"floor":17,"size":"pequeño","parcelas":2,"legacy":true},"l100-p17-mediano":{"price":265200,"floor":17,"size":"mediano","parcelas":4,"legacy":true},"l100-p17-grande":{"price":436800,"floor":17,"size":"grande","parcelas":8,"legacy":true},"l100-p17-enorme":{"price":686400,"floor":17,"size":"enorme","parcelas":16,"legacy":true},"l100-p18-t1":{"price":2386000,"floor":18,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p18-t2":{"price":2383000,"floor":18,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p19-t1":{"price":2569000,"floor":19,"size":"pequeño","parcelas":2,"seguridad":4,"disp":"limitado"},"l100-p20-t1":{"price":2364300,"floor":20,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p21-t1":{"price":5259000,"floor":21,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p21-t2":{"price":5494500,"floor":21,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p21-pequeno":{"price":153000,"floor":21,"size":"pequeño","parcelas":2,"legacy":true},"l100-p21-mediano":{"price":306000,"floor":21,"size":"mediano","parcelas":4,"legacy":true},"l100-p21-grande":{"price":504000,"floor":21,"size":"grande","parcelas":8,"legacy":true},"l100-p21-enorme":{"price":792000,"floor":21,"size":"enorme","parcelas":16,"legacy":true},"l100-p22-t1":{"price":7030000,"floor":22,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"altar","disp":"jefe"},"l100-p23-t1":{"price":4036000,"floor":23,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p23-t2":{"price":4019500,"floor":23,"size":"mediano","parcelas":4,"seguridad":2,"disp":"si"},"l100-p24-t1":{"price":7262500,"floor":24,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p25-t1":{"price":10338000,"floor":25,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p25-pequeno":{"price":173400,"floor":25,"size":"pequeño","parcelas":2,"legacy":true},"l100-p25-mediano":{"price":346800,"floor":25,"size":"mediano","parcelas":4,"legacy":true},"l100-p25-grande":{"price":571200,"floor":25,"size":"grande","parcelas":8,"legacy":true},"l100-p25-enorme":{"price":897600,"floor":25,"size":"enorme","parcelas":16,"legacy":true},"l100-p26-t1":{"price":16156000,"floor":26,"size":"mediano","parcelas":4,"seguridad":2,"disp":"mision"},"l100-p27-t1":{"price":18456000,"floor":27,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p28-t1":{"price":15180000,"floor":28,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p28-t2":{"price":15192000,"floor":28,"size":"mediano","parcelas":4,"seguridad":3,"disp":"si"},"l100-p29-t1":{"price":24476000,"floor":29,"size":"grande","parcelas":8,"seguridad":1,"disp":"jefe"},"l100-p29-pequeno":{"price":193800,"floor":29,"size":"pequeño","parcelas":2,"legacy":true},"l100-p29-mediano":{"price":387600,"floor":29,"size":"mediano","parcelas":4,"legacy":true},"l100-p29-grande":{"price":638400,"floor":29,"size":"grande","parcelas":8,"legacy":true},"l100-p29-enorme":{"price":1003200,"floor":29,"size":"enorme","parcelas":16,"legacy":true},"l100-p30-t1":{"price":17860000,"floor":30,"size":"mediano","parcelas":4,"seguridad":3,"disp":"no"},"l100-p31-t1":{"price":23890800,"floor":31,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p32-t1":{"price":24022500,"floor":32,"size":"mediano","parcelas":4,"seguridad":1,"especial":"granja","disp":"si"},"l100-p32-t2":{"price":39053300,"floor":32,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p33-t1":{"price":20843600,"floor":33,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p33-t2":{"price":32767000,"floor":33,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p33-pequeno":{"price":176400,"floor":33,"size":"pequeño","parcelas":2,"legacy":true},"l100-p33-mediano":{"price":352800,"floor":33,"size":"mediano","parcelas":4,"legacy":true},"l100-p33-grande":{"price":554400,"floor":33,"size":"grande","parcelas":8,"legacy":true},"l100-p33-enorme":{"price":1108800,"floor":33,"size":"enorme","parcelas":16,"legacy":true},"l100-p34-t1":{"price":34685600,"floor":34,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p35-t1":{"price":19000200,"floor":35,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p36-t1":{"price":66776800,"floor":36,"size":"mediano","parcelas":4,"seguridad":2,"disp":"no"},"l100-p37-t1":{"price":126343400,"floor":37,"size":"grande","parcelas":8,"seguridad":2,"disp":"mision"},"l100-p37-pequeno":{"price":234600,"floor":37,"size":"pequeño","parcelas":2,"legacy":true},"l100-p37-mediano":{"price":469200,"floor":37,"size":"mediano","parcelas":4,"legacy":true},"l100-p37-grande":{"price":772800,"floor":37,"size":"grande","parcelas":8,"legacy":true},"l100-p37-enorme":{"price":1214400,"floor":37,"size":"enorme","parcelas":16,"legacy":true},"l100-p38-t1":{"price":114015700,"floor":38,"size":"grande","parcelas":8,"seguridad":2,"disp":"mision"},"l100-p39-t1":{"price":117403500,"floor":39,"size":"mediano","parcelas":4,"seguridad":2,"especial":"torre","disp":"si"},"l100-p39-t2":{"price":132786600,"floor":39,"size":"grande","parcelas":8,"seguridad":2,"disp":"si"},"l100-p40-t1":{"price":67252600,"floor":40,"size":"mediano","parcelas":4,"seguridad":2,"disp":"no"},"l100-p41-t1":{"price":89502800,"floor":41,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p41-t2":{"price":171429100,"floor":41,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p41-pequeno":{"price":210000,"floor":41,"size":"pequeño","parcelas":2,"legacy":true},"l100-p41-mediano":{"price":420000,"floor":41,"size":"mediano","parcelas":4,"legacy":true},"l100-p41-grande":{"price":660000,"floor":41,"size":"grande","parcelas":8,"legacy":true},"l100-p41-enorme":{"price":1320000,"floor":41,"size":"enorme","parcelas":16,"legacy":true},"l100-p42-t1":{"price":93416600,"floor":42,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"limitado"},"l100-p43-t1":{"price":92234000,"floor":43,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p43-t2":{"price":168479400,"floor":43,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p44-t1":{"price":91286200,"floor":44,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"limitado"},"l100-p45-t1":{"price":103219600,"floor":45,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p45-t2":{"price":193934300,"floor":45,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p45-pequeno":{"price":226800,"floor":45,"size":"pequeño","parcelas":2,"legacy":true},"l100-p45-mediano":{"price":453600,"floor":45,"size":"mediano","parcelas":4,"legacy":true},"l100-p45-grande":{"price":712800,"floor":45,"size":"grande","parcelas":8,"legacy":true},"l100-p45-enorme":{"price":1425600,"floor":45,"size":"enorme","parcelas":16,"legacy":true},"l100-p46-t1":{"price":364405600,"floor":46,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p47-t1":{"price":419565100,"floor":47,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p48-t1":{"price":252786800,"floor":48,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p49-t1":{"price":255657600,"floor":49,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p49-t2":{"price":433865800,"floor":49,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p49-pequeno":{"price":243600,"floor":49,"size":"pequeño","parcelas":2,"legacy":true},"l100-p49-mediano":{"price":487200,"floor":49,"size":"mediano","parcelas":4,"legacy":true},"l100-p49-grande":{"price":765600,"floor":49,"size":"grande","parcelas":8,"legacy":true},"l100-p49-enorme":{"price":1531200,"floor":49,"size":"enorme","parcelas":16,"legacy":true},"l100-p50-t1":{"price":220540300,"floor":50,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p50-t2":{"price":429299200,"floor":50,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p51-t1":{"price":990989300,"floor":51,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p52-t1":{"price":283886800,"floor":52,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p53-t1":{"price":831831800,"floor":53,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p53-pequeno":{"price":260400,"floor":53,"size":"pequeño","parcelas":2,"legacy":true},"l100-p53-mediano":{"price":520800,"floor":53,"size":"mediano","parcelas":4,"legacy":true},"l100-p53-grande":{"price":818400,"floor":53,"size":"grande","parcelas":8,"legacy":true},"l100-p53-enorme":{"price":1636800,"floor":53,"size":"enorme","parcelas":16,"legacy":true},"l100-p54-t1":{"price":296400800,"floor":54,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"granja","disp":"limitado"},"l100-p55-t1":{"price":839763200,"floor":55,"size":"grande","parcelas":8,"seguridad":1,"especial":"mina","disp":"mision"},"l100-p56-t1":{"price":1158538500,"floor":56,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p56-t2":{"price":1669497600,"floor":56,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p57-t1":{"price":1170494500,"floor":57,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p57-t2":{"price":1885285600,"floor":57,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p57-pequeno":{"price":277200,"floor":57,"size":"pequeño","parcelas":2,"legacy":true},"l100-p57-mediano":{"price":554400,"floor":57,"size":"mediano","parcelas":4,"legacy":true},"l100-p57-grande":{"price":871200,"floor":57,"size":"grande","parcelas":8,"legacy":true},"l100-p57-enorme":{"price":1742400,"floor":57,"size":"enorme","parcelas":16,"legacy":true},"l100-p58-t1":{"price":1930653400,"floor":58,"size":"grande","parcelas":8,"seguridad":1,"especial":"granja","disp":"mision"},"l100-p59-t1":{"price":2059195600,"floor":59,"size":"grande","parcelas":8,"seguridad":1,"especial":"mina","disp":"mision"},"l100-p60-t1":{"price":1747437200,"floor":60,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p61-t1":{"price":3643463700,"floor":61,"size":"grande","parcelas":8,"seguridad":1,"especial":"granja","disp":"mision"},"l100-p61-pequeno":{"price":294000,"floor":61,"size":"pequeño","parcelas":2,"legacy":true},"l100-p61-mediano":{"price":588000,"floor":61,"size":"mediano","parcelas":4,"legacy":true},"l100-p61-grande":{"price":924000,"floor":61,"size":"grande","parcelas":8,"legacy":true},"l100-p61-enorme":{"price":1848000,"floor":61,"size":"enorme","parcelas":16,"legacy":true},"l100-p62-t1":{"price":2435753000,"floor":62,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p62-t2":{"price":4797667900,"floor":62,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p63-t1":{"price":2375327100,"floor":63,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p64-t1":{"price":4647954100,"floor":64,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p65-t1":{"price":2054620100,"floor":65,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"limitado"},"l100-p65-pequeno":{"price":310800,"floor":65,"size":"pequeño","parcelas":2,"legacy":true},"l100-p65-mediano":{"price":621600,"floor":65,"size":"mediano","parcelas":4,"legacy":true},"l100-p65-grande":{"price":976800,"floor":65,"size":"grande","parcelas":8,"legacy":true},"l100-p65-enorme":{"price":1953600,"floor":65,"size":"enorme","parcelas":16,"legacy":true},"l100-p66-t1":{"price":8844103100,"floor":66,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p66-t2":{"price":9620245500,"floor":66,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p67-t1":{"price":2853918600,"floor":67,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"castillo","disp":"limitado"},"l100-p68-t1":{"price":9065664400,"floor":68,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p69-t1":{"price":5729315600,"floor":69,"size":"mediano","parcelas":4,"seguridad":1,"especial":"granja","disp":"si"},"l100-p69-t2":{"price":9380959300,"floor":69,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p69-pequeno":{"price":327600,"floor":69,"size":"pequeño","parcelas":2,"legacy":true},"l100-p69-mediano":{"price":655200,"floor":69,"size":"mediano","parcelas":4,"legacy":true},"l100-p69-grande":{"price":1029600,"floor":69,"size":"grande","parcelas":8,"legacy":true},"l100-p69-enorme":{"price":2059200,"floor":69,"size":"enorme","parcelas":16,"legacy":true},"l100-p70-t1":{"price":5094346900,"floor":70,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p70-t2":{"price":9251463200,"floor":70,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p71-t1":{"price":7626693900,"floor":71,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"torre","disp":"limitado"},"l100-p72-t1":{"price":11875062200,"floor":72,"size":"mediano","parcelas":4,"seguridad":1,"especial":"granja","disp":"si"},"l100-p72-t2":{"price":22347458600,"floor":72,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p73-t1":{"price":7762946300,"floor":73,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"mina","disp":"limitado"},"l100-p73-pequeno":{"price":344400,"floor":73,"size":"pequeño","parcelas":2,"legacy":true},"l100-p73-mediano":{"price":688800,"floor":73,"size":"mediano","parcelas":4,"legacy":true},"l100-p73-grande":{"price":1082400,"floor":73,"size":"grande","parcelas":8,"legacy":true},"l100-p73-enorme":{"price":2164800,"floor":73,"size":"enorme","parcelas":16,"legacy":true},"l100-p74-t1":{"price":23666629600,"floor":74,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p75-t1":{"price":7453281700,"floor":75,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p76-t1":{"price":38686599200,"floor":76,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p77-t1":{"price":50090925400,"floor":77,"size":"grande","parcelas":8,"seguridad":1,"especial":"mina","disp":"mision"},"l100-p77-pequeno":{"price":361200,"floor":77,"size":"pequeño","parcelas":2,"legacy":true},"l100-p77-mediano":{"price":722400,"floor":77,"size":"mediano","parcelas":4,"legacy":true},"l100-p77-grande":{"price":1135200,"floor":77,"size":"grande","parcelas":8,"legacy":true},"l100-p77-enorme":{"price":2270400,"floor":77,"size":"enorme","parcelas":16,"legacy":true},"l100-p78-t1":{"price":28290036200,"floor":78,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p78-t2":{"price":38890977800,"floor":78,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p79-t1":{"price":14380684300,"floor":79,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p80-t1":{"price":22756674600,"floor":80,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p80-t2":{"price":46343984300,"floor":80,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p81-t1":{"price":50780766300,"floor":81,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p81-pequeno":{"price":378000,"floor":81,"size":"pequeño","parcelas":2,"legacy":true},"l100-p81-mediano":{"price":756000,"floor":81,"size":"mediano","parcelas":4,"legacy":true},"l100-p81-grande":{"price":1188000,"floor":81,"size":"grande","parcelas":8,"legacy":true},"l100-p81-enorme":{"price":2376000,"floor":81,"size":"enorme","parcelas":16,"legacy":true},"l100-p82-t1":{"price":56093096200,"floor":82,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p82-t2":{"price":86669245800,"floor":82,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p83-t1":{"price":58274648500,"floor":83,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p83-t2":{"price":91855012300,"floor":83,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p84-t1":{"price":56748672100,"floor":84,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"limitado"},"l100-p85-t1":{"price":51038333800,"floor":85,"size":"pequeño","parcelas":2,"seguridad":2,"disp":"limitado"},"l100-p85-pequeno":{"price":394800,"floor":85,"size":"pequeño","parcelas":2,"legacy":true},"l100-p85-mediano":{"price":789600,"floor":85,"size":"mediano","parcelas":4,"legacy":true},"l100-p85-grande":{"price":1240800,"floor":85,"size":"grande","parcelas":8,"legacy":true},"l100-p85-enorme":{"price":2481600,"floor":85,"size":"enorme","parcelas":16,"legacy":true},"l100-p86-t1":{"price":131757992200,"floor":86,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p87-t1":{"price":204652927400,"floor":87,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p88-t1":{"price":116004186500,"floor":88,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p88-t2":{"price":197398849400,"floor":88,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p89-t1":{"price":251210918800,"floor":89,"size":"grande","parcelas":8,"seguridad":1,"disp":"mision"},"l100-p89-pequeno":{"price":411600,"floor":89,"size":"pequeño","parcelas":2,"legacy":true},"l100-p89-mediano":{"price":823200,"floor":89,"size":"mediano","parcelas":4,"legacy":true},"l100-p89-grande":{"price":1293600,"floor":89,"size":"grande","parcelas":8,"legacy":true},"l100-p89-enorme":{"price":2587200,"floor":89,"size":"enorme","parcelas":16,"legacy":true},"l100-p90-t1":{"price":121756157400,"floor":90,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p91-t1":{"price":240539852600,"floor":91,"size":"mediano","parcelas":4,"seguridad":1,"especial":"mina","disp":"si"},"l100-p91-t2":{"price":428764369400,"floor":91,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p92-t1":{"price":179965614700,"floor":92,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p93-t1":{"price":265526121200,"floor":93,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p93-t2":{"price":516683794600,"floor":93,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p93-pequeno":{"price":428400,"floor":93,"size":"pequeño","parcelas":2,"legacy":true},"l100-p93-mediano":{"price":856800,"floor":93,"size":"mediano","parcelas":4,"legacy":true},"l100-p93-grande":{"price":1346400,"floor":93,"size":"grande","parcelas":8,"legacy":true},"l100-p93-enorme":{"price":2692800,"floor":93,"size":"enorme","parcelas":16,"legacy":true},"l100-p94-t1":{"price":266251529000,"floor":94,"size":"mediano","parcelas":4,"seguridad":1,"disp":"no"},"l100-p95-t1":{"price":257627236300,"floor":95,"size":"mediano","parcelas":4,"seguridad":1,"especial":"mina","disp":"si"},"l100-p95-t2":{"price":521036241400,"floor":95,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p96-t1":{"price":302723958400,"floor":96,"size":"pequeño","parcelas":2,"seguridad":1,"especial":"castillo","disp":"limitado"},"l100-p97-t1":{"price":506845115500,"floor":97,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p97-t2":{"price":1135427630400,"floor":97,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"},"l100-p97-pequeno":{"price":445200,"floor":97,"size":"pequeño","parcelas":2,"legacy":true},"l100-p97-mediano":{"price":890400,"floor":97,"size":"mediano","parcelas":4,"legacy":true},"l100-p97-grande":{"price":1399200,"floor":97,"size":"grande","parcelas":8,"legacy":true},"l100-p97-enorme":{"price":2798400,"floor":97,"size":"enorme","parcelas":16,"legacy":true},"l100-p98-t1":{"price":361240187500,"floor":98,"size":"pequeño","parcelas":2,"seguridad":1,"disp":"limitado"},"l100-p99-t1":{"price":885285527900,"floor":99,"size":"mediano","parcelas":4,"seguridad":1,"disp":"si"},"l100-p99-t2":{"price":945835048200,"floor":99,"size":"grande","parcelas":8,"seguridad":1,"disp":"si"}},"estados":{"disponible":{"comprable":true,"precio":1},"en-venta":{"comprable":true,"precio":1},"abandonado":{"comprable":true,"precio":0.7},"recuperable":{"comprable":true,"precio":0.6},"especial":{"comprable":true,"precio":1},"bloqueado":{"comprable":false,"precio":1},"ocupado":{"comprable":false,"precio":1},"confiscado":{"comprable":false,"precio":1},"destruido":{"comprable":false,"precio":1}},"regateoMax":0.3}$cat$::jsonb
$fn$;
-- CATALOGO:FIN

/**
 * ¿Se puede comprar este terreno a este precio? (las mismas reglas que plotState y askingPrice
 * en la app, con los ajustes del DM guardados en el mundo de la Tienda). → fila del catálogo
 */
create or replace function agarias.land_rules(camp text, plot_key text, price bigint)
returns jsonb language plpgsql stable set search_path = pg_catalog, agarias as $$
declare
  cat jsonb := agarias.land_catalog();
  prow jsonb := cat->'plots'->plot_key;
  w jsonb := coalesce((select m.world from agarias.shop_markets m where m.campaign_id = camp), '{}'::jsonb);
  piso jsonb;
  override text;
  open boolean;
  mult numeric := 1;
begin
  if prow is null or coalesce((prow->>'legacy')::boolean, false) then perform agarias.fail('invalid'); end if;
  piso := w->'estate'->'pisos'->(prow->>'floor');
  override := nullif(w->'estate'->'terrenos'->plot_key->>'estado', '');
  open := case when prow->>'disp' is null then true
               when jsonb_typeof(piso->'abierto') = 'boolean' then (piso->>'abierto')::boolean
               else prow->>'disp' <> 'no' end;
  if not open then perform agarias.fail('not_for_sale'); end if;
  if override is not null and cat->'estados' ? override then
    if not (cat->'estados'->override->>'comprable')::boolean then perform agarias.fail('not_for_sale'); end if;
    mult := (cat->'estados'->override->>'precio')::numeric;
  elsif prow->>'disp' in ('limitado','mision','jefe') and not coalesce((piso->>'cumplida')::boolean, false) then
    perform agarias.fail('not_for_sale');
  end if;
  if price is null or price < floor((prow->>'price')::numeric * mult * (1 - (cat->>'regateoMax')::numeric)) then
    perform agarias.fail('invalid');
  end if;
  return prow;
end $$;

/** Compra efectiva. Fuera del DM, aplica las reglas del catálogo; los datos del terreno salen del catálogo. */
create or replace function agarias.land_buy_exec(camp text, ally_id text, plot_key text, price bigint, info jsonb, actor text, pc text, member text)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  ally agarias.alliances;
  owned int;
  prow jsonb := agarias.land_catalog()->'plots'->plot_key;
  name text := left(coalesce(nullif(info->>'name', ''), plot_key), 120);
begin
  if plot_key !~ '^[A-Za-z0-9_-]{1,64}$' or price is null or price < 0 or price > 1000000000000 then perform agarias.fail('invalid'); end if;
  if actor <> 'DM' then prow := agarias.land_rules(camp, plot_key, price); end if;
  -- Lo que define el terreno (tamaño del mapa, piso, peligro, ruinas) lo dice el catálogo, no el dispositivo.
  info := jsonb_build_object('name', name, 'location', info->>'location')
          || coalesce(prow - 'price' - 'legacy' - 'disp', jsonb_strip_nulls(jsonb_build_object('floor', info->'floor', 'size', info->'size',
                       'parcelas', info->'parcelas', 'seguridad', info->'seguridad', 'especial', info->'especial')));
  select * into ally from agarias.alliances t where t.campaign_id = camp and t.alliance_id = ally_id for update;
  if not found then perform agarias.fail('not_found'); end if;
  if exists (select 1 from agarias.land_claims l where l.campaign_id = camp and l.plot_id = plot_key) then perform agarias.fail('taken'); end if;
  if exists (select 1 from agarias.shop_markets m where m.campaign_id = camp
               and nullif(m.world->'estate'->'properties'->plot_key->>'owner', '') is not null) then perform agarias.fail('taken'); end if;
  select count(*) into owned from agarias.land_claims l where l.campaign_id = camp and l.alliance_id = ally_id;
  if owned >= agarias.land_max(ally.level) then perform agarias.fail('level_limit'); end if;
  if ally.treasury_cp < price then perform agarias.fail('insufficient'); end if;
  update agarias.alliances t set treasury_cp = t.treasury_cp - price, updated_at = now() where t.campaign_id = camp and t.alliance_id = ally_id;
  insert into agarias.land_claims (campaign_id, plot_id, alliance_id, price_cp, plot) values (camp, plot_key, ally_id, price, info);
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, item_name, amount_cp, text, data)
  values (camp, ally_id, agarias.world_day(camp), member, pc, left(actor, 80), 'terreno', name, price,
          left(actor || ' compró «' || name || '» para la Alianza por ' || price || ' pc.', 500), jsonb_build_object('plotId', plot_key));
  return jsonb_build_object('plotId', plot_key, 'allianceId', ally_id, 'priceCp', price, 'pending', null);
end $$;

/**
 * Comprar un terreno para la Alianza con su Tesoro.
 * Modo Líder: el Líder o un administrador. Mesa redonda: crea una propuesta «terreno».
 */
create or replace function public.alliance_land_buy(campaign_id text, key text, request_id text, pc_id text, alliance_id text,
                                                    plot_id text, price_cp bigint, plot jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  ally agarias.alliances;
  m agarias.alliance_members;
  pid text;
  who text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  select * into ally from agarias.alliances t where t.campaign_id = alliance_land_buy.campaign_id and t.alliance_id = alliance_land_buy.alliance_id;
  if not found then perform agarias.fail('not_found'); end if;
  if a->>'role' = 'dm' then
    res := agarias.land_buy_exec(campaign_id, alliance_id, plot_id, price_cp, plot, 'DM', pc_id, null);
  else
    p := agarias.acting_pc(campaign_id, a, pc_id);
    who := agarias.pc_name(p);
    m := agarias.alliance_member(campaign_id, alliance_id, pc_id);
    if m.member_key is null then perform agarias.fail('forbidden'); end if;
    if ally.government = 'mesa' then
      perform agarias.land_rules(alliance_land_buy.campaign_id, alliance_land_buy.plot_id, price_cp);
      if exists (select 1 from agarias.land_claims l where l.campaign_id = alliance_land_buy.campaign_id and l.plot_id = alliance_land_buy.plot_id) then perform agarias.fail('taken'); end if;
      if (select count(*) from agarias.land_claims l where l.campaign_id = alliance_land_buy.campaign_id and l.alliance_id = ally.alliance_id) >= agarias.land_max(ally.level) then
        perform agarias.fail('level_limit');
      end if;
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, alliance_id, m.member_key, 'terreno',
              left(who || ' propone comprar «' || coalesce(plot->>'name', plot_id) || '»', 160),
              jsonb_build_object('pcId', pc_id, 'plotId', plot_id, 'priceCp', price_cp, 'valueCp', price_cp, 'plot', coalesce(plot, '{}'::jsonb)),
              agarias.world_day(campaign_id) + 3);
      insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, amount_cp, text, data)
      values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, who, 'propuesta', price_cp,
              left(who || ' propone comprar «' || coalesce(plot->>'name', plot_id) || '» (se vota).', 500), jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid);
    elsif m.role in ('lider','admin') then
      res := agarias.land_buy_exec(campaign_id, alliance_id, plot_id, price_cp, plot, who, pc_id, a->>'memberId');
    else
      perform agarias.fail('forbidden');
    end if;
  end if;
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
  return res;
end $$;


-- Los terrenos de Alianza ya comprados toman sus datos del catálogo (el mapa ya creado no cambia).
update agarias.land_claims l
   set plot = l.plot || ((agarias.land_catalog()->'plots'->l.plot_id) - 'price' - 'legacy' - 'disp')
 where agarias.land_catalog()->'plots' ? l.plot_id;

-- ─────────────────────────── 2. retiros acumulados ───────────────────────────

/** Valor (pc) que este PJ sacó por su cuenta de la Alianza en las últimas 24 h (objetos y dinero; sin contar lo aprobado). */
create or replace function agarias.withdrawn_recent(camp text, ally text, pc text)
returns bigint language sql stable set search_path = pg_catalog, agarias as $$
  select coalesce(sum(l.amount_cp), 0)::bigint from agarias.shared_ledger l
   where l.campaign_id = camp and l.alliance_id = ally and l.pc_id = pc and l.member_id is not null   -- lo aprobado no cuenta
     and l.action in ('retiro','dinero_sale') and l.at > now() - interval '24 hours'
$$;

/**
 * Depositar o retirar varios objetos de una vez (una sola transacción).
 *   direction 'depositar': lines = [{source:'item', index, name, qty, cat, unitCp} | {source:'bolsa', oficio, key, name, qty, unitCp}]
 *   direction 'retirar':   lines = [{stackId, qty}]
 * Retiros por encima del valor de aprobación (Alianza): se crea una propuesta y no se mueve nada.
 * → { revision, document, moved: [...], pending: proposalId|null }
 */
create or replace function public.inventory_transfer(campaign_id text, key text, request_id text, pc_id text,
                                                     container_id text, direction text, lines jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  c agarias.shared_containers;
  ally agarias.alliances;
  doc jsonb;
  line jsonb;
  t record;
  st agarias.shared_stacks;
  rule record;
  skey text;
  cat text;
  used jsonb;
  moved jsonb := '[]'::jsonb;
  total_cp bigint := 0;
  who text;
  pid text;
  res jsonb;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' then perform agarias.fail('invalid'); end if;
  if direction not in ('depositar','retirar') or jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) not between 1 and 50 then
    perform agarias.fail('invalid');
  end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  select * into c from agarias.shared_containers x where x.campaign_id = inventory_transfer.campaign_id and x.container_id = inventory_transfer.container_id;
  if not found then perform agarias.fail('not_found'); end if;
  if not agarias.can_use(campaign_id, a, pc_id, c, case direction when 'depositar' then 'depositar' else 'retirar' end) then
    perform agarias.fail('forbidden');
  end if;
  if c.alliance_id is not null then
    select * into ally from agarias.alliances x where x.campaign_id = inventory_transfer.campaign_id and x.alliance_id = c.alliance_id;
  end if;
  -- Bloquea la ficha: nadie más la cambia hasta terminar.
  select * into p from agarias.campaign_characters x where x.campaign_id = inventory_transfer.campaign_id and x.pc_id = inventory_transfer.pc_id for update;
  doc := p.document;
  who := agarias.pc_name(p);

  if direction = 'depositar' then
    -- De mayor a menor índice: quitar una línea no mueve las que faltan.
    for line in select l from jsonb_array_elements(lines) l order by coalesce((l->>'index')::int, -1) desc loop
      select * into t from agarias.doc_take(doc, line);
      doc := t.doc_out;
      cat := coalesce(nullif(t.item->>'cat', ''), line->>'cat', 'otro');
      if not agarias.valid_cat(cat) then cat := 'otro'; end if;
      if c.accepts is not null and not cat = any (c.accepts) then perform agarias.fail('not_accepted'); end if;
      select * into rule from agarias.slot_rule(cat, t.item);
      skey := agarias.stack_key(t.item);
      insert into agarias.shared_stacks as s (campaign_id, container_id, stack_key, item, cat, slot, per_slot, qty, unit_cp)
      values (inventory_transfer.campaign_id, c.container_id, skey, t.item, cat, rule.slot, rule.per_slot, (line->>'qty')::int,
              greatest(0, least(1000000000000, coalesce((line->>'unitCp')::bigint, 0))))
      on conflict on constraint shared_stacks_key do update
        set qty = s.qty + excluded.qty, unit_cp = greatest(s.unit_cp, excluded.unit_cp), updated_at = now();
      moved := moved || jsonb_build_object('name', t.label, 'qty', (line->>'qty')::int);
      perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'deposito', t.label, (line->>'qty')::int, null,
        who || ' depositó ' || (line->>'qty') || ' × ' || t.label || ' en «' || c.name || '».');
    end loop;
    used := agarias.slots_used(campaign_id, c.container_id);
    if (used->>'objeto')::int > c.slots_items or (used->>'arma')::int > c.slots_weapons then perform agarias.fail('full'); end if;
  else
    -- ¿Hace falta aprobación? (sólo inventarios de Alianza, por valor total)
    for line in select l from jsonb_array_elements(lines) l loop
      select * into st from agarias.shared_stacks s
       where s.campaign_id = inventory_transfer.campaign_id and s.container_id = c.container_id and s.stack_id = (line->>'stackId')::bigint;
      if not found then perform agarias.fail('not_found'); end if;
      total_cp := total_cp + st.unit_cp * greatest(1, (line->>'qty')::int);
    end loop;
    -- Cuenta también lo que este PJ ya sacó en las últimas 24 h (contra los retiros «en rodajas»).
    if ally.alliance_id is not null and ally.approval_cp > 0 and total_cp + agarias.withdrawn_recent(campaign_id, ally.alliance_id, pc_id) > ally.approval_cp
       and not agarias.can_approve(campaign_id, a, pc_id, ally) then
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, ally.alliance_id, 'pc:' || pc_id, 'retiro',
              left(who || ' pide retirar objetos de «' || c.name || '»', 160),
              jsonb_build_object('pcId', pc_id, 'containerId', c.container_id, 'lines', lines, 'valueCp', total_cp),
              case when ally.government = 'mesa' then agarias.world_day(campaign_id) + 3 end);
      perform agarias.shared_log(campaign_id, c, null, null, a, pc_id, who, 'solicitud', null, null, total_cp,
        who || ' pide permiso para retirar objetos valiosos de «' || c.name || '».', jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid, 'moved', '[]'::jsonb, 'revision', p.revision);
      insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
      return res;
    end if;
    doc := agarias.do_withdraw(campaign_id, c, a, pc_id, who, doc, lines, moved);
    moved := doc->'_moved';
    doc := doc - '_moved';
  end if;

  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'moved', moved, 'pending', null,
                            'slots', agarias.slots_used(campaign_id, c.container_id));
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;

/** Saca pilas del inventario y las pone en el documento. Devuelve el documento con «_moved». */
create or replace function agarias.do_withdraw(camp text, c agarias.shared_containers, a jsonb, pc text, who text,
                                               doc jsonb, lines jsonb, moved jsonb)
returns jsonb language plpgsql set search_path = pg_catalog, agarias as $$
declare
  line jsonb;
  st agarias.shared_stacks;
  n int;
begin
  for line in select l from jsonb_array_elements(lines) l loop
    n := (line->>'qty')::int;
    if n is null or n < 1 then perform agarias.fail('invalid'); end if;
    select * into st from agarias.shared_stacks s
     where s.campaign_id = camp and s.container_id = c.container_id and s.stack_id = (line->>'stackId')::bigint for update;
    if not found then perform agarias.fail('not_found'); end if;
    if st.qty < n then perform agarias.fail('insufficient'); end if;
    if st.qty = n then delete from agarias.shared_stacks s where s.stack_id = st.stack_id;
    else update agarias.shared_stacks s set qty = s.qty - n, updated_at = now() where s.stack_id = st.stack_id; end if;
    doc := agarias.doc_give(doc, st.item, n);
    moved := moved || jsonb_build_object('name', st.item->>'name', 'qty', n);
    perform agarias.shared_log(camp, c, null, null, a, pc, who, 'retiro', st.item->>'name', n, st.unit_cp * n,
      who || ' retiró ' || n || ' × ' || coalesce(st.item->>'name', 'objeto') || ' de «' || c.name || '».');
  end loop;
  return doc || jsonb_build_object('_moved', moved);
end $$;

/**
 * Depositar o retirar dinero del Tesoro de una Alianza o del fondo de un grupo.
 * Retiros por encima del valor de aprobación → propuesta.
 */
create or replace function public.money_transfer(campaign_id text, key text, request_id text, pc_id text,
                                                 alliance_id text, group_id text, direction text, amount_cp bigint)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  done jsonb := agarias.request_done(campaign_id, request_id);
  p agarias.campaign_characters;
  ally agarias.alliances;
  g agarias.campaign_groups;
  fake agarias.shared_containers;
  doc jsonb;
  coins jsonb;
  who text;
  pid text;
  res jsonb;
  have bigint;
begin
  if done is not null then return done; end if;
  if request_id !~ '^[A-Za-z0-9_-]{8,64}$' or direction not in ('depositar','retirar') or amount_cp is null or amount_cp < 1 or amount_cp > 1000000000000 then
    perform agarias.fail('invalid');
  end if;
  if (alliance_id is null) = (group_id is null) then perform agarias.fail('invalid'); end if;
  p := agarias.acting_pc(campaign_id, a, pc_id);
  fake.campaign_id := campaign_id; fake.alliance_id := alliance_id; fake.group_id := group_id; fake.container_id := null; fake.name := 'Tesoro';
  if not agarias.can_use(campaign_id, a, pc_id, fake, 'dinero') then perform agarias.fail('forbidden'); end if;
  select * into p from agarias.campaign_characters x where x.campaign_id = money_transfer.campaign_id and x.pc_id = money_transfer.pc_id for update;
  who := agarias.pc_name(p);
  doc := p.document;
  coins := coalesce(doc->'character'->'equipment'->'coins', '{}'::jsonb);
  if alliance_id is not null then
    select * into ally from agarias.alliances x where x.campaign_id = money_transfer.campaign_id and x.alliance_id = money_transfer.alliance_id for update;
    if not found then perform agarias.fail('not_found'); end if;
    have := ally.treasury_cp;
  else
    select * into g from agarias.campaign_groups x where x.campaign_id = money_transfer.campaign_id and x.group_id = money_transfer.group_id for update;
    if not found then perform agarias.fail('not_found'); end if;
    have := g.treasury_cp;
  end if;

  if direction = 'depositar' then
    doc := jsonb_set(doc, '{character,equipment,coins}', agarias.coins_pay(coins, amount_cp), true);
    have := have + amount_cp;
  else
    if have < amount_cp then perform agarias.fail('insufficient'); end if;
    if ally.alliance_id is not null and ally.approval_cp > 0
       and amount_cp + agarias.withdrawn_recent(campaign_id, ally.alliance_id, pc_id) > ally.approval_cp and not agarias.can_approve(campaign_id, a, pc_id, ally) then
      pid := agarias.short_id();
      insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
      values (campaign_id, pid, ally.alliance_id, 'pc:' || pc_id, 'dinero', left(who || ' pide retirar dinero del Tesoro', 160),
              jsonb_build_object('pcId', pc_id, 'amountCp', amount_cp),
              case when ally.government = 'mesa' then agarias.world_day(campaign_id) + 3 end);
      perform agarias.shared_log(campaign_id, fake, null, null, a, pc_id, who, 'solicitud', null, null, amount_cp,
        who || ' pide permiso para retirar dinero del Tesoro.', jsonb_build_object('proposalId', pid));
      res := jsonb_build_object('pending', pid, 'revision', p.revision);
      insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res);
      return res;
    end if;
    doc := jsonb_set(doc, '{character,equipment,coins}', agarias.coins_from_cp(coins, agarias.coins_cp(coins) + amount_cp), true);
    have := have - amount_cp;
  end if;
  if alliance_id is not null then
    update agarias.alliances x set treasury_cp = have, updated_at = now() where x.campaign_id = money_transfer.campaign_id and x.alliance_id = money_transfer.alliance_id;
  else
    update agarias.campaign_groups x set treasury_cp = have, updated_at = now() where x.campaign_id = money_transfer.campaign_id and x.group_id = money_transfer.group_id;
  end if;
  perform agarias.check_document(doc);
  update agarias.campaign_characters x set document = doc, revision = x.revision + 1, updated_at = now()
   where x.campaign_id = p.campaign_id and x.pc_id = p.pc_id returning * into p;
  perform agarias.shared_log(campaign_id, fake, null, null, a, pc_id, who, case direction when 'depositar' then 'dinero_entra' else 'dinero_sale' end,
    null, null, amount_cp, who || case direction when 'depositar' then ' depositó ' else ' retiró ' end || amount_cp || ' pc ' ||
    case direction when 'depositar' then 'en ' else 'de ' end || case when alliance_id is not null then 'el Tesoro de la Alianza.' else 'el fondo del grupo.' end);
  res := jsonb_build_object('revision', p.revision, 'document', p.document, 'treasuryCp', have, 'pending', null);
  insert into agarias.shared_requests (campaign_id, request_id, result) values (campaign_id, request_id, res - 'document');
  return res;
end $$;


-- ─────────────────────────── 3. miembros ───────────────────────────

/**
 * Altas, bajas y cambios de miembros. DM: todo. Miembro con «administrar»: todo menos
 * nombrar o quitar al Líder. Quitar = left_at (pierde el acceso al instante; sus
 * objetos personales siguen en su ficha; lo que depositó es de la Alianza).
 */
create or replace function public.alliance_member_set(campaign_id text, key text, acting_pc text, alliance_id text,
                                                      member_key text, pc_id text default null, npc_name text default null,
                                                      role text default 'miembro', perms text[] default null,
                                                      votes boolean default true, remove boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  is_dm boolean := a->>'role' = 'dm';
  me agarias.alliance_members;
  cur agarias.alliance_members;
  ok_perms text[] := array['ver','depositar','retirar','dinero','organizar','administrar'];
  def_perms text[];
  who text;
begin
  if not exists (select 1 from agarias.alliances t where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  if not is_dm then
    perform agarias.acting_pc(campaign_id, a, acting_pc);
    me := agarias.alliance_member(campaign_id, alliance_id, acting_pc);
    if me.member_key is null or not (me.role = 'lider' or 'administrar' = any (me.perms)) then perform agarias.fail('forbidden'); end if;
    -- Mesa redonda: los miembros (y quién vota) los decide sólo el DM. Los PNJ también son cosa del DM.
    if (select t.government from agarias.alliances t where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id) = 'mesa'
       or member_key like 'pnj:%' then
      perform agarias.fail('forbidden');
    end if;
  end if;
  if role not in ('lider','admin','miembro') then perform agarias.fail('invalid'); end if;
  if member_key !~ '^(pc|pnj):[a-z0-9]{6,24}$' then perform agarias.fail('invalid'); end if;
  if perms is not null and not perms <@ ok_perms then perform agarias.fail('invalid'); end if;
  select * into cur from agarias.alliance_members t
   where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.member_key = alliance_member_set.member_key for update;
  if not is_dm and (role = 'lider' or cur.role = 'lider') then perform agarias.fail('forbidden'); end if;
  -- Quién vota no lo cambia un jugador.
  if not is_dm then votes := case when cur.member_key is null then true else cur.votes end; end if;
  if member_key like 'pc:%' then
    pc_id := substr(member_key, 4);
    if not exists (select 1 from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = alliance_member_set.pc_id
                     and (remove or t.status = 'activo')) then
      perform agarias.fail('not_found');
    end if;
    npc_name := null;
  else
    pc_id := null;
    npc_name := left(regexp_replace(btrim(coalesce(npc_name, cur.npc_name, '')), '\s+', ' ', 'g'), 60);
    if npc_name = '' then perform agarias.fail('invalid'); end if;
  end if;
  who := coalesce(npc_name, (select agarias.pc_name(t) from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = alliance_member_set.pc_id));

  if remove then
    update agarias.alliance_members t set left_at = now()
     where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.member_key = alliance_member_set.member_key and t.left_at is null;
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', acting_pc, case when is_dm then 'DM' else coalesce((select agarias.pc_name(t) from agarias.campaign_characters t where t.campaign_id = alliance_member_set.campaign_id and t.pc_id = acting_pc), 'Alguien') end,
            'miembro_sale', who || ' deja la Alianza.');
    return jsonb_build_object('memberKey', member_key, 'removed', true);
  end if;

  def_perms := case role when 'miembro' then array['ver','depositar','retirar','dinero'] else ok_perms end;
  -- Un solo Líder: nombrar a otro degrada al anterior a administrador.
  if role = 'lider' then
    update agarias.alliance_members t set role = 'admin'
     where t.campaign_id = alliance_member_set.campaign_id and t.alliance_id = alliance_member_set.alliance_id and t.role = 'lider' and t.member_key <> alliance_member_set.member_key;
  end if;
  insert into agarias.alliance_members as t (campaign_id, alliance_id, member_key, pc_id, npc_name, role, perms, votes, left_at)
  values (alliance_member_set.campaign_id, alliance_member_set.alliance_id, alliance_member_set.member_key, pc_id, npc_name, role,
          coalesce(perms, def_perms), coalesce(votes, true), null)
  on conflict on constraint alliance_members_pkey do update
    set role = excluded.role, perms = coalesce(alliance_member_set.perms, case when t.role = excluded.role then t.perms else def_perms end),
        votes = excluded.votes, npc_name = excluded.npc_name, left_at = null,
        joined_at = case when t.left_at is not null then now() else t.joined_at end;
  if cur.member_key is null or cur.left_at is not null then
    insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text)
    values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', acting_pc, case when is_dm then 'DM' else 'Administración' end,
            'miembro_entra', who || ' entra en la Alianza.');
  end if;
  return jsonb_build_object('memberKey', member_key, 'role', role);
end $$;


-- ─────────────────────────── 4. límite de propuestas ───────────────────────────

create or replace function agarias.proposal_limit()
returns trigger language plpgsql set search_path = pg_catalog, agarias as $$
begin
  if new.author_key <> 'dm' and (select count(*) from agarias.alliance_proposals t where t.campaign_id = new.campaign_id
        and t.alliance_id = new.alliance_id and t.author_key = new.author_key and t.status = 'abierta') >= 10 then
    perform agarias.fail('rate_limited');
  end if;
  if (select count(*) from agarias.alliance_proposals t where t.campaign_id = new.campaign_id
        and t.alliance_id = new.alliance_id and t.status = 'abierta') >= 50 then
    perform agarias.fail('rate_limited');
  end if;
  return new;
end $$;
drop trigger if exists alliance_proposals_limit on agarias.alliance_proposals;
create trigger alliance_proposals_limit before insert on agarias.alliance_proposals
  for each row execute function agarias.proposal_limit();

-- ─────────────────────────── 5. propuestas libres ───────────────────────────

/** Propuesta libre o para elegir al editor del mapa (Mesa redonda). */
create or replace function public.proposal_create(campaign_id text, key text, pc_id text, alliance_id text, kind text,
                                                  title text, payload jsonb default '{}'::jsonb, deadline_day int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, agarias as $$
declare
  a jsonb := agarias.active_actor(campaign_id, key);
  m agarias.alliance_members;
  pid text := agarias.short_id();
  author text;
  today int := coalesce(agarias.world_day(campaign_id), 0);
  clean text := left(regexp_replace(btrim(coalesce(title, '')), '\s+', ' ', 'g'), 160);
begin
  if kind not in ('editor','texto') or char_length(clean) < 1 or jsonb_typeof(coalesce(payload, '{}'::jsonb)) <> 'object' then perform agarias.fail('invalid'); end if;
  if deadline_day is not null and deadline_day not between today and today + 60 then perform agarias.fail('invalid'); end if;
  if not exists (select 1 from agarias.alliances t where t.campaign_id = proposal_create.campaign_id and t.alliance_id = proposal_create.alliance_id) then
    perform agarias.fail('not_found');
  end if;
  if a->>'role' = 'dm' then author := 'dm';
  else
    perform agarias.acting_pc(campaign_id, a, pc_id);
    m := agarias.alliance_member(campaign_id, alliance_id, pc_id);
    if m.member_key is null then perform agarias.fail('forbidden'); end if;
    author := m.member_key;
  end if;
  if kind = 'editor' then
    -- El editor del mapa tiene que ser un PJ miembro de la Alianza.
    if (payload->>'editorKey') !~ '^pc:[a-z0-9]{6,24}$' or not exists (select 1 from agarias.alliance_members t
         where t.campaign_id = proposal_create.campaign_id and t.alliance_id = proposal_create.alliance_id
           and t.member_key = payload->>'editorKey' and t.left_at is null) then
      perform agarias.fail('invalid');
    end if;
    payload := jsonb_build_object('editorKey', payload->>'editorKey');
  end if;
  insert into agarias.alliance_proposals (campaign_id, proposal_id, alliance_id, author_key, kind, title, payload, deadline_day)
  values (campaign_id, pid, alliance_id, author, kind, clean, coalesce(payload, '{}'::jsonb), deadline_day);
  insert into agarias.shared_ledger (campaign_id, alliance_id, day, member_id, pc_id, actor, action, text, data)
  values (campaign_id, alliance_id, agarias.world_day(campaign_id), a->>'memberId', pc_id, author, 'propuesta',
          'Nueva propuesta: ' || clean, jsonb_build_object('proposalId', pid));
  return jsonb_build_object('proposalId', pid);
end $$;
