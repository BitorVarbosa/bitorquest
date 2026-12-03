// Decision 126: the advantages and drawbacks of the source that work in a fight, and special attacks.
// A special attack is +2 Strength or Firepower a level for one blow, for energy; what it looks like is the player's
// and changes nothing. Moves of one's own (several blows, holding someone still, a turn spent gathering oneself) and
// drawbacks that bite in a fight are the rules' to apply, with fixed dice here.
import { describe, expect, it } from 'vitest';
import {
  PLAIN_ANCESTRY, XP_PER_LEVEL, act, canRaiseSpecial, canStagger, check, cleanSpecial, fixedDice, makeCombatant, raiseSpecial, raisedTotal, repair,
  resolveAttack, resolveDown, specialEnergy, specialPoints, startCombat,
  type AttackEvent, type CharacterDraft, type Combat, type CombatEvent, type Combatant, type CreationRules, type NewCombatant, type Sheet,
  type SpecialAttack, type Strike,
} from '../src/engine';
import { fightKit } from '../src/game/standing';

// ---------- helpers ----------

const hero = (over: Partial<NewCombatant> = {}): NewCombatant => ({ id: 'hero', name: 'Hero', side: 'you', isProtagonist: true, strength: 2, skill: 2, armor: 1, hp: 10, resistance: 2, energy: 10, ...over });
/** Plenty of hit points, so that nobody here loses their nerve, and Resistance 1, so that a 2 or more fails a test. */
const bandit = (over: Partial<NewCombatant> = {}): NewCombatant => ({ id: 'foe', name: 'Bandit', side: 'foe', strength: 2, skill: 1, armor: 0, hp: 30, resistance: 1, ...over });
/** Hits nothing: Strength 0 and Skill 0 against the hero's Armor 1. */
const feeble = (over: Partial<NewCombatant> = {}) => bandit({ strength: 0, skill: 0, ...over });
const strike = (over: Partial<Strike> = {}): Strike => ({ id: 's1', name: 'Thunder Touch', base: 'strength', bonus: 2, cost: 1, mods: [], ...over });
/** The given dice, then a 99 that no test should reach. The first two are the order of action: the hero 6, the opponent 1. */
const dice = (...faces: number[]) => fixedDice(...faces, 99);
const allUsed = (rng: { faces: number[] }) => expect(rng.faces).toEqual([99]);
const attacks = (events: CombatEvent[]): AttackEvent[] => events.filter((e): e is AttackEvent => e.type === 'attack');
const first = (events: CombatEvent[]): AttackEvent => {
  const e = attacks(events)[0];
  if (!e) throw new Error('no attack');
  return e;
};
const who = (combat: Combat, id: string): Combatant => {
  const f = combat.fighters[id];
  if (!f) throw new Error(`no fighter called ${id}`);
  return f;
};

// ---------- special attacks ----------

describe('a special attack', () => {
  it('adds its bonus to Strength for one blow and costs its energy', () => {
    const rng = dice(6, 1, 3, 2, 3, 3);
    const { combat } = startCombat([hero({ strikes: [strike()] }), bandit()], rng);
    const events = act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng);
    // (2 + 2) + 2 + 3 = 9 against 0 + 1 + 2 = 3; then the bandit's 6 against the hero's 6.
    expect(first(events)).toMatchObject({ actor: 'hero', power: 4, attackTotal: 9, defenceTotal: 3, damage: 6, strike: { id: 's1', name: 'Thunder Touch', bonus: 2 } });
    expect(who(combat, 'hero').energy).toBe(9);
    allUsed(rng);
  });

  it('piercing takes 2 off the target\'s Armor and precise 2 off their Skill, never more than they have', () => {
    const a = makeCombatant(hero());
    const both = resolveAttack(1, a, makeCombatant(bandit({ armor: 3, skill: 3 })), fixedDice(3, 2), { strike: strike({ mods: ['piercing', 'precise'] }) });
    // 9 against Armor 1 + Skill 1 + 2.
    expect(both).toMatchObject({ armor: 1, defenceSkill: 1, defenceTotal: 4, damage: 5, pierced: 2, precise: 2 });
    const thin = resolveAttack(1, a, makeCombatant(bandit({ armor: 1 })), fixedDice(3, 2), { strike: strike({ mods: ['piercing'] }) });
    expect(thin).toMatchObject({ armor: 0, pierced: 1 });
  });

  it('a slow one is seen coming: the target defends at +2', () => {
    const a = makeCombatant(hero({ firepower: 3 }));
    const e = resolveAttack(1, a, makeCombatant(bandit()), fixedDice(3, 2), { base: 'firepower', strike: strike({ base: 'firepower', mods: ['slow'] }) });
    // (3 + 2) + 2 + 3 = 10 against 0 + (1 + 2) + 2 = 5.
    expect(e).toMatchObject({ ranged: true, power: 5, defenceSkill: 3, slow: 2, damage: 5 });
  });

  it('a dangerous one is a critical on a 5 too; a powerful one\'s critical triples', () => {
    const a = makeCombatant(hero());
    const five = resolveAttack(1, a, makeCombatant(bandit()), fixedDice(5, 2), { strike: strike({ mods: ['dangerous'] }) });
    expect(five).toMatchObject({ critAttack: true, power: 8, attackTotal: 15, damage: 12 });
    expect(five.times).toBeUndefined();
    const plain = resolveAttack(1, a, makeCombatant(bandit()), fixedDice(5, 2), { strike: strike() });
    expect(plain).toMatchObject({ critAttack: false, power: 4 });
    const six = resolveAttack(1, a, makeCombatant(bandit()), fixedDice(6, 2), { strike: strike({ mods: ['powerful'] }) });
    expect(six).toMatchObject({ critAttack: true, times: 3, power: 12, attackTotal: 20, damage: 17 });
  });

  it('one made for the moment near death is refused before then, and paid for nothing', () => {
    const rng = dice(6, 1);
    const { combat } = startCombat([hero({ strikes: [strike({ mods: ['near_death'] })] }), bandit()], rng);
    expect(() => act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng)).toThrow('that special attack can only be used near death');
    expect(who(combat, 'hero').energy).toBe(10);
    expect(combat.awaiting).toBe('action');

    // Resistance 2: near death at 2 hit points or fewer.
    const near = dice(6, 1, 3, 2, 3, 3);
    const later = startCombat([hero({ hp: 2, hpMax: 10, strikes: [strike({ mods: ['near_death'] })] }), bandit()], near).combat;
    expect(first(act(later, { type: 'special', strike: 's1', target: 'foe' }, near))).toMatchObject({ damage: 6 });
    allUsed(near);
  });

  it('a wide one strikes every opponent, each defending on their own, for one shot', () => {
    const rng = dice(6, 1, 1, 3, 2, 3, 2, 3, 3, 3, 3);
    const wide = strike({ base: 'firepower', cost: 3, mods: ['wide'] });
    const { combat } = startCombat([hero({ firepower: 3, ammo: 5, strikes: [wide] }), bandit({ id: 'foe1' }), bandit({ id: 'foe2', name: 'Bandit 2' })], rng);
    const events = act(combat, { type: 'special', strike: 's1', target: 'foe1' }, rng);
    expect(attacks(events).slice(0, 2).map((e) => [e.target, e.damage])).toEqual([['foe1', 7], ['foe2', 7]]);
    expect(who(combat, 'hero')).toMatchObject({ energy: 7, ammo: 4 });
    allUsed(rng);
  });

  it('a paralysing one that hurts holds its target still: their next action is lost, and they stay defenceless until they act', () => {
    const rng = dice(6, 1, 3, 2, 4, 2, 6, 3, 3);
    const { combat } = startCombat([hero({ strikes: [strike({ mods: ['paralysing'] })] }), bandit()], rng);
    const events = act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng);
    expect(first(events)).toMatchObject({ damage: 6, hold: { die: 4, held: 1 } });
    expect(events).toContainEqual({ type: 'skip', round: 1, actor: 'foe', held: true });
    // Not again before they have acted.
    expect(canStagger(who(combat, 'foe'))).toBe(false);
    // Only Armor defends them: 6 against 0, the die rolled and not counted.
    const next = act(combat, { type: 'attack', target: 'foe' }, rng);
    expect(first(next)).toMatchObject({ defenceless: true, defenceTotal: 0, damage: 6, critDefence: false });
    allUsed(rng);
  });

  it('the source\'s numbers: a point and an energy a level, the modifiers their own, never less than 1', () => {
    expect(specialPoints({ level: 1, mods: [] })).toBe(1);
    expect(specialPoints({ level: 1, mods: ['wide', 'piercing'] })).toBe(4);
    expect(specialEnergy({ level: 2, mods: ['wide'] })).toBe(4);
    expect(specialPoints({ level: 1, mods: ['near_death'] })).toBe(1);
    expect(specialEnergy({ level: 1, mods: ['near_death'] })).toBe(1);
  });

  it('is cleaned when a model or an old save wrote it: unknown modifiers and those its kind cannot have are dropped', () => {
    const raw = { name: '  Ember Lash  ', text: 'A whip of fire', base: 'strength', level: 9, mods: ['wide', 'piercing', 'piercing', 'homing'] };
    expect(cleanSpecial(raw, 's2')).toEqual({ id: 's2', name: 'Ember Lash', text: 'A whip of fire', base: 'strength', level: 5, mods: ['piercing'] });
    expect(cleanSpecial({ name: 'Bolt', base: 'firepower', level: 1, mods: ['slow', 'precise'] }, 's1')?.mods).toEqual(['precise']);
    expect(cleanSpecial({ name: '   ' }, 's1')).toBeNull();
  });
});

// ---------- several blows in one turn ----------

describe('Multiple Attack and Multiple Shot', () => {
  it('strike up to Skill times in one turn, each blow rolled on its own, for 1 energy each', () => {
    const rng = dice(6, 1, 1, 1, 1, 1, 1, 1, 3, 3);
    const { combat } = startCombat([hero({ skill: 3, flurry: ['strength'] }), bandit()], rng);
    const events = act(combat, { type: 'flurry', base: 'strength', blows: 3, target: 'foe' }, rng);
    expect(attacks(events).slice(0, 3).map((e) => [e.flurry, e.damage])).toEqual([[{ n: 1, of: 3 }, 4], [{ n: 2, of: 3 }, 4], [{ n: 3, of: 3 }, 4]]);
    expect(who(combat, 'hero').energy).toBe(7);
    expect(who(combat, 'foe').hp).toBe(18);
    allUsed(rng);
  });

  it('is refused for more blows than Skill, for one, for the kind not had, or without the energy', () => {
    const rng = dice(6, 1);
    const { combat } = startCombat([hero({ skill: 3, energy: 2, flurry: ['strength'] }), bandit()], rng);
    expect(() => act(combat, { type: 'flurry', base: 'strength', blows: 4, target: 'foe' }, rng)).toThrow('that many blows cannot be struck in one turn');
    expect(() => act(combat, { type: 'flurry', base: 'strength', blows: 1, target: 'foe' }, rng)).toThrow('that many blows cannot be struck in one turn');
    expect(() => act(combat, { type: 'flurry', base: 'firepower', blows: 2, target: 'foe' }, rng)).toThrow('you cannot strike several times in one turn');
    expect(() => act(combat, { type: 'flurry', base: 'strength', blows: 3, target: 'foe' }, rng)).toThrow('not enough energy');
    expect(who(combat, 'hero').energy).toBe(2);
  });

  it('blows left when the one aimed at drops go to the next; blows never struck are not paid for', () => {
    const rng = dice(6, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3);
    const { combat } = startCombat([hero({ skill: 3, flurry: ['strength'] }), bandit({ id: 'foe1', hp: 4 }), bandit({ id: 'foe2', name: 'Bandit 2' })], rng);
    const events = act(combat, { type: 'flurry', base: 'strength', blows: 3, target: 'foe1' }, rng);
    expect(attacks(events).slice(0, 3).map((e) => e.target)).toEqual(['foe1', 'foe2', 'foe2']);
    expect(who(combat, 'hero').energy).toBe(7);
    allUsed(rng);

    const alone = dice(6, 1, 1, 1);
    const last = startCombat([hero({ skill: 3, flurry: ['strength'] }), bandit({ hp: 4 })], alone).combat;
    act(last, { type: 'flurry', base: 'strength', blows: 3, target: 'foe' }, alone);
    expect(last.over).toBe('won');
    expect(who(last, 'hero').energy).toBe(9);
    allUsed(alone);
  });
});

// ---------- Paralysis ----------

describe('Paralysis', () => {
  it('a blow that does no harm: landed, the target tests Resistance or is held a turn for each energy, defenceless', () => {
    const rng = dice(6, 1, 3, 2, 5, 2, 4, 3, 3);
    const { combat } = startCombat([hero({ paralysis: true }), bandit()], rng);
    const events = act(combat, { type: 'paralyse', target: 'foe', energy: 3 }, rng);
    expect(first(events)).toMatchObject({ harmless: true, landed: true, damage: 0, hold: { die: 5, held: 3 } });
    expect(events).toContainEqual({ type: 'skip', round: 1, actor: 'foe', held: true });
    expect(who(combat, 'foe')).toMatchObject({ hp: 30, held: 2, defenceless: true });
    expect(who(combat, 'hero').energy).toBe(7);
    // Any harm frees them.
    const next = act(combat, { type: 'attack', target: 'foe' }, rng);
    expect(first(next)).toMatchObject({ defenceless: true, damage: 6, freed: true });
    expect(who(combat, 'foe').held).toBeUndefined();
    allUsed(rng);
  });

  it('resisted, or missed, the energy is gone all the same', () => {
    const resisted = dice(6, 1, 3, 2, 1, 3, 3);
    const one = startCombat([hero({ paralysis: true }), bandit()], resisted).combat;
    expect(first(act(one, { type: 'paralyse', target: 'foe', energy: 2 }, resisted))).toMatchObject({ landed: true, hold: { die: 1, held: 0 } });
    expect(who(one, 'foe').held).toBeUndefined();
    expect(who(one, 'hero').energy).toBe(8);
    allUsed(resisted);

    const missed = dice(6, 1, 1, 6, 3, 3);
    const two = startCombat([hero({ paralysis: true }), bandit()], missed).combat;
    const hit = first(act(two, { type: 'paralyse', target: 'foe', energy: 2 }, missed));
    expect(hit).toMatchObject({ landed: false, damage: 0 });
    expect(hit.hold).toBeUndefined();
    expect(who(two, 'hero').energy).toBe(8);
    allUsed(missed);
  });

  it('takes 2 energy or more, and the advantage', () => {
    const rng = dice(6, 1);
    const { combat } = startCombat([hero({ paralysis: true }), bandit()], rng);
    expect(() => act(combat, { type: 'paralyse', target: 'foe', energy: 1 }, rng)).toThrow('holding someone still takes 2 energy or more');
    const plain = startCombat([hero(), bandit()], dice(6, 1)).combat;
    expect(() => act(plain, { type: 'paralyse', target: 'foe', energy: 2 }, rng)).toThrow('you cannot hold anyone still');
  });
});

// ---------- a turn spent gathering oneself ----------

describe('Hidden Power, Charged Shot and Last Reserves', () => {
  it('Hidden Power: defenceless for a turn; unhurt by the next, +2 to the characteristic chosen for the fight', () => {
    const rng = dice(6, 1, 1, 5);
    const { combat } = startCombat([hero({ focuses: ['hidden'] }), feeble()], rng);
    const events = act(combat, { type: 'focus', kind: 'hidden', stat: 'strength' }, rng);
    expect(events.map((e) => e.type)).toEqual(['focus', 'attack', 'round', 'focused']);
    expect(first(events)).toMatchObject({ defenceless: true, defenceTotal: 1 });
    expect(events.at(-1)).toMatchObject({ type: 'focused', kind: 'hidden', stat: 'strength', worked: true, value: 2 });
    const me = who(combat, 'hero');
    expect(me).toMatchObject({ strength: 4, energy: 9 });
    expect(raisedTotal(me)).toBe(2);
    expect(me.defenceless).toBeUndefined();
    allUsed(rng);

    // Going down loses all of it, with a destiny point as without.
    me.hp = 0;
    combat.awaiting = 'down';
    resolveDown(combat, 'destiny', { resistance: 2, style: 'adventure', softenAvailable: true }, rng);
    expect(me.strength).toBe(2);
    expect(me.raised).toBeUndefined();
  });

  it('any harm before the next turn breaks it', () => {
    const rng = dice(6, 1, 1, 5);
    const { combat } = startCombat([hero({ focuses: ['hidden'] }), bandit()], rng);
    const events = act(combat, { type: 'focus', kind: 'hidden', stat: 'strength' }, rng);
    expect(first(events)).toMatchObject({ defenceless: true, damage: 3 });
    expect(events.at(-1)).toMatchObject({ type: 'focused', worked: false });
    expect(who(combat, 'hero').strength).toBe(2);
    allUsed(rng);
  });

  it('Hidden Power asks what it raises, and stops at +10 in a fight', () => {
    const rng = dice(6, 1);
    const { combat } = startCombat([hero({ focuses: ['hidden'] }), bandit()], rng);
    expect(() => act(combat, { type: 'focus', kind: 'hidden' }, rng)).toThrow('choose what your hidden power raises');
    who(combat, 'hero').raised = { strength: 6, armor: 4 };
    expect(() => act(combat, { type: 'focus', kind: 'hidden', stat: 'skill' }, rng)).toThrow('your hidden power has given all it has for this fight');
  });

  it('Charged Shot: a turn charging, and the next shot goes with Firepower doubled', () => {
    const rng = dice(6, 1, 1, 5, 3, 2, 3, 3);
    const { combat } = startCombat([hero({ firepower: 3, focuses: ['charge'] }), feeble()], rng);
    act(combat, { type: 'focus', kind: 'charge' }, rng);
    expect(who(combat, 'hero')).toMatchObject({ charged: true, energy: 8 });
    expect(() => act(combat, { type: 'focus', kind: 'charge' }, rng)).toThrow('your shot is already charged');
    const events = act(combat, { type: 'attack', target: 'foe' }, rng);
    // 3 x 2 + 2 + 3 = 11 against 0 + 0 + 2.
    expect(first(events)).toMatchObject({ ranged: true, charged: true, times: 2, power: 6, attackTotal: 11, damage: 9 });
    expect(who(combat, 'hero').charged).toBeUndefined();
    allUsed(rng);
  });

  it('Last Reserves: only near death, and every hit point comes back', () => {
    const rng = dice(6, 1, 1, 5);
    const { combat } = startCombat([hero({ hp: 2, hpMax: 10, focuses: ['rally'] }), feeble()], rng);
    const events = act(combat, { type: 'focus', kind: 'rally' }, rng);
    expect(events.at(-1)).toMatchObject({ type: 'focused', kind: 'rally', worked: true, value: 8 });
    expect(who(combat, 'hero')).toMatchObject({ hp: 10, energy: 8 });
    allUsed(rng);

    const whole = startCombat([hero({ focuses: ['rally'] }), feeble()], dice(6, 1)).combat;
    expect(() => act(whole, { type: 'focus', kind: 'rally' }, rng)).toThrow('a second wind comes only near death');
  });
});

// ---------- what else works in a fight ----------

describe('traits in a fight', () => {
  it('Fury: hurt, a failed Resistance test, and until the fight ends there is only attacking', () => {
    const rng = dice(6, 1, 1, 6, 4, 1, 5);
    const { combat } = startCombat([hero({ fury: true }), bandit()], rng);
    const events = act(combat, { type: 'attack', target: 'foe' }, rng);
    expect(events).toContainEqual({ type: 'fury', round: 1, actor: 'hero', die: 5 });
    expect(who(combat, 'hero').fury).toBe('raging');
    expect(() => act(combat, { type: 'defend' }, rng)).toThrow('you are in a fury: you can only attack');
    allUsed(rng);

    const calm = dice(6, 1, 1, 6, 4, 1, 2);
    const held = startCombat([hero({ fury: true }), bandit()], calm).combat;
    expect(act(held, { type: 'attack', target: 'foe' }, calm).some((e) => e.type === 'fury')).toBe(false);
    expect(who(held, 'hero').fury).toBe('prone');
    allUsed(calm);
  });

  it('Weak Point: opponents attack at +1 from the second round, or from the first when the name is known', () => {
    const foe = makeCombatant(bandit());
    expect(resolveAttack(1, foe, makeCombatant(hero({ weak: 'hidden' })), fixedDice(3, 3))).toMatchObject({ attackTotal: 6 });
    expect(resolveAttack(2, foe, makeCombatant(hero({ weak: 'hidden' })), fixedDice(3, 3))).toMatchObject({ attackTotal: 7, edge: 1 });
    expect(resolveAttack(1, foe, makeCombatant(hero({ weak: 'known' })), fixedDice(3, 3))).toMatchObject({ attackTotal: 7, edge: 1 });
  });

  it('Limited Ammo: when the shots run out, Strength', () => {
    const rng = dice(6, 1, 3, 2, 3, 3, 3, 2, 3, 3);
    const { combat } = startCombat([hero({ firepower: 3, ranged: true, ammo: 1, strikes: [strike({ base: 'firepower' })] }), bandit()], rng);
    expect(first(act(combat, { type: 'attack', target: 'foe' }, rng))).toMatchObject({ ranged: true, power: 3, damage: 5 });
    const after = first(act(combat, { type: 'attack', target: 'foe' }, rng));
    expect(after).toMatchObject({ power: 2, damage: 4 });
    expect(after.ranged).toBeUndefined();
    expect(who(combat, 'hero').ammo).toBe(0);
    expect(() => act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng)).toThrow('you have no shots left');
    allUsed(rng);
  });

  it('Vengeful Power: what is paid for in energy costs a hit point as well', () => {
    const rng = dice(6, 1, 3, 2, 3, 3);
    const { combat } = startCombat([hero({ vengeful: true, strikes: [strike()] }), bandit()], rng);
    const events = act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng);
    expect(events[0]).toEqual({ type: 'backlash', round: 1, actor: 'hero', hpAfter: 9 });
    expect(who(combat, 'hero')).toMatchObject({ hp: 9, energy: 9 });
    allUsed(rng);
  });

  it('Tormented: on 4 to 6, −1 to every characteristic and double energy for the fight', () => {
    const rng = dice(4, 6, 1, 3, 2, 3, 3);
    const { combat, events } = startCombat([hero({ tormented: true, strength: 3, skill: 3, armor: 2, firepower: 1, strikes: [strike()] }), bandit()], rng);
    expect(events[0]).toEqual({ type: 'torment', round: 1, actor: 'hero', die: 4 });
    expect(who(combat, 'hero')).toMatchObject({ strength: 2, skill: 2, armor: 1, firepower: 0, drain: 2 });
    act(combat, { type: 'special', strike: 's1', target: 'foe' }, rng);
    expect(who(combat, 'hero').energy).toBe(8);
    allUsed(rng);

    const spared = dice(3, 6, 1);
    const calm = startCombat([hero({ tormented: true, strength: 3 }), bandit()], spared);
    expect(calm.events.some((e) => e.type === 'torment')).toBe(false);
    expect(who(calm.combat, 'hero')).toMatchObject({ strength: 3 });
    allUsed(spared);
  });

  it('Magic Resistance: a power that would take the next action is shrugged off on a test at +2', () => {
    const hex = { name: 'Hex', effect: { type: 'stagger' as const } };
    const rng = dice(6, 1, 3);
    const { combat } = startCombat([hero({ resists: true }), bandit({ power: hex })], rng);
    const events = act(combat, { type: 'defend' }, rng);
    expect(events.find((e) => e.type === 'power')).toMatchObject({ target: 'hero', resisted: 3 });
    expect(who(combat, 'hero').staggered).toBe(false);
    expect(combat.awaiting).toBe('action');
    allUsed(rng);

    const failed = dice(6, 1, 6, 3, 3);
    const other = startCombat([hero({ resists: true }), bandit({ power: hex })], failed).combat;
    const lost = act(other, { type: 'defend' }, failed);
    expect(lost.find((e) => e.type === 'power')).not.toHaveProperty('resisted');
    expect(lost).toContainEqual({ type: 'skip', round: 2, actor: 'hero' });
    allUsed(failed);
  });

  it('Regeneration: a hit point back at the start of each turn', () => {
    const rng = dice(6, 1);
    const { combat, events } = startCombat([hero({ regen: 1, hp: 5, hpMax: 10 }), bandit()], rng);
    expect(events).toContainEqual({ type: 'regen', round: 1, actor: 'hero', healed: 1, hpAfter: 6 });
    expect(who(combat, 'hero').hp).toBe(6);
  });

  it('Blind: attacks at −1 up close and −3 at range', () => {
    const blind = makeCombatant(hero({ blind: true, firepower: 3 }));
    expect(resolveAttack(1, blind, makeCombatant(bandit()), fixedDice(3, 2))).toMatchObject({ penalty: 1, attackTotal: 6 });
    expect(resolveAttack(1, blind, makeCombatant(bandit()), fixedDice(3, 2), { base: 'firepower' })).toMatchObject({ penalty: 3, attackTotal: 5 });
  });

  it('Harmless Appearance: a free blow before anyone rolls, told as seen and underestimated', () => {
    const rng = dice(3, 2, 6, 1);
    const { events } = startCombat([hero(), bandit()], rng, { opening: { by: 'hero', target: 'foe', seen: true } });
    expect(events[0]).toMatchObject({ type: 'attack', actor: 'hero', target: 'foe', underestimated: true, attackTotal: 7, defenceTotal: 3, damage: 4 });
    expect(events[0]).not.toHaveProperty('surprise');
    expect(events[1]).toMatchObject({ type: 'initiative' });
    allUsed(rng);
  });

  it('Acceleration: getting away is a point easier', () => {
    const rng = dice(6, 1, 3);
    const { combat } = startCombat([hero({ fleet: true }), bandit()], rng);
    expect(act(combat, { type: 'flee' }, rng)[0]).toMatchObject({ type: 'flee', die: 3, success: true });
    const slow = dice(6, 1, 3, 3, 3);
    const other = startCombat([hero(), bandit()], slow).combat;
    expect(act(other, { type: 'flee' }, slow)[0]).toMatchObject({ type: 'flee', die: 3, success: false });
    allUsed(slow);
  });
});

// ---------- from the sheet ----------

const sheet = (over: Partial<Sheet> = {}): Sheet => ({
  strength: 1, skill: 2, resistance: 2, armor: 1, firepower: 0, hp: 10, energy: 10, paths: {}, skills: [], advantages: [], disadvantages: [], abilities: [], ...over,
});
const special = (over: Partial<SpecialAttack> = {}): SpecialAttack => ({ id: 's1', name: 'Thunder Touch', text: 'A palm strike that cracks like thunder', base: 'strength', level: 1, mods: [], ...over });

describe('what a sheet brings to a fight', () => {
  it('its special attacks at their level, its moves, and the drawbacks that bite', () => {
    const kit = fightKit(sheet({
      firepower: 2,
      advantages: ['Multiple Shot', 'Paralysis', 'Hidden Power', 'Last Reserves', 'Regeneration', 'Magic Resistance', 'Acceleration', 'Good Name: the bridge-saver'],
      disadvantages: ['Weak Point', 'Limited Ammo', 'Fury', 'Vengeful Power', 'Tormented: the drowned', 'Blind'],
      attacks: [special({ level: 2, mods: ['piercing'] })],
    }));
    expect(kit).toEqual({
      resistance: 2, strikes: [{ id: 's1', name: 'Thunder Touch', base: 'strength', bonus: 4, cost: 3, mods: ['piercing'] }],
      flurry: ['firepower'], paralysis: true, focuses: ['hidden', 'rally'], regen: 1, resists: true, fleet: true, fury: true,
      weak: 'known', ammo: 6, vengeful: true, tormented: true, blind: true,
    });
  });

  it('a weak point is found by watching when nobody knows the name; no shots run out without Firepower', () => {
    expect(fightKit(sheet({ disadvantages: ['Weak Point', 'Limited Ammo'] }))).toEqual({ resistance: 2, weak: 'hidden' });
  });
});

describe('raising a special attack', () => {
  it('a level at a time for experience, up to 5', () => {
    const s = sheet({ attacks: [special()] });
    expect(canRaiseSpecial(s, 's1', XP_PER_LEVEL)).toBeNull();
    expect(canRaiseSpecial(s, 's1', XP_PER_LEVEL - 1)).toBe('xp');
    expect(canRaiseSpecial(s, 's9', 99)).toBe('none');
    expect(canRaiseSpecial(sheet({ attacks: [special({ level: 5 })] }), 's1', 99)).toBe('max');
    expect(raiseSpecial(s, 's1').attacks).toEqual([special({ level: 2 })]);
  });
});

// ---------- making a character ----------

const RULES: CreationRules = { level: 'champion', powers: 'focus', pathCap: 3, ancestries: [{ ...PLAIN_ANCESTRY }] };
/** The courier of the character mockup: 15 points, all spent. */
const aren = (over: Partial<CharacterDraft> = {}): CharacterDraft => ({
  name: 'Aren', line: 'a young courier of the Couriers’ Guild in Port Varn', ancestry: 'plain',
  attributes: { strength: 1, skill: 3, resistance: 2, armor: 1, firepower: 0 },
  paths: { air: 1, light: 1 },
  skills: ['Manipulation', 'Survival'],
  advantages: ['Quick Reflexes', 'Patron: Couriers’ Guild'],
  disadvantages: ['Code: the letter always arrives', 'Dependent: Lise, his sister', 'Hunted: the baron’s agents', 'Curious to a fault'],
  abilities: ['featherstep', 'glimmer'],
  ...over,
});
const texts = (d: CharacterDraft, rules = RULES) => check(d, rules).problems.map((p) => p.text);

describe('special attacks when a character is made', () => {
  it('are bought with points, as advantages are', () => {
    const before = check(aren(), RULES);
    const after = check(aren({ attacks: [special({ mods: ['piercing'] })] }), RULES);
    expect(after.parts.attacks).toBe(2);
    expect(after.parts.advantages).toBe(before.parts.advantages + 2);
    expect(after.left).toBe(before.left - 2);
  });

  it('three at most, each named, at level 1, and wide or slow only with Firepower', () => {
    const four = [1, 2, 3, 4].map((n) => special({ id: `s${n}`, name: `Strike ${n}` }));
    expect(texts(aren({ attacks: four }))).toContain('You can have at most 3 special attacks.');
    expect(texts(aren({ attacks: [special({ name: ' ' })] }))).toContain('Give each special attack a name.');
    expect(texts(aren({ attacks: [special({ level: 2 })] }))).toContain('Thunder Touch starts at level 1: experience raises it.');
    expect(texts(aren({ attacks: [special({ mods: ['wide'] })] }))).toContain('Thunder Touch: only an attack made with Firepower can be wide or slow.');
    expect(texts(aren({ attacks: [special({ base: 'firepower', mods: ['slow', 'precise'] })] }))).toContain('Thunder Touch cannot be both slow and precise.');
  });

  it('repair drops one first when the points run short, and brings what is kept to level 1', () => {
    expect(check(aren(), RULES).left).toBe(0);
    const { draft, changes } = repair(aren({ attacks: [special()] }), RULES);
    expect(draft.attacks ?? []).toEqual([]);
    expect(changes).toContain('Thunder Touch was dropped to fit the points.');

    const room = aren({ advantages: [] });
    expect(check(room, RULES).left).toBeGreaterThanOrEqual(1);
    const fixed = repair({ ...room, attacks: [special({ level: 3, mods: ['wide'] })] }, RULES).draft;
    expect(fixed.attacks).toEqual([special()]);
  });

  it('Limited Ammo needs Firepower; powers of the uncanny need a world of paths or schools', () => {
    expect(texts(aren({ disadvantages: [...aren().disadvantages, 'Limited Ammo'] }))).toContain('Limited Ammo needs Firepower: with none, there are no shots to run out of.');
    const { changes } = repair(aren({ disadvantages: [...aren().disadvantages, 'Limited Ammo'] }), RULES);
    expect(changes).toContain('Limited Ammo was dropped: there is no Firepower to run out of.');
    expect(texts(aren({ advantages: ['Flight'] }))).not.toContain('Flight exists only in worlds with paths or schools of power.');
    expect(texts(aren({ advantages: ['Flight'], paths: {}, abilities: [] }), { ...RULES, powers: 'off' })).toContain('Flight exists only in worlds with paths or schools of power.');
  });
});
