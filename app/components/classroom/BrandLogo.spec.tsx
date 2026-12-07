import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from './BrandLogo';

describe('BrandLogo', () => {
  it('shows the product name as one accessible label, split into word and accent part', () => {
    render(<BrandLogo className="text-2xl" />);

    const logo = screen.getByLabelText('cmd.diy');
    expect(logo.textContent).toBe('cmd.diy');
    expect(logo.className).toContain('text-2xl');
    expect(screen.getByText('.diy').className).toContain('text-bolt-elements-item-contentAccent');
  });
});
