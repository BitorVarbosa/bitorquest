// Decision 118: what someone has on for now (a suit for the gala, armour, a disguise) is kept apart from their look. The
// scene's own text carries a change until the scene ends; then the scribe says what each person wears now, or that they
// are back in their usual clothes, and every later card and the YOU line say it.
// Decision 119: what the protagonist asks someone to remember is recorded beyond the scribe's four events, and weighed
// above other memories on that person's card while it is fresh.
import { describe, expect, it } from 'vitest';
import { memoriesFor, personCard, protagonistCard, wearingLine } from '../src/game/cards';
import { scribeRequest } from '../src/game/llm/requests';
import { currentScene } from '../src/game/story';
import { BALANCED, harness } from './helpers';

const SCRIBE = { summary: 'You were there.', story_so_far: '', events: [], attitudes: [], people: [], fronts: [], looks: [], dress: [], remember: [], chapter: null };
const ends = (story: string, ...facts: string[]) => `${story}\n===\n${facts.join('\n')}`;
const NO_HINTS = { you: 'You', input: '', place: '', opening: false, outcome: null, checkLabel: null, cast: [], exits: [], abilities: [], attemptable: [], teachable: [], threads: [], contest: null, carrying: [], money: [], fight: null, fightOver: null, moment: null, movedTo: null, held: null, aside: false, clarified: false, turn: 0 };

describe('what someone wears now', () => {
  it('is kept from the scribe at the scene\'s end, apart from the look, and said on cards and the YOU line', async () => {
    const h = harness();
    const s = h.session;
    const look = s.story.protagonist.look;
    const day = s.story.clock.day;
    h.scribe.push({ ...SCRIBE, dress: [{ who: 'you', wearing: 'a borrowed black suit.' }, { who: 'mira', wearing: 'a green evening gown' }] });
    h.narrator.push(ends('You both dress for the gala.', 'end: scene'));
    await s.submit('We dress for the gala.');
    expect(s.story.protagonist.wearing).toEqual({ what: 'a borrowed black suit', since: day });
    expect(s.story.protagonist.look).toBe(look);
    expect(s.story.world.people.mira!.wearing?.what).toBe('a green evening gown');
    expect(protagonistCard(s.story)).toContain(`Wearing now: a borrowed black suit (since day ${day}).`);
    expect(personCard(s.story, s.story.world.people.mira!, currentScene(s.story))).toContain('Wearing now: a green evening gown');
    // The next scene's packet carries it.
    await s.submit('I look around.');
    expect(currentScene(s.story).packet).toContain('Wearing now: a borrowed black suit');
  });

  it('keeps the day it began while the same clothes stay on, and goes when they are back in their usual', async () => {
    const h = harness();
    const s = h.session;
    s.story.protagonist.wearing = { what: 'a borrowed black suit', since: 1 };
    h.scribe.push({ ...SCRIBE, dress: [{ who: 'you', wearing: 'a borrowed black suit' }] });
    h.narrator.push(ends('The gala goes on.', 'end: scene'));
    await s.submit('I dance.');
    expect(s.story.protagonist.wearing).toEqual({ what: 'a borrowed black suit', since: 1 });
    h.scribe.push({ ...SCRIBE, dress: [{ who: 'you', wearing: 'Usual' }] });
    h.narrator.push(ends('You dress as you were.', 'end: scene'));
    await s.submit('I put my own clothes back on.');
    expect(s.story.protagonist.wearing).toBeUndefined();
    expect(wearingLine(s.story.protagonist)).toBe('');
  });

  it('is never kept for someone who was not in the scene', async () => {
    const h = harness();
    const s = h.session;
    const away = Object.values(s.story.world.people).find((p) => !currentScene(s.story).cast.includes(p.id) && p.count === 1)!;
    h.scribe.push({ ...SCRIBE, dress: [{ who: away.id, wearing: 'a disguise' }] });
    h.narrator.push(ends('Night falls.', 'end: scene'));
    await s.submit('I wait.');
    expect(away.wearing).toBeUndefined();
  });

  it('is shown to the scribe after the look, so that it can say when it changes back', () => {
    const h = harness();
    const story = h.session.story;
    story.protagonist.wearing = { what: 'a borrowed black suit', since: 1 };
    const text = JSON.stringify(scribeRequest(story, currentScene(story), BALANCED, NO_HINTS).params.messages);
    expect(text).toMatch(/- \[you\][^\\]*wearing now: a borrowed black suit/);
  });

  it('can be let go between turns, and the narrator is told once', async () => {
    const h = harness();
    const s = h.session;
    s.story.world.people.mira!.wearing = { what: 'a green evening gown', since: 1 };
    expect(s.clearWearing('mira')).toBe(true);
    expect(s.story.world.people.mira!.wearing).toBeUndefined();
    expect(s.clearWearing('mira')).toBe(false);
    await s.submit('I look around.');
    const note = String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);
    expect(note).toContain('described (Mira): back in their usual clothes');
  });
});

describe('asked to remember', () => {
  it('is recorded beyond the four events, for those in the scene, and heads their card', async () => {
    const h = harness();
    const s = h.session;
    const events = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `You did thing ${i}.`, importance: 'changed_something', reach: 'local', actors: [], witnesses: ['mira'] }));
    h.scribe.push({ ...SCRIBE, events: events(4), remember: [{ who: ['mira', 'nobody'], what: 'You asked Mira to remember the password: blue lantern.' }] });
    h.narrator.push(ends('Mira nods.', 'end: scene'));
    await s.submit('Mira, remember this: the password is blue lantern.');
    const asked = s.story.events.filter((e) => e.asked);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.witnesses).toEqual(['mira']);
    expect(s.story.events.filter((e) => e.text.startsWith('You did thing'))).toHaveLength(4);
    const mira = s.story.world.people.mira!;
    expect(memoriesFor(s.story, mira)[0]!.event.text).toBe('You asked Mira to remember the password: blue lantern.');
    expect(personCard(s.story, mira, currentScene(s.story))).toContain('Knows: You asked Mira to remember the password: blue lantern.');
  });

  it('is found by the memory search when the player asks after it', async () => {
    const h = harness();
    const s = h.session;
    h.scribe.push({ ...SCRIBE, remember: [{ who: ['mira'], what: 'You asked Mira to remember the password: blue lantern.' }] });
    h.narrator.push(ends('Mira nods.', 'end: scene'));
    await s.submit('Mira, remember the password is blue lantern.');
    h.referee.push({ fight: null, kind: 'talk', stakes: null, check: null, targets: ['mira'], mentions: [], recall: ['password'], move_to: null, held: null, ability: null, improvise: null, minutes: 1, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false });
    await s.submit('Mira, what was the password?');
    const note = String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);
    expect(note).toContain('blue lantern');
  });
});
