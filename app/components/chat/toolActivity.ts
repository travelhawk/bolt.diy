import { isToolUIPart, lastAssistantMessageIsCompleteWithToolCalls, type UIMessage } from 'ai';
import { t } from '~/lib/i18n/t';
import { getToolName, getToolOutput, getToolState } from '~/lib/persistence/messageMigration';
import { TOOL_EXECUTION_DENIED, TOOL_EXECUTION_ERROR, TOOL_NO_EXECUTE_FUNCTION } from '~/utils/constants';

export function shouldContinueAfterToolResults({ messages }: { messages: UIMessage[] }) {
  if (!lastAssistantMessageIsCompleteWithToolCalls({ messages })) {
    return false;
  }

  // The server can retry invalid calls within its step limit. An error-only step must not start a fresh request.
  const parts = messages.at(-1)!.parts;
  const stepStart = parts.findLastIndex((part) => part.type === 'step-start');

  return parts
    .slice(stepStart + 1)
    .some((part) => isToolUIPart(part) && !part.providerExecuted && part.state === 'output-available');
}

export function getToolDisplayState(part: unknown) {
  const state = getToolState(part);
  const rawOutput = getToolOutput(part);
  const output = rawOutput && typeof rawOutput === 'object' ? (rawOutput as Record<string, unknown>) : {};

  if (
    state === 'output-error' ||
    state === 'output-denied' ||
    output.isError === true ||
    output.blocked === true ||
    [TOOL_EXECUTION_DENIED, TOOL_EXECUTION_ERROR, TOOL_NO_EXECUTE_FUNCTION].includes(rawOutput as any) ||
    (output.status === 'exited' && typeof output.exitCode === 'number' && output.exitCode !== 0)
  ) {
    return 'output-error';
  }

  if (
    state === 'output-available' &&
    output.status === 'running' &&
    ['project_run_command', 'project_get_process_output'].includes(getToolName(part) ?? '')
  ) {
    return 'process-running';
  }

  return state;
}

export function getToolDisplayError(part: unknown): string | undefined {
  if (getToolDisplayState(part) !== 'output-error') {
    return undefined;
  }

  const output = getToolOutput(part);

  if (output && typeof output === 'object') {
    // agent_complete: the joined `error` is model-facing English; show each problem translated.
    if ('problems' in output && Array.isArray(output.problems) && output.problems.length > 0) {
      return output.problems.map((problem) => translateToolMessage(String(problem))).join(' ');
    }

    if ('reason' in output && typeof output.reason === 'string') {
      return t(output.reason);
    }

    if ('error' in output && typeof output.error === 'string') {
      return translateToolMessage(output.error);
    }

    if ('exitCode' in output && typeof output.exitCode === 'number') {
      return t('Command exited with code {code}.', { code: output.exitCode });
    }
  }

  if (part && typeof part === 'object' && 'errorText' in part && typeof part.errorText === 'string') {
    return translateToolMessage(part.errorText);
  }

  return typeof output === 'string' ? t(output) : t('Tool execution failed.');
}

/** Model-facing English messages with variable parts; plain dictionary lookup misses them. */
function translateToolMessage(problem: string): string {
  const exited = /^Command exited with code (-?\d+)\.$/.exec(problem);

  if (exited) {
    return t('Command exited with code {code}.', { code: exited[1] });
  }

  const missing =
    /^Command not found: (.+) \(exit code 127\)\. If it is a project dependency, finish installing dependencies and retry (.+)\.$/.exec(
      problem,
    );

  if (missing) {
    return t(
      'Command not found: {name} (exit code 127). If it is a project dependency, finish installing dependencies and retry {command}.',
      { name: missing[1], command: missing[2] },
    );
  }

  const planned = /^Report planned criterion (.+) by its exact ID\.$/.exec(problem);

  if (planned) {
    return t('Report planned criterion {id} by its exact ID.', { id: planned[1] });
  }

  const unknown = /^Criterion (.+) is not in the recorded plan\.$/.exec(problem);

  if (unknown) {
    return t('Criterion {id} is not in the recorded plan.', { id: unknown[1] });
  }

  return t(problem);
}
