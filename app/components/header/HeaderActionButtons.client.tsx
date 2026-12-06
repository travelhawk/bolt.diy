import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { useClassroomMode } from '~/components/classroom/participant/classroom-chat';
import { ShareButton } from '~/components/classroom/share/ShareButton';
import { DeployButton } from '~/components/deploy/DeployButton';
import { ReportBugPanel } from '~/components/header/ReportBugPanel';
import { useT } from '~/lib/i18n';
import { workbenchStore } from '~/lib/stores/workbench';

interface HeaderActionButtonsProps {
  chatStarted: boolean;
}

export function HeaderActionButtons({ chatStarted: _chatStarted }: HeaderActionButtonsProps) {
  const t = useT();
  const [activePreviewIndex] = useState(0);
  const [isReportBugOpen, setIsReportBugOpen] = useState(false);
  const previews = useStore(workbenchStore.previews);
  const activePreview = previews[activePreviewIndex];

  const classroomMode = useClassroomMode();
  const shouldShowButtons = activePreview;

  // Code-Raum: /api/bug-report is closed on a classroom server, so the button is hidden there.
  const showReportBug = shouldShowButtons && !classroomMode;

  return (
    <div className="flex items-center gap-1">
      {/* Code-Raum: share button (participants only, shown whenever the workbench has files) */}
      <ShareButton />
      {/* Deploy Button */}
      {shouldShowButtons && <DeployButton />}

      {/* Project Actions */}
      {showReportBug && (
        <div className="flex border border-bolt-elements-borderColor rounded-md overflow-hidden text-sm">
          <button
            onClick={() => setIsReportBugOpen(true)}
            className="rounded-md items-center justify-center [&:is(:disabled,.disabled)]:cursor-not-allowed [&:is(:disabled,.disabled)]:opacity-60 px-3 py-1.5 text-xs bg-accent-500 text-white hover:text-bolt-elements-item-contentAccent [&:not(:disabled,.disabled)]:hover:bg-bolt-elements-button-primary-backgroundHover outline-accent-500 flex gap-1.5"
            title={t('Report Bug')}
          >
            <div className="i-ph:bug" />
            <span>{t('Report Bug')}</span>
          </button>
        </div>
      )}
      <ReportBugPanel open={isReportBugOpen} onClose={() => setIsReportBugOpen(false)} />
    </div>
  );
}
