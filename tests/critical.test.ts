// Decision 122: a destiny point buys a critical, before the die is thrown (the source's automatic success and bought 6,
// "declared before rolling"). On a test still waiting to be thrown: the turn is played again from the referee's same
// reading (no second request to the referee), the test succeeds at its best, and the turn is told again (one more request
// to the narrator). In a fight: the next attack rolls a 6, chosen on the fight panel before the blow, for nothing more.
import { describe, expect, it } from 'vitest';
import { criticalTest, makeRng, runTest } from '../src/engine';
import { fightStats } from '../src/game/world';
import { harness } from './helpers';

const REF = { fight: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const TEST = { kind: 'act', stakes: 'the clerk calls the watch', check: { attribute: 'skill', skill: 'Manipulation', difficulty: 'medium', label: 'talk past the clerk', opposed_by: null, hazard: null } };
const roles = (h: ReturnType<typeof harness>) => h.requests.map((r) => r.role);
const lastNote = (h: ReturnType<typeof harness>): string => String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);

describe('a test made a critical', () => {
  it('succeeds at its best, with no die shown', () => {
    const rolled = runTest({ strength: 0, skill: 1, resistance: 1, armor: 0, firepower: 0, hp: 5, energy: 5, paths: {}, skills: [], advantages: [], disadvantages: [], abilities: [] }, { attribute: 'skill', difficulty: 'hard' }, 'adventure', makeRng(3));
    const crit = criticalTest(rolled);
    expect(crit).toMatchObject({ die: null, passed: true, outcome: 'success', quality: 5, destiny: true });
  });
});

describe('a destiny point on a test waiting to be thrown', () => {
  it('plays the turn again from the same reading, a critical, and tells it again', async () => {
    const h = harness();
    const s = h.session;
    const me = s.story.protagonist;
    me.destiny = 2;
    h.referee.push({ ...REF, ...TEST });
    await s.submit('I tell the clerk I have an appointment.');
    const n = s.story.totals.turns;
    const rolledFirst = s.lastTurn!.beats.find((b) => b.type === 'check');
    expect(rolledFirst && rolledFirst.type === 'check' && rolledFirst.result.die).not.toBeNull();
    expect(s.canCritical(n)).toBe(true);
    const before = roles(h);
    expect(await s.critical(n)).toBe(true);
    // No second request to the referee: one more to the narrator.
    expect(roles(h).slice(before.length)).toEqual(['narrator']);
    expect(s.story.totals.turns).toBe(n);
    const check = s.lastTurn!.beats.find((b) => b.type === 'check');
    expect(check && check.type === 'check' && check.result).toMatchObject({ destiny: true, die: null, outcome: 'success', quality: 5 });
    expect(me.destiny === 2 ? s.story.protagonist.destiny : s.story.protagonist.destiny).toBe(1);
    expect(lastNote(h)).toContain('A destiny point made it a critical');
    // Spent once: the same turn cannot be bought twice.
    expect(s.canCritical(n)).toBe(false);
  });

  it('keeps every roll after it the one it would have been', async () => {
    const plain = harness();
    plain.session.story.protagonist.destiny = 1;
    plain.referee.push({ ...REF, ...TEST });
    await plain.session.submit('I tell the clerk I have an appointment.');
    const crit = harness();
    crit.session.story.protagonist.destiny = 1;
    crit.referee.push({ ...REF, ...TEST });
    await crit.session.submit('I tell the clerk I have an appointment.');
    await crit.session.critical(crit.session.story.totals.turns);
    expect(crit.session.story.rng).toEqual(plain.session.story.rng);
  });

  it('is not offered without a destiny point, without a rolled test, or once the story has gone back', async () => {
    const h = harness();
    const s = h.session;
    s.story.protagonist.destiny = 0;
    h.referee.push({ ...REF, ...TEST });
    await s.submit('I tell the clerk I have an appointment.');
    expect(s.canCritical(s.story.totals.turns)).toBe(false);
    s.story.protagonist.destiny = 1;
    expect(s.canCritical(s.story.totals.turns)).toBe(true);
    // A turn with no test.
    h.referee.push({ ...REF, kind: 'talk', stakes: null, check: null });
    await s.submit('I say hello.');
    expect(s.canCritical(s.story.totals.turns)).toBe(false);
    // An older turn is never bought.
    expect(s.canCritical(s.story.totals.turns - 1)).toBe(false);
    // Going back lets the reading go.
    h.referee.push({ ...REF, ...TEST });
    await s.submit('I tell the clerk again.');
    const point = s.rewindPoints().at(-1)!;
    expect(await s.rewindTo(point.keep)).toBe(true);
    expect(s.canCritical(s.story.totals.turns)).toBe(false);
  });

  it('is refused after something changed between turns', async () => {
    const h = harness();
    const s = h.session;
    s.story.protagonist.destiny = 1;
    s.story.protagonist.wearing = { what: 'a borrowed coat', since: 1 };
    h.referee.push({ ...REF, ...TEST });
    await s.submit('I tell the clerk I have an appointment.');
    expect(s.clearWearing('you')).toBe(true);
    expect(s.canCritical(s.story.totals.turns)).toBe(false);
  });
});

describe('a destiny point on a blow', () => {
  const fight = async () => {
    const h = harness();
    const s = h.session;
    s.story.settings.style = 'adventure';
    for (const p of Object.values(s.story.world.people)) p.inParty = false;
    Object.assign(s.story.world.people.roth!, { placeId: s.scene.placeId, fight: { ...fightStats('able'), hp: 60, strength: 0, skill: 0 } });
    if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
    h.referee.push({ ...REF, fight: { with: ['roth'], strikes: true, unseen: false, bout: false, aim: null }, kind: 'fight', targets: ['roth'], stakes: null, check: null });
    await s.submit('I attack Roth.');
    return h;
  };

  it('rolls a 6 on the attack die, a critical, and spends the point', async () => {
    const h = await fight();
    const s = h.session;
    s.story.protagonist.destiny = 1;
    expect(s.combat?.awaiting).toBe('action');
    await s.combatAct({ type: 'attack', target: 'roth', crit: true });
    const blow = s.lastTurn!.beats.find((b) => b.type === 'attack' && b.byYou);
    expect(blow && blow.type === 'attack' && blow.event).toMatchObject({ attackDie: 6, destiny: true, critAttack: true });
    expect(s.story.protagonist.destiny).toBe(0);
    expect(lastNote(h)).toContain('spends a destiny point on this blow');
  });

  it('is an ordinary blow with no point left', async () => {
    const h = await fight();
    const s = h.session;
    s.story.protagonist.destiny = 0;
    await s.combatAct({ type: 'attack', target: 'roth', crit: true });
    const blow = s.lastTurn!.beats.find((b) => b.type === 'attack' && b.byYou);
    expect(blow && blow.type === 'attack' && blow.event.destiny).toBeUndefined();
    expect(s.story.protagonist.destiny).toBe(0);
  });
});
