-- AgSt 2.74 · Vehículos con patas (caminantes) de la Construcción.
--
-- Amplía la lista de tipos que el servidor conoce (casillas de objetos y de
-- armas para vehicle_give / vehicle_take): andador de carga, casa caminante,
-- fortaleza andante y coloso de asedio. Es la misma copia que
-- data/oficios/construccion.json › vehiculos.tipos (tests/agst-274.test.js lo
-- comprueba). No cambia datos: sólo la función. Se puede aplicar dos veces.

create or replace function agarias.vehicle_kinds()
returns jsonb language sql immutable set search_path = pg_catalog as $$
  select '{"carretilla":["tierra",12,2],"carreta":["tierra",40,6],"carro":["tierra",80,12],"bote":["agua",20,2],"balandro":["agua",100,14],"galeon":["agua",220,30],"andador":["tierra",60,8],"casa-caminante":["tierra",150,16],"fortaleza-andante":["tierra",260,40],"coloso":["tierra",400,60]}'::jsonb
$$;

do $$
begin
  execute 'revoke all on function agarias.vehicle_kinds() from public';
end $$;
