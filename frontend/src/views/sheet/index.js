// Registro de pestañas de la ficha. Para añadir una pestaña: crea su módulo
// con render(ctx) y sus acciones, y regístrala aquí.

import { renderSummary, summaryActions } from './summary.js';
import { renderProgression, progressionActions, progressionChanges } from './progression.js';
import { renderFeatures, featuresActions } from './features.js';
import { renderEquipment, equipmentActions } from './equipment.js';
import { renderSpells, spellsActions } from './spells.js';
import { renderStory, storyActions, storyChanges } from './story.js';
import { renderDm, extrasActions } from './extras.js';
import { renderCompanions, companionActions } from './companions.js';
import { backgroundActions } from './background.js';
import { renderWorkshop, workshopActions, workshopChanges } from './workshop.js';
import { hasWorkshop } from '../../domain/workshop.js';
import { renderPacificar, pacificarActions, pacificarChanges, pacificarVisible } from './pacificar.js';
import { contentStatus } from '../../content/snapshots.js';
import { pendingSpellChoices, pendingDeferredChoices, classChoiceStatus, deferredTab } from '../../domain/class-choices.js';
import { featChoiceStatus } from '../../domain/feat-choices.js';
import { milestoneStatChoices, classFeatures } from '../../domain/rules.js';
import { spellAllowance } from './spells.js';

const hasPendingSpellChoices = (c) => [...new Set(c.levels.map((l) => l.classKey))].some((k) => pendingSpellChoices(c, k).length > 0);

/**
 * 2.34: ¿queda algo por elegir en Rasgos? Competencias de dotes y de la raza,
 * elecciones de rasgos de clase, subclase y el atributo de un rasgo de nivel.
 */
function rasgosPendientes({ character: c }) {
  if (featChoiceStatus(c).some((s) => s.quedan > 0)) return true;
  if (milestoneStatChoices(c).some((m) => m.faltan > 0)) return true;
  const clases = [...new Set(c.levels.map((l) => l.classKey))];
  if (clases.some((k) => classChoiceStatus(c, k).missing.some((m) => m.cantidad > 0 && [null, 'rasgos'].includes(deferredTab(m.def))))) return true;
  return classFeatures(c).some((f) => !f.missing && !f.subclass && f.subclassLevel && f.level >= f.subclassLevel && !f.subclassPending);
}

/** 2.34: ¿queda algo por elegir en Conjuros? (con el catálogo cargado, también trucos, conocidos y preparados) */
function conjurosPendientes(ctx) {
  if (hasPendingSpellChoices(ctx.character)) return true;
  if (!ctx.spells) return false;
  try { return spellAllowance(ctx).total > 0; } catch { return false; }
}

export const TABS = [
  { id: 'resumen', label: 'Resumen', render: renderSummary },
  {
    id: 'progresion', label: 'Progresión', render: renderProgression,
    attention: ({ character, sheet }) => !character.race.key || sheet.level === 0 || sheet.pendingRaceChoices || sheet.pendingBackground
      || sheet.languages.chosen.length < sheet.languages.picks,
  },
  { id: 'rasgos', label: 'Rasgos', render: renderFeatures, attention: rasgosPendientes },
  {
    id: 'conjuros', label: 'Conjuros', render: renderSpells, needsSpells: true,
    visible: ({ character, sheet }) => sheet.spellcasting.isCaster || character.spells.known.length > 0 || hasPendingSpellChoices(character),
    // Conjuros de rasgos que quedaron por elegir, y trucos/conocidos/preparados libres.
    attention: conjurosPendientes,
  },
  {
    id: 'taller', label: 'Taller', render: renderWorkshop,
    visible: ({ character }) => hasWorkshop(character),
    // Esquemas que quedaron por elegir al subir de nivel.
    attention: ({ character }) => pendingDeferredChoices(character, 'taller').length > 0,
  },
  { id: 'pacificar', label: '🕊️ Pacificar', render: renderPacificar, visible: pacificarVisible },
  { id: 'equipo', label: 'Equipo', render: renderEquipment },
  { id: 'criaturas', label: 'Criaturas', render: renderCompanions, visible: ({ character, sheet, readOnly }) => !readOnly || sheet.bloodSummoning || sheet.creatureGroups.length > 0 || (character.companions ?? []).length > 0 },
  { id: 'historia', label: 'Historia', render: renderStory },
  { id: 'dm', label: 'Campaña', render: renderDm, visible: ({ character, readOnly }) => !readOnly || character.epicBoons.length > 0 || Boolean(character.campaign),
    attention: ({ character }) => contentStatus(character).some((i) => i.state === 'retirado' || i.state === 'desconocido') },
];

export const ACTIONS = {
  ...summaryActions,
  ...progressionActions,
  ...featuresActions,
  ...equipmentActions,
  ...spellsActions,
  ...storyActions,
  ...extrasActions,
  ...companionActions,
  ...backgroundActions,
  ...workshopActions,
  ...pacificarActions,
};

export const CHANGES = { ...progressionChanges, ...storyChanges, 'workshop-equip': workshopChanges.equip, 'workshop-filter': workshopChanges.filter, pacif: pacificarChanges.pacif };
