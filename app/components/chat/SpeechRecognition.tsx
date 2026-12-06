import React from 'react';
import { IconButton } from '~/components/ui/IconButton';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

export const SpeechRecognitionButton = ({
  isListening,
  onStart,
  onStop,
  disabled,
}: {
  isListening: boolean;
  onStart: () => void;
  onStop: () => void;
  disabled: boolean;
}) => {
  const t = useT();

  return (
    <IconButton
      title={isListening ? t('Stop listening') : t('Start speech recognition')}
      disabled={disabled}
      className={classNames('transition-all', {
        'text-bolt-elements-item-contentAccent': isListening,
      })}
      onClick={isListening ? onStop : onStart}
    >
      {isListening ? <div className="i-ph:microphone-slash text-xl" /> : <div className="i-ph:microphone text-xl" />}
    </IconButton>
  );
};
