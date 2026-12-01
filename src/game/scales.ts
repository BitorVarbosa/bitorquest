// Power scales (decision 112), from the source's Escalas de Poder in our own names: for gods, kaiju, mecha and a
// superhuman among ordinary people, which points cannot express. Each scale is ten times the one before. A world
// that uses them says the highest anyone has and the highest a starting hero may have; nobody's scale is bought: a
// hero chooses theirs, free, up to that. Someone with no scale is the world's ordinary.
//
// In a fight a blow against someone a scale lower does ten times the damage, and a scale higher a tenth (rounded
// down); a higher scale always lands its Strength or Firepower for each scale between (combat.ts). Outside a fight,
// a contest of force against someone of another scale needs no roll: the higher side wins.
import type { Person, Protagonist, World } from './types';

export const SCALES = ['small', 'ordinary', 'superhuman', 'titan', 'godlike'] as const;
export type Scale = (typeof SCALES)[number];
/** Steps of ten from the ordinary. */
export const SCALE_STEP: Record<Scale, number> = { small: -1, ordinary: 0, superhuman: 1, titan: 2, godlike: 3 };
export const SCALE_NAME: Record<Scale, string> = { small: 'Small', ordinary: 'Ordinary', superhuman: 'Superhuman', titan: 'Titan', godlike: 'Godlike' };
/**
 * Below this chance, a fight the protagonist's side cannot win because the other is of a higher scale is hopeless
 * (session.ts startFight): fought all the same, by the rules, with the protagonist warned and acting first (decision 113).
 */
export const SCALE_FLOOR = 0.05;

export function isScale(x: unknown): x is Scale {
  return typeof x === 'string' && (SCALES as readonly string[]).includes(x);
}

/** A world's scales as they may be kept: the highest anyone has, and the highest a starting hero may have (never above it). */
export function cleanScales(raw: unknown): World['rules']['scales'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const x = raw as Record<string, unknown>;
  if (!isScale(x.highest) || SCALE_STEP[x.highest] <= 0) return undefined;
  const hero = isScale(x.hero) && SCALE_STEP[x.hero] >= 0 && SCALE_STEP[x.hero] <= SCALE_STEP[x.highest] ? x.hero : x.highest;
  return { highest: x.highest, hero };
}

/** A scale someone may have in a world: none when the world has no scales, the ordinary, or one above its highest. */
export function scaleIn(world: Pick<World, 'rules'>, raw: unknown): Scale | undefined {
  const top = world.rules.scales?.highest;
  if (!top || !isScale(raw) || raw === 'ordinary' || SCALE_STEP[raw] > SCALE_STEP[top]) return undefined;
  return raw;
}

/** Someone's scale held to a world's now: none when it has no scales (or for the ordinary), and its highest for anyone above that. */
export function cappedScale(world: Pick<World, 'rules'>, raw: unknown): Scale | undefined {
  const top = world.rules.scales?.highest;
  if (!top || !isScale(raw) || raw === 'ordinary') return undefined;
  return SCALE_STEP[raw] > SCALE_STEP[top] ? top : raw;
}

/**
 * Everyone's scale held to what a world allows now: its scales cleaned, nobody above its highest, and nobody of any
 * scale when it has none. For a world from a file, a story begun after the library changed a world's scales (its
 * people keep theirs in the library, so that switching scales back on gives them back), and a story read from a file.
 */
export function holdScales(world: World, hero?: { scale?: Scale }): void {
  if (!world || typeof world.rules !== 'object' || !world.rules) return;
  const clean = cleanScales(world.rules.scales);
  if (clean) world.rules.scales = clean; else delete world.rules.scales;
  for (const p of Object.values(world.people ?? {})) {
    if (!p || typeof p !== 'object') continue;
    const s = cappedScale(world, p.scale);
    if (s) p.scale = s; else delete p.scale;
  }
  if (hero && typeof hero === 'object') {
    const s = cappedScale(world, hero.scale);
    if (s) hero.scale = s; else delete hero.scale;
  }
}

/** The scales a starting hero may choose in a world: the ordinary up to its hero's highest. */
export function heroScales(world: Pick<World, 'rules'>): Scale[] {
  const top = world.rules.scales?.hero;
  return top ? SCALES.filter((s) => SCALE_STEP[s] >= 0 && SCALE_STEP[s] <= SCALE_STEP[top]) : [];
}

/** Someone's scale as a step of ten (0: the ordinary). */
export const stepOf = (who: Pick<Person, 'scale'> | Pick<Protagonist, 'scale'> | undefined): number => (who?.scale ? SCALE_STEP[who.scale] : 0);
