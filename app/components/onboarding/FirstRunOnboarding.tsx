import Cookies from 'js-cookie';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useClassroomMode } from '~/components/classroom/participant/classroom-chat';
import { hasChats, openDatabase } from '~/lib/persistence/db';

const COMPLETED_KEY = 'bolt_onboarding_completed';
const OnboardingDialog = lazy(() => import('./OnboardingDialog'));

export function FirstRunOnboarding() {
  const [open, setOpen] = useState(false);
  const classroomMode = useClassroomMode(); // Code-Raum: no provider/API key setup for participants

  useEffect(() => {
    let active = true;

    if (classroomMode) {
      return undefined;
    }

    const checkFirstRun = async () => {
      const searchParams = new URLSearchParams(window.location.search);

      if (
        searchParams.get('skipOnboarding') === 'true' ||
        searchParams.get('smokeTest') === 'true' ||
        localStorage.getItem(COMPLETED_KEY)
      ) {
        return;
      }

      try {
        const storedProfile = localStorage.getItem('bolt_profile');
        const profile = storedProfile ? (JSON.parse(storedProfile) as { username?: string }) : undefined;

        if (
          profile?.username ||
          localStorage.getItem('bolt_theme') ||
          localStorage.getItem('provider_settings') ||
          localStorage.getItem('bolt_user_profile') ||
          Cookies.get('apiKeys')
        ) {
          localStorage.setItem(COMPLETED_KEY, 'true');
          return;
        }

        const db = await openDatabase();

        let existingChats = false;

        try {
          existingChats = db ? await hasChats(db) : false;
        } finally {
          db?.close();
        }

        if (!active) {
          return;
        }

        if (existingChats) {
          localStorage.setItem(COMPLETED_KEY, 'true');
        } else {
          setOpen(true);
        }
      } catch (error) {
        console.error('Could not check first-run setup state:', error);

        if (active) {
          setOpen(true);
        }
      }
    };

    void checkFirstRun();

    return () => {
      active = false;
    };
  }, [classroomMode]);

  if (!open || classroomMode) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <OnboardingDialog
        onComplete={() => {
          localStorage.setItem(COMPLETED_KEY, 'true');
          setOpen(false);
        }}
      />
    </Suspense>
  );
}
