# Datos de juego: origen, formato y puntos a verificar

Los datos de `frontend/src/data/` se generaron **automáticamente** a partir de los
módulos JavaScript del proyecto original (`constantes.js`, `clases_clase/*.js`,
`razas-catalogo.js`, `blood_creatures.js` y el HTML de acciones/condiciones), con
el script `tools/extract_data.mjs`. **No se inventó ni se reescribió contenido de
reglas.** Sólo se hicieron estas correcciones, todas puramente técnicas:

| Corrección | Motivo |
|---|---|
| 12 nombres del catálogo de razas apuntaban a claves inexistentes (p. ej. `Goblins` → `Goblin`, `Oso (Pandaros)` → `Oso (Pandawa)`) | Esas razas no se podían elegir en el original |
| `Cambiante (Cazasalvaje)` aparecía dos veces en el catálogo | Se asignó a `… - Arcano 1` y `… - Arcano 2`, que sí existen en los datos |
| `Jötunn de Piedra (Bergjötunn)` duplicado en el catálogo | Se dejó una sola entrada |
| Criaturas de Sangre: el campo `vida` contenía HTML | Se convirtió en `hpPercent` (50 % / 75 % de los PG del invocador) |
| Artífice (`clase-artifice.js`) existía pero nunca se registraba | Ahora aparece en «Caldero de Tasha» |

## Formato

- `races.json`: claves originales (`velocidad`, `fly`, `choice`, `choices`, `lenguage`,
  `yaHabla`, `languageElection`, `choiceIdioma`, `puedeElegirDote`, `info`…).
- `classes/<clave>.json`: un archivo por clase (`nombre`, `claseName`, `seccion`,
  `dadoDeGolpe`, `nivelesDeAumento`, `conjurador`, `attribute`, `niveles[n]`).
  **Para añadir una clase basta con copiar un JSON aquí**; se registra sola.
- `feats.json`, `epic-boons.json`, `spells.json`, `languages.json`,
  `race-catalog.json`, `race-tags.json`, `race-badges.json`, `blood-creatures.json`,
  `rules-reference.json`.
- Las tablas de espacios de conjuro están en `frontend/src/domain/spellcasting.js`
  (copiadas literalmente de `hechizos.js`).

## Datos añadidos en la v2.1

| Dato | Detalle |
|---|---|
| `backgrounds.json` | Acólito y Criminal con el texto aportado por el autor; Sabio y Soldado con la mecánica del SRD 5.2 (CC-BY-4.0) y descripción breve propia — **marcados «Verificar»**; Solitario y Huérfano (nombres del proyecto original, sin reglas: marcados «Sin reglas aún») |
| `pericias` en `classes/picaro.json` (`{"1":2,"6":2}`) y `classes/bardo.json` (`{"3":2,"10":2}`) | Regla estándar de 5e; los datos de esas clases no tenían el rasgo escrito |
| `pericias: 1` en las dotes «Experto en habilidades» y «Prodigio» | Lo dice su propio texto |

Están los 16 trasfondos del Manual del Jugador 2024 (más Solitario y Huérfano
de Agarias, pendientes de reglas). Las dotes de origen se enlazan con su nombre
en `feats.json` y `featNote` guarda el nombre o la variante del manual:
Iniciado Mágico (Clérigo / Druida / Mago), Habilidoso («Experto» /
«Experimentado»), Duro («Robusto»), Curador («Sanador»), Peleador de taberna
(«Alborotador de taberna»). Afortunado, Artesano y Músico se añadieron a
`feats.json`. La dote Artesano da un 20 % de descuento en la Tienda en objetos no
mágicos. El equipo usa los nombres del catálogo de la Tienda cuando hay uno
equivalente (ropa fina, palanca, linterna sorda, grilletes…) para que se
reconozca al vender. Las monedas del equipo son po.

### Cómo añadir trasfondos oficiales o de Agarias
Añade una entrada a `backgrounds.json` con una clave única:

```json
"marinero": {
  "name": "Marinero", "source": "Agarias",
  "description": "…",
  "abilityOptions": ["fuerza", "destreza", "sabiduria"],
  "feat": "Nombre exacto de una dote de feats.json (o null)",
  "skills": ["Atletismo", "Percepción"],
  "tools": ["Herramientas de navegante"],
  "languages": 0,
  "equipment": [{ "label": "A", "text": "Cuerda, garfio y 10 po" }, { "label": "B", "text": "50 po" }],
  "feature": { "name": "Rasgo opcional", "text": "…" }
}
```

`source` agrupa en el selector. Opcionales: `verify: true` (muestra «Verificar»)
y `pending: true` (muestra «Sin reglas aún»), `featNote` (variante de la dote),
`skillChoices: [{ "count": 1, "options": [...] }]` (habilidades a elegir),
`featOptions: [...]` (con `feat: null`: el jugador elige la dote) y `legacy: true`
(libro anterior a 2024). El test `background.test.js` comprueba que las
habilidades existan y que las dotes del Manual 2024 y las de origen estén en
`feats.json`.

### Trasfondos de otros libros (AgSt 1.16)

Sólo material oficial de Wizards of the Coast (nada de homebrew ni Unearthed Arcana).
Los textos son resúmenes con palabras propias, no copias del libro.

- **Formato 2024** (atributos, dote, dos habilidades, una herramienta, equipo A o
  50 po): *Héroes de Faerûn* (18), *Eberron: Forja del Artífice* (19), *El libro
  de los apetitos de Astarion* (3), *Ravenloft: Los horrores internos* (4) y
  *Arcanos desatados* (10). Muchas de sus dotes de origen (Iniciado del Culto del
  Dragón, Marca de Creación, Dones oscuros…) **aún no están en `feats.json`**: la
  ficha muestra «no está en los datos» y el jugador la anota en Rasgos. Sólo los 10
  de Faerûn con equipo conocido tienen la opción A; los demás dan 50 po.
- **Anteriores a 2024** (`legacy: true`): PHB 2014 (Héroe del pueblo, Forastero,
  Pilluelo y variantes), Costa de la Espada, Tumba de la Aniquilación, Saltmarsh,
  Acquisitions Inc., Theros, Wildemount, Descenso a Avernus, Rávnica, Luz de las
  Brujas, Spelljammer, Strixhaven, Dragonlance, Gigantes y Planescape. Siguen la
  regla de compatibilidad del Manual 2024: tres atributos cualesquiera, una dote de
  origen a elegir (salvo los que ya daban una dote concreta) y 50 po de equipo.
  Conservan sus habilidades, herramientas, idiomas y rasgo. Rávnica y dos de
  Strixhaven están marcados «Verificar».
- Se omitieron las versiones 2014 que tienen versión 2024 (Acólito, Sabio,
  Arqueólogo, Agente de una casa, Atormentado, Investigador…).
- **Rasgos alternativos** (`background-features.json`): Culto del Infiltrador
  Dragón, Erudito del Dragón, Explorador profundo, Experiencia en la
  Infraoscuridad y los cinco generales de Van Richten. Sustituyen al rasgo de
  cualquier trasfondo (selector «Rasgo alternativo» en la ficha). Los marcados
  `verify` deben cotejarse con el libro: basta con reemplazar `text`.

## Shadow Knight (v2.2)

`classes/shadow.json` se regeneró a partir del texto del autor
(`docs/fuentes/shadow-knight.md`) con `tools/homebrewery_class.py`. La versión
anterior está en `docs/historial/shadow-anterior.json`.

- Las 5 **Manifestaciones de la Sombra** son la elección de nivel 3 (como una
  subclase). El campo nuevo `subclaseNombre` hace que la app diga «Manifestación
  de la Sombra» en vez de «Subclase».
- El campo nuevo `cdClase` calcula la **CD de Manifestación** (8 + competencia +
  el mejor modificador entre Carisma y Sabiduría).
- «Intercambio a Larga Distancia» pasa al nivel 7 y «Cualidad adicional» al 12
  (así lo indica el texto). Cada «###» del texto es una tarjeta propia.
- Tabla de progresión: «Invocar/Salvar Sombras» se renombraron a «Sombras
  activas/reservadas» (el texto nuevo las llama así; **valores sin cambios**) y se
  añadió la columna «Radio de presencia».
- **Se conservó** lo que el texto no menciona: dado de golpe d6, atributos
  iniciales, niveles de mejora y el aumento de nivel 20 (CAR +2, +2 a DES o INT,
  máximo 25). **Verificar** si ese aumento sigue vigente con «Dominio del Soberano».
- **Rasgos de la versión anterior que ya no aparecen**: Sombra Viva, Esencia de
  Linaje I y II, El arte de las armas, Esencia de las Sombras y Ataque Crítico.

### Convertir otra clase escrita en Homebrewery
1. Guarda el texto en `docs/fuentes/<clase>.md`.
2. Añade una entrada en `CLASS_CONFIG` de `tools/homebrewery_class.py` (qué
   sección es la subclase, rasgos que cambian de nivel, columnas extra…).
3. Ejecuta `python tools/homebrewery_class.py <clase> docs/fuentes/<clase>.md`.
   Sólo reescribe los rasgos; el resto del JSON se conserva.

## Razas: campos nuevos e historia (AgSt 1.30)

Una raza puede declarar (todo opcional, compatible con lo existente). El
validador `content/race-data.js` y la prueba `tests/race-data.test.js`
comprueban que encajen.

| Campo | Para qué |
|---|---|
| `linaje` | Id de su historia en `data/race-lore.json`. **Todas las variantes y subrazas de un linaje comparten la misma historia** |
| `tipo`, `tamano`, `origen` | Insignias en el selector y en Rasgos (por ejemplo «Humanoide · Mediano · 🌌 La Luna») |
| `descripcion` | Una o dos frases; se ve en el selector y en «Leer más» (antes no se mostraba) |
| `anatomiaDraconica` | `true` en las 15 razas «Dracónido…». El jugador elige alas y cola; con alas se muestra el **Vuelo dracónico** (regla oficial, nivel 5); con cola, la **Cola dracónica** (regla de Agarias: prensil sin empuñar armas, ataque sin armas de 1d4 contundente) |
| `pisoMinimo` | Lord 100: piso desde el que aparece en la Tienda |

**`data/race-lore.json`:**

- Formato: `{ "<linaje>": { nombre, resumen, secciones: [{ titulo, texto }], relacionadas? } }`.
- Dónde se lee: en el selector de raza («📜 Historia: …», plegable) y en la
  pestaña Rasgos («Leer más» → «📜 Historia de esta raza»).
- Si una raza no tiene historia, no aparece nada.

**Añadir el lore de una raza existente:** se crea su entrada en
`race-lore.json` y se pone `"linaje"` en sus variantes de `races.json`. No hay
que tocar código.

**Catálogo:** «Razas de Agarias Pt. V: Aliens» (nuevo) y «Pt. VI: Extra's»
(antes Pt. V). Las claves de las razas no cambian, así que los personajes
guardados siguen funcionando.

## ⚠️ Información que necesita verificación

No se modificó nada de lo siguiente; se deja señalado para que lo revise quien
conozca el diseño de Agarias (puede ser homebrew intencionado).

### Clases
- **Atributo de conjuro distinto del PHB**: Clérigo, Druida y Explorador usan
  *Inteligencia* (PHB: Sabiduría); Paladín y Brujo usan *Sabiduría* (PHB: Carisma).
- **Datos incompletos**: Pícaro y Tiznado sólo tienen los niveles 1-4 definidos.
  La mayoría de clases del Manual (Brujo, Clérigo, Druida, Explorador, Guerrero,
  Hechicero, Mago, Monje, Paladín, Artífice) tienen 17-19 niveles sin rasgos
  descritos. La app lo indica como «Pendiente de datos».
- **Artífice**: dado de golpe d6 (PHB/Tasha: d8) y sólo 1 nivel con rasgos.
- **Bárbaro**: el aumento de FUE/CON +4 (máx. 25) está en el nivel **19**; en el
  PHB «Campeón primitivo» es el nivel 20.
- **Tiznado**: `conjurador: "alternativo"` sin atributo de conjuro, así que no se
  calculan CD ni ataque de conjuros.
- **Anomalía**: es lanzador, pero ningún conjuro la incluye en `conjuradorTrue`,
  por lo que el filtro «Sólo de mis clases» no muestra nada para ella.
- Varias tablas `infoCubo` / `tablaClase` / `informacionNivel` (Vinculador,
  Tiznado…) están vacías (plantillas «✦ ✦»).
- **Brujo**: la tabla de espacios mezcla espacios de pacto y Arcanum Místico
  (p. ej. nivel 11 = 3 de nivel 5 + 1 de nivel 6). En el PHB el Arcanum no son espacios.

### Razas
- `Orco (Eberron)` tiene la clave `Fuerza` en mayúscula (no se suma como bonificación).
- `Tiflin (Alado)` aparece en el catálogo pero no tiene datos: se omitió del selector.
- `Medio Elfo` permite elegir Carisma con su +1 doble (en el PHB se excluye Carisma).
- Rasgo «Dureza» (+1 PG/nivel): sólo 5 razas lo tienen marcado (`race-badges.json`).

### Conjuros (`spells.json`) — erratas que la app normaliza al filtrar
- Escuela: `Trasmutación` (Garrote, Reparar, Hablar con las plantas),
  `Necromancia` (Falsa vida, Infligir heridas), `abjuración` (Armadura de mago),
  `Ilución` (Boca mágica), `Rvocación` (Tormenta de fuego),
  `1 acción` (Nube aniquiladora — campo probablemente desplazado), vacía (Patrón hipnótico).
- Tipo: `Curacuón` (Restablecimiento menor, Curar heridas en masa), `Acido`
  (Flecha ácida de Melf), `Solcial` (Dominar bestia), vacío (Detectar trampas, Hacer añicos).
- Clase: `artífice` (Respirar bajo el agua), `paladín` (Geas).
- El filtro ofrece «Nivel 10 (homebrew)», pero no hay ningún conjuro de nivel 10.

### Dotes y bendiciones
- «Duro» suma +2 PG por nivel (como el original y el PHB). «Bendición épica del
  lanzamiento de hechizos» usa `limitAmountOpcional`; se trata igual que
  `aumentarStatOpcional` (+1 al atributo elegido).
- Los requisitos de raza se comprueban con `race-tags.json` o por nombre parcial
  (p. ej. «Elfo»).

## Datos corregidos en la v3 (noviembre de 2026)

Scripts reproducibles en `tools/` (se pueden volver a ejecutar sin efectos extra):

| Problema | Corrección | Script |
|---|---|---|
| 15 de 18 clases tenían el bloque inicial del Bárbaro (salvaciones FUE/CON, competencias, equipo, «1d12» de PG) | Competencias estructuradas (`competencias`, `competenciasMulticlase`, `equipoInicial`, `oroInicial`) para las 12 clases del Manual, el Artífice (Tasha), el Cazador y el Shadow Knight; el texto de «Atributos de clase» se regenera a partir de esos datos y del `dadoDeGolpe` real | `class_proficiencies.py` |
| 12 clases ofrecían las subclases de la Anomalía («Hebra Paradoja / Error / Virus / .exe») o subclases vacías, siempre a nivel 3 | Subclases oficiales en su nivel correcto (Clérigo, Brujo y Hechicero a nivel 1; Druida y Mago a nivel 2; resto a nivel 3), con descripción breve y `rasgosPendientes: true`. Se conservan las que tenían contenido (Borracho Errante del Monje) | `class_subclasses.py` |
| Condiciones con texto erróneo; tipos de daño mezclados con estados; «Fuerza (Strength)»; faltaban 5 tipos de daño | Referencia nueva con 15 condiciones oficiales, 13 tipos de daño oficiales + Profano y Sagrado (Agarias) y estados de Agarias separados. Copia de la anterior en `docs/historial/rules-reference-v2.json` | `rules_reference.py` |
| La dote «Duro» y la Invocación de sangre estaban escritas en el código | Ahora son efectos en los datos (`efectos` en `feats.json` y en la subclase del Cazador) | — |
| Errata «Inteligrncia» (Cazador) | Corregida al regenerar el texto | `class_proficiencies.py` |

Los textos anteriores de «Atributos de clase» están en
`frontend/src/data/legacy/atributos-iniciales-v2.json`: la migración 2→3 los usa
para sustituir, en personajes guardados, sólo los que el usuario no había editado.

### Pendiente de su autor (marcado en la app como «Pendiente»)

- **Anomalía, Tiznado y Vinculador**: salvaciones, competencias, equipo y
  competencias de multiclase. Sus datos eran una copia del Bárbaro y se retiraron.
- **Subclases de Tiznado y Vinculador**: tenían las «Hebras» de la Anomalía; se
  retiraron y la clase muestra «subclases pendientes». (Las de la Anomalía se conservan.)
- **Multiclase del Cazador y del Shadow Knight**: no está en sus textos originales.
- ~~Estados de Agarias, Contusionado y Provocado~~ → **resuelto en AgSt 1.29**: el DM
  definió Provocado, Corrupto, Dolor y Vacío (qué hace, cuándo se aplica y cómo termina);
  se retiraron Contusionado y Desgarro, y **Vacío** es también un tipo de daño de Agarias.
  Todas son recomendaciones opcionales (`tools/rules_reference.py`).
- **Rasgos de nivel de las subclases oficiales**: sólo nombre y resumen.
- **Rasgos por nivel de varias clases oficiales**: los encabezados internos
  (`informacionNivel`) de varias clases siguen siendo los del Bárbaro. La app no
  los muestra, pero conviene limpiarlos al cargar los rasgos reales.

### A revisar

- **Artífice**: en Tasha's el dado de golpe es **d8**; los datos tienen **d6**. No
  se cambió porque modificaría los PG de personajes existentes: confírmalo y,
  si procede, cambia `dadoDeGolpe` en `artifice.json`.
- **Profano y Sagrado**: tipos de daño propios de Agarias (decisión del DM). Una
  resistencia a Necrótico/Radiante NO cubre Profano/Sagrado salvo que se diga.

### Razas de Agarias Pt. V: Aliens (AgSt 1.31)

Las razas alienígenas se generan con `python3 tools/aliens_agarias.py` (idempotente): escribe las razas en
`races.json`, ordena el grupo «Razas de Agarias Pt. V: Aliens» en `race-catalog.json` y añade la historia de
cada linaje en `race-lore.json`. Las subrazas son entradas separadas que comparten `linaje` (y, por tanto,
historia). Linajes: `varkai`, `vhorr`, `sembradores`, `thri-kreen` (oficial + Guardias del Vacío),
`medusoides`, `micelianos`, `cthulhianos`, `crystali`, `draconido-vacio` y `selenkos`.

Reglas de equilibrio que comprueban los tests: +3 de atributos en total, sin tamaño Grande, sin inmunidades
nuevas y vuelo sólo sin armadura media ni pesada. La tecnología de los Varkai es equipo de la Tienda.

### Aliens en la Tienda (AgSt 1.32)

- `data/shop/lord100.json` → `aliens`: `minFloor` (50) y los comerciantes aliens (piso, oficio, familia de raza,
  nombre, retrato y objetos). `content/lord100.js` lanza un error si alguno queda por debajo de `minFloor`.
- `data/shop/items.json`: la tecnología Varkai (camuflaje óptico, lanza retráctil, cañón de plasma) y otros objetos
  aliens llevan la etiqueta `exclusivo`: sólo entran en una tienda por id (ni por categoría ni por rotación).
- `data/shop/races.json`: familias `alien` y una por especie. Una familia puede tener `wariness` (recelo general de
  los comerciantes); hoy sólo los Vhorr (−15), salvo comerciantes de su misma familia o con actitud propia hacia ella.

### Invocaciones de clase, caramelos, Inhibición y raza recomendada (AgSt 1.35)

- **`data/class-creatures.json`** → `grupos.<id>.criaturas`: bloques de invocaciones de una clase o raza. Un
  grupo se habilita con `{ "type": "habilita", "value": "invocaciones_<id>" }` (hoy existe `invocaciones_ink`) y
  aparece en *Añadir criatura → De un catálogo* (referencia `clase:<grupo>:<id>`). Campos: `name`, `size`,
  `creatureType`, `ac` (número o `{ "base", "bc": true }`), `hp` (`{ "base", "porNivel", "atributo"? }`, con el
  nivel total del personaje; `hpTexto` explica la fórmula), `speed`, `abilities`, `senses`, `languages`,
  `capacidad` (`false` = no ocupa capacidad), `traits`/`actions`/`reactions` (`[{ name, text }]`) y
  `mejoras` (`[{ nivel, texto }]`, se muestran al alcanzar el nivel).
- **Capacidad de Manifestación:** `bono` con `target: "invocaciones"` (admite `desdeTabla`). Cuentan los vínculos de
  tipo «invocación» presentes que ocupan capacidad; la pestaña Criaturas muestra «n / máx.» e impide pasarse.
- **Caramelos** (`habilita: caramelos`, `domain/candy.js`): el creador cede 1 punto (hasta su BC) y recibe un
  objeto consumible con `candy: <atributo>`, que se puede dar a otro PJ. Comerlo da +1 durante 1 hora; desde el
  segundo en 24 horas, drenaje de 1 PG máximo cada 10 minutos (3 si se comen dos o más de golpe), nunca por debajo
  de 1. Lo detiene «Curar el drenaje» (cura de la enfermedad o magia divina/sagrada), que devuelve lo drenado.
  Estado en `character.candy = { ceded, active, drain }`.
- **Inhibición** (`habilita: inhibicion`): la ficha avisa en Resumen, Armas y Conjuros de que nada de lo que hace el
  personaje causa daño.
- **Raza y clase recomendadas:** `razaRecomendada` (lista de claves de raza) en una clase y `claseRecomendada`
  (clave de clase) en una raza. Sólo son avisos en el asistente de nivel y en el selector de raza.
- **PG máximos drenados** (`combat.hpMaxReduction`, AgSt 1.34) y el drenaje de los caramelos se suman, sin bajar
  nunca de 1 PG máximo.

### Raza INK y clase Adaptado (AgSt 1.36)

Se generan con `python3 tools/ink_adaptado.py` (idempotente): la raza `INK` (Pt. V: Aliens, linaje `ink`), su
historia pública, el grupo de invocaciones `ink` de `class-creatures.json` (Conejo racial y el repertorio: Golem,
Loro, Ruleta, Topo, Pulpo, Polilla, Montura, Esponja, Araña y Luciérnaga) y `classes/adaptado.json`.
El diseño completo y las decisiones del autor están en el doc del proyecto `claude/ink-diagnostico.md`.
Importante: el secreto de la cura (Vacío, Experimento 048) **no** se publica en la app; en el lore sólo hay un rumor.
Los tests (`tests/ink.test.js`) comprueban que ninguna invocación ni hechizo hace daño y que el secreto no aparece.

### Experimento 043, Curas elementales y lanzamiento por puntos (AgSt 1.37)

- La raza «INK» pasa a ser el **Experimento 043**, con una entrada por **Sujeto de origen** (Conejo, Gato, Perro,
  Cuervo, Búho, Serpiente, Oso y Ciervo). El Sujeto decide el tamaño (hasta Grande) y es su primera invocación
  (grupo `sujetos` de `class-creatures.json`, con `porRaza: true`: cada criatura sólo aparece para su raza, por
  `razas`). Se habilita con `habilita: invocaciones_sujetos`. Las fichas con la raza «INK» se abren como
  «Experimento 043 (Conejo)» (`RACE_RENAMES` en `domain/validation.js`).
- **Adaptado:** sin Sendas. La subclase es la **Cura elemental** (nivel 5): 13 elementos de las Reglas (sin los
  físicos) más la Tinta, con rasgos en los niveles 5, 10 y 15. Ninguno hace daño.
- **Lanzamiento por puntos** (`lanzamiento.progression: "puntos"`): sin espacios de conjuro; `puntos` nombra el recurso
  (Esencia) y `nivelMaximo` (20 números) da el nivel de conjuro más alto. No cuenta para la multiclase. Los hechizos
  se eligen en la pestaña Conjuros (`listaConjuros` + `conjuradorTrue.adaptado` en `spells.json`).
- **Caramelos:** el +1 ya no caduca; el botón «Recibí curación» quita el drenaje, devuelve lo drenado y se lleva
  los puntos ganados.
- **Reglas:** el estado «Vacío» se quitó; queda el tipo de daño Vacío con la asfixia y el arrastre en su nota.
- Todo se genera con `python3 tools/ink_adaptado.py` (y `tools/rules_reference.py` para las Reglas).

### Pies con casillas, pericia fija y Selenko propio (AgSt 1.38)

- **Casillas:** toda distancia en pies múltiplo de 5 lleva sus casillas (1 casilla = 5 pies): «30 pies (6 casillas)»,
  «60/120 pies (12/24 casillas)», «15 × 5 pies (3 × 1 casillas)». Los datos se convierten con
  `python3 tools/casillas.py` (idempotente; también lo usan los generadores al guardar) y la app lo aplica al mostrar
  texto (`richText` y `domain/units.js`), así que también vale para el Homebrew. No se tocan volúmenes ni
  superficies, medidas que no son múltiplos de 5 (alturas, grosores, «1 pie», proporciones) ni cifras con miles.
  Un test comprueba que no quede ninguna distancia sin casillas en los datos.
- **Pericia fija:** `{ "type": "pericia", "habilidad": "Persuasión" }` da pericia automática en esa habilidad (no
  cuenta entre las pericias que el jugador marca a mano). La usa el Verdan (IA).
- **Selenko:** ya no copia al kobold de Monstruos del Multiverso (sin Grito Dracónico ni Legado Kobold): resistencia
  al Vacío, Patas lunares, Al servicio de los grandes (reacción, BC usos) y Oficio de madriguera.

### Bestiario (`bestiario/monstruos.json`) — AgSt 2.40

- 319 criaturas de «Reglas básicas» (SRD 5.1, CC-BY 4.0; la atribución va en el campo `atribucion`
  y se muestra en el Manual de monstruos) y 5 de Agarias (Dragones del Vacío y Grhagur).
- Se generó a partir del texto de criaturas que pasó el DM: se quitaron 3 duplicados exactos
  (Tiburón gigante, Águila gigante, Enjambre de murciélagos), los restos «Ver más» y «. .», y el
  ataque del Pegaso que estaba entre los rasgos. Las descripciones cortas son propias.
- Todas las distancias en pies llevan casillas. `vdNum` va de 0 a 40: del 31 al 40 son criaturas
  épicas (para niveles superiores a 20) y no tienen PX oficiales.
- Los números de los Dragones del Vacío y de Grhagur son diseño propio (escalados como los
  dragones cromáticos del SRD); la competencia +10 de Grhagur (VD 32) es una extrapolación.

### Armas de fuego (`armas-fuego.json`) — AgSt 2.46

- Pólvoras (negra, blanca), balas (redonda, de papel, metálica con punta redonda o puntiaguda,
  sin casquillo), calibres y 21 familias de armas con sus variantes (`cambia` sobrescribe los
  números de la familia). Las descripciones salen del texto que pasó el DM; los números son
  propuestas (escalados desde las armas de fuego de la Guía del DM) y se ajustan aquí.
- Un arma de la ficha guarda `ref` «af:<familia>[:<variante>]» (la primera variante no se
  escribe) y una munición «mun:<calibre>:<bala>:<pólvora>[:<punta>]». Un arma sólo gasta la
  munición de su calibre, de una bala que admite y de una pólvora que aguanta; las autocargables
  sólo aguantan pólvora blanca (`domain/armas-fuego.js`).
- Se usan en «＋ Añadir arma», «Dar objeto» del DM, el Taller del Ingeniero (una receta por
  familia en `taller.json` con `familia`, y la receta `municion-agarias`), la Forja (formas
  generadas, ids «af-<familia>[--<variante>]») y el Manual de armas de fuego (`/armas-de-fuego`).

### Armamentística (`oficios/armamentistica.json`) — AgSt 2.47

- El Manual de armas de fuego deja el menú principal y vive en la Forja → ⚙️ Armamentística
  (Armas y armaduras, Polvorería, Cartuchería y Manual). Mismo oficio, rango y XP que la Forja.
- `armas-fuego.json` suma calibres por el peso del arma (`clase`: ligera, media, pesada, muy
  pesada; nuevos magnum, 40 mm y cohete), puntas especiales (expansiva, perforante, trazadora),
  balas de bengala y explosivas, y 11 familias nuevas (pistola de chispa, arcabuz, derringer,
  pistola semiautomática, rifle de asalto, rifle express, ametralladoras de manivela y rotativa,
  lanzagranadas, lanzacohetes, pistola de bengalas), más variantes (revólver magnum, escopeta
  de doble cañón y recortada). Las más fuertes piden en la Forja partes `metal-duro`
  (dureza ≥ 4) o `metal-raro` (pc ≥ 2) y en el Taller materiales caros (`taller`).
- Pólvora: negra (salitre y azufre de la Cantera, carbón de la Minería o leña seca) en un bol
  de piedra; blanca (lino, salitre, azufre, resina de pino) en un bol de piedra noble
  (`piedra-noble`). El salitre es un recurso nuevo de la Cantera (zonas I y III). Los boles
  se forjan (`bol-piedra`, `bol-noble`, con `refObra`). La pólvora sale como «cargas» en el
  inventario (`armeria:polvora-<id>`).
- Cartuchería: recetas por las categorías del DM (pólvora negra: rifle o pistola/revólver;
  pólvora blanca: pistola, intermedio, poderoso, sin casquillo; escopeta; granadas y cohetes).
  Gasta cargas, plomo (galena), cobre, lino, resina… según la bala y la punta, y saca munición
  con su referencia «mun:…».
- Minijuegos nuevos: `ensamblado` (planos de `domain/oficios/forja/arquetipos.js`; en la Forja
  al ensamblar armas de fuego y mecanismos y al acabar las demás armas; también los cartuchos)
  y `dosificar` (la mezcla de la pólvora).

### AgSt 2.48

- Forja (`forja-formas.json`): gran espada (mandoble, montante), hoja colosal, katana, espada
  bastarda, claymore, gran ballesta, broquel, pavés, escudo de púas, escudo de cometa, lanzas
  (punta ancha, doble punta, hoja lateral, lanza-nunchaku), nunchaku, arcos (pequeño, pesado,
  gigante), hacha-espada, martillos (pesado, gigante, arrojadizo), hacha cargada y
  lanza-ballesta. Las muy fuertes piden partes `metal-duro`. La lanza-pistola es una familia de
  `armas-fuego.json` (dispara cartuchos de fusil).
- Ciclotecnia: un canon `flexible` se reconoce con o sin los anillos que el árbol de la
  Estructura no muestra (protección, detallador, canales). La Rueda de los Tres Galopes lleva sus
  6 conexiones (la versión sin conexiones queda como variante) y se suma la Rueda de los Cinco
  Galopes.
- Bestiario: Dragón zombi (VD 14) y Dragón esqueleto (VD 13), no muertos con aliento necrótico,
  y Dragón enraizado (VD 15, planta) con aliento de polen venenoso. Diseño propio
  (`/home/claude/bes/propios.py`).

### AgSt 2.49

- Ciclotecnia, páginas del grimorio: `efecto` (opcional, hasta 600 caracteres) es lo que el DM
  escribió para un diseño que nadie conocía (Personaje DM en la Mesa de trabajo del grimorio, o
  «🌀 Efecto de un círculo» en las herramientas de campaña). Se muestra como «Qué hace» y viaja
  a los círculos que se pasan a un soporte.
- Canon: `faltaDiagramar: true` marca un diseño al que le faltan diagramados (el grimorio y la
  guía dicen «Faltan diagramar ciertos círculos…»); `nombres` también lo reconoce por el nombre
  de la página. En un diagrama, `{ pieza, ancla, union }` trae la hoja de otra pieza con su unión.
- Nuevos: el Teletransporte de Hafalth completo (Corazón + seis círculos de cálculo: distancia,
  peso, tamaño, movimiento, cantidad y precisión), y el Movimiento cuasi Perpetuo con su versión
  diagramada, el Movimiento Perpetuo (Rueda de retorno + Sostén del giro).

### AgSt 2.50

- Inventario personal: sin mochila, el PJ lleva 10 objetos encima (antes 4) y 3 armas
  (`CASILLAS_PERSONALES` en `domain/inventory.js` y `personal.base` en `alianzas.json`).
- Herramienta del DM «⚒️ XP de oficios» (`domain/oficios/core/dm-xp.js`): suma o resta
  `oficios.maestria[oficio].xp`, nunca por debajo de 0; no toca especialidades.
- Día Fantasma: la simulación dice cuánta experiencia del oficio darían esas jornadas (`xp`), y
  la calculadora (`calcularXp`) da la experiencia de X días y el rango antes y después.

### AgSt 2.51

- Leñador: `objetivo` en `lenador.json` (qué talar: una madera del bosque o un árbol raro del
  piso; probabilidades PROPUESTA). `trabajar({ …, objetivo })`.
- Carpintería: `data/oficios/carpinteria.json`. Ids del Banco: `seca-<madera>`, `tabla-<madera>`,
  `cep-<madera>` (calidades pobre…excepcional) y `<patrón>-<madera>-<acabado|x>` (tosca…maestra),
  con el código corto de la madera. Estado en `oficios.estado.carpinteria` (torno, alquiler,
  insumos, secando). Las obras en el inventario llevan `carpinteria: { patron, madera, calidad, acabado? }`.
- Forja: los arcos y las ballestas (`A_CARPINTERIA`) ya no se ofrecen para diseños nuevos; las
  formas siguen existiendo para los diseños y proyectos que ya había.

### AgSt 2.52

- Oficios: las semillas de las tiradas llevan la marca de la última actividad guardada
  (`app.marcaTirada()`, el id de la última entrada del historial).
- Carpintería: `muebles` (efectos, casillas extra por calidad) y `encargos` en `carpinteria.json`;
  estado `encargos` y `ofertas`. La ficha guarda `oficios.muebles` (los que colocó en su Alianza).
- Migración `20261218000000_muebles.sql`: inventarios `kind = 'mueble'` con la columna `mueble`
  (el objeto), y las funciones `furniture_place` y `furniture_remove`. Las casillas del servidor
  deben coincidir con `carpinteria.json`.

### AgSt 2.53

- Migración `20261219000000_alianzas_dm.sql`: `alliance_treasury_adjust` (el DM suma o resta
  monedas del Tesoro; registro `dm_dinero_entra` / `dm_dinero_sale`) y `alliance_level_up` (sube
  un nivel, `level` = actual + 1, y cobra `cost_cp` del Tesoro; registro `nivel`).
- Alianzas: sección `rec` (Reclutas: reclutas y contratados) separada de Población.

### AgSt 2.54

- Ganadero: 9 especies nuevas (Cornakaballo, Lanudo de escarcha, Gallina de brasa, Tortuga perlera,
  Polilla lunar; y de la Torre: Alce gigante, Perro infernal, Araña de cristal, Basilisco).
  Campo nuevo `biomas` en una especie: también se cría en los pisos con esos biomas.
- Recursos del Ganadero: campo `usos` (ids de oficios para los que sirve; se muestra en la bolsa),
  `texto` (nota) y `cocina` (puntos de calidad extra en la Cocina: la Carne Prime). Categoría
  nueva `cuerno` (cuernos, perlas y ascuas).

### AgSt 2.55

- Oficio **Construcción** (fase 1): `data/oficios/construccion.json` (preparados, obras, estaciones,
  herramientas de albañil, encargos, minijuego). Dominio en `domain/oficios/construccion/`.
- Preparados del Acopio: `sillar-<piedra>`, `viga-<madera>` y `argamasa`. `planObra` (propios.js)
  los usa primero: cada uno cubre `preparar.cuenta` (3) unidades y suma `puntosExtra` (+1) de
  calidad; `lineaArgamasa`: con 10 baldes la obra dura un 20 % menos.
- Obras de los Terrenos: `works.dias0` y `works.ayuda { quitados, exitos, porPj }`; acción de mercado
  `work` (`estate.workOnWorks`). Tope: la mitad de la obra entre todos, 2 días por PJ y día.

### AgSt 2.56

- `sastreria.json` → `mercado { recargo, materiales: [{ oficio, recurso }] }`: materiales que vende el
  Mercado de la Sastrería (hilos y telas al Costurero; fibras, cuero, pieles, plumas y hierro a la
  bolsa de su oficio). `core/recompensas.js` → `meterEnBolsa` (todo o nada).
- Escenas de Oficios: una pieza animada con rotate/translate no lleva `transform` en el mismo
  elemento (va en un grupo de dentro); lo comprueba `tests/agst-256.test.js`.

### AgSt 2.57

- **Personaje DM:** bolsas infinitas (`bolsaDe` → `casillas: Infinity`, `infinita: true`; `defVista` hace
  que cada material ocupe una casilla) y `inventorySlots` siempre deja una casilla libre. `rellenar`
  pone TODOS los materiales de cada oficio en Común con `INFINITO` (999, se ve «∞») y quita el relleno
  viejo repetido (Fina a 99).
- **Construcción, fase 2:** `construccion.json` → `mejoras` (niveles 2 y 3, coste, días, rango y efectos).
  Terrenos: `prop.niveles[i]` y obras con `works.mejora` (índice) y `works.nivel`; `effectsOf` suma los
  efectos por nivel (`corral` para el Ganadero). Alianzas: migración `20261220000000_construccion_alianzas.sql`
  (`alliance_building_upgrade`, `alliance_site_work`; el edificio guarda `nivel` y la mejora en marcha en
  `mejora { nivel, start, ends, dias0?, ayuda?, calidad? }`; `agarias.upgrade_rules()` copia los números).

### AgSt 2.58

- **Construcción, fase 3 (muebles en tu Casa):** `construccion.json` → `hogar { edificios, porEdificio, max }`
  y `mejoras.terrenos` de `vivienda`, `casa` y `mansion` (`huecos` por nivel). `domain/shop/furniture.js`:
  la Casa es un terreno con Vivienda, Casa familiar o Mansión; `prop.furniture` admite textos (mueble de
  la Tienda) y piezas `{ uid, itemId, contents? }` (de la Tienda, con patrón) o
  `{ uid, patron, calidad, item, contents? }` (de la Carpintería). Los de guardar tienen `contents`
  (objetos de la ficha, sin `equipped`, `attuned` ni `bag`; casillas de objetos y de armas según
  `casillasMueble`). La ficha anota en `oficios.muebles` los que tienen patrón, con `casa` y `uid`
  (el +1 del banco y el escritorio). `sellPlot` devuelve los muebles y lo guardado (`returnHome`).
- `carpinteria.json`: cada patrón de mueble lleva `huecos`, y cada tipo, su texto para la Casa (`casa`).
  `items.json`: los muebles de la Tienda de guardar, el banco de trabajo y los escritorios llevan
  `furniture.patron` (el de la Carpintería con el que se comportan).

### AgSt 2.60

- **Construcción, fase 4 (carretas y barcos):** `construccion.json` → `vehiculos { max, recargo, calidad, puntosPieza,
  tipos: [{ id, clase: tierra|agua, piezas: [{ patron, n }], materiales, dias, maestria, objetos, armas, pesca? }] }`.
  Se guardan en `oficios.estado.construccion.vehiculos` (`vehiculos-estado.js` normaliza):
  `{ uid, tipo, nombre, calidad, obra?: { start, ends, quality, dias0?, ayuda? }, contents: [] }`. La obra termina
  sola al llegar `ends` (`alDia`). `domain/contenedor.js`: guardar y sacar objetos de la ficha (lo usan la Casa
  y los vehículos).
- `carpinteria.json`: categoría `vehiculo` con `eje`, `cuaderna` y `mastil` (la `rueda` ya estaba).
- Pesca: `perfilPescador(…, { dia })` → `barco` (el mejor terminado); suma `pesca` a la picada en las zonas con barca.
- Terrenos: `estate.json` → `camino` y `puente` (categoría `acceso`; el puente pide `needsPlot: "rio"`); los
  terrenos con río llevan `rio: true`.
- Migración `20261222000000_vehiculos.sql`: `vehicle_give` (el vehículo vacío y terminado pasa a ser un inventario
  `carreta` o `barco` del grupo o la Alianza; `shared_containers.mueble = { vehiculo }`) y `vehicle_take` (vuelve
  vacío a la ficha, como mucho 6). `agarias.vehicle_kinds()` copia las casillas de `construccion.json`.

### AgSt 2.61

- Forja: `ramaDe(forma)` acepta una forma; `esFina(forma)` manda a la Herrería delicada las armas sutiles, las
  ligeras de filo o punta (no arrojadizas, ≤ 3 lb), las de fuego de una mano de ≤ 2 lb y las armaduras que suman
  la Destreza sin máximo. Sólo cambia la pestaña donde aparecen (mismo oficio, rango y reglas).
- Ficha: `views/sheet/arana.js` (gráfica de araña de los atributos, botón `data-ver-arana`, también en sólo
  lectura). Guía `/guia-pj` (`views/guia-pj.js`).

### AgSt 2.62

- **Domesticador, fase 1:** `data/oficios/domesticacion.json` (`especies` con `familia`, `indomables`, `familias`,
  `doma`, `campo`, `jaulas`, `especialidades`). Las especies con uso (montura, guardián, compañero) salieron de
  `ganadero.json`, salvo Caballo de tiro y Mula; el `especie()` del Ganadero busca también en el Domesticador
  (mismo motor del corral). `avanzar()` acepta `guardianExtra`, `criable` y `alNacer`.
- Estado `oficios.estado.domesticacion = { region, campo, jaulas, sigJ, tiradas? }`; una criatura sin domar lleva
  `salvaje { confianza, miedo, sesion }`. `normalizarOficios` muda solos al Campo (ya domados) los animales del
  corral del Ganadero de esas especies (`mudarDelGanadero`, idempotente).
- Lo que producen y lo que dejan al sacrificarlas va a la bolsa del **Ganadero**; las piezas de las enjauladas,
  a la de la **Caza**. El Domesticador no tiene bolsa propia.
- Caza: ahora se capturan vivos el huargo, la araña gigante, el ankheg, el wyvern, el basilisco y el draco.

### AgSt 2.63

- **Artesanía, fase 1:** `data/oficios/artesania.json` (`talleres` despensa/banco con su `juego`, `puestos`,
  `insumos`, `cava`, `recetas`, `productos`, `encargos`, `especialidades`). Cada ingrediente de una receta lleva
  `de`: `tipo:<tipo de la Cocina>`, `<oficio>:<recurso>`, `cat:<oficio>:<categoría>` o `insumo:<id>`.
- Estado `oficios.estado.artesania = { puestos, insumos, cava, encargos, ofertas?, diario, tiradas? }`; un estante
  de la cava es `{ id, receta, calidad, n, desde, listo }` (sólo recetas con `curado`).
- Los productos van a la bolsa propia (**Despensa del artesano**). Los que tienen `cocina` entran en la Cocina como
  ingrediente de ese tipo con un punto más de calidad; al inventario pasan con su efecto en las notas.
- `core/luz.js`: la «Vela larga» se gasta menos (20 %) que una vela común.

### AgSt 2.64

- Artesanía: `artesania.json` añade `secciones` (despensa, taller, joyero; cada una con `estilo`) y cada receta lleva
  `seccion`. Las joyas y amuletos pasan a la categoría `joya` (apilan 5). La pantalla dibuja un mueble por sección
  con una balda por puesto; tocar un objeto abre su ficha.
- «Seguir la veta»: `ajustesVeta(dif)` (velocidad, margen, gracia inicial); suave en las piezas fáciles.
- Agricultura: `agricultura.json` añade `torre` (niveles 1 y 2 con `rango`, `precioCp`, `mult`; `riegoDias`, `aptos`,
  `tiposPropios`). Cada parcela guarda `torre` (0, 1 o 2); se conserva al cosechar, limpiar y sembrar. Acciones
  `torre` y `quitarTorre` (en parcela libre, 1 h).

### AgSt 2.65

- Monje: nueva subclase `puno-contra-dios` («El Puño que se Alzó Contra Dios», fuente Agarias) en
  `classes/monje.json`, con rasgos en los niveles 3, 6, 9, 11, 13, 14 y 17 (las técnicas prohibidas van en el nivel
  que piden). Efectos: Defensa sin Armadura con DES + CON, +10 de velocidad y los recursos `impulso-del-puno` (BC por
  descanso largo) y `golpes-normales-consecutivos` (1 por descanso corto).

### AgSt 2.66

- Bestiario: dos criaturas de Agarias, `pesadilla-abismal` (VD 10) y `madre-de-las-pesadillas` (VD 16, legendaria),
  con el rasgo «Pesadilla» (aura de miedo; una sola salvación por turno aunque haya varias).
- Razas: el Goliath gana el rasgo «Gigantificación» (texto en `races.json`, desde el nivel 3, 1 por descanso largo).

### AgSt 2.67

- Bestiario: `data/bestiario/botin.json` con el botín por tipo de criatura (`tipos[tipo].pool`, cada material con `vd`,
  `po`, `uso`, `icono` y condiciones opcionales `patron`, `tamanoMin`, `tamanoMax`, `vuela`, `clave`), las piezas
  propias (`especiales[id]`), las monedas por VD y los elementos. `domain/botin.js` → `botinDe(c)` da los 5 materiales
  de cada criatura; la ficha del Manual de monstruos los muestra en el desplegable «🎁 Botín».

### AgSt 2.68

- Lord 100: `data/lord100/eventos.json` (eventos que el DM activa por piso; el primero, `piso-muerto`) y
  `domain/lord100/eventos.js`. Se guarda en `world.lord100.eventos[piso] = { id, desde }`. `estadoPiso` devuelve
  `evento`, y el evento puede cerrar el comercio (`comercio: false`) y la producción (`produccion`). Los oficios que no
  están en `oficiosPermitidos` no se pueden trabajar en ese piso (Caza, Leñador, Recolector).
- Bestiario: 17 criaturas de Agarias (la Clorofula y la Clorofula antigua, cinco plantificados y diez Grumbergir) y
  sus piezas de botín. «Monstruos» pasa a llamarse «Bestiario» en el menú; `/bestiario` y `/monstruos` llevan al mismo
  sitio.

### AgSt 2.69

- Campañas (migración `20261223000000_misiones_partes.sql`): `campaign_parts` (partes de un capítulo, con su número
  por capítulo) y `campaign_sessions.part_id`. Borrar una parte deja sus sesiones en el capítulo, sin parte.
  `session_delete` sólo borra sesiones terminadas; lo anotado en el registro durante ellas queda con `session_id = null`.
- Misiones: `campaign_missions` (categoría personal/grupal/gremial/general, tipo, estado, objetivos, oculta, notas
  del DM) y `campaign_mission_targets` (un PJ, un grupo o una Alianza por fila; se borran con su destinatario).
  `missions_list` filtra en el servidor: un jugador ve las generales y las que alcanzan a sus PJ actuales (grupo en
  `campaign_group_pcs`, Alianzas sin `left_at`), nunca las ocultas ni las notas del DM.
- Grupos: su fondo y sus inventarios se ven en Campaña → Personajes; Terrenos → Alianzas sólo muestra Alianzas.
  Los datos de los grupos no cambian.
- Armas: `weapon.detalle` opcional (`domain/arma-detalle.js`): tipo, dados, bono y tipo de daño, requisitos, daños
  extra con frecuencia y, en armas de fuego, alcance, cargador, munición y recarga. También viaja en `item.arma`.
- CA calculada (`domain/armadura.js`) con la armadura y el escudo equipados y las Defensas sin armadura de los rasgos
  (el Bárbaro tiene ahora su efecto `ca_sin_armadura`: 10 + DES + CON, admite escudo). La CA de la ficha sigue siendo
  manual. El analizador del grupo la compara, sólo cuenta los conjuros preparados de quien prepara y marca
  «Información incompleta» cuando faltan armas o sus datos.

### AgSt 2.70

- Biblioteca (migración `20261224000000_biblioteca.sql`): `campaign_books` (portada `cover` = `{ color, ornament, imageId }`,
  visibilidad `dm`/`campana`/`publico`, `public_id`, `editors`), `book_chapters` (número, estado borrador/publicado,
  `session_chapter_id`, `refs` = `["pc:<id>", "w:<entrada del Mundo>"]`, `cover`), `book_parts`, `book_sections`
  (`blocks`, `session_ids`, `revision`), `book_revisions` (últimas 20) y `book_images` (data URL WebP/JPEG ≤ 700 000 caracteres).
- Bloques (`domain/libros/bloques.js`): `parrafo`, `dialogo` (`speaker`), `escena`, `cita` (`author`), `sistema` y
  `revelacion` (`kicker`, `title`, `lines`), `ritmo` (`lines`), `imagen` (`imageId` o `url` https, `caption`, `credit`),
  `nota` (sólo escritores) y `separador`. El servidor rechaza otros tipos e imágenes que no sean https o subidas.
- En el dispositivo: `agarias-dnd:libros-progreso`, `agarias-dnd:libros-marcadores` y `agarias-dnd:lector` (letra, tema, ancho).

### AgSt 2.71

- Bloques de los libros: `sistema` admite `variant` (2–9; el 1 no se guarda) y `separador` admite `espacio: true`
  (la línea `___`). Sin cambios en el servidor: los tipos de bloque son los mismos.

### AgSt 2.72

- Líneas de los avisos del sistema: `[x]` cumplido (✓), `[-]` fallido o cancelado (✗, tachado), `[ ]` pendiente.
  `~~texto~~` tacha cualquier texto. El estilo global `.is-done` de Campañas quedó limitado a los objetivos del Mundo.

### AgSt 2.73

- Bestiario: 18 criaturas nuevas de Agarias controladas por la Clorofula (rasgo «Enlazada a la Clorofula»), con
  variantes «Liberada de la Clorofula» (rana, perro, huargo). La Bosquícora del Bosque y su cría son inmunes y
  pueden purificar a las enlazadas. Botín propio de cada una (`botin.json`) y recursos nuevos del Ganadero
  (`musgo-vivo`, `vaina-esporas`, `savia-bosquicora`). Mascotas nuevas en `domesticacion.json`: Perro de Musgo,
  Huargo Musgoso, Rana Esporalomo y Cría de Bosquícora. El evento Piso Muerto las suma.
- Homebrew: tipos nuevos `arma` y `vehiculo` (`content/armas-schema.js`).
  - Arma: clase (medieval, distancia, arrojadiza, fuego, energía, explosiva, pesada, otra), categoría, dados, tipo
    de daño, bonificador mágico (0-5), propiedades, alcance, cargador, munición, recarga, área con salvación y CD,
    daños extra. El DM la da al inventario (apilable) con sus datos de ataque; con precio se vende en la Tienda
    (categoría Armas). Su detalle encaja con `weapon.detalle` (tipos nuevos `energia` y `explosivo`, y `area`).
  - Vehículo: medio (tierra, agua, aire, anfibio, caminante, otro), tamaño, CA, PG, umbral, velocidades,
    tripulación, pasajeros, carga, estancias, armas montadas, rasgos e inventario opcional (hasta 60 casillas de
    objetos y 20 de armas). El DM lo da y aparece en los vehículos de la Construcción con `tipo: 'hb'` y una copia
    de su definición en `hb` (`domain/vehiculo-hb.js`). Se entrega al grupo o a la Alianza como los demás.
- Migración `20261225000000_homebrew_armas_vehiculos.sql`: amplía los tipos de `campaign_content` y
  `content_upsert`, y `vehicle_give`/`vehicle_take` aceptan los vehículos `hb` (casillas acotadas en el servidor).

### AgSt 2.74

- Tamaño unificado (`construccion.json › tamanos`): pequeña 1×1, mediana 2×2, grande 3×3, enorme 4×4 y gigante
  5×5 casillas del Territorio (un solar de unos 10 m), con el coste y los días mínimos de cada tamaño.
- Estructuras (`estate.json › buildings`): cada una tiene `tamano` (sin él es un anexo que no ocupa casillas:
  escaparate, empalizada, muralla, camino, puente), `funcion` (residencial, comercial, militar, productiva,
  especial), `maestria` opcional (rango de Construcción para empezar la obra) y `vehiculos` (clases que guarda
  sin la regla del triple). Nuevas: cabaña, residencia, mercado cubierto, cuartel, muralla, fortaleza, castillo,
  depósito, academia, templo, laboratorio, cochera, patio de carros, hangar y atarazana. Las de antes conservan
  id, coste y efectos; el establo además guarda vehículos de tierra.
- Vehículos (`construccion.json › vehiculos.tipos`): `tamano` y `motor` (ruedas, remos, vela, patas). Nuevos
  caminantes: andador de carga (mediano), casa caminante (grande), fortaleza andante (enorme) y coloso de asedio
  (gigante). Migración `20261226000000_vehiculos_caminantes.sql` (casillas en el servidor).
- Cuadrícula de los Terrenos personales (`construccion.json › territorio`, `domain/territorio/cuadricula.js`):
  rejilla 6/8/11/15 según el terreno, sin salirse, sin pisar y con 1 casilla libre alrededor (también en
  diagonal). En `world.estate.properties[id]`: `posiciones` (alineado con `buildings`; null = sin colocar),
  `works.pos`, `ruinas[i].pos` y `vehiculos` [{ uid, nombre, icono, tamano, clase, x?, y?, en? }]. Lo construido
  antes queda sin colocar y sigue funcionando. Las parcelas sólo cuentan para construcciones sin tamaño.
- Guardar vehículos: en un edificio para vehículos, si cabe (lado y superficie); en uno normal, sólo de tierra y
  con superficie ≥ 3 × la de lo que guarda. Los barcos sólo quedan fuera en un terreno con río.
- Tablón de empleo: se mudó a la Tienda › Gremio (pestaña «🧑‍💼 Empleo» en Lord 100; botón «🏛️ Gremios» en los
  mundos sin Gremio). Mismos candidatos y contrataciones (`views/shop/job-board.js`).

### AgSt 2.75

- Terrenos más grandes, con sitio para las casas de los residentes: `construccion.json › territorio.rejilla` pasa a
  20, 30, 45 y 60 casillas por lado (pequeño, mediano, grande, enorme). Las posiciones guardadas siguen valiendo.
- Grumbergir más poderosos: larvas VD 10, Fase 1 VD 15, Bola, Colmena y Volador VD 16, Ciego VD 17, Fase 2 VD 20,
  Fase 3 VD 25, Titán VD 28 (rasgo «Crecer sin fin»: hasta el tamaño de un planeta) y Príncipe VD 30 (rasgo
  «Herencia de la colmena»: usa todos los rasgos y acciones de los demás Grumbergir con su ataque y su CD).
- Minions de Sobek (`carronero-de-sobek` VD 2, `silenciador-oculto` VD 5, `cuerpo-grande-de-sobek` VD 9), con botín.

### AgSt 2.76

- Trabajo diario automático (las mismas reglas que un jugador): jornada de 8 h o de 12 h (rinde más; tras 12 h puede
  quedar cansado y al día siguiente trabaja 4 h), en bloques de 4 h.
- Terrenos personales (`domain/shop/trabajadores.js`): el Constructor asignado trabaja cada día en la obra o mejora
  (cada bloque es una jornada de obra de `construccion/obras.js`, con los límites de los PJ); ya no acorta la obra al
  empezar. El Granjero rinde según su jornada. `world.staff[id].jornada` (8 | 12) y `cansadoHasta`.
- Alianzas (`data/alianzas/trabajo.json`, `domain/alianzas/trabajo.js`, migración `20261227000000_trabajadores.sql`):
  leñador, cantero, minero, granjero, pescador y cazador dejan cada día materiales reales en el almacén de la Alianza
  (`oficio-<oficio>-<recurso>-comun`; las unidades salen de su salario, como el dinero de antes) y ya no dan dinero;
  oficio nuevo «Constructor», que adelanta las obras y mejoras de la Alianza. `alliance_people.jornada`, `tired_until`,
  `alliances.work_day`; `public.alliance_person_shift` cambia la jornada (DM, Líder o administración). Sigue haciendo
  falta una plaza de vivienda para reclutar o contratar.

### AgSt 2.77

- Misiones principales por piso (`domain/shop/misiones-principales.js`): `world.progress.misiones[piso] = [{ id, titulo,
  descripcion, pasos: [{ id, tipo: derrotar|jefe|materiales|otro, texto, npc?, criatura?, cantidad?, materiales?, hecho? }] }]`
  (sólo el DM; el servidor ya impide que un jugador toque `progress`). Lo entregado en las puertas va en
  `world.entregas[misionId][pasoId][clave]` y `world.entregasLog`. Material: `{ nombre, n, ref?, clave, origen? }`
  (`ref` de Oficio, o por nombre para el botín).
- `floors.setFloor` no sube mientras falten misiones principales de los pisos que se dejan atrás (`{ forzar: true }` lo
  permite: botón «Subir igualmente»).
- Mundo › «⚔️ Misiones» (DM) y «⚔️ Misiones principales» en la Tienda (jugadores: ver y entregar; los materiales se gastan).

### AgSt 2.78

- Asistente de eventos (Mundo › Eventos › «✨ Nuevo evento (asistente)»): plantillas en `data/shop/plantillas-eventos.json`
  (invasión zombi o alienígena, infección de una planta, guerra, asedio, hambruna, tormenta, viaje espacial, festival,
  caravana, crisis), zona, duración, efectos con interruptores y un resumen en una frase (`resumenEvento`).
- Campos nuevos del evento (editor y compilado, `domain/shop/eventos-peligro.js`): `pisoDesde/pisoHasta` → `pisos`,
  `cierraTodo`, `hostiles` + `peligro` → `hostiles { criaturas, peligro }`, `peligroTerrenos` (0–3), `terminaCon`
  (dias | mision | dm) y `misionId`, `plantilla`. `eventReaches(def, region, ctx)` mira también los pisos.
- Cada día, a quien esté en la zona de un evento con criaturas lo pueden atacar: `world.ataques` (últimos 40) y el informe
  del día (`event-attack`); el DM lo ve en «⚔️ Ataques» y el jugador, un aviso y «⚠️ Zona peligrosa». `world.nombres[charId]`
  se guarda al viajar. Los eventos con `terminaCon: mision` terminan al cumplir esa misión principal.

### AgSt 2.79

- Se quitan las misiones principales de la Tienda de la 2.77 (`world.progress.misiones`, `world.entregas`): duplicaban las
  Misiones de la campaña. Ahora una misión de la campaña puede ser «⭐ Principal · Piso N»: columna
  `campaign_missions.main_floor` (1–999, null = normal) en `20261228000000_misiones_principales.sql` (`missions_list`
  devuelve `mainFloor`; `mission_save` recibe `main_floor`). El cliente sólo lo envía si la misión es o era principal.
- `floors.setFloor(world, ctx, piso, { forzar, principales })`: no sube mientras quede una principal sin completar de los
  pisos que se dejan atrás (`principalesPendientes` en `domain/misiones.js`; las fallidas también bloquean). La Tienda
  las pide con `campaignMissions()` (sólo el DM de una campaña; fuera de campaña no bloquea nada).
- Eventos con `terminaCon: mision`: `misionId` es una misión de la campaña; antes de pasar el día el servicio copia las
  completadas en `world.misionesCumplidas`.
- Misiones › «📋 Copiar a otra campaña» (`copiaParaCampana`): progreso desde cero; sin destinatarios, así que llega como
  General. Así una misma misión se usa en varias campañas, cada una con su progreso.
- «Alianzas» se llama «Clanes» en todo lo visible. Por dentro no cambia nada (tablas, RPC, rutas, `alianza`). Los textos
  que guardó el servidor se muestran con `textoClan` (`domain/clanes.js`). La descripción de la Sede sigue igual en
  `construcciones.json` porque el servidor tiene una copia exacta.

### AgSt 2.80

- Disolver un Clan: `alliance_dissolve(campaign_id, dm_key, alliance_id, confirm_name)` en
  `20261229000000_disolver_clan.sql`. Sólo el DM y escribiendo el nombre (sin distinguir mayúsculas ni espacios
  repetidos). Falla con `in_use` si quedan muebles o vehículos de los jugadores colocados (`shared_containers.mueble`).
  Borra en cascada: miembros, inventarios, terrenos y construcciones, población, acontecimientos, propuestas y
  destinatarios de misiones. El registro (`shared_ledger`) se conserva, con la línea `clan_disuelto`.
- Botón «🗑 Disolver» junto a «✏️ Editar» en la cabecera del Clan (sólo el DM).
- `shop.css` aplicaba `.field` y `.field input` a toda la página (Terrenos lo carga): las casillas de los formularios
  medían el 100 % y el editor del Clan se desbordaba hacia los lados. Ahora sólo valen dentro de `.shop-root` y
  `.shop-dialog`, y no tocan casillas ni radios. Además, `:where(fieldset.field)` tiene `min-width: 0` y marco del
  tema, y existe `.check--bloque` para opciones con texto largo.
