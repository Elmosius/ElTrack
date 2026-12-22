// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTheme } from './use-theme';

function ThemeProbe() {
  const { mode, resolvedTheme, setMode } = useTheme();

  return (
    <section>
      <span data-testid='mode'>{mode}</span>
      <span data-testid='resolved'>{resolvedTheme}</span>
      <button onClick={() => setMode('light')}>Light</button>
      <button onClick={() => setMode('dark')}>Dark</button>
      <button onClick={() => setMode('auto')}>Auto</button>
    </section>
  );
}

let root: Root | undefined;
let mediaMatches = false;
let mediaListeners: Array<(event: MediaQueryListEvent) => void>;

function configureMediaQuery(matches: boolean) {
  mediaMatches = matches;
  mediaListeners = [];
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: mediaMatches,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === 'function') mediaListeners.push(listener as (event: MediaQueryListEvent) => void);
      },
      removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        mediaListeners = mediaListeners.filter((current) => current !== listener);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia,
  );
}

function setDeviceTheme(mode: 'light' | 'dark') {
  mediaMatches = mode === 'dark';
  const event = { matches: mediaMatches } as MediaQueryListEvent;
  act(() => mediaListeners.forEach((listener) => listener(event)));
}

function value(testId: string) {
  return document.querySelector(`[data-testid='${testId}']`)?.textContent;
}

const recoverableError = vi.fn();

async function hydrateWithStoredTheme(stored: string | null, deviceTheme: 'light' | 'dark', strict = false) {
  configureMediaQuery(deviceTheme === 'dark');
  if (stored === null) localStorage.removeItem('theme');
  else localStorage.setItem('theme', stored);
  const browserWindow = window;
  vi.stubGlobal('window', undefined);
  const serverMarkup = renderToString(<ThemeProbe />);
  vi.stubGlobal('window', browserWindow);
  document.getElementById('app')!.innerHTML = serverMarkup;
  if (stored === 'dark') {
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  await act(async () => {
    root = hydrateRoot(document.getElementById('app')!, strict ? <StrictMode><ThemeProbe /></StrictMode> : <ThemeProbe />, {
      onRecoverableError: recoverableError,
    });
  });
}

describe('useTheme hydration and synchronization', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '<div id="app"></div>';
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
    localStorage.clear();
    mediaListeners = [];
    recoverableError.mockReset();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = undefined;
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hydrates a stored Dark preference without a mismatch or overwriting it', async () => {
    await hydrateWithStoredTheme('dark', 'light');

    expect(recoverableError).not.toHaveBeenCalled();
    expect(value('mode')).toBe('dark');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it.each([
    ['auto', 'dark', 'auto', 'dark'],
    ['light', 'dark', 'light', 'light'],
    ['invalid', 'dark', 'auto', 'dark'],
  ] as const)('hydrates %s mode with a %s device', async (stored, device, expectedMode, expectedResolved) => {
    await hydrateWithStoredTheme(stored, device);

    expect(recoverableError).not.toHaveBeenCalled();
    expect(value('mode')).toBe(expectedMode);
    expect(value('resolved')).toBe(expectedResolved);
    expect(document.documentElement.classList.contains(expectedResolved)).toBe(true);
    expect(localStorage.getItem('theme')).toBe(stored === 'invalid' ? 'invalid' : stored);
  });

  it('updates manual mode, system changes, and cross-tab storage changes', async () => {
    await hydrateWithStoredTheme('dark', 'light');

    await act(async () => {
      document.querySelector<HTMLButtonElement>('button')!.click();
    });
    expect(value('mode')).toBe('light');
    expect(value('resolved')).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');

    await act(async () => {
      document.querySelectorAll<HTMLButtonElement>('button')[2]!.click();
    });
    expect(value('mode')).toBe('auto');
    expect(value('resolved')).toBe('light');
    expect(localStorage.getItem('theme')).toBeNull();

    setDeviceTheme('dark');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    localStorage.setItem('theme', 'light');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'light' })));
    expect(value('mode')).toBe('light');
    expect(value('resolved')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);

    localStorage.clear();
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null })));
    expect(value('mode')).toBe('auto');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('keeps a fixed preference when the device theme changes', async () => {
    await hydrateWithStoredTheme('dark', 'light');

    setDeviceTheme('dark');
    setDeviceTheme('light');

    expect(value('mode')).toBe('dark');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('keeps manual mode and follows Auto even when storage access is denied', async () => {
    await hydrateWithStoredTheme(null, 'dark');
    const denied = () => { throw new Error('storage unavailable'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied);

    await act(async () => {
      document.querySelectorAll<HTMLButtonElement>('button')[1]!.click();
    });
    setDeviceTheme('light');
    expect(value('mode')).toBe('dark');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    await act(async () => {
      document.querySelectorAll<HTMLButtonElement>('button')[2]!.click();
    });
    expect(value('mode')).toBe('auto');
    expect(value('resolved')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    setDeviceTheme('dark');
    expect(value('resolved')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('follows Auto when removing a stored manual preference fails', async () => {
    await hydrateWithStoredTheme('dark', 'dark');
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });

    await act(async () => {
      document.querySelectorAll<HTMLButtonElement>('button')[2]!.click();
    });
    setDeviceTheme('light');
    expect(value('mode')).toBe('auto');
    expect(value('resolved')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('falls back without crashing when storage and matchMedia are unavailable', async () => {
    localStorage.setItem('theme', 'dark');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    vi.stubGlobal('matchMedia', vi.fn(() => {
      throw new Error('matchMedia unavailable');
    }));

    const browserWindow = window;
    vi.stubGlobal('window', undefined);
    const serverMarkup = renderToString(<ThemeProbe />);
    vi.stubGlobal('window', browserWindow);
    document.getElementById('app')!.innerHTML = serverMarkup;

    await act(async () => {
      root = hydrateRoot(document.getElementById('app')!, <ThemeProbe />, { onRecoverableError: recoverableError });
    });

    expect(recoverableError).not.toHaveBeenCalled();
    expect(value('mode')).toBe('auto');
    expect(value('resolved')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
  });

  it('does not apply or persist the server default before reading browser state in StrictMode', async () => {
    await hydrateWithStoredTheme('dark', 'light', true);
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(mediaListeners).toHaveLength(1);

    await act(async () => root?.unmount());
    root = undefined;
    expect(mediaListeners).toHaveLength(0);
  });
});
