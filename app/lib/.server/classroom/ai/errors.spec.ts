import { describe, expect, it } from 'vitest';
import { toClassroomAiError } from './errors';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

const withStatus = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode });

describe('toClassroomAiError', () => {
  useClassroomTestEnv();

  it('maps a 400 from the backend to model_rejected (German, choose another model)', () => {
    const error = toClassroomAiError(withStatus('schema produces a constraint that has too many states', 400));

    expect(error?.body).toMatchObject({ code: 'model_rejected', statusCode: 400 });
    expect(error?.body.message).toContain('anderes Modell');
  });

  it('keeps 5xx and network failures as ai_unavailable', () => {
    expect(toClassroomAiError(withStatus('bad gateway', 502))?.body.code).toBe('ai_unavailable');
    expect(toClassroomAiError(new Error('fetch failed'))?.body.code).toBe('ai_unavailable');
  });

  it('maps context-length errors to context_too_long even with status 400', () => {
    expect(toClassroomAiError(withStatus('maximum context length exceeded', 400))?.body.code).toBe('context_too_long');
  });
});
