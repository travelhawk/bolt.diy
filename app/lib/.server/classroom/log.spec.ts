import { describe, expect, it } from 'vitest';
import { formatLogLine } from './log';

describe('classroom log', () => {
  it('formats key=value pairs and drops secret or content fields', () => {
    const line = formatLogLine('join_failed', {
      room: 'abc',
      password: 'kiwi-47-mond',
      apiKey: 'sk-secret',
      cookie: 'cr_part=x',
      prompt: 'Baue mir eine Seite',
      sessionToken: 't',
      count: 3,
      skipped: undefined,
    });

    expect(line).toBe('[classroom] join_failed room=abc count=3');
  });

  it('quotes values with spaces and truncates long ones', () => {
    expect(formatLogLine('x', { name: 'two words' })).toBe('[classroom] x name="two words"');
    expect(formatLogLine('x', { name: 'a'.repeat(300) }).length).toBeLessThan(240);
  });
});
