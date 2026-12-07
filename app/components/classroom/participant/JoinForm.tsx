import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NAME_STORAGE_KEY, requestJoin, validateJoinInput, type JoinFailure, type JoinSuccess } from './join';
import { Input } from '~/components/ui/Input';
import { Label } from '~/components/ui/Label';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

interface JoinFormProps {
  slug: string;

  /** Called after a successful join. Default: full page load of the editor. */
  onJoined?: (result: JoinSuccess) => void;
}

const INPUT_CLASS =
  'h-11 text-base sm:text-sm border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary placeholder:text-bolt-elements-textTertiary focus-visible:ring-accent-500 focus-visible:ring-offset-0';

function readStoredName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function storeName(name: string) {
  try {
    localStorage.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // Private mode: the name is only a convenience.
  }
}

/**
 * Where to go after joining: `?next=/s/<id>` (from "Join to remix" on a shared
 * project) leads back to that project. Anything else goes to the editor.
 */
export function nextPathAfterJoin(search: string): string {
  const next = new URLSearchParams(search).get('next') ?? '';

  return /^\/s\/[A-Za-z0-9_-]{1,64}$/.test(next) ? next : '/';
}

/** Password + name form for /r/:slug (FR-07). */
export function JoinForm({
  slug,
  onJoined = () => window.location.assign(nextPathAfterJoin(window.location.search)),
}: JoinFormProps) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<JoinFailure | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'joined'>('idle');
  const passwordRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stored = readStoredName();

    if (stored) {
      setName((current) => current || stored);
    }
  }, []);

  const focusField = (failure: JoinFailure) => {
    if (failure.field === 'password') {
      passwordRef.current?.focus();
    } else if (failure.field === 'name') {
      nameRef.current?.focus();
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (state !== 'idle') {
      return;
    }

    const invalid = validateJoinInput({ password, name });

    if (invalid) {
      setError(invalid);
      focusField(invalid);

      return;
    }

    setError(null);
    setState('sending');

    const result = await requestJoin({ slug, password, name });

    if (!result.ok) {
      setState('idle');
      setError(result.error);
      focusField(result.error);

      return;
    }

    storeName(result.data.participantName);
    setState('joined');
    onJoined(result.data);
  };

  const busy = state !== 'idle';

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" aria-busy={busy}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="join-password" className="text-bolt-elements-textPrimary">
          {t('Password')}
        </Label>
        <Input
          ref={passwordRef}
          id="join-password"
          name="password"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={error?.field === 'password' || undefined}
          aria-describedby={error ? 'join-error' : undefined}
          disabled={busy}
          className={INPUT_CLASS}
          placeholder={t('e.g. kiwi-7-mond')}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="join-name" className="text-bolt-elements-textPrimary">
          {t('Your name')}
        </Label>
        <Input
          ref={nameRef}
          id="join-name"
          name="name"
          type="text"
          autoComplete="nickname"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={error?.field === 'name' || undefined}
          aria-describedby={error ? 'join-error join-name-hint' : 'join-name-hint'}
          disabled={busy}
          className={INPUT_CLASS}
        />
        <p id="join-name-hint" className="text-xs text-bolt-elements-textTertiary">
          {t('Use the same name next time to keep your budget.')}
        </p>
      </div>

      {error && (
        <div
          id="join-error"
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400"
        >
          <span className="i-ph:warning-circle shrink-0 mt-0.5" />
          <span>{error.message}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={busy}
        className={classNames(
          'flex h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium',
          'bg-accent-700 text-accent-on hover:bg-accent-800 dark:bg-accent-500 dark:hover:bg-accent-600 transition-colors',
          'disabled:opacity-70 disabled:cursor-wait',
        )}
      >
        {busy && <span className="i-ph:spinner animate-spin" />}
        {state === 'joined' ? t('Opening editor…') : state === 'sending' ? t('Joining…') : t('Join')}
      </button>
    </form>
  );
}
