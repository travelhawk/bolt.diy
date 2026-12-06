import { useStore } from '@nanostores/react';
import { memo, useEffect, useState } from 'react';
import { IconButton } from './IconButton';
import { useT } from '~/lib/i18n';
import { themeStore, toggleTheme } from '~/lib/stores/theme';
import { getThemeMode } from '~/types/theme';

interface ThemeSwitchProps {
  className?: string;
}

export const ThemeSwitch = memo(({ className }: ThemeSwitchProps) => {
  const t = useT();
  const theme = useStore(themeStore);
  const [domLoaded, setDomLoaded] = useState(false);

  useEffect(() => {
    setDomLoaded(true);
  }, []);

  return (
    domLoaded && (
      <IconButton
        className={className}
        icon={getThemeMode(theme) === 'dark' ? 'i-ph-sun-dim-duotone' : 'i-ph-moon-stars-duotone'}
        size="xl"
        title={t('Toggle Theme')}
        onClick={toggleTheme}
      />
    )
  );
});
