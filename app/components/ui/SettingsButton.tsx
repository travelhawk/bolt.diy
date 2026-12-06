import { memo } from 'react';
import { IconButton } from '~/components/ui/IconButton';
import { useT } from '~/lib/i18n';

interface SettingsButtonProps {
  onClick: () => void;
}

export const SettingsButton = memo(({ onClick }: SettingsButtonProps) => {
  const t = useT();

  return (
    <IconButton
      onClick={onClick}
      icon="i-ph:gear"
      size="xl"
      title={t('Settings')}
      data-testid="settings-button"
      className="text-[#666] hover:text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive/10 transition-colors"
    />
  );
});

interface HelpButtonProps {
  onClick: () => void;
}

export const HelpButton = memo(({ onClick }: HelpButtonProps) => {
  const t = useT();

  return (
    <IconButton
      onClick={onClick}
      icon="i-ph:question"
      size="xl"
      title={t('Help & Documentation')}
      data-testid="help-button"
      className="text-[#666] hover:text-bolt-elements-textPrimary hover:bg-bolt-elements-item-backgroundActive/10 transition-colors"
    />
  );
});
