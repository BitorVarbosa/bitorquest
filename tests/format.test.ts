// The narrator's format as weaker open models write it (Venice, NanoGPT): the reader keeps the story and
// the facts apart whatever the shape of the line between them.
import { describe, expect, it } from 'vitest';
import { parseReply, storyTextSoFar } from '../src/game/llm/parse';
import { shortManner } from '../src/game/llm/speech';

describe('the line between story and facts', () => {
  it('reads a separator written at the end of a line of story, with the facts run together after it', () => {
    // As the owner saw it on screen: "…anger. === time: 0 bond: ella_vess | no bond | -> | You".
    const r = parseReply('Ella stumbles forward, her face flushed and her eyes filled with a mix of pain and anger. === time: 0 bond: ella_vess | small | + | You caught her.');
    expect(r.parts).toEqual([{ type: 'narration', text: 'Ella stumbles forward, her face flushed and her eyes filled with a mix of pain and anger.' }]);
    expect(r.flags.minutes).toBe(0);
    expect(r.flags.bonds).toEqual([{ who: 'ella_vess', tier: 'small', value: 'touches', text: 'You caught her.' }]);
  });

  it('reads a separator at the end of a line, with the facts on the lines below and no blank line', () => {
    const r = parseReply('She stumbles forward. ===\ntime: 0\nbond: ella_vess | no bond | -> | You\nsuggest: Help her | Leave');
    expect(r.parts.map((p) => p.text)).toEqual(['She stumbles forward.']);
    expect(r.flags.minutes).toBe(0);
    expect(r.flags.bonds).toEqual([]); // "no bond" is not a tier: ignored, as before
    expect(r.flags.suggestions).toEqual(['Help her', 'Leave']);
  });

  it('finds facts written with no separator at all, at the very end', () => {
    const r = parseReply('You wait by the door.\n\nNobody comes.\ntime: 30\nmet: mira\nend: scene');
    expect(r.parts.map((p) => p.text)).toEqual(['You wait by the door.', 'Nobody comes.']);
    expect(r.flags.minutes).toBe(30);
    expect(r.flags.met).toEqual(['mira']);
    expect(r.flags.endScene).toBe(true);
  });

  it('reads facts with bullets and bold keys', () => {
    const r = parseReply('Quiet.\n===\n- **time:** 5\n* **met**: mira\n**suggest: Wait | Go**');
    expect(r.flags.minutes).toBe(5);
    expect(r.flags.met).toEqual(['mira']);
    expect(r.flags.suggestions[0]).toBe('Wait');
  });

  it('takes facts written at the end without a separator out of the story', () => {
    const r = parseReply('You nod.\n\ntime: 2\nattitude: mira | warm | you listened');
    expect(r.parts.map((p) => p.text)).toEqual(['You nod.']);
    expect(r.flags.attitudes).toEqual([{ who: 'mira', attitude: 'warm', why: 'you listened' }]);
  });

  it('keeps a reply written as the contract asks exactly as before', () => {
    const reply = 'Rain on the canal.\n\n@mira (low): "He\'s checking couriers."\n\nYou wait.\n===\ntime: 10\nmove: canal_bridge';
    const r = parseReply(reply);
    expect(r.parts).toEqual([
      { type: 'narration', text: 'Rain on the canal.' },
      { type: 'say', tag: 'mira', manner: 'low', text: 'He\'s checking couriers.' },
      { type: 'narration', text: 'You wait.' },
    ]);
    expect(r.flags.minutes).toBe(10);
    expect(r.flags.moveTo).toBe('canal_bridge');
  });

  it('reads a spoken line whose manner runs long; the bubble shortens it when it draws it', () => {
    // As the owner saw it, shown raw as narration because the manner was over 60 characters.
    const r = parseReply('@Cart-man (and now he is careful, because this is his own trade being talked about): "Your barrels, is what. Good staves, hoops set true, on time."');
    expect(r.parts).toHaveLength(1);
    const say = r.parts[0]!;
    expect(say.type).toBe('say');
    if (say.type !== 'say') return;
    expect(say.tag).toBe('Cart-man');
    expect(say.text).toBe('Your barrels, is what. Good staves, hoops set true, on time.');
    expect(say.manner).toBe('and now he is careful, because this is his own trade being talked about'); // kept whole
    expect(shortManner(say.manner!)).toBe('and now he is careful, because this is his own…');
  });

  it('splits facts only on the separator’s own line: a fact’s words may hold a key and a colon', () => {
    const r = parseReply('You nod.\n===\nthread: letter | clue | The courier said what was lost: the sealed letter\ngained: a lantern | bought at the stall');
    expect(r.flags.threads).toEqual([{ id: 'letter', op: 'clue', text: 'The courier said what was lost: the sealed letter' }]);
    expect(r.flags.lost).toEqual([]);
    expect(r.flags.gained).toEqual([{ name: 'a lantern', text: 'bought at the stall' }]);
  });

  it('keeps story paragraphs that only look like facts', () => {
    const r = parseReply('A notice is nailed to the post.\n\nLost: one grey mare, answers to Ash.\n\nYou read it twice.\n===\ntime: 1');
    expect(r.parts.map((p) => p.text)).toEqual(['A notice is nailed to the post.', 'Lost: one grey mare, answers to Ash.', 'You read it twice.']);
    expect(r.flags.lost).toEqual([]);
  });

  it('keeps a last line that starts like a fact but is story, when no separator came (a narrator’s answer outside the story)', () => {
    const text = 'It is the second day of the festival.\nTime: a little after noon, by the bells.';
    expect(storyTextSoFar(text)).toBe(text);
    expect(parseReply(text).flags.minutes).toBeNull();
  });

  it('reads speaker tags wrapped in bold', () => {
    const r = parseReply('Rain.\n**@mira:** "Wait."\n@**tobin** (quietly): "Why?"\n**@roth (dry):** "Because."');
    expect(r.parts.map((p) => (p.type === 'say' ? `${p.tag}|${p.manner ?? ''}|${p.text}` : p.text))).toEqual(['Rain.', 'mira||Wait.', 'tobin|quietly|Why?', 'roth|dry|Because.']);
  });

  it('holds back the separator and the facts while a reply is still arriving', () => {
    expect(storyTextSoFar('You wait. ==')).toBe('You wait.');
    expect(storyTextSoFar('You wait. === time: 0 bo')).toBe('You wait.');
    expect(storyTextSoFar('You wait.\ntime: 5')).toBe('You wait.');
    expect(storyTextSoFar('You wait.\n\nMore.\n===\ntime: 1')).toBe('You wait.\n\nMore.');
  });
});
