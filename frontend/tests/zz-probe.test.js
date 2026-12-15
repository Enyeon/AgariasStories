import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { simular, oficiosFantasma } from '../src/domain/alianzas/dia-fantasma.js';
it('p', () => {
  const o = [];
  for (const of of oficiosFantasma()) {
    for (const exp of ['novato', 'maestro']) {
      const t0 = Date.now();
      const r = simular({ oficio: of.id, actividad: of.actividades[0].id, dias: 30, experiencia: exp, semilla: 7 });
      o.push(`${of.id} ${exp} ${Date.now()-t0}ms err=${r.error} u=${r.unidades} valor=${r.valorCp} inc=${r.incidentes} hall=${r.hallazgos} rot=${r.roturas} herr=${r.herramienta} lotes=${r.lotes?.slice(0,3).map(l=>l.nombre+'×'+l.n+' '+l.ref).join('; ')}`);
    }
  }
  const a = simular({ oficio: 'mineria', actividad: 'I', dias: 5, semilla: 3 }); const b = simular({ oficio: 'mineria', actividad: 'I', dias: 5, semilla: 3 });
  o.push('determinista ' + (JSON.stringify(a) === JSON.stringify(b)));
  writeFileSync('/tmp/probe.txt', o.join('\n'));
});
