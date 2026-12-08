import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShowCodeToggle } from './ShowCodeToggle';
import { participantSession } from './test-fixtures';
import { SHOW_CODE_STORAGE_KEY, setShowCode, simpleViewStore } from '~/lib/classroom/simple-view';
import { classroomStore } from '~/lib/classroom/store';
import { localeStore } from '~/lib/i18n';

beforeEach(() => localeStore.set('de'));

afterEach(() => {
  classroomStore.set(null);
  setShowCode(false);
  localStorage.clear();
});

describe('ShowCodeToggle', () => {
  it('switches participants between the simple and the full view and remembers the choice', async () => {
    const onShowCode = vi.fn();
    classroomStore.set(participantSession());
    render(<ShowCodeToggle onShowCode={onShowCode} />);

    expect(simpleViewStore.get()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Code anzeigen' }));

    expect(simpleViewStore.get()).toBe(false);
    expect(onShowCode).toHaveBeenCalledOnce();
    expect(localStorage.getItem(SHOW_CODE_STORAGE_KEY)).toBe('1');

    await userEvent.click(screen.getByRole('button', { name: 'Code ausblenden' }));

    expect(simpleViewStore.get()).toBe(true);
    expect(onShowCode).toHaveBeenCalledOnce();
    expect(localStorage.getItem(SHOW_CODE_STORAGE_KEY)).toBe('0');
  });

  it('renders nothing outside participant mode', () => {
    const { container } = render(<ShowCodeToggle />);

    expect(container).toBeEmptyDOMElement();
  });
});
