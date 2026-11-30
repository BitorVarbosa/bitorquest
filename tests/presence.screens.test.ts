// The play screen with people the story brought in or made for the scene, and with lines kept before
// speakers were resolved. The real components are rendered on the server (react-dom/server), with the
// app, the router and the shell stubbed.
import { describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ app: null as unknown, query: '' }));
vi.mock('../src/app/app', () => ({ useApp: () => holder.app, app: {} }));
vi.mock('../src/app/files', () => ({ downloadBook: async () => true, downloadStory: async () => true }));
vi.mock('../src/app/router', () => ({ href: (x: string) => `#/${x}`, go: () => {}, useRoute: () => ({ path: 'play', query: new URLSearchParams(holder.query) }) }));
vi.mock('../src/app/Shell', () => ({ useShell: () => {}, TopBar: ({ end }: { end?: unknown }) => end ?? null, Nav: () => null, StoryMenu: () => null, StoryPage: () => null }));

import { createElement as h, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TurnView, type Pickable } from '../src/app/components/PlayLog';
import { FactSheet, type Picked } from '../src/app/components/Tools';
import { Play } from '../src/app/screens/Play';
import { storyBook } from '../src/game/book';
import type { Session } from '../src/game/session';
import type { Beat, Story, Turn } from '../src/game/types';
import { harness } from './helpers';

type Say = Extract<Beat, { type: 'say' }>;

function fakeApp(session: Session) {
  return {
    session, usingDemo: true, settings: { throwDice: false, diceAnimation: false, dailyCap: 5 }, spentToday: () => 0,
    setSettings: () => {}, reclaimStory: async () => {}, models: () => ({ narrator: 'claude-sonnet-5-5' }), template: () => null,
  };
}

/** Every element in a tree of nodes, depth first. */
function elements(node: ReactNode, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, out); return out; }
  if (!isValidElement(node)) return out;
  out.push(node);
  elements((node.props as { children?: ReactNode }).children, out);
  return out;
}

/** What a press on each spoken line of a turn hands to the screen. */
function pickedLines(turn: Turn, story: Story): Picked[] {
  const got: Picked[] = [];
  const pick: Pickable = { at: null, on: (i, text, who, said) => { got.push({ n: turn.n, i, text, who, ...(said !== undefined ? { said } : {}) }); }, bar: null };
  for (const el of elements(TurnView({ turn, story, shown: Infinity, pick }) as ReactElement)) (el.props as { onPick?: () => void }).onPick?.();
  return got;
}

const sheet = (s: Session, picked: Picked) => renderToStaticMarkup(h(FactSheet, { session: s, picked, mode: 'keep', onClose: () => {} }));

describe('keeping a spoken line as true', () => {
  it('guesses the story for a line of someone made for the scene, not a person whose name is inside theirs', async () => {
    const hh = harness();
    const s = hh.session;
    holder.app = fakeApp(s);
    hh.narrator.push('A courier from the coast steps up.\n\n@mirall_quillhaven: "Watch your step."\n===\ntime: 1');
    await s.submit('I look around.');
    const [picked] = pickedLines(s.lastTurn!, s.story);
    expect(picked!.text).toBe('Mirall Quillhaven: “Watch your step.”');
    expect(sheet(s, picked!)).toContain('Sent with every scene of the story.');
  });

  it('guesses the person a made speaker’s words are about', async () => {
    const hh = harness();
    const s = hh.session;
    holder.app = fakeApp(s);
    hh.narrator.push('@porter: "Mira’s boat left at dawn."\n===\ntime: 1');
    await s.submit('I look around.');
    const [picked] = pickedLines(s.lastTurn!, s.story);
    expect(sheet(s, picked!)).toContain('Sent whenever Mira is in the scene.');
  });
});

describe('a story saved before speakers were resolved', () => {
  const oldTurn = (you: string): Turn => ({
    n: 1, input: '', to: null, clock: { day: 1, minute: 600 }, userText: '', engineNote: '', reply: '', usage: [], cost: 0, suggestions: [], groups: [0],
    beats: [
      { type: 'say', who: '', name: 'mirall_quillhaven', manner: null, text: 'You came in person.' },
      { type: 'say', who: '', name: you, manner: null, text: 'And I will again.' },
      { type: 'say', who: '', name: 'you', manner: null, text: 'I did.' },
    ],
  } as unknown as Turn);

  it('shows each speaker by name, and a press on the line keeps that name, not the tag', () => {
    const s = harness().session;
    holder.app = fakeApp(s);
    const you = s.story.protagonist.name;
    const turn = oldTurn(you);
    const html = renderToStaticMarkup(h(TurnView, { turn, story: s.story, shown: Infinity }));
    expect(html).toContain('<b class="say-n">Mirall Quillhaven</b>');
    expect(html.match(/<span class="you">You<\/span>/g)).toHaveLength(2);
    expect(pickedLines(turn, s.story).map((p) => p.text)).toEqual(['Mirall Quillhaven: “You came in person.”', `${you}: “And I will again.”`, `${you}: “I did.”`]);
  });

  it('names the protagonist’s old lines in the book as the log does', () => {
    const s = harness().session;
    s.scene.turns.push(oldTurn(s.story.protagonist.name));
    expect(storyBook(s.story, [], { now: 0 })).toContain(`<b>${s.story.protagonist.name}</b> “I did.”`);
  });
});

describe('the people here', () => {
  it('offers Talk, named for the person, to someone made for the scene, on the phone and on a wide screen', async () => {
    const hh = harness();
    const s = hh.session;
    holder.app = fakeApp(s);
    hh.narrator.push('@porter: "Watch your step, courier."\n===\ntime: 1');
    await s.submit('I look around.');
    const html = renderToStaticMarkup(h(Play));
    const card = /<article class="person ">(?:(?!<\/article>).)*?Porter.*?<\/article>/.exec(html)?.[0] ?? '';
    expect(card).toContain('class="btn talk-sm" aria-label="Talk to Porter"'); // the phone's button
    expect(card).toContain('class="link foot-talk" aria-label="Talk to Porter"'); // the wide screen's
    expect(card).not.toContain('>Profile<'); // no card to open
  });

  it('never points To at someone new because a person of the same name was chosen in an earlier scene', async () => {
    const hh = harness();
    const s = hh.session;
    holder.app = fakeApp(s);
    hh.narrator.push('@porter: "Watch your step, courier."\n===\ntime: 1');
    await s.submit('I look around.');
    const first = s.lastTurn!.beats.find((b): b is Say => b.type === 'say')!.who;
    holder.query = `to=${first}`;
    try {
      expect(renderToStaticMarkup(h(Play))).toContain('aria-label="Speaking to Porter. Change who you speak to"');
      hh.narrator.push('The day ends.\n===\ntime: 400\nend: scene');
      await s.submit('I rest.');
      hh.narrator.push('Another porter, younger, eyes your bag.\n\n@porter: "Carry that for you?"\n===\ntime: 1');
      await s.submit('I walk on.');
      const second = s.lastTurn!.beats.find((b): b is Say => b.type === 'say')!.who;
      expect(second).not.toBe(first);
      expect(renderToStaticMarkup(h(Play))).not.toContain('Speaking to Porter');
    } finally {
      holder.query = '';
    }
  });

  it('shows who the reply brought in only once their line is read', async () => {
    const hh = harness({ paging: true });
    const s = hh.session;
    holder.app = fakeApp(s);
    const long = 'The market is loud with gulls and hawkers, and the smell of tar and fish hangs over the stalls in the morning heat. '.repeat(3).trim();
    hh.narrator.push(`${long}\n\n${long}\n\n@woman_with_laundry: "They took the boy at dawn."\n===\ntime: 1`);
    await s.submit('I look around.');
    expect(s.unread).toBeGreaterThan(0);
    let html = renderToStaticMarkup(h(Play));
    expect(html).not.toContain('They took the boy at dawn.'); // still behind Continue
    expect(html).not.toContain('Woman With Laundry');
    while (s.unread > 0) s.continueReading();
    html = renderToStaticMarkup(h(Play));
    expect(html).toContain('They took the boy at dawn.');
    expect(html).toContain('aria-label="Talk to Woman With Laundry"');
  });
});
