// How a story is told (decision 110): the writing style or a sample's voice, the player's wishes, and what a story
// includes. The same controls where a story begins (the character screen) and in its settings; the world creation
// screen has the wishes alone, as the default for the stories begun in it.
import { useEffect, useRef, useState } from 'react';
import { serviceOf } from '../../game/llm/models';
import { PROSE } from '../../game/llm/prompts';
import { NOTES, SAMPLE, cleanSampleText, sampleTokens, samplesTokens, type LibrarySample, type Notes, type Sample } from '../../game/telling';
import type { StorySettings } from '../../game/types';
import { m, t, tn } from '../../i18n';
import { useApp } from '../app';
import { Icon, Modal } from '../ui';

const PROSE_IDS = ['plain', 'clear', 'literary'] as const;
const VIOLENCE = { mild: m('Mild'), moderate: m('Moderate'), graphic: m('Graphic') } as const;

/** Chips that fill the wishes boxes, as the empty page's do (decision 96): they only fill the box. */
const TELLING_CHIPS = [m('Raw, not poetic'), m('Swearing welcome'), m('Plain words for bodies and sex'), m('Dark humour'), m('Gore when it fits')];
const STORY_CHIPS = [m('A mystery with a twist'), m('Fights from the start'), m('Let me wander'), m('Slow-burn romance'), m('Schemes and politics')];
/** Not offered when the story has no romance, or its hero is under 18. */
const ROMANTIC_CHIPS: readonly string[] = ['Plain words for bodies and sex', 'Slow-burn romance'];

/** What these controls change: a story's settings, or the part of them a story begins with. */
export interface Telling {
  prose: StorySettings['prose'];
  samples?: Sample[];
  notes?: Notes;
  romance: boolean;
  violence: StorySettings['violence'];
  leaveOut: string;
}

/** The writing style as four rows: the three styles, and the voice of samples, from those kept on this device (decisions 110, 120). */
export function ProseRows({ prose, samples = [], onChange, disabled = false }: {
  prose: StorySettings['prose']; samples?: Sample[]; disabled?: boolean;
  onChange: (patch: { prose?: StorySettings['prose']; samples?: Sample[] | undefined; sample?: undefined }) => void;
}) {
  const [picking, setPicking] = useState(false);
  const voiced = samples.length > 0;
  return (
    <div className="stack-s" role="radiogroup" aria-label={t('Writing style')}>
      {PROSE_IDS.map((id) => {
        const on = !voiced && prose === id;
        return (
          <button key={id} type="button" role="radio" aria-checked={on} className={`choice${on ? ' is-on' : ''}`} disabled={disabled} onClick={() => onChange({ prose: id, samples: undefined, sample: undefined })}>
            <span className="dotmark" aria-hidden="true" />
            <span className="grow"><span className="choice-t">{t(PROSE[id].name)}</span><span className="choice-d" style={{ display: 'block' }}>{t(PROSE[id].help)}</span></span>
          </button>
        );
      })}
      <button type="button" role="radio" aria-checked={voiced} className={`choice${voiced ? ' is-on' : ''}`} disabled={disabled} onClick={() => setPicking(true)}>
        <span className="dotmark" aria-hidden="true" />
        <span className="grow">
          <span className="choice-t">{t('From writing samples')}</span>
          <span className="choice-d" style={{ display: 'block' }}>{voiced
            ? `${samples.map((x) => (x.own ? t('A passage of this story') : x.name)).join(' · ')} · ${t('about {n} tokens a turn', { n: samplesTokens(samples) })}`
            : t('The voice of passages you keep: a page of a book you like, or a passage of a story of yours. Up to {n}.', { n: SAMPLE.perStory })}</span>
        </span>
      </button>
      {picking && <SampleSheet current={samples} onPick={(list) => { onChange({ samples: list.length ? list : undefined, sample: undefined }); setPicking(false); }} onClose={() => setPicking(false)} />}
    </div>
  );
}

/**
 * The samples kept on this device, to choose for a story (decision 120): up to three, within one sample's room
 * together, so that several cost a turn what one did. A passage of the story that is in use is listed first. A sample
 * can be kept, changed or let go from here as well.
 */
export function SampleSheet({ current, onPick, onClose }: { current: Sample[]; onPick: (samples: Sample[]) => void; onClose: () => void }) {
  const a = useApp();
  const [chosen, setChosen] = useState<Sample[]>(current);
  const [form, setForm] = useState<LibrarySample | 'new' | null>(a.samples.length === 0 && current.length === 0 ? 'new' : null);
  const used = chosen.reduce((n, x) => n + x.text.length, 0);
  const isOn = (text: string) => chosen.some((x) => x.text === text);
  const fits = (text: string) => chosen.length < SAMPLE.perStory && used + text.length <= SAMPLE.chars;
  const toggle = (x: Sample) => setChosen((cur) => (cur.some((y) => y.text === x.text) ? cur.filter((y) => y.text !== x.text) : [...cur, x]));
  const own = current.filter((x) => x.own);
  if (form) {
    const editing = form === 'new' ? undefined : form;
    return (
      <Modal title={editing ? t('Change a writing sample') : t('Keep a writing sample')} onClose={onClose}>
        <SampleForm initial={editing} onCancel={a.samples.length || current.length ? () => setForm(null) : onClose} onSaved={(entry) => {
          const made: Sample = { name: entry.name, text: entry.text, own: false };
          // A sample changed while chosen stays chosen; a new one is chosen when there is room for it.
          if (editing) setChosen((cur) => cur.map((y) => (!y.own && y.text === editing.text ? made : y)));
          else if (fits(entry.text)) setChosen((cur) => [...cur, made]);
          setForm(null);
        }} />
      </Modal>
    );
  }
  return (
    <Modal title={t('Write in the voice of samples')} onClose={onClose} foot={
      <button type="button" className="btn btn-primary" onClick={() => onPick(chosen)}><Icon name="check" size={18} />{chosen.length ? tn(chosen.length, 'Use this sample', 'Use these {n} samples') : t('Use no sample')}</button>
    }>
      <p className="help">{t('The narrator takes the voice of the passages, their words, rhythm and humour, and nothing else: none of their people, places or events. Your story stays in the second person and the present tense.')}</p>
      <p className="help">{t('Up to {n} samples, {max} characters together: {used} chosen.', { n: SAMPLE.perStory, max: SAMPLE.chars, used })} {t('Adds about {n} tokens to every turn: read from the cache on Claude, paid in full on Venice and NanoGPT.', { n: samplesTokens(chosen) })}</p>
      <ul className="sample-list" aria-label={t('Writing samples')}>
        {own.map((x) => (
          <li key={x.text}>
            <SampleChoice on={isOn(x.text)} can={isOn(x.text) || fits(x.text)} name={t('A passage of this story')} text={x.text} onClick={() => toggle(x)} />
          </li>
        ))}
        {a.samples.map((x) => (
          <li key={x.id}>
            <SampleChoice on={isOn(x.text)} can={isOn(x.text) || fits(x.text)} name={x.name} text={x.text} onClick={() => toggle({ name: x.name, text: x.text, own: false })} />
            <button type="button" className="ib" onClick={() => setForm(x)} aria-label={t('Change this sample')}><Icon name="edit" size={16} /></button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-fit" onClick={() => setForm('new')}><Icon name="plus" size={16} />{t('Add a sample')}</button>
      <p className="help">{t('Kept on this device only. A world you share never carries them.')}</p>
    </Modal>
  );
}

/** One sample in the list, chosen or not. One that would not fit with those chosen says so, and cannot be chosen until room is made. */
function SampleChoice({ on, can, name, text, onClick }: { on: boolean; can: boolean; name: string; text: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} disabled={!can} className={`row grow${on ? ' is-on' : ''}`} onClick={onClick}>
      <span className={`tickmark${on ? ' is-on' : ''}`} aria-hidden="true">{on && <Icon name="check" size={14} strong />}</span>
      <span className="grow"><span className="row-t">{name}</span><span className="row-s cut">{can ? text.split('\n')[0] : t('No room for it with those chosen: {n} characters', { n: text.length })}</span></span>
    </button>
  );
}

/** A writing sample to keep on this device, new or changed: its name and the passage (decisions 110, 120). */
export function SampleForm({ initial, onSaved, onCancel }: { initial?: LibrarySample; onSaved: (entry: LibrarySample) => void; onCancel?: () => void }) {
  const a = useApp();
  const [name, setName] = useState(initial?.name ?? '');
  const [text, setText] = useState(initial?.text ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const kept = cleanSampleText(text);
  const save = () => {
    const entry = initial ? a.updateSample(initial.id, name, text) : a.addSample(name, text);
    if (!entry) { setProblem(t('A sample needs a few sentences at least: the narrator takes its voice from them.')); return; }
    onSaved(entry);
  };
  return (
    <div className="stack">
      <div className="f">
        <label className="label" htmlFor="sample-name">{t('Name')}</label>
        <input className="input" id="sample-name" type="text" maxLength={SAMPLE.name} value={name} autoComplete="off" placeholder={t('For example: the inn at night')} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="f">
        <label className="label" htmlFor="sample-text">{t('The passage')}</label>
        <textarea className="input" id="sample-text" rows={8} maxLength={12000} value={text} onChange={(e) => { setText(e.target.value); setProblem(null); }} placeholder={t('Paste a passage whose voice you like.')} />
        <p className="help">{t('{n} characters kept, of {max} at most, cut at the end of a sentence.', { n: kept.length, max: SAMPLE.chars })} {t('Adds about {n} tokens to every turn: read from the cache on Claude, paid in full on Venice and NanoGPT.', { n: sampleTokens(kept) })}</p>
      </div>
      {problem && <p className="help t-err" role="alert">{problem}</p>}
      <div className="inline">
        <button type="button" className="btn btn-primary btn-fit" disabled={!text.trim()} onClick={save}><Icon name="check" size={18} />{initial ? t('Save') : t('Keep this sample')}</button>
        {onCancel && <button type="button" className="btn btn-fit" onClick={onCancel}>{t('Cancel')}</button>}
      </div>
    </div>
  );
}

/** The writing samples kept on this device, to keep, change and let go, from the app's settings (decision 120). */
export function SampleLibrary() {
  const a = useApp();
  const [form, setForm] = useState<LibrarySample | 'new' | null>(null);
  if (form) return <SampleForm initial={form === 'new' ? undefined : form} onSaved={() => setForm(null)} onCancel={() => setForm(null)} />;
  return (
    <div className="stack-s">
      <p className="help">{t('Passages whose voice the narrator can take: a page of a book you like, or a passage of one of your stories. Choose up to {n} for a story where it begins, under Advise the narrator, or in its settings.', { n: SAMPLE.perStory })}</p>
      {a.samples.length > 0 && (
        <ul className="sample-list" aria-label={t('Writing samples')}>
          {a.samples.map((x) => (
            <li key={x.id}>
              <div className="row grow"><span className="grow"><span className="row-t">{x.name}</span><span className="row-s cut">{t('{n} characters', { n: x.text.length })} · {x.text.split('\n')[0]}</span></span></div>
              <button type="button" className="ib" onClick={() => setForm(x)} aria-label={t('Change this sample')}><Icon name="edit" size={16} /></button>
              <button type="button" className="ib" onClick={() => a.removeSample(x.id)} aria-label={t('Let this sample go')}><Icon name="trash" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-fit" onClick={() => setForm('new')}><Icon name="plus" size={16} />{t('Add a sample')}</button>
      <p className="help">{t('Kept on this device only: samples kept on another device, or at another address, are not here. A story uses its own copy, and a world you share never carries them.')}</p>
    </div>
  );
}

/**
 * The player's wishes: how it is told, and what they want from the story, 300 characters each, with chips that
 * fill them. A box is handed on when it is left, or when a chip fills it; `live`, as it is typed (where nothing is
 * spent by it: a screen that begins a story, whose Begin may be pressed before the box is left).
 */
export function WishesFields({ notes, onChange, romance, disabled = false, live = false, id }: { notes?: Notes; onChange: (notes: Notes) => void; romance: boolean; disabled?: boolean; live?: boolean; id: string }) {
  const [telling, setTellingState] = useState(notes?.telling ?? '');
  const [story, setStoryState] = useState(notes?.story ?? '');
  // The boxes as they stand this moment, for chips pressed before the screen is drawn again.
  const latest = useRef({ telling, story });
  const setTelling = (v: string) => { latest.current.telling = v; setTellingState(v); };
  const setStory = (v: string) => { latest.current.story = v; setStoryState(v); };
  const typed = (box: 'telling' | 'story', v: string) => { if (box === 'telling') setTelling(v); else setStory(v); if (live) commit(); };
  const was = `${notes?.telling ?? ''}\u0000${notes?.story ?? ''}`;
  useEffect(() => { const [x = '', y = ''] = was.split('\u0000'); setTelling(x); setStory(y); }, [was]);
  const commit = () => { const next = { ...latest.current }; if (`${next.telling}\u0000${next.story}` !== was) onChange(next); };
  const fill = (box: 'telling' | 'story', words: string) => {
    const cur = latest.current[box];
    if (cur.toLowerCase().includes(words.toLowerCase())) return;
    const next = (cur.trim() ? `${cur.trim().replace(/[.;,\s]+$/, '')}; ${words.charAt(0).toLowerCase()}${words.slice(1)}` : words).slice(0, NOTES.chars);
    if (box === 'telling') setTelling(next); else setStory(next);
    commit();
  };
  const offered = (list: string[]) => list.filter((c) => romance || !ROMANTIC_CHIPS.includes(c));
  return (
    <>
      <div className="f">
        <label className="label" htmlFor={`${id}-telling`}>{t('How it is told')}</label>
        <div className="chips chips-wrap">{offered(TELLING_CHIPS).map((c) => <button key={c} type="button" className="chip" disabled={disabled} onClick={() => fill('telling', t(c))}><span>{t(c)}</span></button>)}</div>
        <textarea className="input" id={`${id}-telling`} rows={2} maxLength={NOTES.chars} value={telling} disabled={disabled} placeholder={t('For example: say it plainly, the everyday word for things')} onChange={(e) => typed('telling', e.target.value)} onBlur={commit} />
      </div>
      <div className="f">
        <label className="label" htmlFor={`${id}-story`}>{t('What you want from the story')}</label>
        <div className="chips chips-wrap">{offered(STORY_CHIPS).map((c) => <button key={c} type="button" className="chip" disabled={disabled} onClick={() => fill('story', t(c))}><span>{t(c)}</span></button>)}</div>
        <textarea className="input" id={`${id}-story`} rows={2} maxLength={NOTES.chars} value={story} disabled={disabled} placeholder={t('For example: a mystery with a twist, and time to wander')} onChange={(e) => typed('story', e.target.value)} onBlur={commit} />
      </div>
      <p className="help">{t('Your wishes shape the words, and what the world brings forward. They never change what the dice decide.')}</p>
    </>
  );
}

/** Romance, violence and what to leave out, as a story begins (they can be changed later in its settings). */
export function ContentFields({ value, onChange, minor, hero, id }: { value: Pick<Telling, 'romance' | 'violence' | 'leaveOut'>; onChange: (patch: Partial<Telling>) => void; minor: boolean; hero: string; id: string }) {
  const [leave, setLeave] = useState(value.leaveOut);
  useEffect(() => setLeave(value.leaveOut), [value.leaveOut]);
  return (
    <>
      <div className="tl-opt">
        <div className="grow"><span className="label" id={`${id}-rom`}>{t('Romance')}</span><p className="help">{minor ? t('This story has no romance: {name} is under 18.', { name: hero }) : t('Characters decide for themselves whether they return it. Never with anyone under 18.')}</p></div>
        <button type="button" className="switch" role="switch" aria-checked={value.romance && !minor} aria-labelledby={`${id}-rom`} disabled={minor} onClick={() => onChange({ romance: !value.romance })} />
      </div>
      <div className="f">
        <span className="label" id={`${id}-vio`}>{t('Violence')}</span>
        <div className="seg" role="group" aria-labelledby={`${id}-vio`}>
          {(['mild', 'moderate', 'graphic'] as const).map((k) => <button key={k} type="button" aria-pressed={value.violence === k} onClick={() => onChange({ violence: k })}>{t(VIOLENCE[k])}</button>)}
        </div>
      </div>
      <div className="f">
        <label className="label" htmlFor={`${id}-leave`}>{t('Leave out')}</label>
        <input className="input" id={`${id}-leave`} type="text" maxLength={200} value={leave} autoComplete="off" placeholder={t('For example: spiders, harm to animals')} onChange={(e) => { setLeave(e.target.value); onChange({ leaveOut: e.target.value }); }} />
        <p className="help">{t('Anything the story should never include, in your own words.')}</p>
      </div>
    </>
  );
}

/** The wishes as a world's defaults, closed until opened, on the world creation screen: the build reads "what you want". */
export function WorldWishes({ notes, romance, onChange }: { notes?: Notes; romance: boolean; onChange: (notes: Notes) => void }) {
  const [open, setOpen] = useState(!!(notes?.telling || notes?.story));
  return (
    <div className="f">
      <button type="button" className="link link-tap tl-open" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'up' : 'down'} size={16} />{t('Advise the narrator')} <span className="t-2">· {t('optional')}</span>
      </button>
      {open && (
        <div className="stack">
          <WishesFields id="wn-wish" notes={notes} romance={romance} live onChange={onChange} />
          <p className="help">{t('The default for every story begun in this world, which can change it. What you want from the story is also read as the world is built.')}</p>
        </div>
      )}
    </div>
  );
}

/** Whether the narrator now runs on Claude, whose usage policies hold whatever the wishes say. */
export function useClaudeNarrator(): boolean {
  const a = useApp();
  return serviceOf(a.models().narrator) === 'anthropic' && !a.usingDemo;
}

/**
 * "Advise the narrator", closed until opened, where a story begins: its writing style or sample, the wishes, and
 * what it includes, prefilled from the world. A player who just wants to play never opens it.
 */
export function AdviseSection({ value, onChange, minor, hero }: { value: Telling; onChange: (patch: Partial<Telling>) => void; minor: boolean; hero: string }) {
  const [open, setOpen] = useState(false);
  const claude = useClaudeNarrator();
  return (
    <div className="f">
      <button type="button" className="link link-tap tl-open" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'up' : 'down'} size={16} />{t('Advise the narrator')} <span className="t-2">· {t('optional')}</span>
      </button>
      {open && (
        <div className="stack">
          <div className="f">
            <span className="label">{t('Writing style')}</span>
            <ProseRows prose={value.prose} samples={value.samples} onChange={(patch) => onChange({ prose: patch.prose ?? value.prose, samples: patch.samples })} />
          </div>
          <WishesFields id="cn-wish" notes={value.notes} romance={value.romance && !minor} live onChange={(notes) => onChange({ notes })} />
          <ContentFields id="cn-content" value={value} minor={minor} hero={hero} onChange={onChange} />
          {claude && <p className="help">{t('With Claude as the narrator, Anthropic’s usage policies apply whatever these say.')}</p>}
        </div>
      )}
    </div>
  );
}
