import { AnimatePresence, motion } from 'framer-motion';
import { CLASSROOM_ERROR_TYPES } from '~/components/classroom/participant/classroom-chat';
import { t } from '~/lib/i18n';
import type { LlmErrorAlertType } from '~/types/actions';
import { classNames } from '~/utils/classNames';

interface Props {
  alert: LlmErrorAlertType;
  clearAlert: () => void;
}

export default function LlmErrorAlert({ alert, clearAlert }: Props) {
  const { title, description, provider, errorType } = alert;

  const getErrorIcon = () => {
    switch (errorType) {
      case 'authentication':
        return 'i-ph:key-duotone';
      case 'rate_limit':
        return 'i-ph:clock-duotone';
      case 'quota':
      case 'budget':
        return 'i-ph:warning-circle-duotone';
      case 'room_closed':
        return 'i-ph:lock-duotone';
      case 'session':
        return 'i-ph:sign-in-duotone';
      case 'ai_unavailable':
        return 'i-ph:cloud-slash-duotone';
      default:
        return 'i-ph:warning-duotone';
    }
  };

  const getErrorMessage = () => {
    switch (errorType) {
      case 'authentication':
        return t('Authentication failed with {provider}. Please check your API key.', { provider: provider ?? '' });
      case 'rate_limit':
        return provider
          ? t('Rate limit exceeded for {provider}. Please wait before retrying.', { provider })
          : t('Too many requests. Please wait a moment and try again.');
      case 'quota':
        return t('Quota exceeded for {provider}. Please check your account limits.', { provider: provider ?? '' });
      default:
        return t('An error occurred while processing your request.');
    }
  };

  // Code-Raum alerts carry a German server message: show it as the main text, without "details".
  const classroomAlert = !provider || (errorType !== undefined && CLASSROOM_ERROR_TYPES.has(errorType));
  const mainText = classroomAlert && description ? description : getErrorMessage();
  const details = classroomAlert ? '' : description;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ duration: 0.3 }}
        className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-4 mb-2"
      >
        <div className="flex items-start">
          <motion.div
            className="flex-shrink-0"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className={`${getErrorIcon()} text-xl text-bolt-elements-button-danger-text`}></div>
          </motion.div>

          <div className="ml-3 flex-1">
            <motion.h3
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="text-sm font-medium text-bolt-elements-textPrimary"
            >
              {t(title)}
            </motion.h3>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="mt-2 text-sm text-bolt-elements-textSecondary"
            >
              <p>{mainText}</p>

              {details && (
                <div className="text-xs text-bolt-elements-textSecondary p-2 bg-bolt-elements-background-depth-3 rounded mt-4 mb-4">
                  {t('Error details:')} {details}
                </div>
              )}
            </motion.div>

            <motion.div
              className="mt-4"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <div className="flex gap-2">
                {errorType === 'session' && (
                  <a
                    href="/start"
                    className="px-2 py-1.5 rounded-md text-sm font-medium bg-accent-500 text-accent-on hover:bg-accent-600"
                  >
                    {t('Join again')}
                  </a>
                )}
                <button
                  onClick={clearAlert}
                  className={classNames(
                    'px-2 py-1.5 rounded-md text-sm font-medium',
                    'bg-bolt-elements-button-secondary-background',
                    'hover:bg-bolt-elements-button-secondary-backgroundHover',
                    'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-bolt-elements-button-secondary-background',
                    'text-bolt-elements-button-secondary-text',
                  )}
                >
                  {t('Dismiss')}
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
