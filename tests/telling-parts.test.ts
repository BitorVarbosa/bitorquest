// Decision 125: a fight round is told in parts. The engine marks a part for each card the player throws ([1], [2]),
// the narrator writes a short paragraph for each, begun with its mark, and the log places each paragraph right after
// the card it tells: the player's blow is told before the next fighter's card is thrown. Still one request a round.
import { describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { parseStory, withoutMarks } from '../src/game/llm/parse';
import { replayed } from '../src/game/llm/requests';
import { placeTelling } from '../src/game/session';
import type { Beat } from '../src/game/types';
import { fightStats } from '../src/game/world';

const REF = { fight: null, check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const FIGHT = { with: ['roth'], strikes: true, unseen: false, bout: false, aim: null };

/** Captain Roth here, who takes many blows and hardly lands one, so that the fight lasts. */
function rothHere() {
  const h = harness();
  const s = h.session;
  for (const p of Object.values(s.story.world.people)) p.inParty = false;
  const roth = s.story.world.people.roth!;
  Object.assign(roth, { placeId: s.scene.placeId, fight: { ...fightStats('able'), hp: 60, strength: 0, skill: 0 } });
  if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
  return h;
}

const shape = (beats: Beat[]) => beats.map((b) => (b.type === 'narration' ? `n:${b.text}` : b.type));

describe('the parts of a fight round', () => {
  it('reads the marks and takes them out of the text', () => {
    const parts = parseStory('[1] You drive in low.\n\nHe staggers.\n\n[2] Roth swings back.');
    expect(parts.map((p) => [p.text, p.mark])).toEqual([['You drive in low.', 1], ['He staggers.', undefined], ['Roth swings back.', 2]]);
    // Bold, a colon, a mark alone on its line, a mark inside a paragraph, a mark after a speaker's tag.
    expect(parseStory('**[1]** One.').map((p) => [p.text, p.mark])).toEqual([['One.', 1]]);
    expect(parseStory('[1]: One.').map((p) => [p.text, p.mark])).toEqual([['One.', 1]]);
    expect(parseStory('[2]\n\nTwo.').map((p) => [p.text, p.mark])).toEqual([['Two.', 2]]);
    expect(parseStory('[1] You miss. [2] He laughs.').map((p) => [p.text, p.mark])).toEqual([['You miss.', 1], ['He laughs.', 2]]);
    const say = parseStory('[1] You miss.\n@roth: [2] "Too slow."');
    expect(say.map((p) => [p.type, p.text, p.mark])).toEqual([['narration', 'You miss.', 1], ['say', 'Too slow.', 2]]);
    expect(parseStory('[2] @roth: "Too slow."').map((p) => [p.type, p.mark])).toEqual([['say', 2]]);
    // Text that only looks like a mark mid-sentence is left alone.
    expect(parseStory('The sign reads [1]x.')[0]!.text).toBe('The sign reads [1]x.');
  });

  it('places each part right after its card, and a telling without marks after everything', () => {
    const action: Beat = { type: 'action', text: 'I attack.', to: null };
    const card = (byYou: boolean): Beat => ({ type: 'attack', event: {} as never, attacker: byYou ? 'You' : 'Roth', target: byYou ? 'Roth' : 'You', byYou, onYou: !byYou });
    const notes: Beat = { type: 'notes', notes: [] };
    const n = (text: string): Beat => ({ type: 'narration', text });
    const engine = [action, card(true), card(false), notes];
    expect(shape(placeTelling(engine, [n('a'), n('b'), n('c')], [1, undefined, 2]))).toEqual(['action', 'attack', 'n:a', 'n:b', 'attack', 'n:c', 'notes']);
    // Before the first mark: part 1. Marks only go forward; one past the last card stays with it.
    expect(shape(placeTelling(engine, [n('a'), n('b'), n('c')], [undefined, 2, 1]))).toEqual(['action', 'attack', 'n:a', 'attack', 'n:b', 'n:c', 'notes']);
    expect(shape(placeTelling(engine, [n('a'), n('b')], [1, 5]))).toEqual(['action', 'attack', 'n:a', 'attack', 'n:b', 'notes']);
    // No marks, or one card: as every telling was placed before.
    expect(shape(placeTelling(engine, [n('a'), n('b')], [undefined, undefined]))).toEqual(['action', 'attack', 'attack', 'notes', 'n:a', 'n:b']);
    expect(shape(placeTelling([action, card(true), notes], [n('a')], [1]))).toEqual(['action', 'attack', 'notes', 'n:a']);
  });

  it('gives the model back its reply without the marks', () => {
    expect(withoutMarks('[1] You miss.\n\n**[2]** He laughs.\n===\ntime: 1')).toBe('You miss.\n\nHe laughs.\n===\ntime: 1');
    expect(replayed({ reply: '[1] A.\n\n[2] B.' })).toBe('A.\n\nB.');
  });

  it('a round with two cards asks for two marked parts, and shows each after its card, in every take', async () => {
    const h = rothHere();
    const s = h.session;
    h.referee.push({ ...REF, fight: FIGHT, kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    expect(s.combat?.awaiting).toBe('action');
    h.narrator.push('[1] You drive in low.\n\n[2] Roth swings back and finds only air.\n===\ntime: 1');
    await s.combatAct({ type: 'attack', target: 'roth' });
    const turn = s.lastTurn!;
    expect(turn.engineNote).toMatch(/fight, round \d+: \[1\] .*\[2\] /);
    expect(turn.engineNote).toContain('Tell this round in 2 short paragraphs, one for each mark');
    expect(shape(turn.beats).slice(0, 5)).toEqual(['action', 'attack', 'n:You drive in low.', 'attack', 'n:Roth swings back and finds only air.']);
    // Another take tells the same dice again, and places its parts the same way.
    h.narrator.push('[1] Your blade bites.\n\n[2] He comes back at you, wild.\n===\ntime: 1');
    expect(await s.anotherTake()).toBe(true);
    expect(shape(s.lastTurn!.beats).slice(0, 5)).toEqual(['action', 'attack', 'n:Your blade bites.', 'attack', 'n:He comes back at you, wild.']);
    // The demo narrator keeps to the parts too.
    await s.combatAct({ type: 'attack', target: 'roth' });
    const told = s.lastTurn!.beats;
    const second = told.findIndex((b, i) => b.type === 'attack' && told.slice(0, i).some((x) => x.type === 'attack'));
    expect(told[second - 1]?.type).toBe('narration');
  });

  it('a round with one card is told as one, as before', async () => {
    const h = rothHere();
    const s = h.session;
    h.referee.push({ ...REF, fight: FIGHT, kind: 'fight', targets: ['roth'] });
    await s.submit('I attack Roth.');
    await s.combatAct({ type: 'defend' });
    const note = s.lastTurn!.engineNote;
    expect(note).not.toMatch(/\[\d\]/);
    expect(note).toContain('Tell this round in two to four sentences');
  });
});
