// Who fights and what stands around, in words: what the pictures are made of that the models are sculpted from.
// A world of its own: no names, emblems or figures of anyone else's.

/** Said of every fighter: how he has to stand to become a model whose arms and legs can move. */
const STAND =
  "full body character concept from head to feet, exact front view, standing upright and symmetrical in a relaxed A-pose, arms straight and held away from the body at 45 degrees, empty open hands, legs slightly apart, both boots fully visible, one single figure centred, plain flat light grey background, soft even studio light, no shadow on the ground, no weapon, no shield, no cape, no text";
const LOOK =
  "highly detailed realistic AAA video game character, dark medieval fantasy, physically based materials, worn scratched metal, stitched leather, coarse cloth, sharp focus";

const fighter = (words) => `${words}. ${LOOK}. ${STAND}.`;

export const FIGHTERS = {
  // The Dawn Alliance: steel, deep blue and gold; a rising sun.
  spearman: fighter(
    "human foot soldier in a plain steel kettle helmet over a chainmail hood, knee-length deep blue gambeson tunic with a small golden rising sun on the chest, chainmail sleeves, brown leather belt, bracers and boots, weathered face with short beard",
  ),
  knight: fighter(
    "human knight in full polished steel plate armour with engraved gold trim, closed visored helmet with narrow eye slits, layered round pauldrons, short deep blue cloth tabard with a small golden rising sun, plated gauntlets and greaves",
  ),
  archer: fighter(
    "elven archer with long pale blond hair tied back and pointed ears, slender athletic build, fitted dark blue leather armour with fine gold leaf-shaped plates, slim greaves, bracers",
  ),
  // The Ashen Horde: black iron, bone and ember red.
  raider: fighter(
    "brutish orc warrior with grey-green scarred skin, heavy brow and lower tusks, massive muscular shoulders, crude black iron pauldrons with short spikes, leather harness across bare chest, ragged dark red loincloth over leather trousers, iron bracers and boots",
  ),
  pikeman: fighter(
    "tall heavily armoured orc soldier in jagged black iron plate armour, closed horned iron helmet with a narrow slit, layered spiked pauldrons, ragged dark red cloth at the waist, iron greaves and gauntlets",
  ),
  bowman: fighter(
    "lean hooded goblin-like orc archer, face half hidden under a ragged black leather hood, dark layered leather armour with small iron plates, wrapped forearms, dark red sash, worn boots",
  ),
  brute: fighter(
    "gigantic hulking troll with thick cracked grey stone-like skin, tiny angry eyes, huge arms and fists, hunched massive shoulders covered with crude overlapping iron plates tied by ropes, leather straps, ragged hide loincloth, bare feet",
  ),
};

const beast = (words, from = "three-quarter front view from the side") =>
  `${words}. highly detailed realistic AAA video game creature, dark medieval fantasy, physically based materials, sharp focus, full body from head to feet, ${from}, standing still on all legs with the legs apart and every leg fully visible, one single creature centred, no rider, plain flat light grey background, soft even studio light, no shadow on the ground, no text.`;

export const BEASTS = {
  horse: beast(
    "powerful white war horse in steel barding with deep blue cloth and gold trim, plated head armour, leather saddle and bridle, short braided mane",
  ),
  // The first one, asked for "as large as a horse", came out with hooves and a horse's body.
  direwolf: beast(
    "gigantic dire wolf, true wolf anatomy, long low lean body, deep chest, bent hind legs, big clawed wolf paws with toes, long snout with bared fangs, shaggy dark grey and black fur, scars, bushy hanging wolf tail, crude black iron spiked collar, small flat dark leather saddle strapped on its back",
    "exact side view, head turned forward",
  ),
  elephant: beast(
    "colossal ancient war elephant with four long tusks bound in iron, thick wrinkled dark grey hide, crude black iron plates on the forehead and flanks, big wooden war tower with spiked palisades and dark red banners tied on its back with ropes",
  ),
};

/** Those who stand far above the rest. */
export const GREAT = {
  demon: fighter(
    "towering fire demon, muscular body of cracked black volcanic rock with glowing orange lava in the cracks, great curved horns, burning eyes and mouth, clawed hands, hoofed feet, no wings",
  ),
  tyrant: fighter(
    "dark warlord more than twice as tall as a man, slender sinister black plate armour with sharp layered edges and engraved ember-red runes, tall closed helmet with a crown of uneven spikes, faint red glow in the visor, long armoured skirt of black plates",
  ),
  captain: fighter(
    "heroic human captain of the king's guard in ornate polished silver and gold plate armour, open winged helmet, stern bearded face, golden rising sun on the breastplate, deep blue cloth tabard, plated gauntlets",
  ),
  dwarf: fighter(
    "stout broad dwarf warrior, short and very wide, long braided red beard, heavy steel and bronze armour with angular patterns, round helmet with cheek guards, thick fur collar, iron boots",
  ),
  rider: fighter(
    "human heavy cavalry lancer in bright steel plate armour with deep blue cloth, open helmet with a white horsehair crest, slim legs in plated greaves, golden rising sun on the chest",
  ),
  wolfman: fighter(
    "wiry orc wolf rider, lean muscular grey-green body, spiked leather and black iron light armour, fur shoulders, topknot of black hair, face paint in red, leather trousers",
  ),
};

const thing = (words) =>
  `${words}. highly detailed realistic AAA video game prop, dark medieval fantasy, physically based materials, sharp focus, one single object standing exactly upright and vertical, exact front view, whole object visible from end to end, centred, plain flat light grey background, soft even studio light, no shadow, no hands, no text.`;

/** What they carry. */
export const GEAR = {
  spear: thing(
    "long infantry spear, straight thick ash wood shaft wrapped with leather at the middle, broad polished steel leaf-shaped spearhead at the top, small steel butt cap at the bottom",
  ),
  kite: thing(
    "tall medieval kite shield seen from the front, painted deep blue wood with a large golden rising sun, riveted steel rim, scratched and battle-worn",
  ),
  sword: thing(
    "knight's longsword, blade pointing up, polished steel blade with a fuller, golden crossguard, leather-wrapped grip, round pommel",
  ),
  bow: thing(
    "elegant tall elven recurve longbow without a string, polished dark wood with gold inlay, leather grip in the middle",
  ),
  axe: thing(
    "crude heavy orc battle axe, one large jagged black iron blade at the top of a thick dark wooden haft, leather straps, rust and scratches",
  ),
  buckler: thing(
    "round crude orc shield seen from the front, dark wooden planks with a black iron rim and a large central iron spike, scratched, dried mud, dark red paint marks",
  ),
  pike: thing(
    "very long orc pike, straight thick dark wooden shaft, long jagged black iron spearhead with barbs at the top, iron bands",
  ),
  shortbow: thing(
    "crude short recurve bow without a string, made of dark horn and wood, wrapped with sinew and ragged leather",
  ),
  greataxe: thing(
    "enormous two-handed battle axe of black volcanic rock with glowing orange lava cracks, huge jagged double blade, long thick rough iron shaft",
  ),
  mace: thing(
    "long black iron war mace with a flanged spiked head, dark engraved steel shaft, small blood red stones, dark lord's weapon",
  ),
  dwarfaxe: thing(
    "short heavy dwarven battle axe, broad steel double blade engraved with angular geometric patterns, bronze fittings, thick leather wrapped wooden shaft",
  ),
  club: thing(
    "gigantic crude war club, thick gnarled tree trunk, head at the top bound with black iron bands and big iron spikes, narrow leather-wrapped handle at the bottom",
  ),
};
