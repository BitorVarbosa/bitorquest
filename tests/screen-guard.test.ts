// A screen that fails while it is drawn shows what went wrong, in the frame of the app, instead of a blank page; and
// another address tries the screen again (src/app/ScreenGuard.tsx, around the routed screen in Root.tsx).
// React does not run error boundaries when it renders on the server, and these tests run in node with no page. So what
// React asks the guard when a screen throws, and at a new address, is asked here directly, and what the guard then
// draws is rendered with react-dom/server. The app, the address and one screen are stubbed; the shell is the real one.
import { describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ hash: '#/usage' }));
vi.mock('../src/app/app', () => ({ useApp: () => ({ ready: true, settings: { onboarded: true }, session: null, stories: [], saveProblem: null }), app: {} }));
vi.mock('../src/app/router', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/app/router')>();
  return { ...real, useRoute: () => real.parseHash(holder.hash) };
});
vi.mock('../src/app/components/Backdrop', () => ({ Backdrop: () => null }));
vi.mock('../src/app/screens/Usage', () => ({ Usage: () => 'The usage screen' }));

import { createElement as h, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from '../src/app/Root';
import { ScreenGuard, messageOf } from '../src/app/ScreenGuard';
import { parseHash } from '../src/app/router';
import { Usage } from '../src/app/screens/Usage';
import { setLang } from '../src/i18n';
import '../src/i18n/pt';

const propsAt = (hash: string) => ({ route: parseHash(hash), children: h('p', null, 'The screen') });

/** What the guard draws at an address: the screen, or, once `thrown` was thrown while drawing it, what stands in its place. */
function drawn(hash: string, thrown?: { error: unknown }): string {
  const props = propsAt(hash);
  const guard = new ScreenGuard(props);
  // As React does: the address is taken before the first draw, and what was thrown is kept when a draw fails.
  guard.state = { ...guard.state, ...ScreenGuard.getDerivedStateFromProps(props, guard.state) };
  if (thrown) guard.state = { ...guard.state, ...ScreenGuard.getDerivedStateFromError(thrown.error) };
  return renderToStaticMarkup(guard.render());
}

describe('the guard around the routed screen', () => {
  it('holds whichever screen the address picks, and is told the address', () => {
    holder.hash = '#/usage';
    const render = vi.spyOn(ScreenGuard.prototype, 'render');
    try {
      expect(renderToStaticMarkup(h(App))).toBe('The usage screen');
      expect(render).toHaveBeenCalledTimes(1);
      const guard = render.mock.contexts[0] as ScreenGuard;
      expect(guard.props.route.name).toBe('usage');
      expect(isValidElement(guard.props.children) && guard.props.children.type).toBe(Usage);
    } finally {
      render.mockRestore();
    }
  });

  it('draws the screen as it is while nothing has gone wrong', () => {
    expect(renderToStaticMarkup(h(ScreenGuard, propsAt('#/worlds')))).toBe('<p>The screen</p>');
    expect(drawn('#/journal/threads')).toBe('<p>The screen</p>');
  });
});

describe('a screen that stopped', () => {
  it('gives way to a message: that the screen stopped, what was thrown, a way back to the worlds and a reload', () => {
    const html = drawn('#/character-new/w1?auto=empty', { error: new TypeError('story.world is undefined') });
    expect(html).not.toContain('The screen<');
    expect(html).toContain('<div class="alert alert-err sys sys-err" role="alert">');
    expect(html).toContain('This screen stopped working');
    expect(html).toContain('<p class="sys-more">TypeError: story.world is undefined</p>');
    expect(html).toContain('<a class="btn btn-primary" href="#/worlds">Back to your worlds</a>');
    expect(html).toMatch(/<button type="button" class="btn"><svg [^>]*>.*?<\/svg>Reload<\/button>/);
  });

  it('keeps the top bar and the navigation, so there is always a way elsewhere, even from inside a story', () => {
    const html = drawn('#/play', { error: new Error('boom') });
    expect(html).toContain('<div class="bar">');
    expect(html).toContain('Something went wrong');
    expect(html).toContain('<nav class="nav" aria-label="Primary">');
    for (const to of ['#/', '#/worlds', '#/usage', '#/settings']) expect(html).toContain(`href="${to}"`);
  });

  it('leads back to the stories when it is the worlds that stopped: a link to where you are would do nothing', () => {
    const html = drawn('#/worlds?pick', { error: new Error('boom') });
    expect(html).toContain('<a class="btn btn-primary" href="#/">Back to your stories</a>');
    expect(html).not.toContain('Back to your worlds');
  });

  it('stops for anything thrown, even nothing at all', () => {
    expect(drawn('#/usage', { error: undefined })).toContain('<p class="sys-more">undefined</p>');
  });

  it('keeps the message at the same address, and tries again at any other, even another tab of the same screen', () => {
    const guard = new ScreenGuard(propsAt('#/character/sheet'));
    let state = { ...guard.state, ...ScreenGuard.getDerivedStateFromProps(propsAt('#/character/sheet'), guard.state) };
    state = { ...state, ...ScreenGuard.getDerivedStateFromError(new Error('boom')) };
    expect(ScreenGuard.getDerivedStateFromProps(propsAt('#/character/sheet'), state)).toBeNull();
    for (const other of ['#/character/abilities', '#/character', '#/worlds', '#/worlds?pick', '#/']) {
      expect(ScreenGuard.getDerivedStateFromProps(propsAt(other), state), other).toMatchObject({ caught: null });
    }
  });

  it('is in Portuguese when the app is', () => {
    setLang('pt');
    try {
      const html = drawn('#/map', { error: new Error('boom') });
      for (const words of ['Algo deu errado', 'Esta tela parou de funcionar', 'Voltar aos seus mundos', 'Recarregar']) expect(html).toContain(words);
    } finally {
      setLang('en');
    }
  });
});

describe('the message of what was thrown', () => {
  it('names the kind of error and what it says, whatever was thrown, without throwing itself', () => {
    expect(messageOf(new TypeError('x is undefined'))).toBe('TypeError: x is undefined');
    expect(messageOf('a plain text')).toBe('a plain text');
    expect(messageOf(undefined)).toBe('undefined');
    expect(messageOf(Object.create(null))).toBe('[object Object]');
  });

  it('is cut short when it runs long', () => {
    const said = messageOf(new Error('y'.repeat(5000)));
    expect(said).toHaveLength(1001);
    expect(said.endsWith('yyy…')).toBe(true);
  });
});
