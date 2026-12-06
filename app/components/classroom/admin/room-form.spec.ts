import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  defaultEndsAt,
  duplicateToForm,
  emptyRoomForm,
  formToPayload,
  fromDateTimeLocal,
  parseUsd,
  percentOf,
  toDateTimeLocal,
  validateRoomForm,
  type RoomFormValues,
} from './room-form';
import type { AdminRoom } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

const NOW = new Date(2026, 11, 6, 14, 30).getTime();

function valid(overrides: Partial<RoomFormValues> = {}): RoomFormValues {
  return {
    ...emptyRoomForm(new Date(NOW)),
    name: 'Code Night',
    models: [{ id: 'openai/gpt-5-mini', label: 'GPT-5 mini', description: 'schnell und günstig' }],
    defaultModel: 'openai/gpt-5-mini',
    ...overrides,
  };
}

const room: AdminRoom = {
  id: 'r1',
  slug: 'code-night-abc',
  name: 'Code Night',
  leader: 'Michi',
  budgetTotalUsd: 20,
  budgetPersonUsd: 1.5,
  models: [{ id: 'a/b', label: 'B', description: 'stark' }],
  defaultModel: 'a/b',
  endsAt: NOW - 60_000,
  closedAt: NOW - 60_000,
  createdAt: NOW - 3_600_000,
  status: 'closed',
  deleteAt: NOW + 30 * 86_400_000,
  joinUrl: 'https://example.org/r/code-night-abc',
  spentUsd: 3,
  requestCount: 10,
  participantCount: 4,
  shareCount: 2,
  password: 'kiwi-12-mond',
};

describe('room form helpers', () => {
  beforeEach(() => setLocale('de'));
  afterEach(() => setLocale('de'));

  it('defaults to 10 $ total, 0.5 $ per person and today 23:59 local', () => {
    const form = emptyRoomForm(new Date(NOW));

    expect(form.budgetTotalUsd).toBe('10');
    expect(form.budgetPersonUsd).toBe('0.5');
    expect(form.endsAt).toBe('2026-12-06T23:59');
    expect(fromDateTimeLocal(form.endsAt)).toBe(defaultEndsAt(new Date(NOW)));
  });

  it('round-trips local date times and rejects invalid ones', () => {
    expect(toDateTimeLocal(fromDateTimeLocal('2026-03-01T08:05'))).toBe('2026-03-01T08:05');
    expect(fromDateTimeLocal('2026-02-31T10:00')).toBeNaN();
    expect(fromDateTimeLocal('')).toBeNaN();
  });

  it('parses dollar amounts with comma or dot', () => {
    expect(parseUsd('0,5')).toBe(0.5);
    expect(parseUsd(' 12.25 ')).toBe(12.25);
    expect(parseUsd('abc')).toBeNaN();
    expect(parseUsd('-1')).toBeNaN();
  });

  it('accepts a valid form', () => {
    expect(validateRoomForm(valid(), { now: NOW })).toEqual({});
  });

  it('reports German messages per field', () => {
    const errors = validateRoomForm(
      valid({ name: ' ', budgetTotalUsd: '0', budgetPersonUsd: 'x', models: [], endsAt: '2026-12-06T10:00' }),
      { now: NOW },
    );

    expect(errors).toEqual({
      name: 'Bitte gib einen Raumnamen ein (1 bis 80 Zeichen).',
      budgetTotalUsd: 'Das Gesamtbudget muss größer als 0 sein.',
      budgetPersonUsd: 'Das Budget pro Person muss größer als 0 sein.',
      models: 'Bitte wähl 1 bis 3 Modelle aus.',
      endsAt: 'Bitte wähl ein Enddatum in der Zukunft.',
    });
  });

  it('checks person budget against total budget, password length and default model', () => {
    expect(validateRoomForm(valid({ budgetPersonUsd: '11' }), { now: NOW }).budgetPersonUsd).toBe(
      'Das Budget pro Person darf nicht größer als das Gesamtbudget sein.',
    );
    expect(validateRoomForm(valid({ password: 'abc' }), { now: NOW, checkPassword: true }).password).toBe(
      'Das Passwort muss 4 bis 64 Zeichen haben.',
    );
    expect(validateRoomForm(valid({ defaultModel: 'other' }), { now: NOW }).defaultModel).toBe(
      'Das Standardmodell muss eines der gewählten Modelle sein.',
    );
  });

  it('skips the end date check when the date is unchanged on edit', () => {
    expect(validateRoomForm(valid({ endsAt: '2026-12-06T10:00' }), { now: NOW, checkEndsAt: false })).toEqual({});
  });

  it('duplicates all settings except password, with a future end date', () => {
    const form = duplicateToForm(room, new Date(NOW));

    expect(form).toMatchObject({
      name: 'Code Night (Kopie)',
      leader: 'Michi',
      password: '',
      budgetTotalUsd: '20',
      budgetPersonUsd: '1.5',
      models: room.models,
      defaultModel: 'a/b',
      endsAt: '2026-12-06T23:59',
    });
  });

  it('builds the API payload and leaves out an unchanged end date', () => {
    const values = valid({ budgetPersonUsd: '0,75' });

    expect(formToPayload(values, { includeEndsAt: false })).toEqual({
      name: 'Code Night',
      leader: '',
      budgetTotalUsd: 10,
      budgetPersonUsd: 0.75,
      models: values.models,
      defaultModel: 'openai/gpt-5-mini',
    });
    expect(formToPayload(values, { includeEndsAt: true }).endsAt).toBe(fromDateTimeLocal(values.endsAt));
  });

  it('clamps spend percentages', () => {
    expect(percentOf(5, 10)).toBe(50);
    expect(percentOf(20, 10)).toBe(100);
    expect(percentOf(1, 0)).toBe(100);
  });
});
