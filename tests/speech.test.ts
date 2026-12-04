// Speech written as prose by open models, read back as spoken lines (speech.ts). Every paragraph here was
// written by a model in play: the owner's screenshots, and live runs on Venice (Venice Role Play Uncensored,
// Gemma 4 Uncensored) on 2026-11-30.
import { describe, expect, it } from 'vitest';
import { parseReply, parseStory, type StoryPart } from '../src/game/llm/parse';
import type { SpeechContext } from '../src/game/llm/speech';

const NAMES = ['Mira', 'Tobin', 'Captain Roth', 'Roth', 'Fry cook', 'Lantern seller', 'Watchmen', 'Keth daughter of Mor', 'Keth', 'Ordo Vane', 'Ordo', 'Serra'];
const ctx = (lastSpeaker: string | null = null, lang: 'en' | 'pt' = 'en'): SpeechContext => ({ lang, names: NAMES, lastSpeaker });

/** Parts written compactly: "N: text" for narration, "tag (manner): “spoken” (gesture) “spoken”" for a line, "?" for a guessed speaker. */
const show = (parts: StoryPart[]): string[] => parts.map((p) => (p.type === 'narration'
  ? `N: ${p.text}`
  : `${p.guess ? '?' : ''}${p.tag}${p.manner ? ` (${p.manner})` : ''}: ${(p.segs ?? [p.text]).map((s, i) => (i % 2 === 0 ? (s ? `“${s}”` : '') : `(${s})`)).filter(Boolean).join(' ')}`));

describe('speech written as prose', () => {
  it('reads the owner’s phone screenshot: the protagonist’s question and the answer', () => {
    const text = 'You step closer to Ordo, your eyes narrowing. "How do you know about my secret?" you ask, your voice low and guarded.\n\n'
      + 'Ordo smirks, pushing off the wall and stepping closer to you. "Let\'s just say I have my ways," he says, his voice smooth and confident. "I know you\'ve been training in secret, Aya. And I know you\'re good."';
    expect(show(parseStory(text, ctx('ordo')))).toEqual([
      'N: You step closer to Ordo, your eyes narrowing.',
      'you (your voice low and guarded): “How do you know about my secret?”',
      'N: Ordo smirks, pushing off the wall and stepping closer to you.',
      'Ordo (his voice smooth and confident): “Let\'s just say I have my ways. I know you\'ve been training in secret, Aya. And I know you\'re good.”',
    ]);
  });

  it('gives a line that opens with the quote to whoever spoke last, marked as a guess (the owner’s second screenshot)', () => {
    const text = '"It does now, since you\'re asking in person." She taps the page with one finger. "The raiders hit a grain convoy on the moor road nine days ago."';
    expect(show(parseStory(text, ctx('mirall_quillhaven')))).toEqual([
      '?mirall_quillhaven: “It does now, since you\'re asking in person.” (She taps the page with one finger.) “The raiders hit a grain convoy on the moor road nine days ago.”',
    ]);
  });

  it('finds a speaker the story does not know by the verb after the quote (the owner’s third screenshot)', () => {
    const text = '"There were men in the village asking after you," Serra adds, quieter, pulling bowls down from the shelf. "Grey cloaks."';
    expect(show(parseStory(text, ctx(null)))).toEqual(['Serra (quieter, pulling bowls down from the shelf): “There were men in the village asking after you. Grey cloaks.”']);
    // A name nobody knows is taken only next to a verb of speech.
    expect(show(parseStory('"There were men asking after you," Bellamy adds. "Grey cloaks."', { ...ctx(null), names: [] }))).toEqual(['Bellamy: “There were men asking after you. Grey cloaks.”']);
  });

  it('reads Venice Role Play’s usual paragraph: who acts, then what they say, with "she says" taken out of the bubble', () => {
    const parts = parseStory('Mira looks around the Lantern Market, her eyes sharp. "Too many people," she says. "Too many ways to get lost."', ctx());
    expect(show(parts)).toEqual(['N: Mira looks around the Lantern Market, her eyes sharp.', 'Mira: “Too many people. Too many ways to get lost.”']);
    // The narration before the line is its lead: a page never ends between them.
    expect(parts[0]).toMatchObject({ type: 'narration', lead: true });
  });

  it('keeps how the words are said as the manner', () => {
    expect(show(parseStory('Tobin leans in. "I heard the Watch talking," he whispers. "They want a courier."', ctx()))).toEqual(['N: Tobin leans in.', 'Tobin (whispers): “I heard the Watch talking. They want a courier.”']);
    expect(show(parseStory('"Well," she says, "I suppose we could."', ctx('mira')))).toEqual(['?mira: “Well, I suppose we could.”']);
  });

  it('carries "she" over from the paragraph before', () => {
    const text = 'Mira shakes her head. "Too risky."\n\nShe glances at Tobin, who is fiddling with his tools. "Do you have any ideas, Tobin?"';
    expect(show(parseStory(text, ctx()))).toEqual([
      'N: Mira shakes her head.', 'Mira: “Too risky.”',
      'N: She glances at Tobin, who is fiddling with his tools.', 'Mira: “Do you have any ideas, Tobin?”',
    ]);
  });

  it('names bystanders by the words the narration uses for them', () => {
    const text = 'The woman looks at you suspiciously. "Why do you want to know?" she asks.\n\n'
      + 'Before you can answer, a Watchman approaches the stall. "What\'s going on here?" he asks, eyeing you and the stall keeper.\n\n'
      + 'The stall keeper quickly shakes her head. "Nothing, sir. Just a customer asking about the Watch."\n\n'
      + 'The young man in the alleyway eyes you warily. "I might know something," he says.\n\n'
      + '"Thief!" someone shouts from the crowd.';
    expect(show(parseStory(text, ctx())).filter((s) => !s.startsWith('N:'))).toEqual([
      'woman: “Why do you want to know?”',
      'Watchman (eyeing you and the stall keeper): “What\'s going on here?”',
      'stall keeper: “Nothing, sir. Just a customer asking about the Watch.”',
      'young man: “I might know something.”',
      'Someone (shouts from the crowd): “Thief!”',
    ]);
  });

  it('gives a paragraph one speaker: what happens between the words stays in the line, and two named speakers leave it as written', () => {
    // As a novel does, a new speaker gets a new paragraph: "A few fish-sellers push past you." is not a speaker.
    expect(show(parseStory('Mira leans in. "Busy." A few shouting fish-sellers push past you. "Nobody here owns anything."', ctx()))).toEqual([
      'N: Mira leans in.', 'Mira: “Busy.” (A few shouting fish-sellers push past you.) “Nobody here owns anything.”',
    ]);
    for (const text of ['"Too risky," Mira says. "Then what?" Tobin asks.', '"Too risky," she says. Tobin asks, "Then what?"']) {
      expect(show(parseStory(text, ctx('mira')))).toEqual([`N: ${text}`]);
    }
  });

  it('leaves a "she" alone when the sentence before it names two people', () => {
    const text = 'Tobin looks at Mira. "What now?" she asks.';
    expect(show(parseStory(text, ctx()))).toEqual([`N: ${text}`]);
  });

  it('gives a "she" after "You turn to Mira" to Mira, and never to the protagonist', () => {
    expect(show(parseStory('You turn to Mira. "Fine," she says.', ctx()))).toEqual(['N: You turn to Mira.', 'mira: “Fine.”']);
    // "Her" is whoever the story was about: a guess, which moves nobody; with nobody before, left as written.
    expect(show(parseStory('You turn to her. "Fine," she says.', ctx('mira')))).toEqual(['N: You turn to her.', '?mira: “Fine.”']);
    expect(show(parseStory('You turn to her. "Fine," she says.', ctx(null)))).toEqual(['N: You turn to her. "Fine," she says.']);
  });

  it('reads "he" at the head of the lead as the one who speaks, whoever he looks at (Venice Role Play, live)', () => {
    const text = 'Tobin rubs his neck.\n\nHe glances at Mira, who is watching the Watchmen closely. "They think it\'s a courier."';
    expect(show(parseStory(text, ctx())).at(-1)).toBe('Tobin: “They think it\'s a courier.”');
    expect(show(parseStory('She nods towards Captain Roth, who is watching the search. "That one knows more than he\'s saying."', ctx('mira'))).at(-1)).toBe('?mira: “That one knows more than he\'s saying.”');
    // A "she" after a sentence that brings in two people could be either of them.
    expect(show(parseStory('Tobin looks at Mira. She frowns. "Go."', ctx()))).toEqual(['N: Tobin looks at Mira. She frowns. "Go."']);
  });

  it('never carries "she" over from a line the protagonist spoke, whatever name it was tagged with', () => {
    const text = '@Aren: "Let\'s go."\n\n"Not yet," she says.';
    expect(show(parseStory(text, { ...ctx(null), you: ['Aren'] }))).toEqual(['Aren: “Let\'s go.”', 'N: "Not yet," she says.']);
    expect(show(parseStory(text, { ...ctx('mira'), you: ['Aren'] }))).toEqual(['Aren: “Let\'s go.”', '?mira: “Not yet.”']);
  });

  it('leaves a paragraph as written when someone else acts between the words', () => {
    expect(show(parseStory('Mira leans in. "Busy." Tobin shakes his head. "Nobody here."', ctx()))).toEqual(['N: Mira leans in. "Busy." Tobin shakes his head. "Nobody here."']);
    expect(show(parseStory('Mira leans in. "Busy." She shrugs. "Nobody here."', ctx()))).toEqual(['N: Mira leans in.', 'Mira: “Busy.” (She shrugs.) “Nobody here.”']);
  });

  it('loses no words: a second "she adds", or a long phrase after "says", stays in the line', () => {
    expect(show(parseStory('"Wait," she says quietly. "Not yet," she adds, glancing at the door.', ctx('mira')))).toEqual(['?mira (quietly): “Wait. Not yet,” (she adds, glancing at the door.)']);
    const long = '"Go," Mira says, and then she turns away from the window to look out at the harbor where the boats are.';
    expect(show(parseStory(long, ctx()))).toEqual(['Mira: “Go,” (Mira says, and then she turns away from the window to look out at the harbor where the boats are.)']);
  });

  it('keeps the sentences before the one that runs into the words as narration', () => {
    expect(show(parseStory('The rain stops. Mira looks up and says "Go now."', ctx()))).toEqual(['N: The rain stops.', 'Mira: (Mira looks up and says) “Go now.”']);
  });

  it('keeps the words after a line that are not about its speaker as narration', () => {
    expect(show(parseStory('Keth leans in. "Be careful." The fire cracks behind her and the room goes quiet.', ctx()))).toEqual([
      'N: Keth leans in.', 'Keth: “Be careful.”', 'N: The fire cracks behind her and the room goes quiet.',
    ]);
  });

  it('reads Portuguese', () => {
    const text = 'Tobin morde o lábio, parecendo indeciso. "Bem... eu ouvi meu mestre falando com alguém sobre uma carta."\n\n'
      + 'Você se vira para Mira e agradece pela informação. "O que você acha? Devemos sair antes que a Guarda volte?"\n\n'
      + '"Fique calmo," diz Mira. "Temos um plano."';
    expect(show(parseStory(text, ctx(null, 'pt')))).toEqual([
      'N: Tobin morde o lábio, parecendo indeciso.', 'Tobin: “Bem... eu ouvi meu mestre falando com alguém sobre uma carta.”',
      'N: Você se vira para Mira e agradece pela informação.', 'you: “O que você acha? Devemos sair antes que a Guarda volte?”',
      'Mira: “Fique calmo. Temos um plano.”',
    ]);
  });

  it('leaves quotes that are not speech alone', () => {
    const cases = [
      'Keth catches your eye and shakes her head slightly, as if to say "don\'t bother." She\'s right, of course.',
      'The sign over the door reads "Closed for the season."',
      'They call the inn "the Drowned Rat" for a reason.',
      'A tavern called "The Anchor" stands at the corner.',
      // Words that are read or remembered, not spoken in the scene.
      'The note says only: "Midnight. The mill."',
      'You remember your father\'s words: "Never trust a man who counts twice."',
      'Mira\'s letter is short. "Do not wait for me."',
      'Você se lembra das palavras do seu pai: "Nunca confie em quem conta duas vezes."',
      'You think, "This is a trap."',
      'Hask\'s last words to you were "no questions asked," and you have asked none.',
      'Your own words from the guild hall come back to you: "The letter always arrives."',
    ];
    for (const text of cases) expect(show(parseStory(text, ctx('mira')))).toEqual([`N: ${text}`]);
  });

  it('leaves speech alone when nobody can be named as its speaker', () => {
    expect(show(parseStory('"Who goes there?"', ctx(null)))).toEqual(['N: "Who goes there?"']);
  });

  it('gives a quote with nobody named to the protagonist when it mostly repeats what the player typed', () => {
    const said = 'I say to everyone here: "We leave at dawn. Anyone who wants to come, be ready."';
    expect(show(parseStory('"You heard me. We leave at dawn. Anyone who wants to come, be ready."', { ...ctx('mira'), said }))).toEqual(['you: “You heard me. We leave at dawn. Anyone who wants to come, be ready.”']);
    expect(show(parseStory('"Don\'t worry about the letter. Just be ready at dawn."', { ...ctx('mira'), said }))).toEqual(['N: "Don\'t worry about the letter. Just be ready at dawn."']);
    // An answer made of a few of the player's words is still the answer: the words must be mostly the same both ways.
    const asked = 'I ask the porter whether the bridge to the old mill is closed tonight because of the storm';
    expect(show(parseStory('"The bridge is closed."', { ...ctx(null), said: asked }))).toEqual(['N: "The bridge is closed."']);
  });

  it('changes nothing in a reply written as the contract asks', () => {
    const reply = 'Rain on the canal.\n\n@mira (low): "He\'s checking couriers." A glance at the gate. "Go."\n\n@Lantern seller: “Two coppers.”\n\nYou wait.\n===\ntime: 10';
    expect(parseReply(reply, ctx()).parts).toEqual(parseReply(reply).parts);
  });
});

describe('"she" and "he" (decision 127)', () => {
  /** As the session gives it (speechPronouns): Roth's card says "his glove"; Mira's never says. Corin Corder is a carter whose card says "he". */
  const PRONOUNS = { roth: 'he', 'captain roth': 'he', tobin: 'he', 'corin corder': 'he', corin: 'he' } as const;
  const gctx = (lastSpeaker: string | null = null): SpeechContext => ({ ...ctx(lastSpeaker), names: [...NAMES, 'Corin Corder', 'Corin'], pronouns: PRONOUNS });

  it('never gives a woman’s first words to the man who spoke last (the owner’s screenshot, DeepSeek on Venice)', () => {
    const text = 'You say it flat, and you tell her the hatchet.\n\n'
      + 'She looks down at the man in the ruts a long while. Then she sets the hatchet on the boards, blade turned from her, and puts both hands on her knees.\n\n'
      + '"Mab. That\'s my name. He was Corin," she says, quiet, cracked.';
    // Before, the line was his, under his name. Now it is left as written.
    expect(show(parseStory(text, gctx('corin_corder'))).at(-1)).toBe('N: "Mab. That\'s my name. He was Corin," she says, quiet, cracked.');
    // When nothing says he is a "he", it is his as before: the session then reads the line's own words (speakers.ts, lineSpeaker).
    expect(show(parseStory(text, ctx('corin_corder'))).at(-1)).toBe('?corin_corder (quiet, cracked): “Mab. That\'s my name. He was Corin.”');
  });

  it('gives "she" only to someone it can be, and "they" to anyone', () => {
    expect(show(parseStory('Tobin shrugs. "Fine," she says.', gctx()))).toEqual(['N: Tobin shrugs. "Fine," she says.']);
    expect(show(parseStory('Tobin shrugs. "Fine," he says.', gctx()))).toEqual(['N: Tobin shrugs.', 'Tobin: “Fine.”']);
    expect(show(parseStory('Tobin shrugs. "Fine," they say.', gctx()))).toEqual(['N: Tobin shrugs.', 'Tobin: “Fine.”']);
    // Someone nothing is known of may be either.
    expect(show(parseStory('Mira shrugs. "Fine," she says.', gctx()))).toEqual(['N: Mira shrugs.', 'Mira: “Fine.”']);
    // A noun phrase says it by itself.
    const man = 'The young man in the alleyway eyes you warily. "I might know something," she says.';
    expect(show(parseStory(man, gctx()))).toEqual([`N: ${man}`]);
    // As before, for whoever spoke last.
    expect(show(parseStory('"Stand where you are," he says.', gctx('corin_corder')))).toEqual(['?corin_corder: “Stand where you are.”']);
    expect(show(parseStory('"Stand where you are," she says.', gctx('corin_corder')))).toEqual(['N: "Stand where you are," she says.']);
  });

  it('reads a "he" between a woman’s words as someone else: two speakers, left as written', () => {
    const pronouns = { ...PRONOUNS, mira: 'she' } as const;
    expect(show(parseStory('Mira leans in. "Busy." He shrugs. "Nobody here."', { ...gctx(), pronouns }))).toEqual(['N: Mira leans in. "Busy." He shrugs. "Nobody here."']);
    expect(show(parseStory('Mira leans in. "Busy." She shrugs. "Nobody here."', { ...gctx(), pronouns }))).toEqual(['N: Mira leans in.', 'Mira: “Busy.” (She shrugs.) “Nobody here.”']);
    // After her last words, his gesture is narration, not hers.
    expect(show(parseStory('Mira leans in. "Busy." He shrugs.', { ...gctx(), pronouns }))).toEqual(['N: Mira leans in.', 'Mira: “Busy.”', 'N: He shrugs.']);
  });
});
