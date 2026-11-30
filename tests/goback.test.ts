// Decision 109: going back to before any turn on screen, in every style, with "Undo going back" in place of a
// copy of the story; and the ways on after "That's wrong": told again with the correction, a new scene at the
// same place, going back first, or on as it is. Laws added in play are not story events.
import { describe, expect, it } from 'vitest';
// The helpers first: cards.ts must be read before chapters.ts, which it imports in a cycle.
import { harness } from './helpers';
import { chapterScenes } from '../src/game/chapters';
import type { LlmRequest } from '../src/game/llm/transport';
import type { Story } from '../src/game/types';

const ends = (story: string, ...facts: string[]) => `${story}\n===\n${facts.join('\n')}`;
const REF = { check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const SCRIBE = { summary: 'You were at the inn.', story_so_far: '', events: [], attitudes: [], people: [], fronts: [], looks: [], chapter: null };
const text = (req: LlmRequest): string => req.params.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''))).join('\n');
const narrations = (requests: LlmRequest[]) => requests.filter((r) => r.role === 'narrator');
const sorted = (kept: Map<string, unknown>) => JSON.stringify([...kept.entries()].sort(([a], [b]) => a.localeCompare(b)));

describe('going back to before a turn', () => {
  it('puts the words of a typed turn back in the box, and none for a journey chosen on the map', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around the market.');
    await s.submit('I ask the fishmonger about the fog.');
    const n = s.story.totals.turns;
    expect(s.lastTurn!.typed).toBe(true);
    expect(s.canGoBackBefore(n)).toBe(true);
    expect(s.canGoBackBefore(s.story.rewindFloor)).toBe(false); // at or before the floor: never
    expect(await s.rewindTo(n - 1, true)).toBe(true);
    expect(s.story.totals.turns).toBe(n - 1);
    expect(s.takeReturned()).toBe('I ask the fishmonger about the fog.');
    await s.travel('guild_house');
    expect(s.story.scenes.flatMap((sc) => sc.turns).at(-1)!.typed).toBeUndefined();
    expect(await s.rewindTo(s.story.totals.turns - 1, true)).toBe(true);
    expect(s.takeReturned()).toBeNull();
  });

  it('is open under Brutal too, and the same dice come back', async () => {
    const h = harness();
    const s = h.session;
    s.updateSettings({ style: 'brutal' });
    const climb = { ...REF, kind: 'act', check: { attribute: 'strength', skill: null, difficulty: 'hard', label: 'climb the wall', opposed_by: null } };
    h.referee.push(climb);
    await s.submit('I climb the wall.');
    const roll = structuredClone(s.story.rolls.at(-1)!);
    expect(s.rewindPoints().length).toBeGreaterThan(0);
    expect(s.canGoBackBefore(s.story.totals.turns)).toBe(true);
    expect(await s.rewindTo(s.story.totals.turns - 1, true)).toBe(true);
    h.referee.push(climb);
    await s.submit(s.takeReturned()!);
    expect(s.story.rolls.at(-1)!.result).toEqual(roll.result);
  });

  it('can be undone: the story as it stood, and the transcripts going back let go of, with laws and settings changed since kept', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    for (const to of ['guild_house', 'lantern_market', 'north_gate']) { await s.travel(to); await s.submit('I look around.'); }
    expect(s.story.scenes.some((sc) => sc.stored)).toBe(true);
    const was = JSON.stringify(s.story);
    const kept = sorted(h.kept);
    const size = h.kept.size;
    const point = s.rewindPoints().at(-1)!;
    expect(await s.rewindTo(point.keep)).toBe(true);
    expect(s.wentBack).toEqual({ turns: point.drops });
    expect(h.kept.size).toBeLessThan(size);
    expect(h.backs.at(-1)).toMatchObject({ keep: point.keep });
    // Laws and settings are not story events: changed after going back, they stay when it is undone.
    expect(s.setLaws(['Nobody flies.'])).toBeNull();
    expect(s.undoGoingBack()).toBe(true);
    expect(s.laws).toEqual(['Nobody flies.']);
    s.setLaws([]);
    expect(JSON.stringify(s.story)).toBe(was);
    expect(sorted(h.kept)).toBe(kept);
    expect(s.wentBack).toBeNull();
    expect(h.backs.at(-1)).toBeNull();
    expect(s.undoGoingBack()).toBe(false);
  });

  it('keeps the story as it stood the first time when it goes back again, and lets it go once the next turn is answered', async () => {
    const h = harness();
    const s = h.session;
    for (const line of ['I look around.', 'I wait.', 'I listen.', 'I hum.']) await s.submit(line);
    const was = JSON.stringify(s.story);
    const n = s.story.totals.turns;
    await s.rewindTo(n - 1);
    await s.rewindTo(n - 3);
    expect(s.wentBack).toEqual({ turns: 3 });
    expect(s.undoGoingBack()).toBe(true);
    expect(JSON.stringify(s.story)).toBe(was);
    // A turn that fails and is held keeps the slot, but nothing can be put back until it is sorted out.
    await s.rewindTo(n - 1);
    h.refuse.next = true;
    await s.submit('I shout.');
    expect(s.held).toBe(true);
    expect(s.undoGoingBack()).toBe(false);
    s.dismiss();
    expect(s.wentBack).toEqual({ turns: 1 });
    // The next turn answered lets it go.
    await s.submit('I wait again.');
    expect(s.wentBack).toBeNull();
    expect(h.backs.at(-1)).toBeNull();
  });

  it('keeps what a setting brings with it when going back is undone', async () => {
    const h = harness();
    const s = h.session;
    s.story.settings.ending = 'ending';
    s.story.chapter.final = true;
    for (const line of ['I look around.', 'I wait.']) await s.submit(line);
    await s.rewindTo(s.story.totals.turns - 1);
    expect(s.updateSettings({ ending: 'endless' })).toBe(true);
    expect(s.story.chapter.final).toBe(false);
    expect(s.undoGoingBack()).toBe(true);
    expect(s.story.settings.ending).toBe('endless');
    expect(s.story.chapter.final).toBe(false);
  });

  it('is offered again after a reload only while the story stands where going back left it', async () => {
    const h = harness();
    const s = h.session;
    for (const line of ['I look around.', 'I wait.']) await s.submit(line);
    await s.rewindTo(s.story.totals.turns - 1);
    const back = h.backs.at(-1)!;
    const again = harness({ story: structuredClone(s.story), kept: new Map(h.kept) });
    again.session.holdBack(back);
    expect(again.session.wentBack).toEqual({ turns: 1 });
    expect(again.session.undoGoingBack()).toBe(true);
    expect(again.session.story.totals.turns).toBe(back.turns);
    const moved = harness({ story: structuredClone(s.story) });
    await moved.session.submit('I move on.');
    moved.session.holdBack(back);
    expect(moved.session.wentBack).toBeNull();
    // One kept by an older version of the app, in an older shape, is not offered either.
    const old = harness({ story: structuredClone(s.story) });
    old.session.holdBack({ ...back, story: JSON.stringify({ ...JSON.parse(back.story), version: 1 }) });
    expect(old.session.wentBack).toBeNull();
  });
});

describe('"That\'s wrong", then a way on', () => {
  it('tells the newest turn again with the correction, then keeps it without telling it again', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push(ends('Mira laughs, her black hair in the wind.'));
    await s.submit('I greet Mira.');
    expect(s.retellProblem('mira', 'Mira’s hair is red.')).toBeNull();
    h.narrator.push(ends('Mira laughs, her red hair in the wind.'));
    expect(await s.retellWith('mira', 'Mira’s hair is red.')).toBeNull();
    expect(text(narrations(h.requests).at(-1)!)).toContain('True instead (about Mira): Mira’s hair is red.');
    expect(s.lastTurn!.takes).toHaveLength(2);
    expect(s.lastTurn!.reply).toContain('red hair');
    expect(s.story.facts?.at(-1)).toMatchObject({ about: 'mira', text: 'Mira’s hair is red.', fixed: true });
    expect((s.story.tellNext ?? []).some((l) => l.includes('red'))).toBe(false);
    // Decision 90 as it was: something changed between turns, so the turn is not told again a third time.
    expect(s.retakeBlock).toBe('changed');
  });

  it('is refused at the daily limit before the sheet closes, and adds no law for a telling that never comes', async () => {
    const h = harness({ cap: 1e-9 });
    const s = h.session;
    await s.submit('I greet Mira.');
    expect(s.retellProblem('mira', 'Mira’s hair is red.')).toBe('Today’s spending limit is reached, so nothing was sent.');
    expect(await s.retellWith(null, 'There is no magic.')).toBe('Today’s spending limit is reached, so nothing was sent.');
    expect(s.laws).toEqual([]);
    expect(s.story.facts ?? []).toEqual([]);
  });

  it('tells the correction in the new scene when the new telling ends the scene', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push(ends('Mira laughs, her black hair in the wind.'));
    await s.submit('I greet Mira.');
    const scene = s.scene.id;
    h.narrator.push(ends('Mira laughs, her red hair in the wind, and the day is done.', 'end: scene'));
    h.scribe.push(SCRIBE);
    await s.retellWith('mira', 'Mira’s hair is red.');
    expect(s.scene.id).not.toBe(scene);
    expect(s.story.facts?.at(-1)).toMatchObject({ text: 'Mira’s hair is red.' });
    expect(s.story.tellNext).toEqual([expect.stringContaining('Mira’s hair is red.')]);
  });

  it('drops a correction that a law was broken when that law is let go before it is told', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    s.addLaw('Nobody flies.', true);
    s.addLaw('The dead stay dead.', true);
    expect(s.story.tellNext).toHaveLength(2);
    expect(s.setLaws(['The dead stay dead.'])).toBeNull();
    expect(s.story.tellNext).toEqual([expect.stringContaining('The dead stay dead.')]);
    // A change between turns like the line it drops: going back takes both back, and nothing fails.
    await s.submit('I wait.');
    expect(await s.rewindTo(s.story.totals.turns - 2)).toBe(true);
    expect(s.story.tellNext ?? []).toEqual([]);
  });

  it('keeps nothing of the correction when the new telling is given up', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I greet Mira.');
    h.refuse.next = true;
    await s.retellWith('mira', 'Mira’s hair is red.');
    expect(s.blocker).toEqual({ kind: 'refusal' });
    s.dismiss();
    await s.submit('I wait.');
    expect(s.story.facts ?? []).toEqual([]);
  });

  it('tells it again within a law, which the take is sent in the world block', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push(ends('Roth mutters a spell and the lamps flare.'));
    await s.submit('I watch Roth.');
    expect(await s.retellWith(null, 'There is no magic.')).toBeNull();
    const take = narrations(h.requests).at(-1)!;
    expect(JSON.stringify(take.params.system)).toContain('- There is no magic.');
    expect(text(take)).toContain('broke a law of this world: There is no magic.');
    expect(s.laws).toEqual(['There is no magic.']);
  });

  it('writes the scene up and opens a new one at the same place, without the wrong passage, earning nothing twice', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push(ends('The innkeeper, a tall bearded man, pours you a drink.'));
    await s.submit('I order a drink.');
    await s.submit('I listen to the room.');
    const scene = s.scene;
    const place = scene.placeId;
    const xp = s.story.protagonist.xp;
    scene.stats.testsPassed = 2;
    const cutAt = s.story.totals.turns;
    expect(s.cutProblem()).toBeNull();
    expect(s.keepFact('', 'The innkeeper is a woman.', true)).toBeNull();
    h.scribe.push(SCRIBE);
    expect(await s.cutScene()).toBeNull();
    expect(h.requests.filter((r) => r.role === 'scribe')).toHaveLength(1);
    expect(scene.ended).toBe(true);
    expect(scene.cut).toBe(true);
    expect(scene.summary).toBe('You were at the inn.');
    expect(s.scene).not.toBe(scene);
    expect(s.scene.placeId).toBe(place);
    expect(s.scene.stats.testsPassed).toBe(2); // carried on: experience waits for the real end
    expect(s.story.protagonist.xp).toBe(xp);
    expect(s.story.tellNext).toBeUndefined(); // the new packet has the correction
    expect(chapterScenes(s.story)).toContain(scene); // its summary is the chapter's, though it is not counted as a scene of its own
    await s.submit('I look around.');
    const next = narrations(h.requests).at(-1)!;
    expect(text(next)).not.toContain('tall bearded man');
    expect(text(next)).toContain('The innkeeper is a woman.');
    // Back to just before the new scene's first turn: the scene stays cut, with the correction.
    expect(await s.rewindTo(cutAt)).toBe(true);
    expect(s.scene.id).not.toBe(scene.id);
    expect(s.story.scenes.find((x) => x.id === scene.id)!.cut).toBe(true);
    expect(s.story.facts?.map((f) => f.text)).toEqual(['The innkeeper is a woman.']);
    // Back past the cut: the scene is open again, as it was, without the correction.
    expect(await s.rewindTo(cutAt - 1)).toBe(true);
    expect(s.scene.id).toBe(scene.id);
    expect(s.scene.ended).toBe(false);
    expect(s.scene.cut).toBeUndefined();
    expect(s.story.facts ?? []).toEqual([]);
  });

  it('goes back past a cut scene whose transcript is in storage, and leaves no transcript of a scene that is gone', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I order a drink.');
    await s.submit('I listen to the room.');
    const cut = s.scene.id;
    h.scribe.push(SCRIBE);
    expect(await s.cutScene()).toBeNull();
    await s.travel('guild_house'); // ends the scene begun at the cut
    await s.submit('I look around.'); // the cut scene is now third from last: its transcript goes to storage
    expect(s.story.scenes.find((x) => x.id === cut)!.turns).toEqual([]);
    expect(await s.rewindTo(1)).toBe(true);
    expect(s.scene.id).toBe(cut);
    expect(s.scene.cut).toBeUndefined();
    expect(s.story.totals.turns).toBe(1);
    const here = new Set(s.story.scenes.map((x) => `${s.story.id}/${x.id}`));
    expect([...h.kept.keys()].filter((k) => !here.has(k))).toEqual([]);
  });

  it('gives the scribe the world\'s laws, so that a scene told against one is recorded within it', async () => {
    const h = harness();
    const s = h.session;
    h.narrator.push(ends('Roth mutters a spell and the lamps flare.'));
    await s.submit('I watch Roth.');
    s.setLaws(['There is no magic.']);
    h.scribe.push(SCRIBE);
    await s.cutScene();
    const scribe = h.requests.filter((r) => r.role === 'scribe').at(-1)!;
    expect(text(scribe)).toContain('LAWS of this world, always true, for everyone: There is no magic. Write nothing that breaks them. Where the transcript breaks one, the telling is wrong: record what the law allows.');
  });

  it('keeps waiting what a new scene\'s packet does not carry: a contest given up is still told', async () => {
    const h = harness();
    const s = h.session;
    h.referee.push({ ...REF, kind: 'act', check: { attribute: 'skill', skill: null, difficulty: 'medium', label: 'search the archive', opposed_by: null }, contest: { label: 'search the archive', length: 'long' } });
    await s.submit('I start searching the archive.');
    expect(s.giveUpContest()).toBe(true);
    expect(s.keepFact('', 'The archive is dusty.', true)).toBeNull();
    h.scribe.push(SCRIBE);
    expect(await s.cutScene()).toBeNull();
    expect(s.story.tellNext).toEqual([expect.stringContaining('contest given up')]);
  });

  it('gives the experience of a cut scene once, at the real end of the scene that goes on with it', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I order a drink.');
    s.scene.stats.testsPassed = 1;
    const xp = s.story.protagonist.xpEarned;
    h.scribe.push(SCRIBE);
    await s.cutScene();
    await s.submit('I listen.');
    h.scribe.push(SCRIBE);
    h.scribe.push(SCRIBE);
    await s.cutScene();
    await s.travel('guild_house');
    expect(s.story.protagonist.xpEarned - xp).toBe(1);
  });

  it('adds a law of this world, tells the narrator once that the telling broke it, and going back never takes the law back', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    expect(s.addLaw('Nobody flies.', true)).toBeNull();
    expect(s.laws).toEqual(['Nobody flies.']);
    await s.submit('I wait.');
    const req = narrations(h.requests).at(-1)!;
    expect(JSON.stringify(req.params.system)).toContain('- Nobody flies.');
    expect(text(req)).toContain('broke a law of this world, which holds from now on: Nobody flies.');
    expect(await s.rewindTo(s.story.totals.turns - 2)).toBe(true);
    expect(s.laws).toEqual(['Nobody flies.']);
    expect(s.story.tellNext ?? []).toEqual([]);
  });

  it('changes no law, setting or fact while a failed turn is held', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    h.refuse.next = true;
    await s.submit('I shout.');
    expect(s.held).toBe(true);
    const was: Story = structuredClone(s.story);
    expect(s.setLaws(['Nobody flies.'])).toBe('The last turn did not go through. Sort that out in the story first.');
    expect(s.addLaw('Nobody flies.')).not.toBeNull();
    expect(s.updateSettings({ narration: 'long' })).toBe(false);
    expect(s.keepFact('', 'It rains.')).not.toBeNull();
    expect(s.cutProblem()).not.toBeNull();
    // Nor is experience spent or an item used: giving the turn up would undo them without a word.
    s.story.protagonist.xp = 20;
    expect(s.raiseAttribute('skill')).toBe(false);
    s.story.protagonist.sheet.hp -= 2;
    const dressing = s.story.protagonist.items.find((i) => i.heal);
    if (dressing) s.useItem(dressing.id);
    s.story.protagonist.xp = was.protagonist.xp;
    s.story.protagonist.sheet.hp += 2;
    expect(s.story).toEqual(was);
    s.dismiss();
    expect(s.setLaws(['Nobody flies.'])).toBeNull();
    expect(s.updateSettings({ narration: 'long' })).toBe(true);
  });
});
