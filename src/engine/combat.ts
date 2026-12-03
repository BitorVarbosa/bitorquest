// Combat, resolved entirely by code, round by round.
//
// Attack  = Strength (or Firepower) + Skill + a die.   A 6 on the die doubles Strength / Firepower.
// Defence = Armor + Skill + a die.                     A 6 on the die doubles Armor.
// Damage  = attack - defence, if positive.
//
// Many opponents: identical minor opponents fight as ONE group ("3 watchmen"): one turn, one roll,
// +1 to the attack per extra member (at most +2). Damage comes off a shared pool and members drop as
// it empties. A fight with ten opponents is therefore still three or four turns per round, which
// keeps the screen readable and the narration (and its cost) bounded.
import { t } from '../i18n';
import { roll, pick, type Rng } from './rng';
import { ABILITIES, type CombatEffect, type Power } from './abilities';
import { isNearDeath, type SpecialMod, type TableStyle } from './types';

export type Side = 'you' | 'foe';
export type Condition = 'Unhurt' | 'Hurt' | 'Badly hurt' | 'Down' | 'Fled';

/** What a turn spent gathering oneself is for (decision 126): Hidden Power, Charged Shot, Second Wind. */
export type FocusKind = 'hidden' | 'charge' | 'rally';
/** The characteristics a fight uses, and Hidden Power raises. */
export const FIGHT_STATS = ['strength', 'skill', 'armor', 'firepower'] as const;
export type FightStat = (typeof FIGHT_STATS)[number];
/** The most Hidden Power adds in one fight, in all. */
export const HIDDEN_MAX = 10;

/** A special attack ready for a fight (decision 126): what it adds, what it costs, what was added to it. */
export interface Strike {
  id: string;
  name: string;
  base: 'strength' | 'firepower';
  bonus: number;
  /** Energy for one use. */
  cost: number;
  mods: SpecialMod[];
}

/**
 * What a fighter brings from their sheet beyond the numbers (decision 126): moves of their own, and traits that work in
 * a fight. Only the protagonist has these; anyone else is their numbers and perhaps a power.
 */
export interface FightKit {
  /** Resistance, for the tests a fight asks for. Anyone without it counts a fifth of their hit points (fightResistance). */
  resistance?: number;
  strikes?: Strike[];
  /** Several blows (Strength) or shots (Firepower) in one turn: Multiple Attack, Multiple Shot. */
  flurry?: ('strength' | 'firepower')[];
  /** Can hold someone still: Paralysis. */
  paralysis?: true;
  /** What they can spend a turn gathering themselves for. */
  focuses?: FocusKind[];
  /** Regeneration: hit points back at the start of each of their turns. */
  regen?: number;
  /** Magic Resistance: a test of Resistance at +2 against a power that would take their action, seal theirs or hold them back. */
  resists?: true;
  /** Weak Point: opponents attack them at +1, from the second round ('hidden') or from the first ('known'). */
  weak?: 'hidden' | 'known';
  /** Limited Ammo: shots left in this fight. */
  ammo?: number;
  /** Vengeful Power: everything they pay energy for costs a hit point as well. */
  vengeful?: true;
  /** Tormented: a die at the start of the fight; on 4 to 6, −1 to every characteristic and double energy for it. */
  tormented?: true;
  /** Blind: attacks at −1 up close and −3 at range. */
  blind?: true;
  /** Acceleration: getting away is a point easier. */
  fleet?: true;
}
const KIT = ['resistance', 'strikes', 'flurry', 'paralysis', 'focuses', 'regen', 'resists', 'weak', 'ammo', 'vengeful', 'tormented', 'blind', 'fleet'] as const;

export interface Combatant extends FightKit {
  id: string;
  name: string;
  side: Side;
  isProtagonist?: boolean;
  /** False for someone who is present but does not fight (they take no turn and are not attacked). */
  fights: boolean;
  strength: number;
  skill: number;
  armor: number;
  firepower: number;
  /** Attacks with Firepower instead of Strength. */
  ranged?: boolean;
  /** +1 to initiative. */
  quick?: boolean;
  /** Hit points. For a group this is the shared pool: hpEach x members. */
  hp: number;
  hpMax: number;
  /** Members still standing: 1 for an individual. */
  count: number;
  countMax: number;
  hpEach: number;
  /** Energy for abilities (the protagonist). */
  energy?: number;
  abilities?: string[];
  /** What each of those abilities costs, when it is not the ability's own cost (the Extreme mode). */
  costs?: Record<string, number>;
  /** Abilities that are not in the library, by id: the moves of a gift. Looked up before the library. */
  own?: Record<string, Power>;
  /**
   * A power of their own that someone other than the protagonist brings to a fight (a world of
   * gifts): they use it together with their attack on their first turn and on every third after it.
   */
  power?: FighterPower;
  /** Turns this combatant has taken in the fight (a turn lost to a stagger is not one). */
  turns?: number;
  // Things that last until this combatant's next turn or next attack: a guard or a dazzle that came with a blow
  // (someone's own power), and Defend.
  guard: number;
  staggered: boolean;
  /**
   * Staggered, and defenceless until their next turn, lost or not (decision 125): as the source has it for someone who
   * cannot defend themselves, only their Armor defends them, with no Skill and no die (a lasting guard still holds).
   */
  defenceless?: boolean;
  /** Lost their last turn to a stagger and has not acted since: they cannot be staggered again until they have. */
  shaken?: boolean;
  /** Their powers are sealed for this many more of their turns: the protagonist cannot use one, and someone else's does not fire. */
  sealed?: number;
  dazzled: number;
  /**
   * What lasts until the fight ends (decision 125): a guard someone spent a turn on (`shield`, added to their defence),
   * and a dazzle someone spent a turn on them (`hindered`, taken off their attacks). A turn spent on one is worth a
   * blow: a one-turn guard bought with a whole turn lost to attacking. The same kind does not add up: the stronger holds.
   */
  shield?: number;
  hindered?: number;
  fled: boolean;
  /** Power scale, in steps of ten from the ordinary (decision 112): -1 to 3. Absent: the ordinary. */
  scale?: number;
  /**
   * A ward against ordinary blows and weapons (decision 112): the discipline whose practitioners get through it, or null
   * when none does and it only halves them. Powers get through. A seal suspends it.
   */
  ward?: { through: string | null };
  /** The disciplines of the world this fighter practises: a way through someone's ward. */
  trains?: string[];
  // What their own moves and traits leave behind in a fight (decision 126).
  /** Fury: 'prone' until hurt and a failed test, then 'raging' until the fight ends: they can only attack. */
  fury?: 'prone' | 'raging';
  /** Gathering themselves since their last turn: what for, and their hit points then (any harm breaks it). */
  focus?: { kind: FocusKind; stat?: FightStat; hp: number };
  /** What Hidden Power has added in this fight, by characteristic: all of it lost if they go down. */
  raised?: Partial<Record<FightStat, number>>;
  /** Their next shot goes with Firepower doubled (Charged Shot). */
  charged?: true;
  /** Held still (Paralysis): they lose this many more of their turns, defenceless; any harm frees them. */
  held?: number;
  /** What they pay in energy is multiplied by this for the fight (Tormented, when it comes). */
  drain?: number;
}

/** A power someone brings to a fight: its name, and the one thing it does there. */
export interface FighterPower {
  name: string;
  effect: CombatEffect;
}
/** Someone with a power of their own uses it on their first turn, and then on every turn that is this many after it. */
export const POWER_EVERY = 3;

export interface NewCombatant extends FightKit {
  /** Fury: they may fly into one when hurt (a fighter already made keeps where they are with it). */
  fury?: true | 'prone' | 'raging';
  id: string;
  name: string;
  side: Side;
  isProtagonist?: boolean;
  fights?: boolean;
  strength: number;
  skill: number;
  armor: number;
  firepower?: number;
  ranged?: boolean;
  quick?: boolean;
  /** Hit points of one member. */
  hp: number;
  hpMax?: number;
  /** More than 1 makes this a group. */
  count?: number;
  energy?: number;
  abilities?: string[];
  costs?: Record<string, number>;
  own?: Record<string, Power>;
  power?: FighterPower;
  scale?: number;
  ward?: { through: string | null };
  trains?: string[];
}

/**
 * Damage across power scales (decision 112), as the source has it: ten times for each scale the target is below the
 * one dealing it, a tenth (rounded down) for each it is above.
 */
export function scaledDamage(damage: number, from = 0, to = 0): number {
  const up = from - to;
  if (up === 0 || damage <= 0) return damage;
  return up > 0 ? damage * 10 ** up : Math.floor(damage / 10 ** -up);
}

export function makeCombatant(c: NewCombatant): Combatant {
  const count = Math.max(1, c.count ?? 1);
  const hpEach = Math.max(1, c.hpMax ?? c.hp);
  return {
    id: c.id, name: c.name, side: c.side, isProtagonist: c.isProtagonist, fights: c.fights ?? true,
    strength: c.strength, skill: c.skill, armor: c.armor, firepower: c.firepower ?? 0, ranged: c.ranged, quick: c.quick,
    hp: count > 1 ? hpEach * count : c.hp, hpMax: hpEach * count, count, countMax: count, hpEach,
    energy: c.energy, abilities: c.abilities, ...(c.costs ? { costs: c.costs } : {}), ...(c.own ? { own: c.own } : {}),
    // A group has no power of its own, and neither has the protagonist here: theirs are moves, chosen by the player.
    ...(c.power && count === 1 && !c.isProtagonist ? { power: c.power } : {}),
    ...(c.scale ? { scale: c.scale } : {}), ...(c.ward ? { ward: c.ward } : {}), ...(c.trains?.length ? { trains: c.trains } : {}),
    ...Object.fromEntries(KIT.filter((k) => c[k] !== undefined).map((k) => [k, c[k]])), ...(c.fury ? { fury: c.fury === 'raging' ? 'raging' as const : 'prone' as const } : {}),
    guard: 0, staggered: false, dazzled: 0, fled: false,
  };
}

/** Resistance for a test in a fight: the fighter's own, or a fifth of one member's hit points for someone known only by those. */
export function fightResistance(c: Pick<Combatant, 'resistance' | 'hpEach'>): number {
  return c.resistance ?? Math.max(0, Math.round(c.hpEach / 5));
}

/** A test of Resistance in a fight: a die at or under it, a 6 always failing. */
function testOf(c: Combatant, rng: Rng, plus = 0): { die: number; passed: boolean } {
  const die = roll(rng);
  return { die, passed: die !== 6 && die <= fightResistance(c) + plus };
}

/** What a use costs someone in energy this fight: double while Tormented (decision 126). */
export function energyFor(c: Pick<Combatant, 'drain'>, cost: number): number {
  return cost * (c.drain ?? 1);
}

/** Near death, in a fight: what a special attack made for that moment, and a second wind, wait for. */
export function nearDeathIn(c: Combatant): boolean {
  return isNearDeath(c.hp, fightResistance(c));
}

/** How much Hidden Power has added this fight, in all. */
export function raisedTotal(c: Pick<Combatant, 'raised'>): number {
  return Object.values(c.raised ?? {}).reduce((sum, v) => sum + (v ?? 0), 0);
}

export type CombatAction =
  /** crit: a destiny point bought a 6 on the attack die before it was thrown (decision 122). */
  | { type: 'attack'; target: string; crit?: boolean }
  | { type: 'defend' }
  | { type: 'ability'; ability: string; target?: string }
  /**
   * An effect of the player's own invention. Whoever asks for it has already settled what it costs,
   * what it would do, and whether the test for it passed: here the energy is spent, and the effect
   * applied if it worked. The turn is spent either way.
   */
  | { type: 'effect'; name: string; cost: number; effect?: CombatEffect & { needsTarget: boolean }; target?: string; worked: boolean;
    /** With no effect: what it did, in words, settled by whoever asked for it (a power copied or taken). */
    note?: string }
  | { type: 'item'; item: string; heal: number }
  /** A special attack (decision 126): its blow, for its energy; a wide one strikes every opponent. */
  | { type: 'special'; strike: string; target: string; crit?: boolean }
  /** Several blows or shots in one turn (decision 126), each rolled on its own, for 1 energy each. */
  | { type: 'flurry'; base: 'strength' | 'firepower'; blows: number; target: string }
  /** Holding someone still (decision 126): 2 energy or more, and a blow that does no harm. */
  | { type: 'paralyse'; target: string; energy: number }
  /** A turn spent gathering oneself (decision 126): defenceless until the next, which brings what it was for unless harm breaks it. */
  | { type: 'focus'; kind: FocusKind; stat?: FightStat }
  | { type: 'flee' }
  /** Giving up the fight (decision 113): it ends lost on the spot, never with a death test, whatever the table style. */
  | { type: 'yield' };

export interface AttackEvent {
  type: 'attack';
  round: number;
  actor: string;
  target: string;
  attackDie: number;
  defenceDie: number;
  /** Set when a destiny point bought the 6 on the attack die (decision 122). */
  destiny?: true;
  /** Strength or Firepower, doubled on a 6. */
  power: number;
  /** Set when the attack was made at range: `power` is then Firepower. */
  ranged?: boolean;
  attackSkill: number;
  groupBonus: number;
  penalty: number;
  attackTotal: number;
  /** Armor, doubled on a 6. */
  armor: number;
  defenceSkill: number;
  /** A guard for the turn and a lasting one together. */
  guard: number;
  /** The target was defenceless (a stagger, decision 125): only Armor and a lasting guard counted; no Skill, no die. */
  defenceless?: true;
  defenceTotal: number;
  damage: number;
  critAttack: boolean;
  critDefence: boolean;
  /** Power scales between the attacker and the target (decision 112): above 0, the attacker's is higher by so many. */
  scales?: number;
  /** A ward stopped the blow, or halved it. */
  warded?: 'stopped' | 'halved';
  /** Struck unseen, before anyone rolled for the order of action (decision 113): a blow like any other, defended as usual. */
  surprise?: true;
  /** Struck in plain sight before anyone rolled, by someone nobody took for a fighter (Harmless Appearance, decision 126). */
  underestimated?: true;
  // Decision 126.
  /** A special attack: its name, and what it added to Strength or Firepower before any multiplying. */
  strike?: { id: string; name: string; bonus: number };
  /**
   * What Strength or Firepower (with a special attack's bonus) was multiplied by: 2 on a critical, 3 on a powerful
   * special's; a charged shot doubles, and two doublings make a triple. Absent: 2 on a critical, else 1.
   */
  times?: number;
  /** A charged shot (Charged Shot). */
  charged?: true;
  /** Added to the attack: the target's weak point. */
  edge?: number;
  /** What a special attack took off Armor (piercing) and Skill (precise) in the defence, or added to it (slow). */
  pierced?: number;
  precise?: number;
  slow?: number;
  /** One of several blows in one turn. */
  flurry?: { n: number; of: number };
  /** A blow meant to hold the target still, which does no harm: `landed` when it would have. */
  harmless?: true;
  landed?: boolean;
  /** The test against being held, after a blow that landed: turns `held`, or 0 when resisted. */
  hold?: { die: number; held: number };
  /** The target was held still, and this harm freed them. */
  freed?: true;
  hpBefore: number;
  hpAfter: number;
  targetCondition: Condition;
  membersLost: number;
  targetDown: boolean;
}

export type CombatEvent =
  | { type: 'initiative'; order: { id: string; die: number; total: number }[] }
  | { type: 'round'; round: number }
  | AttackEvent
  | { type: 'defend'; round: number; actor: string }
  /** `did` is the effect as it was applied: its `value` is what actually landed (damage less a raised guard, hit points actually restored). */
  | { type: 'ability'; round: number; actor: string; ability: string; target?: string; effect: string; did?: CombatEffect; energyLeft: number }
  /** An effect of the player's own invention (the 'effect' action): `effect` is empty and `did` absent when it did not work. */
  | { type: 'effect'; round: number; actor: string; name: string; target?: string; worked: boolean; effect: string; did?: CombatEffect; energyLeft: number }
  /**
   * Someone other than the protagonist used the power they brought to the fight, just before their attack. `resisted`:
   * the die of a Resistance test that shrugged it off (Magic Resistance, decision 126): it did nothing.
   */
  | { type: 'power'; round: number; actor: string; name: string; target?: string; effect: string; did: CombatEffect; resisted?: number }
  | { type: 'item'; round: number; actor: string; item: string; healed: number; hpAfter: number }
  | { type: 'flee'; round: number; actor: string; die: number | null; success: boolean }
  /** A turn lost: to a stagger, or (`held`) to being held still. */
  | { type: 'skip'; round: number; actor: string; held?: true }
  // Decision 126.
  /** Someone began gathering themselves: defenceless until their next turn. */
  | { type: 'focus'; round: number; actor: string; kind: FocusKind; stat?: FightStat; energyLeft: number }
  /** What came of it at the start of their next turn, or (not `worked`) harm broke it. `value`: what it gave. */
  | { type: 'focused'; round: number; actor: string; kind: FocusKind; stat?: FightStat; worked: boolean; value?: number }
  | { type: 'regen'; round: number; actor: string; healed: number; hpAfter: number }
  /** Hurt, and the test of Resistance failed: in a fury until the fight ends. */
  | { type: 'fury'; round: number; actor: string; die: number }
  /** What torments them came, at the start of the fight. */
  | { type: 'torment'; round: number; actor: string; die: number }
  /** A hit point paid for a use (Vengeful Power). */
  | { type: 'backlash'; round: number; actor: string; hpAfter: number }
  | { type: 'down'; round: number; who: string }
  | { type: 'yield'; round: number; actor: string }
  | { type: 'end'; result: CombatResult };

/** 'yielded': the protagonist gave up the fight (decision 113). */
export type CombatResult = 'won' | 'lost' | 'fled' | 'yielded';

/**
 * What the protagonist's side fights for (decision 113): 'spare', whoever they bring down is knocked out or gives up,
 * alive; 'kill', whoever they bring down is dead.
 */
export type FightAim = 'spare' | 'kill';

export interface Combat {
  round: number;
  /** Ids in turn order. */
  order: string[];
  /** Index into order of whoever acts next. */
  turn: number;
  fighters: Record<string, Combatant>;
  /** 'action': waiting for the player's choice. 'down': the protagonist is at 0 hit points and must choose. */
  awaiting: 'action' | 'down' | null;
  over: CombatResult | null;
  /** What the protagonist's side fights for (decision 113). Absent: 'spare'. */
  aim?: FightAim;
  /**
   * Both sides fight by agreement until one yields (decision 113): a match, sparring, a duel to first blood. Nobody dies
   * in it, and the protagonist brought down loses the bout and nothing worse. Fighting to kill breaks it.
   */
  bout?: boolean;
  /** The protagonist's side could not win this by force, against someone of a higher power scale: they were warned, and acted first. */
  hopeless?: boolean;
  /** What the narrator was last told the protagonist's side fights for: told again only when it changes. */
  aimTold?: 'spare' | 'kill' | 'bout';
}

export function condition(c: Combatant): Condition {
  if (c.fled) return 'Fled';
  if (c.hp <= 0) return 'Down';
  if (c.hp >= c.hpMax) return 'Unhurt';
  return c.hp * 2 > c.hpMax ? 'Hurt' : 'Badly hurt';
}

export function isUp(c: Combatant): boolean {
  return c.fights && !c.fled && c.hp > 0;
}

/** "3 of 4 standing" for a group, the condition word for an individual. */
export function conditionLabel(c: Combatant): string {
  if (c.countMax > 1 && !c.fled && c.hp > 0) return `${c.count} of ${c.countMax} standing`;
  return condition(c);
}

/**
 * The same as conditionLabel, in the interface language, for the screen. conditionLabel stays English:
 * a style class is made from it and the narrator is told it.
 */
export function conditionText(c: Combatant): string {
  if (c.countMax > 1 && !c.fled && c.hp > 0) return t('{count} of {countMax} standing', { count: c.count, countMax: c.countMax });
  return t(condition(c));
}

function protagonist(combat: Combat): Combatant {
  const p = Object.values(combat.fighters).find((f) => f.isProtagonist);
  if (!p) throw new Error('combat has no protagonist');
  return p;
}

function living(combat: Combat, side: Side): Combatant[] {
  return Object.values(combat.fighters).filter((f) => f.side === side && isUp(f));
}

/** What kind of blow an attack is, beyond a plain one (decision 126). */
export interface Blow {
  /** A 6 bought with a destiny point (decision 122). */
  crit?: boolean;
  /** Strength or Firepower, when it is not the attacker's usual (a shot already counted against Limited Ammo: takeShot). */
  base?: 'strength' | 'firepower';
  strike?: Strike;
  flurry?: { n: number; of: number };
  /** Meant to hold the target still: worked out as a blow, and no harm done. */
  harmless?: true;
}

/** One attack. Changes the target's hit points and returns what happened. `blow`: true for a 6 bought with a destiny point, or what kind of blow it is. */
export function resolveAttack(round: number, attacker: Combatant, target: Combatant, rng: Rng, blow: boolean | Blow = {}): AttackEvent {
  const o: Blow = typeof blow === 'boolean' ? { crit: blow } : blow;
  // A critical bought with a destiny point is a 6; the die is rolled all the same, so every roll after it is the one it would have been.
  const rolled = roll(rng);
  const attackDie = o.crit ? 6 : rolled;
  const defenceDie = roll(rng);
  const strike = o.strike;
  const atRange = (o.base ?? (attacker.ranged ? 'firepower' : 'strength')) === 'firepower';
  const basePower = atRange ? attacker.firepower : attacker.strength;
  const has = (m: SpecialMod) => !!strike?.mods.includes(m);
  // A 6 doubles; a dangerous special's 5 does too, and a powerful one's critical triples. A charged shot doubles, and two
  // doublings make a triple. Holding someone still uses no charge.
  const critAttack = attackDie === 6 || (attackDie === 5 && has('dangerous'));
  const charged = atRange && !!attacker.charged && !o.harmless;
  if (charged) delete attacker.charged;
  const times = 1 + (critAttack ? (has('powerful') ? 2 : 1) : 0) + (charged ? 1 : 0);
  const bonus = strike?.bonus ?? 0;
  const power = (basePower + bonus) * times;
  const groupBonus = Math.min(2, attacker.count - 1);
  // A weak point, found by watching a round of the fight, or known from the start (decision 126).
  const edge = target.weak && (target.weak === 'known' || round >= 2) ? 1 : 0;
  // A dazzle that came with a blow, for this attack only, and one someone spent a turn on, for the fight (decision 125); blindness.
  const penalty = attacker.dazzled + (attacker.hindered ?? 0) + (attacker.blind ? (atRange ? 3 : 1) : 0);
  const attackTotal = Math.max(0, power + attacker.skill + attackDie + groupBonus + edge - penalty);
  // Defenceless after a stagger: the die is rolled all the same (every roll after it stays the one it would have been) and does not count.
  const open = !!target.defenceless;
  const critDefence = !open && defenceDie === 6;
  const pierced = has('piercing') ? Math.min(2, target.armor) : 0;
  const armor = critDefence ? (target.armor - pierced) * 2 : target.armor - pierced;
  const precise = !open && has('precise') ? Math.min(2, target.skill) : 0;
  const slow = !open && has('slow') ? 2 : 0;
  const defenceSkill = open ? 0 : target.skill - precise + slow;
  const guard = (open ? 0 : target.guard) + (target.shield ?? 0);
  const defenceTotal = open ? armor + guard : armor + defenceSkill + defenceDie + guard;
  let damage = Math.max(0, attackTotal - defenceTotal);
  // Across power scales (decision 112): times or a tenth of ten for each scale between; a higher scale always lands its
  // Strength or Firepower for each scale between, unscaled, even through a defence, unless the defence was a 6 (as in the
  // source, only a critical defence avoids it).
  const up = (attacker.scale ?? 0) - (target.scale ?? 0);
  damage = scaledDamage(damage, attacker.scale, target.scale);
  if (up > 0 && !critDefence) damage = Math.max(damage, basePower * up);
  // A ward stops an ordinary blow or weapon, unless the attacker practises its way through; with none, it halves it.
  const warded = target.ward && !target.sealed && damage > 0 ? (target.ward.through ? (attacker.trains?.includes(target.ward.through) ? null : 'stopped') : 'halved') : null;
  if (warded === 'stopped') damage = 0;
  else if (warded === 'halved') damage = Math.floor(damage / 2);
  // A blow meant to hold someone still does no harm, landed or not.
  const landed = damage > 0;
  if (o.harmless) damage = 0;
  attacker.dazzled = 0;

  const hpBefore = target.hp;
  const countBefore = target.count;
  target.hp = Math.max(0, target.hp - damage);
  target.count = target.hp <= 0 ? 0 : Math.ceil(target.hp / target.hpEach);
  // Any harm frees someone held still; they cannot be held again before they have acted.
  const freed = damage > 0 && (target.held ?? 0) > 0;
  if (freed) { delete target.held; delete target.defenceless; target.shaken = true; }
  return {
    type: 'attack', round, actor: attacker.id, target: target.id,
    attackDie, defenceDie, ...(o.crit ? { destiny: true as const } : {}), power, ...(atRange ? { ranged: true } : {}), attackSkill: attacker.skill, groupBonus, penalty, attackTotal,
    armor, defenceSkill, guard, ...(open ? { defenceless: true as const } : {}), defenceTotal, damage,
    critAttack, critDefence, ...(up ? { scales: up } : {}), ...(warded ? { warded } : {}),
    ...(strike ? { strike: { id: strike.id, name: strike.name, bonus } } : {}), ...(times !== (critAttack ? 2 : 1) ? { times } : {}), ...(charged ? { charged: true as const } : {}),
    ...(edge ? { edge } : {}), ...(pierced ? { pierced } : {}), ...(precise ? { precise } : {}), ...(slow ? { slow } : {}),
    ...(o.flurry ? { flurry: o.flurry } : {}), ...(o.harmless ? { harmless: true as const, landed } : {}), ...(freed ? { freed: true as const } : {}),
    hpBefore, hpAfter: target.hp, targetCondition: condition(target),
    membersLost: countBefore - target.count, targetDown: target.hp <= 0,
  };
}

/**
 * A shot from a limited stock (Limited Ammo, decision 126): one is used up; with none left the blow goes with Strength,
 * and so does every blow after it. Anything else is as asked.
 */
function takeShot(c: Combatant, base: 'strength' | 'firepower'): 'strength' | 'firepower' {
  if (base !== 'firepower' || c.ammo === undefined) return base;
  if (c.ammo <= 0) return 'strength';
  c.ammo -= 1;
  if (c.ammo === 0) c.ranged = false;
  return 'firepower';
}

/** The blow a fighter strikes when nothing else is asked: a charged shot if they have one, else at range or up close as they fight. */
function usualBase(c: Combatant): 'strength' | 'firepower' {
  return c.charged || c.ranged ? 'firepower' : 'strength';
}

/** The test against being held still, after a blow that landed: held for `turns` and defenceless, unless Resistance holds (at +2 with Magic Resistance). */
function holdTest(hit: AttackEvent, target: Combatant, turns: number, rng: Rng): void {
  const { die, passed } = testOf(target, rng, target.resists ? 2 : 0);
  if (!passed) { target.held = turns; target.defenceless = true; }
  hit.hold = { die, held: passed ? 0 : turns };
}

/** Fury (decision 126): someone hurt tests Resistance, and if it fails they can only attack until the fight ends. */
function furyCheck(round: number, c: Combatant, rng: Rng, events: CombatEvent[]): void {
  if (c.fury !== 'prone' || c.hp <= 0) return;
  const { die, passed } = testOf(c, rng);
  if (passed) return;
  c.fury = 'raging';
  events.push({ type: 'fury', round, actor: c.id, die });
}

/** Energy paid for a use, and with Vengeful Power a hit point as well (decision 126). */
function pay(c: Combatant, cost: number, round: number, events: CombatEvent[]): void {
  c.energy = (c.energy ?? 0) - cost;
  if (!c.vengeful) return;
  c.hp = Math.max(0, c.hp - 1);
  c.count = c.hp <= 0 ? 0 : Math.ceil(c.hp / c.hpEach);
  events.push({ type: 'backlash', round, actor: c.id, hpAfter: c.hp });
}

/** At the start of someone's turn: what they gathered themselves for comes to them, unless harm broke it (decision 126). */
function settleFocus(round: number, c: Combatant, events: CombatEvent[]): void {
  const f = c.focus;
  if (!f) return;
  delete c.focus;
  const was = { type: 'focused' as const, round, actor: c.id, kind: f.kind, ...(f.stat ? { stat: f.stat } : {}) };
  if (c.hp < f.hp) { events.push({ ...was, worked: false }); return; }
  if (f.kind === 'hidden' && f.stat) {
    c[f.stat] += 2;
    c.raised = { ...c.raised, [f.stat]: (c.raised?.[f.stat] ?? 0) + 2 };
    events.push({ ...was, worked: true, value: 2 });
  } else if (f.kind === 'charge') {
    c.charged = true;
    events.push({ ...was, worked: true });
  } else {
    const before = c.hp;
    c.hp = c.hpMax;
    c.count = Math.ceil(c.hp / c.hpEach);
    events.push({ ...was, worked: true, value: c.hp - before });
  }
}

/** Regeneration at the start of someone's turn (decision 126). */
function regenerate(round: number, c: Combatant, events: CombatEvent[]): void {
  if (!c.regen || c.hp <= 0 || c.hp >= c.hpMax) return;
  const before = c.hp;
  c.hp = Math.min(c.hpMax, c.hp + c.regen);
  c.count = Math.ceil(c.hp / c.hpEach);
  events.push({ type: 'regen', round, actor: c.id, healed: c.hp - before, hpAfter: c.hp });
}

/** The order of action: everyone rolls. `first`, when given, acts first whatever they rolled (a hopeless fight, decision 113). */
function initiative(combat: Combat, rng: Rng, first?: string): CombatEvent {
  const rolls = Object.values(combat.fighters)
    .filter((f) => f.fights)
    .map((f) => {
      const die = roll(rng);
      return { id: f.id, die, total: f.skill + die + (f.quick ? 1 : 0), side: f.side, hero: !!f.isProtagonist };
    });
  // Highest first. Ties: the protagonist, then their side, then by id so the order is always the same.
  rolls.sort((a, b) => Number(b.id === first) - Number(a.id === first) || b.total - a.total || Number(b.hero) - Number(a.hero) || (a.side === b.side ? a.id.localeCompare(b.id) : a.side === 'you' ? -1 : 1));
  combat.order = rolls.map((r) => r.id);
  return { type: 'initiative', order: rolls.map(({ id, die, total }) => ({ id, die, total })) };
}

function finish(combat: Combat, result: CombatResult, events: CombatEvent[]): void {
  combat.over = result;
  combat.awaiting = null;
  events.push({ type: 'end', result });
}

function checkEnd(combat: Combat, events: CombatEvent[]): boolean {
  if (combat.over) return true;
  if (living(combat, 'foe').length === 0) { finish(combat, 'won', events); return true; }
  return false;
}

/** Who an opponent goes for: usually the protagonist, sometimes a companion. */
function foeTarget(combat: Combat, rng: Rng): Combatant | undefined {
  const hero = protagonist(combat);
  const others = living(combat, 'you').filter((f) => !f.isProtagonist);
  if (!isUp(hero)) return others[0];
  if (others.length === 0 || roll(rng) <= 4) return hero;
  return others[pick(rng, others.length)];
}

/** Who a companion goes for: the opponent closest to going down. */
function allyTarget(combat: Combat): Combatant | undefined {
  return living(combat, 'foe').sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.id.localeCompare(b.id))[0];
}

/** A badly hurt opponent with nobody left beside it may run. */
function losesNerve(c: Combatant, combat: Combat, rng: Rng): boolean {
  if (c.side !== 'foe') return false;
  const alone = living(combat, 'foe').length === 1;
  const broken = c.countMax > 1 ? c.count * 2 <= c.countMax : condition(c) === 'Badly hurt';
  return broken && alone && roll(rng) <= 3;
}

/** Whether a fighter has any power a seal would stop: abilities or moves, a power of their own, or a ward (decision 112). */
export function hasPowers(c: Combatant): boolean {
  return (c.abilities ?? []).length > 0 || !!c.power || !!c.ward;
}

/**
 * Whether someone can be made to lose their next action now, by a stagger or by being held still: not while they are
 * already about to, nor before they have acted again after losing one.
 */
export function canStagger(target: Combatant): boolean {
  return !target.staggered && !target.shaken && !(target.held ?? 0);
}

/**
 * Apply an effect of an ability, a move or an invented use. Returns what it did, in words for the
 * narrator and as the effect with the amount that actually landed.
 *
 * `turn`: the effect was the user's whole turn (an ability, a move, an invented use: decision 125). A guard or a dazzle
 * someone spent a turn on lasts until the fight ends, the stronger of each kind holding; one that came with a blow
 * (someone's own power) lasts until their next turn or the target's next attack, as it always did. A stagger always
 * costs a turn, and leaves its target defenceless until their next one.
 */
function applyEffect(user: Combatant, effect: CombatEffect, target: Combatant | undefined, turn = false): { text: string; did: CombatEffect } {
  const yours = user.isProtagonist ? 'your' : `${user.name}’s`;
  switch (effect.type) {
    case 'guard': {
      if (!turn) {
        user.guard = effect.value;
        return { text: user.isProtagonist ? `+${effect.value} to defence until your next turn` : `+${effect.value} to ${user.name}’s defence until their next turn`, did: { type: 'guard', value: effect.value } };
      }
      const held = user.shield ?? 0;
      // A weaker guard than one that holds adds nothing (only an invented use gets here: an ability is refused before).
      if (held >= effect.value) return { text: `${yours} guard of +${held} already holds; this adds nothing`, did: { type: 'guard', value: 0, lasting: true } };
      user.shield = effect.value;
      return { text: user.isProtagonist ? `+${effect.value} to defence until the fight ends` : `+${effect.value} to ${user.name}’s defence until the fight ends`, did: { type: 'guard', value: effect.value, lasting: true } };
    }
    case 'heal': {
      const before = user.hp;
      user.hp = Math.min(user.hpMax, user.hp + effect.value);
      // What was actually given back: no more than was missing.
      return { text: `${user.hp - before} hit points restored`, did: { type: 'heal', value: user.hp - before } };
    }
    case 'stagger':
      if (target) { target.staggered = true; target.defenceless = true; }
      return { text: `${target?.name ?? 'the target'} loses the next action, and until then is defenceless: only Armor defends`, did: effect };
    case 'seal':
      if (target) target.sealed = Math.max(target.sealed ?? 0, effect.turns);
      return {
        text: target?.isProtagonist
          ? `your powers are sealed: no power can be used ${effect.turns === 1 ? 'on your next turn' : `for your next ${effect.turns} turns`}`
          : `${target?.name ?? 'the target'} cannot use a power ${effect.turns === 1 ? 'on their next turn' : `for their next ${effect.turns} turns`}`,
        did: effect,
      };
    case 'dazzle': {
      const name = target?.name ?? 'the target';
      if (!turn) {
        if (target) target.dazzled = effect.value;
        return { text: `${name} attacks at -${effect.value} next`, did: { type: 'dazzle', value: effect.value } };
      }
      const held = target?.hindered ?? 0;
      if (held >= effect.value) return { text: `${name} already attacks at -${held} for this fight; this adds nothing`, did: { type: 'dazzle', value: 0, lasting: true } };
      if (target) target.hindered = effect.value;
      return { text: `${name} attacks at -${effect.value} until the fight ends`, did: { type: 'dazzle', value: effect.value, lasting: true } };
    }
    case 'damage': {
      // No defence roll: it lands. A guard that is up, for the turn or for the fight, takes that much off it. Across scales it is scaled as a blow is; a ward does not stop it.
      const dealt = target ? scaledDamage(Math.max(0, effect.value - target.guard - (target.shield ?? 0)), user.scale, target.scale) : 0;
      if (target) {
        target.hp = Math.max(0, target.hp - dealt);
        target.count = target.hp <= 0 ? 0 : Math.ceil(target.hp / target.hpEach);
      }
      return { text: `${dealt} damage to ${target?.name ?? 'the target'}`, did: { type: 'damage', value: dealt } };
    }
  }
}

/**
 * Held still (decision 126): the turn is lost, and they stay defenceless until they act again. Once it has passed they
 * cannot be held, or staggered, before they have. True when the turn was lost.
 */
function heldTurn(combat: Combat, c: Combatant, events: CombatEvent[]): boolean {
  if (!(c.held ?? 0)) return false;
  c.held = (c.held ?? 1) - 1;
  if (c.held <= 0) { delete c.held; c.shaken = true; }
  events.push({ type: 'skip', round: combat.round, actor: c.id, held: true });
  return true;
}

function takeTurnFor(combat: Combat, c: Combatant, rng: Rng, events: CombatEvent[]): void {
  c.guard = 0;
  if (heldTurn(combat, c, events)) return;
  // Defenceless until this turn, whether it is lost or not.
  delete c.defenceless;
  if (c.staggered) {
    c.staggered = false;
    c.shaken = true;
    events.push({ type: 'skip', round: combat.round, actor: c.id });
    return;
  }
  c.shaken = false;
  if (losesNerve(c, combat, rng)) {
    c.fled = true;
    events.push({ type: 'flee', round: combat.round, actor: c.id, die: null, success: true });
    return;
  }
  const target = c.side === 'foe' ? foeTarget(combat, rng) : allyTarget(combat);
  if (!target) return;
  c.turns = (c.turns ?? 0) + 1;
  // A power of their own, on the first turn and every third after it, and then the attack as usual.
  // Sealed, it does not fire, and the count goes down.
  const sealedNow = (c.sealed ?? 0) > 0;
  if (sealedNow) c.sealed = (c.sealed ?? 0) - 1;
  if (c.power && !sealedNow && (c.turns - 1) % POWER_EVERY === 0) {
    const effect = c.power.effect;
    // A seal is aimed at the protagonist, the one whose powers it stops, when they are standing.
    const hero = Object.values(combat.fighters).find((f) => f.isProtagonist);
    const aim = effect.type === 'seal' && hero && isUp(hero) ? hero : target;
    // Someone who cannot be made to lose another action yet is not, and someone with no power to seal is not sealed: the power does nothing this time.
    if ((effect.type !== 'stagger' || canStagger(aim)) && (effect.type !== 'seal' || hasPowers(aim))) {
      // Magic Resistance (decision 126): a test at +2 against a power that would take an action, seal or hold back.
      const shrug = aim.resists && (effect.type === 'stagger' || effect.type === 'seal' || effect.type === 'dazzle') ? testOf(aim, rng, 2) : null;
      if (shrug?.passed) {
        events.push({ type: 'power', round: combat.round, actor: c.id, name: c.power.name, target: aim.id, effect: `${aim.name} shrugs it off`, did: effect, resisted: shrug.die });
        if (effect.type === 'stagger' || effect.type === 'seal') return;
      } else {
      const hpBefore = aim.hp;
      const { text, did } = applyEffect(c, effect, aim);
      const aimed = effect.type !== 'guard' && effect.type !== 'heal';
      events.push({ type: 'power', round: combat.round, actor: c.id, name: c.power.name, ...(aimed ? { target: aim.id } : {}), effect: text, did });
      if (aim.hp <= 0) { events.push({ type: 'down', round: combat.round, who: aim.id }); return; }
      if (aim.hp < hpBefore) furyCheck(combat.round, aim, rng, events);
      // Taking someone's next action from them, or their powers, is the whole of that turn: no blow
      // goes with it. (With one, a stagger cost the other side a third of their actions for nothing
      // given up, and a seal took twenty points off the weakest hero's chances; see the balance test.)
      if (effect.type === 'stagger' || effect.type === 'seal') return;
      }
    }
  }
  const hit = resolveAttack(combat.round, c, target, rng);
  events.push(hit);
  if (hit.targetDown) events.push({ type: 'down', round: combat.round, who: target.id });
  else if (hit.damage > 0) furyCheck(combat.round, target, rng, events);
}

/** Run everyone's turns until it is the player's turn again, the protagonist drops, or the fight ends. */
function runUntilPlayer(combat: Combat, rng: Rng, events: CombatEvent[]): void {
  for (let guard = 0; guard < 500; guard++) {
    if (checkEnd(combat, events)) return;
    const hero = protagonist(combat);
    if (hero.hp <= 0) { combat.awaiting = 'down'; return; }
    if (combat.turn >= combat.order.length) {
      combat.turn = 0;
      combat.round += 1;
      events.push({ type: 'round', round: combat.round });
    }
    const id = combat.order[combat.turn];
    const c = id ? combat.fighters[id] : undefined;
    if (!c || !isUp(c)) { combat.turn += 1; continue; }
    if (c.isProtagonist) {
      c.guard = 0;
      if (heldTurn(combat, c, events)) { combat.turn += 1; continue; }
      delete c.defenceless;
      // What they gathered themselves for (decision 126), unless harm broke it; then Regeneration.
      settleFocus(combat.round, c, events);
      regenerate(combat.round, c, events);
      if (c.staggered) {
        c.staggered = false;
        c.shaken = true;
        if ((c.sealed ?? 0) > 0) c.sealed = (c.sealed ?? 0) - 1;
        events.push({ type: 'skip', round: combat.round, actor: c.id });
        combat.turn += 1;
        continue;
      }
      c.shaken = false;
      combat.awaiting = 'action';
      return;
    }
    takeTurnFor(combat, c, rng, events);
    combat.turn += 1;
  }
  throw new Error('combat did not settle');
}

export interface CombatStart {
  /** Acts first in the first round, whatever the dice say. */
  first?: string;
  /**
   * A blow struck unseen (decision 113): it lands, or not, as any blow does, against a defence rolled as usual, and comes
   * before anyone rolls for the order of action. Then the fight goes on as any other.
   */
  opening?: { by: string; target: string;
    /** Seen, and underestimated (Harmless Appearance, decision 126): the same free blow, told as such. */
    seen?: true };
}

export function startCombat(fighters: NewCombatant[] | Combatant[], rng: Rng, opts: CombatStart = {}): { combat: Combat; events: CombatEvent[] } {
  const list = fighters.map((f) => ('guard' in f ? f : makeCombatant(f)));
  const combat: Combat = { round: 1, order: [], turn: 0, fighters: Object.fromEntries(list.map((f) => [f.id, f])), awaiting: null, over: null };
  const events: CombatEvent[] = [];
  // Tormented (decision 126): what torments them comes on 4 to 6, and stays for the fight.
  for (const f of list) {
    if (!f.tormented || f.drain) continue;
    const die = roll(rng);
    if (die < 4) continue;
    f.drain = 2;
    for (const k of FIGHT_STATS) f[k] = Math.max(0, f[k] - 1);
    events.push({ type: 'torment', round: 1, actor: f.id, die });
  }
  const by = opts.opening ? combat.fighters[opts.opening.by] : undefined;
  const struck = opts.opening ? combat.fighters[opts.opening.target] : undefined;
  if (by && struck && isUp(by) && isUp(struck)) {
    const hit: AttackEvent = { ...resolveAttack(1, by, struck, rng, { base: takeShot(by, usualBase(by)) }), ...(opts.opening?.seen ? { underestimated: true as const } : { surprise: true as const }) };
    events.push(hit);
    if (hit.targetDown) events.push({ type: 'down', round: 1, who: struck.id });
    else if (hit.damage > 0) furyCheck(1, struck, rng, events);
  }
  events.push(initiative(combat, rng, opts.first), { type: 'round', round: 1 });
  runUntilPlayer(combat, rng, events);
  return { combat, events };
}

/** The player's action for this turn, then everyone else until the player is up again. */
export function act(combat: Combat, action: CombatAction, rng: Rng): CombatEvent[] {
  if (combat.over || combat.awaiting !== 'action') throw new Error('it is not the player’s turn');
  const events: CombatEvent[] = [];
  const hero = protagonist(combat);
  const round = combat.round;

  // An action that cannot be taken throws before anything changes, so the player can choose again.
  // In a fury (decision 126) there is only attacking, until the fight ends.
  if (hero.fury === 'raging' && action.type !== 'attack') throw new Error('you are in a fury: you can only attack');
  const foe = (id: string | undefined): Combatant => {
    const target = id ? combat.fighters[id] : undefined;
    if (!target || target.side !== 'foe' || !isUp(target)) throw new Error('that target cannot be attacked');
    return target;
  };
  const energy = hero.energy ?? 0;
  if (action.type === 'attack') {
    const target = foe(action.target);
    const hit = resolveAttack(round, hero, target, rng, { crit: action.crit === true, base: takeShot(hero, usualBase(hero)) });
    events.push(hit);
    if (hit.targetDown) events.push({ type: 'down', round, who: target.id });
  } else if (action.type === 'special') {
    // A special attack (decision 126): no power, so a seal does not stop it; a wide one strikes every opponent, for one shot.
    const strike = hero.strikes?.find((s) => s.id === action.strike);
    if (!strike) throw new Error('that special attack cannot be used');
    if (strike.mods.includes('near_death') && !nearDeathIn(hero)) throw new Error('that special attack can only be used near death');
    const cost = energyFor(hero, strike.cost);
    if (energy < cost) throw new Error('not enough energy');
    if (strike.base === 'firepower' && hero.ammo === 0) throw new Error('you have no shots left');
    const wide = strike.mods.includes('wide');
    const targets = wide ? living(combat, 'foe') : [foe(action.target)];
    pay(hero, cost, round, events);
    const base = takeShot(hero, strike.base);
    targets.forEach((target, i) => {
      const hit = resolveAttack(round, hero, target, rng, { crit: action.crit === true && i === 0, base, strike });
      if (strike.mods.includes('paralysing') && hit.damage > 0 && !hit.targetDown && canStagger(target)) holdTest(hit, target, 1, rng);
      events.push(hit);
      if (hit.targetDown) events.push({ type: 'down', round, who: target.id });
    });
  } else if (action.type === 'flurry') {
    if (!hero.flurry?.includes(action.base)) throw new Error('you cannot strike several times in one turn');
    if (!Number.isInteger(action.blows) || action.blows < 2 || action.blows > hero.skill) throw new Error('that many blows cannot be struck in one turn');
    if (energy < energyFor(hero, action.blows)) throw new Error('not enough energy');
    if (action.base === 'firepower' && hero.ammo !== undefined && hero.ammo < action.blows) throw new Error('you do not have that many shots left');
    let target = foe(action.target);
    pay(hero, energyFor(hero, action.blows), round, events);
    let struck = 0;
    for (let n = 1; n <= action.blows; n++) {
      // When the one they went for is down, the next blows go to whoever is closest to going down.
      if (!isUp(target)) { const next = allyTarget(combat); if (!next) break; target = next; }
      const hit = resolveAttack(round, hero, target, rng, { base: takeShot(hero, action.base), flurry: { n, of: action.blows } });
      struck += 1;
      events.push(hit);
      if (hit.targetDown) events.push({ type: 'down', round, who: target.id });
    }
    // Blows never struck, because nobody was left standing, are not paid for.
    hero.energy = (hero.energy ?? 0) + energyFor(hero, action.blows - struck);
  } else if (action.type === 'paralyse') {
    if (!hero.paralysis) throw new Error('you cannot hold anyone still');
    if (!Number.isInteger(action.energy) || action.energy < 2) throw new Error('holding someone still takes 2 energy or more');
    if (energy < energyFor(hero, action.energy)) throw new Error('not enough energy');
    const target = foe(action.target);
    if (!canStagger(target)) throw new Error('that target cannot lose another action so soon');
    pay(hero, energyFor(hero, action.energy), round, events);
    const hit = resolveAttack(round, hero, target, rng, { base: takeShot(hero, hero.ranged ? 'firepower' : 'strength'), harmless: true });
    if (hit.landed) holdTest(hit, target, action.energy, rng);
    events.push(hit);
  } else if (action.type === 'focus') {
    if (!hero.focuses?.includes(action.kind)) throw new Error('you cannot do that');
    const cost = energyFor(hero, action.kind === 'hidden' ? 1 : 2);
    if (energy < cost) throw new Error('not enough energy');
    if (action.kind === 'hidden' && !(FIGHT_STATS as readonly string[]).includes(action.stat ?? '')) throw new Error('choose what your hidden power raises');
    if (action.kind === 'hidden' && raisedTotal(hero) >= HIDDEN_MAX) throw new Error('your hidden power has given all it has for this fight');
    if (action.kind === 'charge' && hero.charged) throw new Error('your shot is already charged');
    if (action.kind === 'charge' && hero.ammo === 0) throw new Error('you have no shots left');
    if (action.kind === 'rally' && !nearDeathIn(hero)) throw new Error('a second wind comes only near death');
    pay(hero, cost, round, events);
    // Defenceless until the next turn, which brings what it was for unless harm breaks it. Hit points are counted after
    // any Vengeful Power took its own.
    hero.focus = { kind: action.kind, ...(action.kind === 'hidden' ? { stat: action.stat } : {}), hp: hero.hp };
    hero.defenceless = true;
    events.push({ type: 'focus', round, actor: hero.id, kind: action.kind, ...(action.kind === 'hidden' ? { stat: action.stat } : {}), energyLeft: hero.energy ?? 0 });
  } else if (action.type === 'defend') {
    hero.guard = 2;
    events.push({ type: 'defend', round, actor: hero.id });
  } else if (action.type === 'ability' || action.type === 'effect') {
    if ((hero.sealed ?? 0) > 0) throw new Error('your powers are sealed for now');
    // An ability of the library, a move of the character's own, or an effect invented on the spot.
    const ability = action.type === 'ability' ? hero.own?.[action.ability] ?? ABILITIES[action.ability] : undefined;
    const effect = action.type === 'ability' ? ability?.combat : action.effect;
    if (action.type === 'ability' && (!ability || !(hero.abilities ?? []).includes(ability.id))) throw new Error('that ability cannot be used in a fight');
    // An ability must do something here; an invented use with no effect of its own (a power copied or taken) is settled by the caller.
    if (action.type === 'ability' && !effect) throw new Error('that ability cannot be used in a fight');
    const cost = energyFor(hero, action.type === 'ability' ? hero.costs?.[ability!.id] ?? ability!.cost : action.cost);
    if ((hero.energy ?? 0) < cost) throw new Error('not enough energy');
    const target = action.target ? combat.fighters[action.target] : undefined;
    if (effect?.needsTarget && (!target || !isUp(target))) throw new Error('that ability needs a target');
    if (effect?.type === 'stagger' && target && !canStagger(target)) throw new Error('that target cannot lose another action so soon');
    // A lasting guard or dazzle (decision 125) that would add nothing is not paid for: the stronger already holds.
    if (action.type === 'ability' && effect?.type === 'guard' && (hero.shield ?? 0) >= effect.value) throw new Error('you already have a guard as strong for this fight');
    if (action.type === 'ability' && effect?.type === 'dazzle' && target && (target.hindered ?? 0) >= effect.value) throw new Error('that target is already held back as much for this fight');
    pay(hero, cost, round, events);
    if (action.type === 'ability') {
      const { text, did } = applyEffect(hero, effect!, target, true);
      events.push({ type: 'ability', round, actor: hero.id, ability: ability!.id, target: target?.id, effect: text, did, energyLeft: hero.energy ?? 0 });
    } else if (action.worked && effect) {
      const { text, did } = applyEffect(hero, effect, target, true);
      events.push({ type: 'effect', round, actor: hero.id, name: action.name, target: target?.id, worked: true, effect: text, did, energyLeft: hero.energy ?? 0 });
    } else if (action.worked) {
      events.push({ type: 'effect', round, actor: hero.id, name: action.name, target: target?.id, worked: true, effect: action.note ?? '', energyLeft: hero.energy ?? 0 });
    } else {
      events.push({ type: 'effect', round, actor: hero.id, name: action.name, target: target?.id, worked: false, effect: '', energyLeft: hero.energy ?? 0 });
    }
    if (target && target.hp <= 0) events.push({ type: 'down', round, who: target.id });
  } else if (action.type === 'item') {
    const before = hero.hp;
    hero.hp = Math.min(hero.hpMax, hero.hp + action.heal);
    events.push({ type: 'item', round, actor: hero.id, item: action.item, healed: hero.hp - before, hpAfter: hero.hp });
  } else if (action.type === 'yield') {
    // Giving up: the fight ends here, lost, with the protagonist as they stand. Nobody strikes again.
    events.push({ type: 'yield', round, actor: hero.id });
    finish(combat, 'yielded', events);
    return events;
  } else {
    // Getting away: a die at or under Skill (a point more with Acceleration). A 6 always fails.
    const die = roll(rng);
    const success = die !== 6 && die <= hero.skill + (hero.fleet ? 1 : 0);
    events.push({ type: 'flee', round, actor: hero.id, die, success });
    if (success) { finish(combat, 'fled', events); return events; }
  }

  // A turn taken while sealed uses up one of the turns the seal lasts.
  if ((hero.sealed ?? 0) > 0) hero.sealed = (hero.sealed ?? 0) - 1;
  combat.awaiting = null;
  combat.turn += 1;
  runUntilPlayer(combat, rng, events);
  return events;
}

export type DownChoice = 'destiny' | 'test';
export type DownOutcome = 'back_up' | 'defeated' | 'dead';

/**
 * The protagonist is at 0 hit points.
 *  - 'destiny': spend a destiny point, get up with 5 hit points, the fight goes on. (The caller checks and spends the point.)
 *  - 'test': the death test, one die at or under Resistance (a 6 fails). The fight ends for the protagonist either way.
 *      Story style: never death; always 'defeated' (a setback).
 *      Adventure: death on a failed test, softened to 'defeated' if `softenAvailable` (once per chapter).
 *      Brutal: death on a failed test.
 *    In a bout (decision 113) there is no death test in any style: the protagonist loses the bout, 'defeated'.
 */
export function resolveDown(
  combat: Combat, choice: DownChoice, opts: { resistance: number; style: TableStyle; softenAvailable: boolean }, rng: Rng,
): { outcome: DownOutcome; die: number | null; softened: boolean; events: CombatEvent[] } {
  if (combat.awaiting !== 'down') throw new Error('nobody is down');
  const events: CombatEvent[] = [];
  const hero = protagonist(combat);
  if (choice === 'destiny') {
    // Whatever Hidden Power gave is lost in going down, and so is anything being gathered or charged (decision 126).
    for (const k of FIGHT_STATS) hero[k] -= hero.raised?.[k] ?? 0;
    delete hero.raised; delete hero.focus; delete hero.charged;
    hero.hp = Math.min(hero.hpMax, 5);
    // Dropping to 0 set the member count to 0; standing again makes it 1 (otherwise the next attack is at -1).
    hero.count = Math.ceil(hero.hp / hero.hpEach);
    combat.awaiting = null;
    // The protagonist keeps their place in the order; play resumes with whoever is next.
    combat.turn += 0;
    runUntilPlayer(combat, rng, events);
    return { outcome: 'back_up', die: null, softened: false, events };
  }
  if (opts.style === 'story' || combat.bout) {
    finish(combat, 'lost', events);
    return { outcome: 'defeated', die: null, softened: false, events };
  }
  const die = roll(rng);
  const passed = die !== 6 && die <= opts.resistance;
  finish(combat, 'lost', events);
  if (passed) return { outcome: 'defeated', die, softened: false, events };
  if (opts.style === 'adventure' && opts.softenAvailable) return { outcome: 'defeated', die, softened: true, events };
  return { outcome: 'dead', die, softened: false, events };
}

/** The hardest-hitting power the protagonist can pay for right now, if they have one that does damage. */
function bestStrike(hero: Combatant): { id: string; value: number } | null {
  if ((hero.sealed ?? 0) > 0) return null;
  let best: { id: string; value: number; cost: number } | null = null;
  for (const id of hero.abilities ?? []) {
    const ability = hero.own?.[id] ?? ABILITIES[id];
    const effect = ability?.combat;
    if (!ability || effect?.type !== 'damage') continue;
    const cost = energyFor(hero, hero.costs?.[id] ?? ability.cost);
    if ((hero.energy ?? 0) < cost) continue;
    if (!best || effect.value > best.value || (effect.value === best.value && cost < best.cost)) best = { id, value: effect.value, cost };
  }
  return best;
}

/** The special attack the protagonist would use now (decision 126): the one that adds most, the cheaper of two, that they may use and pay for. */
function bestSpecial(hero: Combatant): Strike | null {
  let best: Strike | null = null;
  for (const s of hero.strikes ?? []) {
    if ((hero.energy ?? 0) < energyFor(hero, s.cost) || (s.mods.includes('near_death') && !nearDeathIn(hero)) || (s.base === 'firepower' && hero.ammo === 0)) continue;
    if (!best || s.bonus > best.bonus || (s.bonus === best.bonus && s.cost < best.cost)) best = s;
  }
  return best;
}

/**
 * How likely the player's side is to win, found by playing the fight many times with a plain policy:
 * go for the opponent closest to going down, with the hardest-hitting power there is energy for, and
 * with a plain attack when there is none. No destiny points. Milliseconds, no tokens. Used to tune an
 * encounter to the table style before the narrator describes anything. (Counting the protagonist's
 * powers matters: a fight judged as if they only swung a blade is thinned far more than it needs.)
 */
export function winChance(fighters: NewCombatant[], rng: Rng, runs = 400): number {
  let wins = 0;
  for (let i = 0; i < runs; i++) {
    const { combat } = startCombat(fighters.map(makeCombatant), rng);
    for (let turns = 0; turns < 200 && !combat.over; turns++) {
      if (combat.awaiting === 'down') { combat.over = 'lost'; break; }
      const target = allyTarget(combat);
      if (!target) break;
      const hero = protagonist(combat);
      // In a fury there is only attacking; otherwise the hardest-hitting power, then a special attack (decision 126).
      const strike = hero.fury === 'raging' ? null : bestStrike(hero);
      const special = hero.fury === 'raging' || strike ? null : bestSpecial(hero);
      act(combat, strike ? { type: 'ability', ability: strike.id, target: target.id }
        : special ? { type: 'special', strike: special.id, target: target.id } : { type: 'attack', target: target.id }, rng);
    }
    if (combat.over === 'won') wins += 1;
  }
  return wins / runs;
}
