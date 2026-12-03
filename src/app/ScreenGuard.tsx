// When a screen fails while it is drawn. Without a guard, one error anywhere in a screen takes the whole page down
// with it: on 2026-12-03 a hook out of order in the character screen left players on an empty dark page, with nothing
// to report. The guard shows what went wrong in its place, in the frame of the app, and tries again at another address.
import { Component, type ReactNode } from 'react';
import { t } from '../i18n';
import { href, type Route } from './router';
import { LibraryPage } from './Shell';
import { Icon } from './ui';

/** The address a route stands for. Another one, even of the same screen (a tab, a step), is a reason to try again. */
export const addressOf = (route: Route): string => `${route.name}/${route.arg ?? ''}?${route.query}`;

/** What was thrown, as one line worth reporting ("TypeError: …"). Whatever it was, this does not throw itself. */
export function messageOf(error: unknown): string {
  let said: string;
  try { said = String(error); } catch { said = Object.prototype.toString.call(error); }
  return said.length > 1000 ? `${said.slice(0, 1000)}…` : said;
}

interface GuardProps { route: Route; children: ReactNode }
interface GuardState { at: string | null; caught: { error: unknown } | null }

/**
 * Around the routed screen (Root.tsx). It is not keyed on the address: a key would draw the screen anew on every
 * change of tab or step and lose what the screen holds. It lets go of an error when the address changes instead.
 */
export class ScreenGuard extends Component<GuardProps, GuardState> {
  state: GuardState = { at: null, caught: null };

  static getDerivedStateFromProps(props: GuardProps, state: GuardState): Partial<GuardState> | null {
    const at = addressOf(props.route);
    return at === state.at ? null : { at, caught: null };
  }

  static getDerivedStateFromError(error: unknown): Partial<GuardState> {
    return { caught: { error } };
  }

  render(): ReactNode {
    const { caught } = this.state;
    return caught ? <ScreenStopped error={caught.error} screen={this.props.route.name} /> : this.props.children;
  }
}

/**
 * What stands in a failed screen's place. Drawn in the frame of the library, which asks the least of the app, so the
 * top bar and the navigation still work wherever the failure was, even inside a story.
 */
export function ScreenStopped({ error, screen }: { error: unknown; screen: string }) {
  return (
    <LibraryPage page="" title={t('Something went wrong')} wide="narrow">
      <div className="alert alert-err sys sys-err" role="alert">
        <Icon name="warn" />
        <div className="sys-b">
          <p className="sys-t">{t('This screen stopped working')}</p>
          <p>{t('This is a fault in the app, not something you did. If reloading does not help, the message below is worth reporting.')}</p>
          <div className="sys-acts">
            {/* A link to the screen you are on does nothing: from the worlds, the way out is to the stories. */}
            {screen === 'worlds'
              ? <a className="btn btn-primary" href={href('')}>{t('Back to your stories')}</a>
              : <a className="btn btn-primary" href={href('worlds')}>{t('Back to your worlds')}</a>}
            <button type="button" className="btn" onClick={() => window.location.reload()}><Icon name="refresh" size={18} />{t('Reload')}</button>
          </div>
          <p className="sys-more">{messageOf(error)}</p>
        </div>
      </div>
    </LibraryPage>
  );
}
