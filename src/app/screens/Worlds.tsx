// Worlds: the library. One card per world; the same cards are the picker when a new story is started.
// A world is a template: every story plays in its own copy of it.
import { useRef, useState, type CSSProperties } from 'react';
import { BUILD_STEPS, BudgetReached, type WorldDraft } from '../../game/builder';
import { docRead } from '../../game/ingest';
import { LAWS, cleanLaws, lawsOf } from '../../game/laws';
import type { World, WorldTemplate } from '../../game/types';
import { countsOf } from '../../game/world';
import { m, t, tn } from '../../i18n';
import { useApp } from '../app';
import { LawsEditor, LawsHelp, LawsList } from '../components/Laws';
import { usePrice } from '../components/Tools';
import { SCALE_LABEL, ScaleSeg, scalesBetween } from '../components/Scales';
import type { Scale } from '../../game/scales';
import { downloadWorld, fileSize } from '../files';
import { go, href } from '../router';
import { DemoBanner, LibraryPage } from '../Shell';
import { Icon, Modal, money } from '../ui';
import './worlds.css';

const POWERS = { off: m('Off ((powers))'), focus: m('Focus'), extreme: m('Extreme'), gift: m('Gift') } as const;
const STYLES = { story: m('Story'), adventure: m('Adventure'), brutal: m('Brutal') } as const;

function sizeOf(world: World): string {
  const c = countsOf(world);
  return `${tn(c.regions, '{n} region', '{n} regions')} · ${tn(c.places, '{n} place', '{n} places')} · ${tn(c.people, '{n} person', '{n} people')}`;
}

/** Where a draft stands, in a few words. */
function standing(d: WorldDraft, building: boolean): string {
  const done = BUILD_STEPS.filter((s) => d.steps[s.id]).length;
  // A document comes first: nothing is built until it has been read.
  if (d.document && !docRead(d.document)) {
    const read = d.document.total - d.document.parts.length;
    const stopped = d.state === 'failed' && d.failed?.step === 'reading' ? ` · ${d.failed.kind === 'budget' ? t('today’s limit was reached') : t('the reading stopped')}` : '';
    return building ? t('Reading the document · part {n} of {total}', { n: Math.min(read + 1, d.document.total), total: d.document.total }) : read === 0 ? `${t('Document chosen · not read yet')}${stopped}` : `${t('Document · {read} of {total} parts read', { read, total: d.document.total })}${stopped}`;
  }
  if (d.state === 'review') return t('Built · waiting for you to read it through');
  if (building) return t('Building · step {n} of 7', { n: Math.min(done + 1, 7) });
  if (d.state === 'failed' && d.failed && d.failed.step !== 'questions') return t('Stopped at step {n} of 7 · {why}', { n: done + 1, why: d.failed.kind === 'budget' ? t('today’s limit was reached') : t('a step did not go through') });
  if (done > 0) return t('Paused after step {n} of 7', { n: done });
  if (d.document) return t('Document read · world not built yet');
  return d.usage.length > 0 ? t('Not built yet') : t('Not built yet · nothing spent');
}

/**
 * The laws of a world in the library, or of the sample world (decision 109): edited with no rebuilding, for the
 * stories begun afterwards; found in the description it was built from, for a price; and beside them, behind a
 * spoiler, the summary the narrator is always given.
 */
function LawsSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const a = useApp();
  const price = usePrice();
  const template = a.template(id);
  const [laws, setLaws] = useState(() => a.lawsOfWorld(id));
  const [core, setCore] = useState(false);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<{ laws: string[]; contradicted: string[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const cost = a.lawsFindingPrice(id);
  if (!template) return null;
  const save = (next: string[]) => { setLaws(next); a.setWorldLaws(id, next); };
  const find = async () => {
    setFinding(true);
    setProblem(null);
    try {
      setFound(await a.findWorldLaws(id));
    } catch (err) {
      setProblem(err instanceof BudgetReached ? t('Today’s spending limit is reached, so nothing was sent.') : err instanceof Error ? err.message : t('No laws came back this time. Nothing was changed: try again.'));
    }
    setFinding(false);
  };
  return (
    <Modal title={t('Laws of {world}', { world: template.world.name })} onClose={onClose}>
      <p className="t-sm t-2">{t('Always true in this world, for everyone, and given to the narrator word for word with every turn. A change reaches the stories begun from now on. A story already begun keeps its own laws, which can be changed in its settings.')}</p>
      <LawsEditor laws={laws} onChange={save} />
      <LawsHelp />
      {cost !== null && (
        <div className="stack-s">
          <button type="button" className="btn btn-fit" disabled={finding} onClick={() => void find()}>
            <Icon name="search" size={16} />{finding ? t('Reading your description…') : t('Find the laws in my description')}{!finding && <span className="take-p">· {price(cost)}</span>}
          </button>
          <p className="help">{t('Your description is read again, once, by the cheaper model. It finds the laws you wrote in it, and says which of them the narrator’s summary leaves out or contradicts. Nothing changes until you add one.')}</p>
        </div>
      )}
      {found && (found.laws.length === 0
        ? <p className="help" role="status">{t('No laws were found in your description.')}</p>
        : (
          <ul className="law-list is-found" aria-label={t('Found in your description')}>
            {found.laws.map((law) => {
              const kept = laws.some((x) => x.toLowerCase() === law.toLowerCase());
              return (
                <li key={law}>
                  <Icon name="lock" size={16} className="t-2" />
                  <span className="grow">{law}{found.contradicted.includes(law) && <small className="t-gold">{t('The narrator’s summary leaves this out or says otherwise.')}</small>}</span>
                  {kept ? <span className="tag">{t('Kept')}</span> : <button type="button" className="btn btn-fit" disabled={laws.length >= LAWS.max} onClick={() => save(cleanLaws([...laws, law]))}><Icon name="plus" size={14} />{t('Add')}</button>}
                </li>
              );
            })}
          </ul>
        ))}
      {problem && <p className="help t-err" role="alert">{problem}</p>}
      {core ? (
        <div className="stack-s">
          <p className="label">{t('What the narrator is always told of this world')}</p>
          <p className="t-sm">{template.world.core}</p>
          <button type="button" className="btn btn-quiet btn-fit" onClick={() => setCore(false)}><Icon name="eye-off" size={16} />{t('Hide again')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet btn-fit" onClick={() => setCore(true)}><Icon name="eye" size={16} />{t('Show what the narrator is told (spoilers)')}</button>
      )}
    </Modal>
  );
}

/**
 * A world's power scales (decision 112), set in the library for a world built without them: a hero begun there from now on
 * may choose a scale up to the one allowed. People already in the world stay ordinary.
 */
function ScalesSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const a = useApp();
  const template = a.worlds.find((w) => w.id === id);
  const cur = template?.world.rules.scales;
  const [on, setOn] = useState(!!cur);
  const [highest, setHighest] = useState<Scale>(cur?.highest ?? 'superhuman');
  const [hero, setHero] = useState<Scale>(cur?.hero ?? 'superhuman');
  if (!template) return null;
  const save = () => { a.setWorldScales(id, on ? { highest, hero } : null); onClose(); };
  return (
    <Modal title={t('Power scales of {world}', { world: template.world.name })} onClose={onClose} foot={<button type="button" className="btn btn-primary" onClick={save}><Icon name="check" size={18} />{t('Save')}</button>}>
      <p className="t-sm t-2">{t('For gods, kaiju, mecha, or a superhuman among ordinary people: each scale is ten times the one before. Against someone a scale below, blows do ten times the harm; against someone a scale above, a tenth. Most worlds need none.')}</p>
      <div className="tl-opt">
        <div className="grow"><span className="label" id="ws-on">{t('This world has power scales')}</span></div>
        <button type="button" className="switch" role="switch" aria-checked={on} aria-labelledby="ws-on" onClick={() => setOn(!on)} />
      </div>
      {on && (
        <>
          <div className="f">
            <span className="label">{t('The highest anyone has')}</span>
            <ScaleSeg label={t('The highest anyone has')} value={highest} options={scalesBetween('superhuman', 'godlike')} onChange={(s) => { setHighest(s); if (scalesBetween('ordinary', s).indexOf(hero) < 0) setHero(s); }} />
          </div>
          <div className="f">
            <span className="label">{t('The highest a new hero may choose')}</span>
            <ScaleSeg label={t('The highest a new hero may choose')} value={hero} options={scalesBetween('ordinary', highest)} onChange={setHero} />
          </div>
        </>
      )}
      {cur
        ? <p className="help">{t('In stories begun from now on, nobody is above the highest set here, and with no scales everyone is {ordinary}. Stories already begun keep theirs.', { ordinary: t(SCALE_LABEL.ordinary) })}</p>
        : on && <p className="help">{t('People already in this world stay {ordinary}. A change reaches the stories begun from now on.', { ordinary: t(SCALE_LABEL.ordinary) })}</p>}
    </Modal>
  );
}

export function Worlds({ pick }: { pick: boolean }) {
  const a = useApp();
  const [manageId, setManageId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [dropDraft, setDropDraft] = useState<string | null>(null);
  const [note, setNote] = useState('');
  /** The world whose laws are open (a library world's id, or the sample's). */
  const [lawsOpen, setLawsOpen] = useState<string | null>(null);
  /** The world whose power scales are open. */
  const [scalesOpen, setScalesOpen] = useState<string | null>(null);
  /** A world read from a file that carries laws: they are read before it is kept. */
  const [incoming, setIncoming] = useState<WorldTemplate | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const manage = manageId ? a.worlds.find((w) => w.id === manageId) ?? null : null;
  const setManage = (id: string | null) => { setManageId(id); setRenaming(null); setConfirm(false); };
  const total = a.worlds.reduce((sum, w) => sum + w.cost, 0);
  const count = a.worlds.length + 1; // the sample world is always there
  const sampleStories = a.storiesIn(a.sample.id);
  const drop = dropDraft ? a.drafts.find((d) => d.id === dropDraft) ?? null : null;

  const importIt = async (f: File | undefined) => {
    if (!f) return;
    const got = a.readWorld(await f.text());
    if ('problem' in got) { setNote(got.problem); return; }
    // Laws reach the narrator word for word: a world from a file that carries some shows them before it is kept.
    if (lawsOf(got.template.world).length) { setIncoming(got.template); return; }
    a.keepWorld(got.template);
    setNote(t('World imported. It is in your worlds.'));
  };
  const lawsRow = (laws: string[]) => (laws.length > 0
    ? <div><dt>{t('Laws')}</dt><dd>{tn(laws.length, '{n} law', '{n} laws')} <span className="t-2">· {laws[0]}{laws.length > 1 ? '…' : ''}</span></dd></div>
    : null);
  const exportIt = (w: WorldTemplate) => {
    setNote(downloadWorld(w.id, w.world.name) ? t('“{name}” was saved as a file.', { name: w.world.name }) : t('The world could not be put together for a file.'));
  };
  const startSample = () => { a.createStory(); go('play'); };
  const sourceOf = (w: WorldTemplate) => (w.source.kind === 'document' ? <>{t('A document')}{w.source.name && <span className="t-2"> · {w.source.name}</span>}</> : w.source.kind === 'setting' ? <>{t('A setting you named')} <span className="t-2">· {w.source.text.slice(0, 60)}</span></> : w.source.kind === 'sample' ? t('Comes with the app') : t('Your description'));
  const andMore = (n: number) => (n > 1 ? ` ${t('and {n} more', { n: n - 1 })}` : '');

  return (
    <LibraryPage page="worlds" title={t('Worlds')}>
      <header className="page-h">
        <div>
          {pick ? <h1>{t('Choose a world')}</h1> : <h1 className="only-desktop">{t('Worlds')}</h1>}
          <p>{pick ? t('Where does the new story take place?') : `${tn(count, '{n} world', '{n} worlds')}${total > 0 ? ` · ${t('built for {price} in total', { price: money(total, 2) })}` : ''}`}</p>
        </div>
        {pick
          ? <div className="inline"><a className="btn btn-quiet btn-fit" href={href('')}>{t('Cancel')}</a></div>
          : (
            <div className="inline wl-acts">
              <a className="btn btn-primary btn-fit" href={href('world-new')}><Icon name="plus" size={18} />{t('New world')}</a>
              <button className="btn btn-quiet btn-fit" onClick={() => file.current?.click()}><Icon name="upload" size={18} />{t('Import')}</button>
            </div>
          )}
      </header>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void importIt(e.target.files?.[0]); e.target.value = ''; }} />
      {!pick && <DemoBanner />}
      {note && <p className="t-2" role="status">{note}</p>}

      {/* Worlds still being built. One row each, so a dozen unfinished ones stay a short list. */}
      {a.drafts.length > 0 && (
        <section className="sec">
          <div className="sec-h"><h2>{t('Being built · {n}', { n: a.drafts.length })}</h2></div>
          <div className="card card-flush">
            {a.drafts.map((d) => {
              const spent = d.usage.reduce((sum, u) => sum + u.cost, 0);
              const building = a.isBuilding(d.id);
              return (
                <div key={d.id} className="row wl-draft">
                  <a className="wl-draft-main grow" href={href(`world-new/${d.id}`)}>
                    <span className={`wl-draft-mark${building ? ' is-busy' : ''}`} aria-hidden="true"><Icon name={d.state === 'review' ? 'check' : 'globe'} size={18} /></span>
                    <span className="grow">
                      <span className="row-t cut">{d.steps.skeleton?.name ?? (d.document ? t('From “{name}”', { name: d.document.name }) : d.input.source.text.trim().split('\n')[0]?.slice(0, 60) || t('A new world'))}</span>
                      <span className="row-s">{standing(d, building)}{spent > 0 ? ` · ${d.usage.every((u) => u.simulated) ? t('{price} estimated', { price: money(spent, 2) }) : t('{price} spent', { price: money(spent, 2) })}` : ''}</span>
                    </span>
                    <Icon name="right" size={18} className="t-2" />
                  </a>
                  <button className="ib" onClick={() => setDropDraft(d.id)} aria-label={t('Delete this unfinished world')}><Icon name="trash" size={18} /></button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-2">
        {a.worlds.map((w) => {
          const stories = a.storiesIn(w.id);
          return (
            <article key={w.id} className="card wl-card" style={{ '--a': w.world.accent } as CSSProperties}>
              <div className="wl-card-h">
                <span className="wl-mark" aria-hidden="true"><Icon name="globe" size={22} /></span>
                <h2 className="grow">{w.world.name}</h2>
                {!pick && <button className="ib" onClick={() => setManage(w.id)} aria-label={t('More options for {name}', { name: w.world.name })}><Icon name="more" /></button>}
              </div>
              <p className="wl-pitch">{w.world.pitch}</p>
              <dl className="kv">
                {!pick && <div><dt>{t('Source')}</dt><dd>{sourceOf(w)}</dd></div>}
                <div><dt>{t('Powers')}</dt><dd>{t(POWERS[w.world.rules.powers])}</dd></div>
                <div><dt>{t('Usual style')}</dt><dd>{t(STYLES[w.world.rules.style])}</dd></div>
                {!pick && <div><dt>{t('Size')}</dt><dd>{sizeOf(w.world)}</dd></div>}
                <div><dt>{t('Stories')}</dt>{stories.length === 0 ? <dd className="t-2">{t('None yet')}</dd> : <dd>{stories.length} <span className="t-2">· {stories[0]!.title}{andMore(stories.length)}</span></dd>}</div>
                {lawsRow(lawsOf(w.world))}
                {!pick && <div><dt>{t('Built for')}</dt><dd className="num">{money(w.cost, 2)}{w.simulated && <span className="t-2"> · {t('by the demo builder, nothing charged')}</span>}</dd></div>}
              </dl>
              {pick
                ? <a className="btn btn-soft" href={href(`character-new/${w.id}`)}>{t('Start here')}<Icon name="arrow" size={18} /></a>
                : <a className="btn" href={href(`character-new/${w.id}`)}>{t('Start a story here')}</a>}
            </article>
          );
        })}

        {/* The hand-made world that comes with the app, and its one ready-made story. */}
        <article className="card wl-card" style={{ '--a': a.sample.world.accent } as CSSProperties}>
          <div className="wl-card-h">
            <span className="wl-mark" aria-hidden="true"><Icon name="globe" size={22} /></span>
            <h2 className="grow">{a.sample.world.name}</h2>
            <span className="tag">{t('Sample')}</span>
            {!pick && <button className="ib" onClick={() => setLawsOpen(a.sample.id)} aria-label={t('Laws of {world}', { world: a.sample.world.name })}><Icon name="more" /></button>}
          </div>
          <p className="wl-pitch">{a.sample.world.pitch}</p>
          <dl className="kv">
            {!pick && <div><dt>{t('Source')}</dt><dd>{t('Comes with the app')}</dd></div>}
            <div><dt>{t('Powers')}</dt><dd>{t(POWERS[a.sample.world.rules.powers])}</dd></div>
            <div><dt>{t('Usual style')}</dt><dd>{t(STYLES[a.sample.world.rules.style])}</dd></div>
            {!pick && <div><dt>{t('Size')}</dt><dd>{sizeOf(a.sample.world)}</dd></div>}
            <div><dt>{t('Stories')}</dt>{sampleStories.length === 0 ? <dd className="t-2">{t('None yet')}</dd> : <dd>{sampleStories.length} <span className="t-2">· {sampleStories[0]!.title}{andMore(sampleStories.length)}</span></dd>}</div>
            {lawsRow(a.lawsOfWorld(a.sample.id))}
          </dl>
          <p className="t-sm t-2">{t('Two ways in. “{story}” is ready-made: you play Aren, a courier, from the twelfth day of his journey, among people who already know him. Or arrive as a stranger with a character of your own, on the first day.', { story: a.sample.story })}</p>
          <div className="stack-s wl-two">
            <button className={`btn${pick ? ' btn-soft' : ''}`} onClick={startSample}>{t('Start {story}', { story: a.sample.story })}{pick && <Icon name="arrow" size={18} />}</button>
            <a className="btn" href={href(`character-new/${a.sample.id}`)}>{t('Make your own character')}</a>
          </div>
        </article>

        <a className="card wl-new" href={href('world-new')}>
          <Icon name="plus" size={24} />
          {a.worlds.length === 0 ? t('Create your first world') : t('Create a new world')}
          <span>{t('Describe one in a few lines, or name a setting you already know')}</span>
        </a>
      </div>

      {!pick && <p className="wl-note"><Icon name="info" size={16} /><span>{t('A world is a template you can reuse. Each story plays in its own copy, so nothing that happens in a story changes the world it started from.')}</span></p>}

      {manage && (
        <Modal title={manage.world.name} onClose={() => setManage(null)}>
          <div className="card card-flush">
            {renaming === null ? (
              <button className="row" onClick={() => setRenaming(manage.world.name)}>
                <Icon name="edit" className="t-2" />
                <span className="grow"><span className="row-t">{t('Rename')}</span></span>
              </button>
            ) : (
              <form className="row rename" onSubmit={(e) => { e.preventDefault(); a.renameWorld(manage.id, renaming); setRenaming(null); }}>
                <Icon name="edit" className="t-2" />
                <input className="input grow" value={renaming} maxLength={48} autoFocus aria-label={t('The world’s name')} onChange={(e) => setRenaming(e.target.value)} />
                <button className="btn btn-primary btn-fit" type="submit" disabled={!renaming.trim()}>{t('Save')}</button>
                <button className="btn btn-fit" type="button" onClick={() => setRenaming(null)}>{t('Cancel')}</button>
              </form>
            )}
            <button className="row" onClick={() => { setLawsOpen(manage.id); setManage(null); }}>
              <Icon name="lock" className="t-2" />
              <span className="grow"><span className="row-t">{t('Laws of this world')}</span><span className="row-s">{lawsOf(manage.world).length ? tn(lawsOf(manage.world).length, '{n} law. Change it for the stories begun afterwards.', '{n} laws. Change them for the stories begun afterwards.') : t('None yet. Add what is always true here.')}</span></span>
              <Icon name="right" size={18} className="t-2" />
            </button>
            <button className="row" onClick={() => { setScalesOpen(manage.id); setManage(null); }}>
              <Icon name="chart" className="t-2" />
              <span className="grow"><span className="row-t">{t('Power scales')}</span><span className="row-s">{manage.world.rules.scales ? t('Up to {highest}; a new hero up to {hero}.', { highest: t(SCALE_LABEL[manage.world.rules.scales.highest]), hero: t(SCALE_LABEL[manage.world.rules.scales.hero]) }) : t('None: everyone is ordinary. For gods, kaiju or a superhuman hero.')}</span></span>
              <Icon name="right" size={18} className="t-2" />
            </button>
            <button className="row" onClick={() => exportIt(manage)}>
              <Icon name="download" className="t-2" />
              <span className="grow"><span className="row-t">{t('Export to a file')}</span><span className="row-s">{t('To back it up, move it or share it · {size}. Nothing about you is in the file.', { size: fileSize(new Blob([a.exportWorld(manage.id) ?? '']).size) })}</span></span>
            </button>
          </div>
          {!confirm
            ? <button className="btn btn-danger" style={{ flex: 'none' }} onClick={() => setConfirm(true)}><Icon name="trash" size={18} />{t('Delete this world')}</button>
            : (
              <div className="alert alert-err">
                <Icon name="warn" />
                <div className="stack-s grow">
                  <div><b>{t('Delete “{name}”?', { name: manage.world.name })}</b><p>{t('This cannot be undone. Export it first if you may want it back.')}</p></div>
                  <div className="inline">
                    <button className="btn btn-danger btn-fit" onClick={() => { a.removeWorld(manage.id); setManage(null); }}>{t('Delete')}</button>
                    <button className="btn btn-fit" onClick={() => setConfirm(false)}>{t('Keep it')}</button>
                  </div>
                </div>
              </div>
            )}
          <p className="t-sm t-2">{t('Deleting a world does not delete its stories. Each story keeps its own copy of the world and can still be played.')}</p>
        </Modal>
      )}

      {lawsOpen && <LawsSheet id={lawsOpen} onClose={() => setLawsOpen(null)} />}
      {scalesOpen && <ScalesSheet id={scalesOpen} onClose={() => setScalesOpen(null)} />}

      {incoming && (
        <Modal title={t('Import “{name}”?', { name: incoming.world.name })} onClose={() => setIncoming(null)} foot={
          <>
            <button type="button" className="btn" onClick={() => setIncoming(null)}>{t('Cancel')}</button>
            <button type="button" className="btn btn-primary" onClick={() => { a.keepWorld(incoming); setIncoming(null); setNote(t('World imported. It is in your worlds.')); }}><Icon name="check" size={18} />{t('Keep this world')}</button>
          </>
        }>
          <p>{t('This world comes with laws of its own. The narrator is given them word for word with every turn of every story begun in it, so read them first. You can change them later on the world’s card.')}</p>
          <LawsList laws={lawsOf(incoming.world)} />
        </Modal>
      )}

      {drop && (
        <Modal title={t('Delete this unfinished world?')} onClose={() => setDropDraft(null)}>
          <p>{drop.usage.length > 0
            ? (drop.usage.every((u) => u.simulated)
              ? t('What has been built so far is thrown away. The {price} it would have cost is not given back.', { price: money(drop.usage.reduce((sum, u) => sum + u.cost, 0), 2) })
              : t('What has been built so far is thrown away. The {price} already spent on it is not given back.', { price: money(drop.usage.reduce((sum, u) => sum + u.cost, 0), 2) }))
            : t('Nothing has been built or spent yet. What you typed is thrown away.')}</p>
          <div className="inline">
            <button className="btn btn-danger btn-fit" onClick={() => { a.removeDraft(drop.id); setDropDraft(null); }}>{t('Delete')}</button>
            <button className="btn btn-fit" onClick={() => setDropDraft(null)}>{t('Keep it')}</button>
          </div>
        </Modal>
      )}
    </LibraryPage>
  );
}
