// What the player can do around the story itself: tell the newest turn again, keep a line as true or
// say it is wrong, follow something that takes several efforts, and close a story that has ended. Every
// button that spends says what it costs.
import { useState, type CSSProperties } from 'react';
import { factsAbout } from '../../game/cards';
import { modelInfo } from '../../game/llm/models';
import { transcriptChars } from '../../game/llm/requests';
import { FACTS_MAX, type Session } from '../../game/session';
import { fold } from '../../game/speakers';
import { currentScene } from '../../game/story';
import type { Fact, Person, Story, Turn } from '../../game/types';
import { t } from '../../i18n';
import { useApp } from '../app';
import { downloadBook } from '../files';
import { go } from '../router';
import { T } from '../T';
import { Avatar, Icon, Modal, money, who } from '../ui';

/** What telling a turn again is expected to cost: what its last telling cost. */
function takeCost(turn: Turn): number {
  const told = turn.usage.filter((u) => u.role === 'narrator');
  return told[told.length - 1]?.cost ?? 0;
}

/** A price as a button shows it: free in the demo, under a cent, or about so much. */
export function usePrice(): (dollars: number) => string {
  const a = useApp();
  return (dollars) => (a.usingDemo ? t('free in the demo') : dollars < 0.005 ? t('under a cent') : t('about {price}', { price: money(dollars, 2) }));
}

// ---------- Another take ----------

/**
 * Under the newest turn, once it has been read: tell it again (the same dice and results, a new
 * telling), and, once there are several tellings, go back to another of them.
 */
export function TakeBar({ session }: { session: Session }) {
  const price = usePrice();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const turn = session.lastTurn;
  if (!turn || !turn.prep) return null;
  const block = session.retakeBlock;
  const takes = turn.takes ?? [turn.reply];
  const at = Math.max(0, takes.indexOf(turn.reply));
  const canTake = block === null;
  const canSwitch = takes.length > 1 && block === null;
  if (!canTake && !canSwitch) return null;
  const cost = price(takeCost(turn));
  const again = () => { setAsking(false); void session.anotherTake(note); setNote(''); };
  return (
    <div className="take-bar" role="group" aria-label={t('This telling')}>
      {canSwitch && (
        <span className="take-nav">
          <button type="button" className="ib" disabled={at === 0} onClick={() => void session.useTake(at - 1)} aria-label={t('The telling before')}><Icon name="left" size={18} /></button>
          <span className="take-n">{t('Telling {n} of {total}', { n: at + 1, total: takes.length })}</span>
          <button type="button" className="ib" disabled={at >= takes.length - 1} onClick={() => void session.useTake(at + 1)} aria-label={t('The telling after')}><Icon name="right" size={18} /></button>
        </span>
      )}
      {canTake && (
        <>
          <button type="button" className="btn btn-quiet btn-fit take-go" onClick={() => void session.anotherTake()} title={t('The same dice and results, told again')}>
            <Icon name="refresh" size={16} />{t('Another take')}<span className="take-p">· {cost}</span>
          </button>
          <button type="button" className="ib take-note" onClick={() => setAsking(true)} aria-label={t('Another take, with a note on how to tell it')} title={t('Another take, with a note on how to tell it')}><Icon name="edit" size={16} /></button>
        </>
      )}
      {asking && (
        <Modal title={t('Another take')} onClose={() => setAsking(false)} foot={
          <button type="button" className="btn btn-primary" onClick={again}><Icon name="refresh" size={18} />{t('Tell it again')}<span className="take-p">· {cost}</span></button>
        }>
          <p className="help">{t('The same dice and the same results, told again. What you write here is a word on how it is told, and changes no result.')}</p>
          <div className="f">
            <label className="label" htmlFor="take-note">{t('How should it be told?')} <span className="t-2">· {t('optional')}</span></label>
            <textarea className="input" id="take-note" rows={3} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: shorter; Mira would not laugh here; more about the room')} />
          </div>
          <p className="help">{t('Every telling is kept: you can go back to the first one afterwards.')}</p>
        </Modal>
      )}
    </div>
  );
}

// ---------- Keep this, and That's wrong ----------

/** A passage the player has picked in the log: its text and, for a spoken line, who spoke it and the words alone. */
export interface Picked { n: number; i: number; text: string; who: string | null; said?: string }

/**
 * Under a picked passage: keep it as true, or say it is wrong; and under More, go back to before its turn
 * (decision 109), when that can be done, or take its voice as the story's writing sample (decision 110).
 */
export function PassageBar({ onKeep, onWrong, onBack, onSample }: { onKeep: () => void; onWrong: () => void; onBack?: () => void; onSample?: () => void }) {
  const [more, setMore] = useState(false);
  const extra = !!(onBack || onSample);
  return (
    <div className="pick-bar" role="group" aria-label={t('This passage')}>
      <button type="button" className="btn btn-fit" onClick={onKeep}><Icon name="pin" size={16} />{t('Keep this')}</button>
      <button type="button" className="btn btn-fit" onClick={onWrong}><Icon name="edit" size={16} />{t('That’s wrong')}</button>
      {extra && !more && <button type="button" className="btn btn-quiet btn-fit" onClick={() => setMore(true)} aria-expanded={false}><Icon name="more" size={16} />{t('More')}</button>}
      {more && onBack && <button type="button" className="btn btn-fit" onClick={onBack}><Icon name="rewind" size={16} />{t('Go back to before this')}</button>}
      {more && onSample && <button type="button" className="btn btn-fit" onClick={onSample}><Icon name="quill" size={16} />{t('Use as writing sample')}</button>}
    </div>
  );
}

/** The About choice that makes what the player writes a law of this world, not a fact. */
const LAW = ':law';

/** Who and what a fact can be about, here: the story, the place, and the named people of the scene; and a law of this world. */
function aboutChoices(story: Story): { id: string; label: string; person?: Person }[] {
  const scene = currentScene(story);
  const place = story.world.places[scene.placeId];
  const people = scene.cast.map((id) => story.world.people[id]).filter((p): p is Person => !!p && p.count === 1 && p.tier !== 'extra');
  return [
    { id: '', label: t('The story') },
    ...(place ? [{ id: place.id, label: place.name }] : []),
    ...people.map((p) => ({ id: p.id, label: p.short || p.name, person: p })),
    { id: LAW, label: t('A law of this world') },
  ];
}

/** What writing the scene up is expected to cost: the last write-up's cost, or about what its transcript is to read. */
function cutCost(story: Story, model: string): number {
  for (let i = story.scenes.length - 1; i >= 0; i--) {
    for (const turn of [...story.scenes[i]!.turns].reverse()) {
      const u = turn.usage.filter((x) => x.role === 'scribe').pop();
      if (u) return u.cost;
    }
  }
  const m = modelInfo(model);
  return ((transcriptChars(currentScene(story)) / 4 + 3000) * m.input + 700 * m.output) / 1_000_000;
}

/**
 * A first guess at what a passage is about: who spoke it, else the first person of the scene its words
 * name (whole words: "Mirall" is not Mira, and a speaker's own name is not what they said), else the story.
 */
function guessAbout(story: Story, picked: Picked): string {
  // Only someone a fact can stay with: not an extra (a passer-by the story made up is gone when the scene ends).
  const speaker = picked.who ? story.world.people[picked.who] : undefined;
  if (speaker && speaker.count === 1 && speaker.tier !== 'extra') return speaker.id;
  const words = ` ${fold(picked.said ?? picked.text).replace(/'s?(?= |$)/g, '')} `;
  const names = (p: Person) => [p.name, p.short].map((n) => fold(n ?? '')).filter(Boolean);
  const named = aboutChoices(story).find((c) => c.person && names(c.person).some((n) => words.includes(` ${n} `)));
  return named?.id ?? '';
}

/** How the story goes on after "That's wrong" (decision 109). */
type Way = 'again' | 'scene' | 'back' | 'on';

/**
 * Keep a passage as true, or correct it, as a fact or a law of this world; and after "That's wrong", how the
 * story goes on: told again (the newest turn), a new scene at the same place (an older turn of the scene), back
 * to before it, or on as it is. The words are the player's to change.
 */
export function FactSheet({ session, picked, mode, onClose, onBack }: {
  session: Session; picked: Picked; mode: 'keep' | 'wrong'; onClose: () => void;
  /** Take the story back to before the picked turn, when that can be done (the app's goBack). */
  onBack?: () => Promise<boolean>;
}) {
  const a = useApp();
  const price = usePrice();
  const story = session.story;
  const [about, setAbout] = useState(() => guessAbout(story, picked));
  const [text, setText] = useState(mode === 'keep' ? picked.text.slice(0, FACTS_MAX.chars) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const [way, setWay] = useState<Way>('on');
  const [working, setWorking] = useState(false);
  const choices = aboutChoices(story);
  const law = about === LAW;
  const scene = currentScene(story);
  const turn = session.lastTurn;
  const newest = !!turn && turn.n === picked.n;
  const ways: Way[] = mode === 'keep' ? ['on'] : [
    ...(newest && session.retakeBlock === null ? ['again' as const] : []),
    // An older turn of the scene being played: the passage is still in what the narrator reads.
    ...(!newest && scene.turns.some((x) => x.n === picked.n) && !scene.combat ? ['scene' as const] : []),
    ...(onBack ? ['back' as const] : []),
    'on' as const,
  ];
  const chosen = ways.includes(way) ? way : 'on';
  const after = story.totals.turns - picked.n;
  const keep = (wrong: boolean) => (law ? session.addLaw(text, wrong) : session.keepFact(about, text, wrong));
  const save = async () => {
    if (chosen === 'again') {
      // The take is told on the story page: the sheet closes as soon as it is under way.
      const why = session.retellProblem(law ? null : about, text);
      if (why) { setProblem(why); return; }
      onClose();
      void session.retellWith(law ? null : about, text);
      return;
    }
    setWorking(true);
    let why: string | null = null;
    try {
      if (chosen === 'back') {
        // Back first, then the correction: what is kept afterwards is not taken back with the turn.
        why = (await onBack!()) ? keep(false) : t('The story could not be taken back. Nothing was changed.');
      } else if (chosen === 'scene') {
        // Checked before the correction is kept, so that it is never kept twice by trying again.
        why = session.cutProblem() ?? keep(true);
        if (!why) why = await session.cutScene();
      } else why = keep(mode === 'wrong');
    } catch {
      // Whatever failed, the sheet can still be closed or tried again.
      why = t('Something went wrong');
    } finally {
      setWorking(false);
    }
    if (why) setProblem(why); else onClose();
  };
  const WAYS: Record<Way, { title: string; text: string; price?: string; button: string; icon: 'refresh' | 'story' | 'rewind' | 'check' }> = {
    again: { title: t('Tell it again with this'), text: t('The same dice and results, told again with your correction.'), price: turn ? price(takeCost(turn)) : '', button: t('Tell it again'), icon: 'refresh' },
    scene: { title: t('Correct and start a new scene here'), text: t('This scene is written up with your correction, and a new one begins at the same place, without the wrong passage. Nothing is taken back.'), price: price(cutCost(story, a.models().scribe)), button: t('Start a new scene'), icon: 'story' },
    back: { title: t('Go back to before this'), text: `${after > 0 ? t('This turn and the {n} after it are taken back, with the same dice.', { n: after }) : t('This turn is taken back, with the same dice.')} ${t('You can undo it until your next turn.')}`, button: t('Go back'), icon: 'rewind' },
    on: { title: t('Keep going'), text: t('The narrator is told at your next action and goes on from your version without mentioning the mistake.'), button: t('Correct it'), icon: 'check' },
  };
  const shown = WAYS[chosen];
  return (
    <Modal title={mode === 'keep' ? t('Keep this as true') : t('What is wrong?')} onClose={() => { if (!working) onClose(); }} foot={
      <button type="button" className="btn btn-primary" disabled={!text.trim() || working} onClick={() => void save()}>
        <Icon name={mode === 'keep' ? 'pin' : shown.icon} size={18} />
        {working ? (chosen === 'scene' ? t('Writing the scene up…') : t('Working…')) : mode === 'keep' ? t('Keep it') : shown.button}
        {!working && shown.price && <span className="take-p">· {shown.price}</span>}
      </button>
    }>
      <p className="fact-intro">
        <Icon name="info" size={16} />
        <span>{mode === 'keep'
          ? t('Over a long story the narrator sees what happened long ago only as a short summary, so small details can drift: a name, a promise, the colour of a coat. What you keep here is given to the narrator whenever it applies, so it stays true for the rest of the story.')
          : t('When the story gets something wrong, such as a name, who was there or how someone looks, say what is true. It is kept like anything you keep as true, and the narrator goes on from your version.')}</span>
      </p>
      {mode === 'wrong' && <blockquote className="fact-quote">{picked.text}</blockquote>}
      <div className="f">
        <label className="label" htmlFor="fact-text">{law ? t('The law') : mode === 'keep' ? t('What stays true') : t('What is true instead')}</label>
        <textarea className="input" id="fact-text" rows={3} maxLength={FACTS_MAX.chars} value={text} disabled={working} onChange={(e) => { setText(e.target.value); setProblem(null); }}
          placeholder={law ? t('For example: There is no magic.') : mode === 'keep' ? t('A line of the story, in as few words as it needs') : t('For example: Mira’s hair is red, not black')} />
        <p className="help">{t('{n} characters at most. Keep only what matters: each one is sent whenever it applies.', { n: FACTS_MAX.chars })}</p>
      </div>
      <div className="f">
        <span className="label" id="fact-about">{t('About')}</span>
        <div className="chips chips-wrap" role="group" aria-labelledby="fact-about">
          {choices.map((c) => (
            <button key={c.id || 'story'} type="button" className={`chip${c.person ? ` ${who(c.person)}` : ''}`} aria-pressed={about === c.id} disabled={working} onClick={() => { setAbout(c.id); setProblem(null); }}>
              <span>{c.person ? <Avatar person={c.person} size="s" /> : <Icon name={c.id === LAW ? 'lock' : c.id ? 'pin' : 'story'} size={14} />}{c.label}</span>
            </button>
          ))}
        </div>
        <p className="help">{law
          ? t('Always true in this story, for everyone, and sent word for word with every turn. A law rules something out: it never names anyone, you included, and never makes anything certain to succeed. It changes this story only, never its world.')
          : about === '' ? t('Sent with every scene of the story.') : t('Sent whenever {name} is in the scene.', { name: choices.find((c) => c.id === about)?.label ?? '' })}</p>
      </div>
      {ways.length > 1 && (
        <div className="f">
          <span className="label" id="fact-way">{t('Then')}</span>
          <div className="stack-s" role="radiogroup" aria-labelledby="fact-way">
            {ways.map((w) => (
              <button key={w} type="button" role="radio" aria-checked={chosen === w} className={`choice${chosen === w ? ' is-on' : ''}`} disabled={working} onClick={() => setWay(w)}>
                <span className="dotmark" aria-hidden="true" />
                <span className="grow">
                  <span className="choice-t">{WAYS[w].title}</span>
                  <span className="choice-d" style={{ display: 'block' }}>{WAYS[w].text}</span>
                  {/* Under the words, not beside them: "free in the demo" in Portuguese would squeeze them into a column. */}
                  {WAYS[w].price && <span className="choice-d" style={{ display: 'block' }}><Icon name="coins" size={12} /> {WAYS[w].price}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === 'wrong' && ways.length === 1 && <p className="help">{t('The narrator is told at your next action and goes on from it without mentioning the mistake, and the record of this scene follows your correction.')}</p>}
      {problem && <p className="help t-err" role="alert">{problem}</p>}
    </Modal>
  );
}

/** What the player kept as true about someone, somewhere or the story, with a way to let each go. */
export function FactList({ session, story, about, empty }: { session: Session | null; story: Story; about: string; empty?: string }) {
  const facts: Fact[] = factsAbout(story, about, 99);
  if (!facts.length) return empty ? <p className="help">{empty}</p> : null;
  return (
    <ul className="fact-list">
      {facts.map((f) => (
        <li key={f.id}>
          <Icon name={f.fixed ? 'edit' : 'pin'} size={14} />
          <span className="grow">{f.text}<small>{f.fixed ? t('Corrected on day {n}', { n: f.day }) : t('Kept on day {n}', { n: f.day })}</small></span>
          {session && <button type="button" className="ib" onClick={() => session.dropFact(f.id)} aria-label={t('Let this go')}><Icon name="x" size={16} /></button>}
        </li>
      ))}
    </ul>
  );
}

/** Everything the player kept as true in a story, grouped by what it is about, each with a way to let it go. */
export function AllFacts({ session, story }: { session: Session | null; story: Story }) {
  const facts = story.facts ?? [];
  if (!facts.length) return <p className="help">{t('Nothing yet. Press a line of the story to keep it as true, or to say it is wrong.')}</p>;
  const groups = [...new Set(facts.map((f) => f.about))].sort((x, y) => (x === '' ? -1 : y === '' ? 1 : 0));
  const label = (about: string) => (about === '' ? t('The story') : story.world.people[about]?.name ?? story.world.places[about]?.name ?? about);
  return (
    <div className="stack-s">
      {groups.map((about) => (
        <div key={about || 'story'}>
          <p className="t-caps">{label(about)}</p>
          <FactList session={session} story={story} about={about} />
        </div>
      ))}
    </div>
  );
}

// ---------- Efforts that add up ----------

/** Something under way that takes several efforts: how far it has got, and a way to give it up. */
export function ContestBar({ session }: { session: Session }) {
  const c = session.story.contest;
  const [giving, setGiving] = useState(false);
  if (!c) return null;
  return (
    <div className="contest" role="status" aria-label={t('{label}: {wins} of {goal} won, {losses} of {limit} lost', { label: c.label, wins: c.wins, goal: c.goal, losses: c.losses, limit: c.limit })}>
      <Icon name="flag" size={16} />
      <span className="contest-l">{c.label}</span>
      <span className="contest-pips" aria-hidden="true">
        {Array.from({ length: c.goal }, (_, i) => <i key={`w${i}`} className={i < c.wins ? 'on' : ''} />)}
        <b>·</b>
        {Array.from({ length: c.limit }, (_, i) => <i key={`l${i}`} className={`x${i < c.losses ? ' on' : ''}`} />)}
      </span>
      <button type="button" className="link" disabled={session.busy} onClick={() => setGiving(true)}>{t('Give up')}</button>
      {giving && (
        <Modal title={t('Give up {label}?', { label: c.label })} onClose={() => setGiving(false)} foot={
          <button type="button" className="btn btn-primary" onClick={() => { session.giveUpContest(); setGiving(false); }}>{t('Give it up')}</button>
        }>
          <p>{t('It counts as lost. The narrator hears of it at your next action.')}</p>
        </Modal>
      )}
    </div>
  );
}

// ---------- The end of a story ----------

/** What writing the epilogue is expected to cost with the narrator's model: what it reads and what it writes. */
function epilogueCost(model: string): number {
  const m = modelInfo(model);
  return (2600 * m.input + (650 + (m.thinkingOff ? 0 : 500)) * m.output) / 1_000_000;
}

/** A story that has ended: its epilogue (written when asked), and what can come after. */
export function EndCard({ session }: { session: Session }) {
  const a = useApp();
  const price = usePrice();
  const story = session.story;
  const [saving, setSaving] = useState(false);
  const dead = story.over === 'dead';
  const ep = story.epilogue;
  const worldId = story.world.id;
  const canBegin = !!a.template(worldId);
  const book = async () => { setSaving(true); await downloadBook(story.id, story.title); setSaving(false); };
  // The legend is kept with this story: a new hero in the world hears it (App.legendsIn).
  const newHero = () => go(`character-new/${worldId}`);
  return (
    <section className="card end-card" aria-label={t('The end of the story')} style={{ '--i': 0 } as CSSProperties}>
      <header className="end-h">
        <Icon name="flag" size={22} />
        <div><p className="end-t">{dead ? t('{name} did not survive', { name: story.protagonist.name }) : t('The story has come to its end')}</p>
          <p className="end-s">{dead ? t('The whole story stays in your journal.') : story.season && story.season > 1 ? t('The end of season {n}.', { n: story.season }) : t('Its final chapter is over.')}</p></div>
      </header>
      {ep ? (
        <div className="end-ep">
          {ep.text.split(/\n\s*\n/).map((para, i) => <p key={i} className="narr">{para}</p>)}
          {ep.legend && <p className="end-legend">{ep.legend}</p>}
        </div>
      ) : (
        <button type="button" className="btn btn-primary" disabled={session.busy} onClick={() => void session.writeEpilogue()}>
          <Icon name="quill" size={18} />{session.busy ? t('Writing the epilogue…') : <>{t('Write the epilogue')}<span className="take-p">· {price(epilogueCost(a.models().narrator))}</span></>}
        </button>
      )}
      {!ep && <p className="help">{t('What became of you and of everyone who mattered, written once from what the story recorded.')}</p>}
      <div className="end-acts">
        <button type="button" className="btn" disabled={saving} onClick={() => void book()}><Icon name="journal" size={18} />{t('Read it as a book')}</button>
        {!dead && <button type="button" className="btn" disabled={session.busy} onClick={() => session.newSeason()}><Icon name="play" size={16} fill />{t('Go on: a new season')}</button>}
        {canBegin && <button type="button" className="btn" onClick={newHero}><Icon name="person" size={18} />{t('A new hero in this world')}</button>}
      </div>
      {!dead && <p className="help"><T text="<b>A new season</b> goes on with the same hero some time later, toward another ending. <b>A new hero</b> starts a new story in this world, where {name} is remembered." vars={{ name: story.protagonist.name }} /></p>}
    </section>
  );
}
