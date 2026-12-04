import { describe, expect, it } from 'vitest';
import {
  blocksEmbedding,
  browserReducer,
  hostOf,
  linkForBrowser,
  parseAddress,
  type BrowserState,
} from './browser';

describe('parseAddress', () => {
  it('adds https:// when the visitor leaves it off', () => {
    expect(parseAddress('example.com')).toBe('https://example.com/');
    expect(parseAddress('  github.com/SODUSOLA  ')).toBe('https://github.com/SODUSOLA');
    expect(parseAddress('http://example.com/a?b=1')).toBe('http://example.com/a?b=1');
    expect(parseAddress('localhost:3000/x')).toBe('https://localhost:3000/x');
  });

  it('refuses anything that is not a web address, including code-running schemes', () => {
    for (const bad of [
      '',
      '   ',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'mailto:a@b.com',
      'two words.com',
      'nonsense',
    ]) {
      expect(parseAddress(bad), bad).toBeNull();
    }
  });
});

describe('blocksEmbedding', () => {
  it('knows the big sites that refuse to be shown inside other pages', () => {
    expect(blocksEmbedding('https://github.com/SODUSOLA')).toBe(true);
    expect(blocksEmbedding('https://www.linkedin.com/in/x')).toBe(true);
    expect(blocksEmbedding('https://gist.github.com/x')).toBe(true);
  });
  it('lets everything else be tried, including look-alike hostnames', () => {
    expect(blocksEmbedding('https://my-app.vercel.app')).toBe(false);
    expect(blocksEmbedding('https://notgithub.com')).toBe(false);
    expect(blocksEmbedding('nope')).toBe(false);
  });
  it('names the host without www', () => {
    expect(hostOf('https://www.example.com/a')).toBe('example.com');
  });
});

describe('browserReducer', () => {
  const open = (state: BrowserState | null, address: string) =>
    browserReducer(state, { type: 'open', address });

  it('opens, then goes back and forward through the addresses opened', () => {
    let state = open(null, 'https://a.com/')!;
    state = open(state, 'https://b.com/')!;
    expect(state.history[state.index]).toBe('https://b.com/');
    state = browserReducer(state, { type: 'back' })!;
    expect(state.history[state.index]).toBe('https://a.com/');
    state = browserReducer(state, { type: 'back' })!; // can't go before the start
    expect(state.index).toBe(0);
    state = browserReducer(state, { type: 'forward' })!;
    expect(state.history[state.index]).toBe('https://b.com/');
  });

  it('drops the "forward" pages when a new address is opened after going back', () => {
    let state = open(open(null, 'https://a.com/'), 'https://b.com/')!;
    state = browserReducer(state, { type: 'back' })!;
    state = open(state, 'https://c.com/')!;
    expect(state.history).toEqual(['https://a.com/', 'https://c.com/']);
  });

  it('ignores opening the page that is already showing, and reload bumps a counter', () => {
    const state = open(null, 'https://a.com/')!;
    expect(open(state, 'https://a.com/')).toBe(state);
    expect(browserReducer(state, { type: 'reload' })!.reloads).toBe(1);
  });

  it('closes to null', () => {
    expect(browserReducer(open(null, 'https://a.com/'), { type: 'close' })).toBeNull();
  });
});

describe('linkForBrowser', () => {
  function click(html: string, init: Partial<MouseEvent> = {}) {
    document.body.innerHTML = html;
    const target = document.querySelector('a, span')!;
    return linkForBrowser(
      {
        button: 0,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        target,
        ...init,
      },
      'http://localhost:3000',
    );
  }

  it('takes plain clicks on outside web links', () => {
    expect(click('<a href="https://github.com/x"><span>go</span></a>')).toBe(
      'https://github.com/x',
    );
  });

  it('leaves everything else to the browser', () => {
    expect(click('<a href="https://github.com/x">go</a>', { ctrlKey: true })).toBeNull();
    expect(click('<a href="https://github.com/x">go</a>', { metaKey: true })).toBeNull();
    expect(click('<a href="https://github.com/x">go</a>', { button: 1 })).toBeNull();
    expect(click('<a href="mailto:a@b.com">mail</a>')).toBeNull();
    expect(click('<a href="/resumes/cv.pdf" download>cv</a>')).toBeNull();
    expect(click('<a href="http://localhost:3000/x">same site</a>')).toBeNull();
    expect(click('<span>not a link</span>')).toBeNull();
    expect(
      click('<div data-mini-browser><a href="https://github.com/x">inside</a></div>'),
    ).toBeNull();
  });
});
