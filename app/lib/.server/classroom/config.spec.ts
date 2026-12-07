import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getClassroomConfig, isClassroomMode, setRuntimeProbeForTests } from './config';

describe('classroom config', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setRuntimeProbeForTests({ sqlite: true, dev: false });
    vi.stubEnv('DEFAULT_LOCALE', '');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    setRuntimeProbeForTests(undefined);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('defaults to German in classroom mode and English when it is off', () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    expect(getClassroomConfig()).toMatchObject({ enabled: true, defaultLocale: 'de' });

    vi.stubEnv('CLASSROOM_MODE', 'off');
    expect(getClassroomConfig()).toMatchObject({ enabled: false, defaultLocale: 'en' });
  });

  it('reads a German decimal comma and blocks spending on an invalid monthly budget', () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    vi.stubEnv('MONTHLY_BUDGET_USD', '10,50');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(10.5);

    vi.stubEnv('MONTHLY_BUDGET_USD', '10 USD');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(0);
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(0);
    expect(warn.mock.calls.filter(([line]: unknown[]) => String(line).includes('config_invalid_number'))).toHaveLength(
      1,
    );

    vi.stubEnv('MONTHLY_BUDGET_USD', '1.000');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(0);
    vi.stubEnv('MONTHLY_BUDGET_USD', '1000');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(1000);
    vi.stubEnv('MONTHLY_BUDGET_USD', '7.5');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(7.5);

    vi.stubEnv('MONTHLY_BUDGET_USD', '');
    expect(getClassroomConfig().monthlyBudgetUsd).toBe(50);
  });

  it('uses DEFAULT_LOCALE when it is set explicitly', () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');
    vi.stubEnv('DEFAULT_LOCALE', 'de');
    expect(getClassroomConfig().defaultLocale).toBe('de');

    vi.stubEnv('CLASSROOM_MODE', 'on');
    vi.stubEnv('DEFAULT_LOCALE', 'en');
    expect(getClassroomConfig().defaultLocale).toBe('en');
  });

  it('reads CLASSROOM_MODE from the fallback env object', () => {
    vi.stubEnv('CLASSROOM_MODE', '');
    expect(getClassroomConfig({ CLASSROOM_MODE: 'off' })).toMatchObject({ enabled: false, defaultLocale: 'en' });
    expect(isClassroomMode({ CLASSROOM_MODE: 'off' })).toBe(false);
  });

  it('turns classroom mode off in dev without node:sqlite, with one warning', () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    setRuntimeProbeForTests({ sqlite: false, dev: true });

    expect(getClassroomConfig()).toMatchObject({ enabled: false, defaultLocale: 'en' });
    expect(isClassroomMode()).toBe(false);
    expect(getClassroomConfig().enabled).toBe(false);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('classroom_mode_dev_fallback');
  });

  it('never turns classroom mode off on its own in a production build', () => {
    vi.stubEnv('CLASSROOM_MODE', '');
    setRuntimeProbeForTests({ sqlite: false, dev: false });

    expect(getClassroomConfig()).toMatchObject({ enabled: true, defaultLocale: 'de' });
    expect(isClassroomMode()).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps classroom mode on in dev when node:sqlite is available', () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    setRuntimeProbeForTests({ sqlite: true, dev: true });

    expect(getClassroomConfig().enabled).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('detects node:sqlite in this Node test runtime', () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    setRuntimeProbeForTests(undefined);

    expect(getClassroomConfig().enabled).toBe(true);
  });
});
