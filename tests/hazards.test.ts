// Decision 107: hazards. A test the referee takes against a hazard (a height, fire, a trap, poison, deep water)
// hurts when it does not go the protagonist's way, by the rule: one die for a minor hazard and three for a serious
// one (the source's falling rule), less Armor when the test was on Skill or Strength, halved under the Story style,
// and never the last hit point. A try no roll could save is asked about first. The narrator is told with a "hurt:"
// line, the one thing besides a fight that wounds the protagonist.
import { describe, expect, it } from 'vitest';
import { hazardDamage, makeRng, maxHp } from '../src/engine';
import { exitsFrom } from '../src/game/cards';
import { structured } from '../src/game/llm/openai';
import { RefereeOut } from '../src/game/llm/schemas';
import { harness } from './helpers';

const reply = (story: string, ...flags: string[]) => `${story}\n===\n${flags.join('\n')}`;
const REF = { check: null, targets: [], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [] };
const act = (check: Record<string, unknown> | null, extra: Record<string, unknown> = {}) => ({ ...REF, kind: 'act', check, ...extra });
const climb = (hazard: 'minor' | 'serious' | null, extra: Record<string, unknown> = {}) => ({ attribute: 'skill', skill: null, difficulty: 'hard', label: 'climb the wet wall', opposed_by: null, hazard, ...extra });
const narrated = (h: ReturnType<typeof harness>) => h.requests.filter((r) => r.role === 'narrator');
const lastNote = (h: ReturnType<typeof harness>): string => String(narrated(h).at(-1)!.params.messages.at(-1)!.content);
const notesOf = (h: ReturnType<typeof harness>): string[] => h.session.lastTurn!.beats.flatMap((b) => (b.type === 'notes' ? b.notes.map((n) => ('text' in n ? n.text : '')) : []));

/** A harness whose protagonist cannot pass a hard test (Skill 0), at full health. */
const unskilled = (over: Record<string, number> = {}) => {
  const h = harness();
  const me = h.session.story.protagonist;
  me.sheet = { ...me.sheet, skill: 0, hp: maxHp(me.sheet), ...over };
  return h;
};

/** Ask for a try no roll could save, and say yes to it. */
async function tryAnyway(h: ReturnType<typeof harness>, text = 'I climb the wet wall.'): Promise<void> {
  await h.session.submit(text);
  expect(h.session.asking?.question).toBe('That is beyond you as you are: no roll could save it, and it can hurt you. Try it anyway?');
  await h.session.submit('Try it anyway');
}

describe('the rule', () => {
  it('costs nothing on a success, and rolls no die for it', () => {
    const rng = makeRng(7);
    expect(hazardDamage('serious', { outcome: 'success', attribute: 'skill' }, { armor: 0, hp: 10 }, rng)).toEqual({ raw: 0, dealt: 0 });
    expect(rng.state).toBe(makeRng(7).state);
  });

  it('is its dice, less Armor on a test of Skill or Strength, halved under the Story style, never the last hit point', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const minor = hazardDamage('minor', { outcome: 'fail', attribute: 'skill' }, { armor: 0, hp: 30 }, makeRng(seed));
      expect(minor.raw).toBeGreaterThanOrEqual(1);
      expect(minor.raw).toBeLessThanOrEqual(6);
      // Toughness takes the edge off what was dodged or forced, not what was endured or withstood (poison ignores Armor).
      const dodged = hazardDamage('serious', { outcome: 'forward', attribute: 'strength' }, { armor: 2, hp: 30 }, makeRng(seed));
      const endured = hazardDamage('serious', { outcome: 'forward', attribute: 'resistance' }, { armor: 2, hp: 30 }, makeRng(seed));
      expect(dodged.raw).toBe(Math.max(0, endured.raw - 2));
      expect(hazardDamage('serious', { outcome: 'forward', attribute: 'armor' }, { armor: 2, hp: 30 }, makeRng(seed)).raw).toBe(endured.raw);
      // The same dice under the Story style: half, rounded up.
      const full = hazardDamage('serious', { outcome: 'fail', attribute: 'skill' }, { armor: 0, hp: 30 }, makeRng(seed));
      const half = hazardDamage('serious', { outcome: 'cost', attribute: 'skill' }, { armor: 0, hp: 30 }, makeRng(seed));
      expect(half.raw).toBe(Math.ceil(full.raw / 2));
      // Someone all toughness shrugs off a minor fall.
      expect(hazardDamage('minor', { outcome: 'fail', attribute: 'skill' }, { armor: 6, hp: 30 }, makeRng(seed)).raw).toBe(0);
      // A hazard never takes the last hit point.
      const low = hazardDamage('serious', { outcome: 'fail', attribute: 'skill' }, { armor: 0, hp: 3 }, makeRng(seed));
      expect(low.dealt).toBe(Math.min(low.raw, 2));
      expect(hazardDamage('serious', { outcome: 'fail', attribute: 'skill' }, { armor: 0, hp: 1 }, makeRng(seed)).dealt).toBe(0);
    }
  });
});

describe('in play', () => {
  it('asks first when no roll could save it; yes plays the same reading, and it hurts, told to the narrator and the player', async () => {
    const h = unskilled();
    const s = h.session;
    s.story.settings.style = 'adventure';
    const before = s.story.protagonist.sheet.hp;
    h.referee.push(act(climb('serious')));
    h.narrator.push(reply('Your hands slip on the wet stone.', 'time: 2'));
    await tryAnyway(h);
    // The referee was asked once: the yes plays its first reading.
    expect(h.requests.filter((r) => r.role === 'referee')).toHaveLength(1);
    const lost = before - s.story.protagonist.sheet.hp;
    expect(lost).toBeGreaterThan(0);
    expect(lastNote(h)).toMatch(/check: climb the wet wall \(skill, hard\) -> FAILURE WITH A WAY FORWARD\.\nhurt: climb the wet wall: Aren takes (a light wound|a wound|a bad wound) \(hit points \d+\/\d+\)\. Tell it\./);
    expect(notesOf(h)).toContain(lost === 1 ? 'Hurt: −1 hit point.' : `Hurt: −${lost} hit points.`);
    expect(s.scene.stats.inDanger).toBe(true);
  });

  it('"Think again" gives the text back, and nothing happens', async () => {
    const h = unskilled();
    const s = h.session;
    const before = s.story.protagonist.sheet.hp;
    h.referee.push(act(climb('serious')));
    await s.submit('I climb the wet wall.');
    await s.submit('Think again');
    expect(s.asking).toBeNull();
    expect(s.returned).toBe('I climb the wet wall.');
    expect(narrated(h)).toHaveLength(0);
    expect(s.story.protagonist.sheet.hp).toBe(before);
  });

  it('an answer of the player\'s own words is never questioned again', async () => {
    const h = unskilled();
    const s = h.session;
    h.referee.push(act(climb('serious')), act(climb('serious')));
    h.narrator.push(reply('You go for it.', 'time: 2'));
    await s.submit('I climb the wet wall.');
    expect(s.asking).not.toBeNull();
    await s.submit('Yes, I know the risk.');
    expect(s.asking).toBeNull();
    expect(lastNote(h)).toContain('hurt: ');
  });

  it('under the Story style the failure is a success at a cost, and the cost is the hurt', async () => {
    const h = unskilled();
    h.session.story.settings.style = 'story';
    h.referee.push(act(climb('minor')));
    h.narrator.push(reply('You make it, scraped.', 'time: 2'));
    await tryAnyway(h);
    expect(lastNote(h)).toContain('-> SUCCESS AT A COST.\nhurt: ');
  });

  it('never takes the last hit point, and says to rest before anything like it again', async () => {
    const h = unskilled({ armor: 0, hp: 1 });
    const s = h.session;
    s.story.settings.style = 'brutal';
    h.referee.push(act(climb('serious')));
    h.narrator.push(reply('You fall.', 'time: 2'));
    await tryAnyway(h);
    expect(s.story.protagonist.sheet.hp).toBe(1);
    expect(lastNote(h)).toContain('hurt: climb the wet wall: Aren is left barely standing, and should try nothing like it again before resting (hit points 1/');
    expect(notesOf(h)).toContain('Hurt, and at the end of your strength: rest before you try anything like this again.');
    expect(s.story.over).toBeUndefined();
  });

  it('someone tough enough comes through a fall they did not dodge unhurt, and the narrator is told so', async () => {
    const h = unskilled({ armor: 6 });
    const s = h.session;
    const before = s.story.protagonist.sheet.hp;
    h.referee.push(act(climb('minor')));
    h.narrator.push(reply('You drop to the cobbles.', 'time: 2'));
    await tryAnyway(h);
    expect(s.story.protagonist.sheet.hp).toBe(before);
    expect(lastNote(h)).toContain('hurt: none. climb the wet wall: Aren comes through it unhurt, too tough for it.');
    expect(notesOf(h)).toContain('Unhurt: you are too tough for it.');
  });

  it('a passed test, or one taken against no hazard, hurts nobody and asks nothing', async () => {
    for (const [check, says] of [
      [climb('serious', { skill: 'Survival', difficulty: 'easy' }), 'SUCCESS'],
      [climb(null), 'FAILURE'],
    ] as const) {
      const h = unskilled();
      const s = h.session;
      const before = s.story.protagonist.sheet.hp;
      h.referee.push(act(check));
      h.narrator.push(reply('You look at the wall.', 'time: 2'));
      await s.submit('I climb the wet wall.');
      expect(s.asking).toBeNull();
      expect(lastNote(h)).toContain(`-> ${says}`);
      expect(lastNote(h)).not.toContain('hurt:');
      expect(s.story.protagonist.sheet.hp).toBe(before);
    }
  });

  it('is undone with the turn', async () => {
    const h = unskilled();
    const s = h.session;
    const before = s.story.protagonist.sheet.hp;
    h.referee.push(act(climb('serious')));
    h.narrator.push(reply('Your hands slip.', 'time: 2'));
    await tryAnyway(h);
    expect(s.story.protagonist.sheet.hp).toBeLessThan(before);
    expect(await s.rewindTo(s.lastTurn!.n - 1)).toBe(true);
    expect(s.story.protagonist.sheet.hp).toBe(before);
  });

  it('a power used for the action carries its hazard: a failed one does not save the protagonist', async () => {
    const h = unskilled();
    const s = h.session;
    const before = s.story.protagonist.sheet.hp;
    h.referee.push({ ...REF, kind: 'ability', improvise: { path: 'air', tier: 1 }, check: climb('serious', { label: 'leap from the tower' }) });
    h.narrator.push(reply('The wind does not hold you.', 'time: 1'));
    await s.submit('I shape the wind under me and leap from the tower.');
    expect(s.asking).toBeNull(); // a power's own test is not asked about
    expect(lastNote(h)).toContain('check: shape air (skill, hard) -> ');
    expect(lastNote(h)).toContain('\nhurt: shape air: ');
    expect(s.story.protagonist.sheet.hp).toBeLessThan(before);
  });

  it('a contest against a hazard hurts once, when it is lost, not at every effort', async () => {
    const h = unskilled();
    const s = h.session;
    s.story.settings.style = 'adventure';
    const before = s.story.protagonist.sheet.hp;
    const roofs = climb('serious', { label: 'over the roofs' });
    h.referee.push(act(roofs, { contest: { label: 'the chase over the roofs', length: 'short' } }), act(roofs, { toward_contest: true }), act(roofs, { toward_contest: true }));
    for (const say of ['He is quick.', 'He gains.', 'He is gone.']) h.narrator.push(reply(say, 'time: 1'));
    await s.submit('I chase him over the roofs.');
    expect(s.asking).toBeNull(); // a contest's efforts are not asked about
    await s.submit('I keep after him.');
    expect(s.story.protagonist.sheet.hp).toBe(before);
    await s.submit('I keep after him.');
    expect(lastNote(h)).toContain('contest lost: the chase over the roofs.');
    expect(lastNote(h)).toContain('\nhurt: the chase over the roofs: ');
    expect(s.story.protagonist.sheet.hp).toBeLessThan(before);
  });

  it('breaking free of a hold under the Story style gets away, at the cost the style says', async () => {
    const h = unskilled();
    const s = h.session;
    s.story.settings.style = 'story';
    const away = exitsFrom(s.story, s.scene.placeId)[0]!.place.id;
    h.referee.push({ ...REF, kind: 'move', move_to: away, held: 'two watchmen have you by the arms', check: climb('minor', { label: 'break free' }) });
    h.narrator.push(reply('You twist free and run.', 'time: 5'));
    await tryAnyway(h, 'I tear free and run for it.');
    expect(lastNote(h)).toContain('got away: ');
    expect(s.scene.placeId).toBe(away);
  });

  it('a haggle is never taken against a hazard', async () => {
    const h = unskilled();
    const s = h.session;
    const before = s.story.protagonist.sheet.hp;
    h.referee.push({ ...REF, kind: 'trade', check: climb('serious', { skill: 'Manipulation', label: 'haggle for the antidote' }), trade: { deal: 'buy', what: 'an antidote', price: 'fair', money: null, amount: null, item: null, keeps: true, haggle: true } });
    h.narrator.push(reply('The seller shrugs.', 'time: 5'));
    await s.submit('I haggle for the antidote.');
    expect(lastNote(h)).not.toContain('hurt:');
    expect(s.story.protagonist.sheet.hp).toBe(before);
  });
});

describe('the referee', () => {
  it('a model that leaves the hazard out still gives a usable answer, with none', () => {
    const answer = { kind: 'act', check: { attribute: 'skill', skill: 'Athletics', difficulty: 'medium', label: 'climb the wall', opposed_by: null }, targets: [], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
    const parsed = structured(JSON.stringify(answer), RefereeOut) as { check: { hazard: unknown } } | null;
    expect(parsed?.check.hazard).toBeNull();
    const told = structured(JSON.stringify({ ...answer, check: { ...answer.check, hazard: 'Serious' } }), RefereeOut) as { check: { hazard: unknown } } | null;
    expect(told?.check.hazard).toBe('serious');
  });
});
