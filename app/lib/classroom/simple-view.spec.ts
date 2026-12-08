import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassroomMe } from './types';

const participant: ClassroomMe = {
  mode: 'participant',
  isAdmin: false,
  room: { id: 'r', slug: 's', name: 'Raum', models: [], defaultModel: 'm', endsAt: 1, status: 'active' },
  participant: { id: 'p', name: 'Anna' },
  budget: {
    person: { spent: 0, limit: 1, remaining: 1 },
    room: { spent: 0, limit: 1, remaining: 1 },
    global: { spent: 0, limit: 1, remaining: 1 },
    effectiveRemaining: 1,
    blockedBy: null,
  },
};

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    values,
  };
}

/* Fresh modules per test: the stored choice is read once at load, like a page reload. */
async function load() {
  vi.resetModules();

  const store = await import('./store');
  const simpleView = await import('./simple-view');

  return { ...store, ...simpleView };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('simple view', () => {
  it('is on for participants by default and off outside participant mode', async () => {
    vi.stubGlobal('window', { localStorage: memoryStorage() });

    const { classroomStore, isSimpleView } = await load();

    expect(isSimpleView()).toBe(false);

    classroomStore.set({ mode: 'admin', isAdmin: true } as ClassroomMe);
    expect(isSimpleView()).toBe(false);

    classroomStore.set(participant);
    expect(isSimpleView()).toBe(true);
  });

  it('keeps "show code" across a reload', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });

    const first = await load();
    first.classroomStore.set(participant);
    first.setShowCode(true);
    expect(first.isSimpleView()).toBe(false);

    const second = await load();
    second.classroomStore.set(participant);
    expect(second.isSimpleView()).toBe(false);

    second.setShowCode(false);
    expect(second.isSimpleView()).toBe(true);
    expect(storage.values.get(second.SHOW_CODE_STORAGE_KEY)).toBe('0');
  });

  it('falls back to the simple view when storage is blocked', async () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });

    const { classroomStore, isSimpleView, setShowCode } = await load();
    classroomStore.set(participant);
    expect(isSimpleView()).toBe(true);

    expect(() => setShowCode(true)).not.toThrow();
    expect(isSimpleView()).toBe(false);
  });
});
