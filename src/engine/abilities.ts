// Abilities: one library, and three ways of having powers.
//
//   Focus    Six paths, each rated 0 to 5. An ability needs Focus in its path at least equal to its
//            tier and costs energy equal to its tier. It must be known: a few at the start, the rest
//            found in the story (taught by someone, or worked out by trying) and then learned.
//   Extreme  No paths. Three schools, bought as advantages. Owning a school is knowing every ability
//            of its paths; each use has a fixed cost that rises steeply with the tier, and none may
//            cost more than five times the character's Skill. The limit is the energy pool.
//   Gift     No library at all: one power of the character's own, with a rank and a few moves. Its
//            rules are in gift.ts; this file answers for it wherever a mode is asked about.
//
// Effects are built from a few primitives the engine understands; everything else is left to the narration.
//
// The library is Penta's own. Each path is a domain of effects, not only a literal element:
//   Fire   energy and destruction        Earth  protection, endurance, matter
//   Water  healing, the body, change     Light  perception, illusion, cleansing
//   Air    movement, sound, the senses   Dark   shadow, fear, decay
// A world gives the library its own words (decision 123): what it calls the paths and the schools, each
// ability renamed and described in its terms, and up to six abilities of its own, each a path, a tier and
// one kind of effect. The numbers stay the engine's: here for the library, from the tier for the world's own.
import { t } from '../i18n';
import { GIFT_RANK_MAX, OWN_POWER, STAGGER_FROM_TIER, fightEffect, movesOf, powerById, powersOf } from './gift';
import { EFFECT_KINDS, PATHS, has, pathName, traitKey, type Difficulty, type EffectKind, type Path, type PowersMode, type Sheet } from './types';

// A guard or a dazzle someone spends a turn on lasts until the fight ends, the stronger holding; one that comes with a
// blow (someone's own power) lasts a turn. `lasting` marks an effect as it was applied, for the telling (decision 125).
export type CombatEffect =
  | { type: 'guard'; value: number; lasting?: true } // + value to your defence
  | { type: 'stagger' } // the target loses its next action, and is defenceless until then
  | { type: 'dazzle'; value: number; lasting?: true } // - value to the target's attacks
  | { type: 'damage'; value: number } // direct damage, ignores defence
  | { type: 'heal'; value: number }
  | { type: 'seal'; turns: number }; // the target's powers are stopped for that many of their turns (only someone else's power does this)

/** Something a character can use for energy: an ability of the library, or a move of their own gift. */
export interface Power {
  id: string;
  name: string;
  tier: number;
  /** Energy per use. */
  cost: number;
  text: string;
  /** What it does in a fight, if anything. */
  combat?: CombatEffect & { needsTarget: boolean };
  /**
   * Set for a move of a gift: its name and text are the player's own words (or a model's on their
   * behalf), in the story's language already. They are shown as written and never looked up in a
   * dictionary: a move called "Spark" must not turn into the library's Spark in another language.
   */
  own?: true;
  /** For a move: the id of the power it belongs to among the character's powers ("own", or an art's). */
  of?: string;
  /**
   * Set when the name and text are a world's own words (decision 123), in the story's language already: shown as
   * written, like a move's. Unlike a move, it is still an ability of its path, used and told as one.
   */
  named?: true;
  /** Set for an ability of the world's own, which the library does not have. */
  signature?: true;
}

/** An ability of the library: it belongs to a path. */
export interface Ability extends Power {
  path: Path;
  own?: undefined;
}

/** Abilities of this tier or lower are common knowledge: a character may start with them. Higher ones must be found in the world. */
export const STARTING_TIER = 2;

type Fight = Ability['combat'];
const guard = (value: number): Fight => ({ type: 'guard', value, needsTarget: false });
const stagger: Fight = { type: 'stagger', needsTarget: true };
const dazzle = (value: number): Fight => ({ type: 'dazzle', value, needsTarget: true });
const damage = (value: number): Fight => ({ type: 'damage', value, needsTarget: true });
const heal = (value: number): Fight => ({ type: 'heal', value, needsTarget: false });

function ability(id: string, name: string, path: Path, tier: number, text: string, combat?: Fight): Ability {
  return { id, name, path, tier, cost: tier, text, ...(combat ? { combat } : {}) };
}

const LIST: Ability[] = [
  // ----- Fire: energy and destruction -----
  ability('spark', 'Spark', 'fire', 1, 'A spark from your fingers: it lights a wick, startles an animal, stings bare skin.', damage(2)),
  ability('hearthwarm', 'Hearthwarm', 'fire', 1, 'Hold a comfortable warmth around you and whoever stands close, for an hour.'),
  ability('firedart', 'Firedart', 'fire', 2, 'A dart of flame at someone within a stone’s throw.', damage(4)),
  ability('quench', 'Quench', 'fire', 2, 'Draw the heat out of a fire the size of a hearth until it dies, or out of metal until it can be held.'),
  ability('furnace_breath', 'Furnace Breath', 'fire', 3, 'A rush of fire in front of you that leaves scorched ground behind.', damage(6)),
  ability('wildfire', 'Wildfire', 'fire', 4, 'Set a blaze that spreads where you point it, through a room or along a wall, and burns until it is put out.', damage(8)),

  // ----- Water: healing, the body, change -----
  ability('mend', 'Mend', 'water', 1, 'Close a cut and ease a bruise, yours or someone’s you touch.', heal(3)),
  ability('clearwater', 'Clearwater', 'water', 1, 'Make a cupful of foul water, or a plate of doubtful food, safe.'),
  ability('second_wind', 'Second Wind', 'water', 2, 'Knit torn flesh and bring breath back to someone flagging.', heal(5)),
  ability('mistcloak', 'Mistcloak', 'water', 2, 'Raise a mist thick enough to hide a room or a stretch of road for a few minutes.', guard(3)),
  ability('knit_bone', 'Knit Bone', 'water', 3, 'Set and heal a wound that would otherwise take weeks.', heal(8)),
  ability('borrowed_face', 'Borrowed Face', 'water', 4, 'Wear the face and build of someone you have studied, for an hour.'),

  // ----- Air: movement, sound, the senses -----
  ability('featherstep', 'Featherstep', 'air', 1, 'Move without sound or weight for a moment.', guard(2)),
  ability('whisper', 'Whisper', 'air', 1, 'Send a few words to one person you can see, unheard by anyone else.'),
  ability('gale_push', 'Gale Push', 'air', 2, 'A blast of wind that shoves one opponent back or clears smoke, sand or arrows from the air.', stagger),
  ability('windcallers_ear', 'Windcaller’s Ear', 'air', 2, 'Hear a conversation carried on the wind.'),
  ability('long_step', 'Long Step', 'air', 3, 'Cross a gap, a street or a river’s narrows in one stride.'),
  ability('stormcall', 'Stormcall', 'air', 4, 'Call wind and rain over the place where you stand: it comes within the hour and stays a while.'),

  // ----- Earth: protection, endurance, matter -----
  ability('stoneskin', 'Stoneskin', 'earth', 1, 'Harden your skin against the next blows.', guard(2)),
  ability('sure_footing', 'Sure Footing', 'earth', 1, 'Keep your feet on ice, a ledge or a rolling deck as if on a floor.'),
  ability('hold_fast', 'Hold Fast', 'earth', 2, 'Root someone’s feet to the ground for a moment.', stagger),
  ability('stone_ward', 'Stone Ward', 'earth', 2, 'Raise a ridge of earth or stone to stand behind.', guard(4)),
  ability('shape_stone', 'Shape Stone', 'earth', 3, 'Soften stone or packed earth and work it by hand: a hole through a wall, a step, a seal.'),
  ability('unyielding', 'Unyielding', 'earth', 4, 'For a few minutes nothing moves you and little hurts you.', guard(6)),

  // ----- Light: perception, illusion, cleansing -----
  ability('glimmer', 'Glimmer', 'light', 1, 'A small light, or a flash that dazzles someone looking at it.', dazzle(2)),
  ability('dusk_eyes', 'Dusk Eyes', 'light', 1, 'See in the dark as at dusk, for an hour.'),
  ability('lantern_veil', 'Lantern Veil', 'light', 2, 'Fold the light around something small so that a passing glance slides over it.'),
  ability('false_image', 'False Image', 'light', 2, 'A silent image the size of a person, convincing at a glance.', dazzle(3)),
  ability('cleanse', 'Cleanse', 'light', 3, 'Burn a poison, a rot or a fever out of a body.', heal(6)),
  ability('daybreak', 'Daybreak', 'light', 4, 'A burst of light as bright as noon that blinds those facing it and shows what was hidden.', dazzle(5)),

  // ----- Dark: shadow, fear, decay -----
  ability('deepen_shadow', 'Deepen Shadow', 'dark', 1, 'Thicken the shadows where you stand, enough to be overlooked.', guard(2)),
  ability('chill', 'Chill', 'dark', 1, 'A touch of cold dread: one person’s hand is less sure for a moment.', dazzle(2)),
  ability('dread', 'Dread', 'dark', 2, 'Fear takes hold of one person, who loses the moment to it.', stagger),
  ability('rot', 'Rot', 'dark', 2, 'Age wood, rope, leather or iron under your hand until it gives.'),
  ability('wither', 'Wither', 'dark', 3, 'Strength drains out of someone you can see.', damage(6)),
  ability('hush', 'Hush', 'dark', 4, 'No sound leaves the room you stand in until you allow it.'),
];

/** The library's abilities by id, in its own words. A world's are in its Library (libraryFor). */
export const ABILITIES: Record<string, Ability> = Object.fromEntries(LIST.map((a) => [a.id, a]));

// ---------- A world's library ----------

/** What a world calls one of its paths or schools or abilities, and one line on what it is there. */
export interface Named {
  name: string;
  text: string;
}

/** An ability of a world's own (decision 123): the model's words, a path, a tier by reach and one kind of effect. */
export interface Signature {
  id: string;
  name: string;
  path: Path;
  /** 1 to 4: how far it reaches, which is also what it costs. */
  tier: number;
  /** What it does in a fight, at its tier; none for an effect told only in the story. */
  fight: EffectKind | 'none';
  text: string;
}

/**
 * A world's own words for its powers, as kept with the world (decision 123). Everything is optional: a word
 * that is missing is the library's. Only a world of paths or schools has one.
 */
export interface WorldLibrary {
  paths?: Partial<Record<Path, Named>>;
  /** Only where powers are schools. */
  schools?: Partial<Record<SchoolId, Named>>;
  /** The library's abilities as they are known here, by id. */
  abilities?: Record<string, Named>;
  /** Abilities of the world's own, six at most. */
  signatures?: Signature[];
}

/** The abilities a world has, with its words for its paths and schools: the library as the world knows it, and its own beside it. */
export interface Library {
  readonly byId: Readonly<Record<string, Ability>>;
  /** By path in the usual order, lowest tier first. */
  readonly list: readonly Ability[];
  readonly paths: Partial<Record<Path, Named>>;
  readonly schools: Partial<Record<SchoolId, Named>>;
}

/** A world may give itself this many abilities of its own. */
export const SIGNATURES_MAX = 6;
/** How long a world's words may be: a path's or a school's name, an ability's name, and a line. */
export const LIBRARY_WORDS = { path: 30, name: 40, text: 160 } as const;

const byTierThenName = (a: Ability, b: Ability) => a.tier - b.tier || a.name.localeCompare(b.name);
const inOrder = (list: Ability[]): Ability[] => PATHS.flatMap((p) => list.filter((a) => a.path === p).sort(byTierThenName));

/** The library as it is, for a world that has no words of its own (and for the rules everywhere a world is not at hand). */
export const BASE_LIBRARY: Library = { byId: ABILITIES, list: inOrder(LIST), paths: {}, schools: {} };

/** An ability of a world's own as the engine uses it: it costs its tier, and does in a fight what its kind does at that tier. */
function signatureAbility(s: Signature): Ability {
  const combat = s.fight === 'none' ? undefined : fightEffect(s.fight, s.tier);
  return { id: s.id, name: s.name, path: s.path, tier: s.tier, cost: s.tier, text: s.text, named: true, signature: true, ...(combat ? { combat } : {}) };
}

const libraries = new WeakMap<WorldLibrary, Library>();

/** A world's library, from its words: the library renamed where the world renames it, and the world's own abilities with it. */
export function libraryFor(words: WorldLibrary | null | undefined): Library {
  if (!words) return BASE_LIBRARY;
  const kept = libraries.get(words);
  if (kept) return kept;
  const renamed = LIST.map((a): Ability => {
    const w = words.abilities?.[a.id];
    return w ? { ...a, name: w.name, text: w.text, named: true } : a;
  });
  const own = (words.signatures ?? []).filter((s) => !ABILITIES[s.id]).map(signatureAbility);
  const list = inOrder([...renamed, ...own]);
  const lib: Library = { byId: Object.fromEntries(list.map((a) => [a.id, a])), list, paths: words.paths ?? {}, schools: words.schools ?? {} };
  libraries.set(words, lib);
  return lib;
}

/** A power's name as the player reads it: a world's or a move's own words as they are, the library's in the interface language. */
export const abilityName = (p: Pick<Power, 'name' | 'own' | 'named'>): string => (p.own || p.named ? p.name : t(p.name));
/** A power's line, the same way. */
export const abilityText = (p: Pick<Power, 'text' | 'own' | 'named'>): string => (p.own || p.named ? p.text : t(p.text));

/** What a world calls a path, as the player reads it. */
export function pathLabel(path: Path, lib: Library = BASE_LIBRARY): string {
  return lib.paths[path]?.name ?? pathName(path);
}

/** What a world calls a school, as the player reads it. */
export function schoolLabel(id: SchoolId, lib: Library = BASE_LIBRARY): string {
  return lib.schools[id]?.name ?? t(SCHOOLS[id].name);
}

/** The school a trait written on a sheet is, if it is one ("White School"). */
export function schoolOfTrait(written: string): SchoolId | undefined {
  const k = traitKey(written);
  return SCHOOL_IDS.find((id) => SCHOOLS[id].name.toLowerCase() === k);
}

/** A trait as written on a sheet, as the player reads it: a school by the world's name for it, anything else in the interface language. */
export function traitLabel(written: string, lib: Library = BASE_LIBRARY): string {
  const school = schoolOfTrait(written);
  return school && lib.schools[school] ? lib.schools[school]!.name : t(written);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const words = (v: unknown, max: number): string => {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:\s]+$/, '')}…`;
};
const named = (v: unknown, nameMax: number): Named | undefined => {
  if (!isObj(v)) return undefined;
  const name = words(v.name, nameMax);
  return name ? { name, text: words(v.text, LIBRARY_WORDS.text) } : undefined;
};

/**
 * A world's words held to what the rules allow, wherever they came from (a model, a file): names and lines cut to
 * length; only paths, schools and abilities that exist; the world's own abilities with well-formed ids that no ability
 * of the library has, a path, a tier from 1 to 4 (a stagger from the tier where one starts), six at most. Undefined
 * when nothing is left.
 */
export function cleanWorldLibrary(raw: unknown): WorldLibrary | undefined {
  if (!isObj(raw)) return undefined;
  const out: WorldLibrary = {};
  const paths: Partial<Record<Path, Named>> = {};
  if (isObj(raw.paths)) for (const p of PATHS) { const n = named(raw.paths[p], LIBRARY_WORDS.path); if (n) paths[p] = n; }
  if (Object.keys(paths).length) out.paths = paths;
  const schools: Partial<Record<SchoolId, Named>> = {};
  if (isObj(raw.schools)) for (const id of SCHOOL_IDS) { const n = named(raw.schools[id], LIBRARY_WORDS.path); if (n) schools[id] = n; }
  if (Object.keys(schools).length) out.schools = schools;
  const abilities: Record<string, Named> = {};
  // A name without its line would sit over the library's line in another language: both, or neither.
  if (isObj(raw.abilities)) for (const a of LIST) { const n = named(raw.abilities[a.id], LIBRARY_WORDS.name); if (n?.text) abilities[a.id] = n; }
  if (Object.keys(abilities).length) out.abilities = abilities;
  const signatures: Signature[] = [];
  const taken = new Set(Object.keys(ABILITIES));
  for (const s of Array.isArray(raw.signatures) ? raw.signatures : []) {
    if (!isObj(s) || signatures.length >= SIGNATURES_MAX) continue;
    const name = words(s.name, LIBRARY_WORDS.name);
    const text = words(s.text, LIBRARY_WORDS.text);
    const path = PATHS.find((p) => p === s.path);
    if (!name || !text || !path) continue;
    const fight: Signature['fight'] = (EFFECT_KINDS as readonly unknown[]).includes(s.fight) ? s.fight as EffectKind : 'none';
    let tier = Math.max(1, Math.min(4, Math.round(typeof s.tier === 'number' && Number.isFinite(s.tier) ? s.tier : 1)));
    if (fight === 'stagger') tier = Math.max(tier, STAGGER_FROM_TIER);
    const base = (typeof s.id === 'string' ? s.id : name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'own';
    let id = /^[a-z]/.test(base) ? base : `own_${base}`;
    for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
    taken.add(id);
    signatures.push({ id, name, path, tier, fight, text });
  }
  if (signatures.length) out.signatures = signatures;
  return Object.keys(out).length ? out : undefined;
}

export function abilityById(id: string, lib: Library = BASE_LIBRARY): Ability | undefined {
  return lib.byId[id];
}

/** The abilities of a path, lowest tier first. */
export function abilitiesOf(path: Path, lib: Library = BASE_LIBRARY): Ability[] {
  return lib.list.filter((a) => a.path === path);
}

/** Every ability, by path in the usual order, lowest tier first. */
export function allAbilities(lib: Library = BASE_LIBRARY): Ability[] {
  return [...lib.list];
}

/** The schools of the Extreme mode: the advantage that grants each, and the paths it covers. */
export const SCHOOLS = {
  white: { name: 'White School', paths: ['light'] as Path[], text: 'Light, sight, illusion and cleansing.' },
  black: { name: 'Black School', paths: ['dark'] as Path[], text: 'Shadow, silence, fear and decay.' },
  elemental: { name: 'Elemental School', paths: ['fire', 'water', 'air', 'earth'] as Path[], text: 'Fire, water, air and earth.' },
} as const;
export type SchoolId = keyof typeof SCHOOLS;
export const SCHOOL_IDS = Object.keys(SCHOOLS) as SchoolId[];

/** What one use costs in the Extreme mode, by tier: fixed, and steep. */
export const EXTREME_COST = [0, 1, 3, 6, 10] as const;
/** In the Extreme mode no single use may cost more than this many times the character's Skill. */
export const EXTREME_SKILL_FACTOR = 5;

/** The schools a character owns (Extreme mode): every one for the Arcane (decision 126). */
export function schoolsOf(sheet: Pick<Sheet, 'advantages'>): SchoolId[] {
  if (has(sheet.advantages, 'arcane')) return [...SCHOOL_IDS];
  return SCHOOL_IDS.filter((id) => has(sheet.advantages, SCHOOLS[id].name.toLowerCase()));
}
const schoolFor = (path: Path): SchoolId => SCHOOL_IDS.find((id) => SCHOOLS[id].paths.includes(path))!;

/** Energy for one use of an ability or a move, in a mode. */
export function abilityCost(ability: Pick<Power, 'tier' | 'cost'>, mode: PowersMode): number {
  return mode === 'extreme' ? EXTREME_COST[Math.max(1, Math.min(4, ability.tier))]! : ability.cost;
}

/**
 * The library abilities a character has at their command: the ones learned (Focus), or everything of the schools they
 * own (Extreme), the world's own among them. None in any other world. `lib`: the world's (libraryFor).
 */
export function libraryOf(sheet: Sheet, mode: PowersMode, lib: Library = BASE_LIBRARY): Ability[] {
  if (mode === 'extreme') { const owned = schoolsOf(sheet); return lib.list.filter((a) => owned.includes(schoolFor(a.path))); }
  if (mode === 'focus') return sheet.abilities.map((id) => lib.byId[id]).filter((a): a is Ability => !!a);
  return [];
}

/** Everything a character can use for energy in a world of this mode: library abilities, or the moves of their gift. */
export function commandOf(sheet: Sheet, mode: PowersMode, lib: Library = BASE_LIBRARY): Power[] {
  return mode === 'gift' ? movesOf(sheet) : libraryOf(sheet, mode, lib);
}

/** One of those by its id, whether or not the character can use it now: a library ability, or in a world of gifts a move of theirs. */
export function powerOf(sheet: Pick<Sheet, 'gift' | 'arts'>, id: string, mode: PowersMode, lib: Library = BASE_LIBRARY): Power | undefined {
  if (mode === 'gift') return movesOf(sheet).find((m) => m.id === id);
  return mode === 'off' ? undefined : lib.byId[id];
}

export type CannotUse =
  | 'unknown' // no such ability
  | 'not_learned' // Focus: not among the ones learned. Extreme: its school is not owned
  | 'focus' // Focus: the path is not high enough
  | 'skill' // Extreme: it would cost more than five times Skill
  | 'rank' // Gift: it reaches further than the rank of the gift
  | 'no_gift' // Gift: the character has no power of their own
  | 'energy' // not enough energy left
  | 'no_powers'; // this world has none

/** Whether a character can use an ability right now, what it costs, and if not, why. */
export function canUseAbility(sheet: Sheet, id: string, mode: PowersMode = 'focus', lib: Library = BASE_LIBRARY): { ok: true; ability: Power; cost: number } | { ok: false; reason: CannotUse } {
  if (mode === 'gift') {
    // A move of one of the character's powers. The library does not exist here, whatever the id.
    if (powersOf(sheet).length === 0) return { ok: false, reason: 'no_gift' };
    const move = movesOf(sheet).find((m) => m.id === id);
    if (!move) return { ok: false, reason: 'unknown' };
    if (move.tier > (powerById(sheet, move.of ?? OWN_POWER)?.gift.rank ?? 0)) return { ok: false, reason: 'rank' };
    if (sheet.energy < move.cost) return { ok: false, reason: 'energy' };
    return { ok: true, ability: move, cost: move.cost };
  }
  const ability = lib.byId[id];
  if (!ability) return { ok: false, reason: 'unknown' };
  if (mode === 'off') return { ok: false, reason: 'no_powers' };
  const cost = abilityCost(ability, mode);
  if (mode === 'extreme') {
    if (!schoolsOf(sheet).includes(schoolFor(ability.path))) return { ok: false, reason: 'not_learned' };
    if (cost > sheet.skill * EXTREME_SKILL_FACTOR) return { ok: false, reason: 'skill' };
  } else {
    if (!sheet.abilities.includes(id)) return { ok: false, reason: 'not_learned' };
    if ((sheet.paths[ability.path] ?? 0) < ability.tier) return { ok: false, reason: 'focus' };
  }
  if (sheet.energy < cost) return { ok: false, reason: 'energy' };
  return { ok: true, ability, cost };
}

// ---------- Beyond what is learned ----------

/** Trying something that is not learned costs this much more energy than using it would, and the energy is spent either way. */
export const ATTEMPT_EXTRA = 1;

/**
 * Focus mode: an ability of the library that is not learned can still be attempted when the path is
 * high enough for it. It is a hard Skill test and costs one energy more. A success works this once,
 * and the character has worked out how it is done: the ability is found, and can be learned.
 */
export function canAttempt(sheet: Sheet, id: string, lib: Library = BASE_LIBRARY): { ok: true; ability: Ability; cost: number; difficulty: Difficulty } | { ok: false; reason: CannotUse } {
  const ability = lib.byId[id];
  if (!ability) return { ok: false, reason: 'unknown' };
  if ((sheet.paths[ability.path] ?? 0) < ability.tier) return { ok: false, reason: 'focus' };
  const cost = ability.cost + ATTEMPT_EXTRA;
  if (sheet.energy < cost) return { ok: false, reason: 'energy' };
  return { ok: true, ability, cost, difficulty: 'hard' };
}

/**
 * An effect of the player's own invention, on none of the lists: allowed within a path the character
 * has (Focus: path at least the tier; Extreme: the school that covers it). Always a Skill test: hard
 * in the Focus mode, where it also costs one energy more than an ability of that tier; medium in the
 * Extreme mode, at that mode's cost. It works once and leaves nothing to learn.
 *
 * In a world of gifts there is no path: the effect must lie within one of the character's powers (the
 * referee judges that, and names which) and reach no further than that power's rank. A medium Skill
 * test, at one energy more than a move of that tier. There, a use that worked can be kept as a move
 * (gift.ts). `power` is the id of the power it belongs to; with none, the one by nature, or the first.
 */
export function canImprovise(sheet: Sheet, path: Path | null, tier: number, mode: PowersMode, power?: string): { ok: true; cost: number; difficulty: Difficulty } | { ok: false; reason: CannotUse } {
  if (mode === 'off') return { ok: false, reason: 'no_powers' };
  const t = Math.max(1, Math.min(4, Math.round(tier) || 1));
  if (mode === 'gift') {
    const held = (power ? powerById(sheet, power) : undefined) ?? powersOf(sheet)[0];
    if (!held) return { ok: false, reason: 'no_gift' };
    if (t > Math.min(held.gift.rank, GIFT_RANK_MAX)) return { ok: false, reason: 'rank' };
    const cost = t + ATTEMPT_EXTRA;
    return sheet.energy < cost ? { ok: false, reason: 'energy' } : { ok: true, cost, difficulty: 'medium' };
  }
  // In a world of paths or schools an effect of one's own belongs to one of them.
  if (!path) return { ok: false, reason: 'not_learned' };
  if (mode === 'extreme') {
    if (!schoolsOf(sheet).includes(schoolFor(path))) return { ok: false, reason: 'not_learned' };
    const cost = EXTREME_COST[t]!;
    if (cost > sheet.skill * EXTREME_SKILL_FACTOR) return { ok: false, reason: 'skill' };
    return sheet.energy < cost ? { ok: false, reason: 'energy' } : { ok: true, cost, difficulty: 'medium' };
  }
  if ((sheet.paths[path] ?? 0) < t) return { ok: false, reason: 'focus' };
  const cost = t + ATTEMPT_EXTRA;
  return sheet.energy < cost ? { ok: false, reason: 'energy' } : { ok: true, cost, difficulty: 'hard' };
}

// ---------- Being taught, and learning ----------

/** An ability the character has a source for and has not learned yet. `by` is who showed it; absent when it was worked out alone. */
export interface Found {
  id: string;
  by?: string;
}

/**
 * How well someone must know the character before they will teach an ability of a tier, as a bond
 * stage (1 Acquaintance, 2 Friendly, 3 Trusted, 4 Close): the tier itself. A mentor teaches one
 * stage sooner. Nobody teaches a stranger anything but a mentor's first lesson.
 */
export function teachingStage(tier: number, mentor: boolean): number {
  return Math.max(0, Math.max(1, Math.min(4, tier)) - (mentor ? 1 : 0));
}

export type CannotLearn = 'unknown' | 'not_found' | 'known' | 'focus' | 'xp';

/** Whether a found ability can be learned now: it takes Focus in its path at least its tier, and a point of experience. */
export function canLearn(sheet: Sheet, found: Found[], id: string, xp: number, cost: number, lib: Library = BASE_LIBRARY): CannotLearn | null {
  const ability = lib.byId[id];
  if (!ability) return 'unknown';
  if (sheet.abilities.includes(id)) return 'known';
  if (!found.some((f) => f.id === id)) return 'not_found';
  if ((sheet.paths[ability.path] ?? 0) < ability.tier) return 'focus';
  return xp < cost ? 'xp' : null;
}

/** Learning is a Skill test: easy when someone showed how, medium when it was worked out alone. */
export function learnDifficulty(found: Found): Difficulty {
  return found.by ? 'easy' : 'medium';
}
