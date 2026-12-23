import { useEffect, useState, type ReactNode } from 'react';

import { ForgotPasswordScreen } from '@/app/screens/ForgotPasswordScreen';
import { HomeDashboard } from '@/app/pages/HomeDashboard';
import { AIChatPage } from '@/app/pages/AIChatPage';
import { CreateReviewerFlow, type CreateReviewerPreset } from '@/app/pages/CreateReviewerFlow';
import { LoginScreen } from '@/app/screens/LoginScreen';
import { OnboardingScreen } from '@/app/screens/OnboardingScreen';
import { ProgressAnalyticsPage } from '@/app/pages/ProgressAnalyticsPage';
import { RegisterScreen } from '@/app/screens/RegisterScreen';
import { SplashScreen } from '@/app/screens/SplashScreen';
import { ReviewersPage } from '@/app/pages/ReviewersPage';
import { UserProfilePage } from '@/app/pages/UserProfilePage';
import { SettingsPage } from './Settings';
import { getBackRoute, resolveNextRoute } from '@/app/controllers/authFlowController';
import { useAuthSession } from '@/app/sessions/useAuthSession';
import { AppChrome } from '@/components/app/AppChrome';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { showAlert } from '@/lib/dialogs';

export type AuthRoute =
  | 'splash'
  | 'onboarding'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'home'
  | 'reviewers'
  | 'create-reviewer'
  | 'progress'
  | 'ai-chat'
  | 'profile'
  | 'settings';

type AuthFlowProps = {
  route: AuthRoute;
  setRoute: (route: AuthRoute) => void;
};

export function AuthFlow({ route, setRoute }: AuthFlowProps) {
  const [reviewersStudyOpen, setReviewersStudyOpen] = useState(false);
  const [reviewerToOpenId, setReviewerToOpenId] = useState<string | null>(null);
  const [chatPrompt, setChatPrompt] = useState('');
  const [reviewersVisit, setReviewersVisit] = useState(0);
  const [createPreset, setCreatePreset] = useState<CreateReviewerPreset>({});
  const {
    checkingAuth,
    checkingOnboarding,
    currentUser,
    finishOnboarding,
    hasSeenOnboarding,
    isAuthenticated,
    logout,
    setSplashFinished,
    splashFinished,
    userProfile,
  } = useAuthSession();
  useHardwareBack(() => {
    const backRoute = getBackRoute(route);

    if (!backRoute) {
      return false;
    }

    setRoute(backRoute);
  });

  const sessionLoaded = !checkingAuth && !checkingOnboarding;
  const isReady = splashFinished && sessionLoaded;

  useEffect(() => {
    const nextRoute = resolveNextRoute({
      route,
      hasSeenOnboarding,
      isAuthenticated,
      isReady,
    });

    if (nextRoute) {
      setRoute(nextRoute);
    }
  }, [hasSeenOnboarding, isAuthenticated, isReady, route, setRoute]);

  useEffect(() => {
    if (route !== 'reviewers') {
      setReviewersStudyOpen(false);
      setReviewerToOpenId(null);
    }

    if (route !== 'ai-chat') {
      setChatPrompt('');
    }

    if (route !== 'create-reviewer') {
      setCreatePreset({});
    }
  }, [route]);

  if (route === 'splash') {
    return <SplashScreen isReady={sessionLoaded} onDone={() => setSplashFinished(true)} />;
  }

  if (route === 'onboarding') {
    return <OnboardingScreen onDone={finishOnboarding} />;
  }

  const navigate = (nextRoute: AuthRoute) => {
    // Tapping Reviewers while studying goes back to the list. Create is left alone so a
    // stray tap cannot discard an unsaved draft.
    if (nextRoute === 'reviewers' && route === 'reviewers') {
      setReviewerToOpenId(null);
      setReviewersStudyOpen(false);
      setReviewersVisit((current) => current + 1);
      return;
    }

    setRoute(nextRoute);
  };

  const openAIChat = (prompt = '') => {
    setChatPrompt(prompt);
    setRoute('ai-chat');
  };

  const openCreateReviewer = (preset: CreateReviewerPreset = {}) => {
    setCreatePreset(preset);
    setRoute('create-reviewer');
  };

  const handleSignOut = async () => {
    if (!currentUser?.isAnonymous) {
      await logout();
      return;
    }

    showAlert('Sign out of guest mode?', 'Guest work cannot be recovered after you sign out.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => void logout() },
    ]);
  };

  const withChrome = (children: ReactNode, options?: { hideHeader?: boolean }) => (
    <AppChrome currentRoute={route} hideHeader={options?.hideHeader} onNavigate={navigate}>
      {children}
    </AppChrome>
  );

  if (route === 'home') {
    return withChrome(
      <HomeDashboard
        userName={userProfile?.firstName}
        onCreateReviewer={() => openCreateReviewer()}
        onCreateFinalExamReviewer={() => openCreateReviewer({ category: 'Final Exam Prep' })}
        onOpenReviewer={(reviewerId) => {
          setReviewerToOpenId(reviewerId);
          setRoute('reviewers');
        }}
        onOpenReviewers={() => setRoute('reviewers')}
        onOpenProgress={() => setRoute('progress')}
        onOpenAIChat={() => setRoute('ai-chat')}
        onOpenWeakTopics={() => setRoute('progress')}
      />
    );
  }

  if (route === 'register') {
    return <RegisterScreen onLogin={() => setRoute('login')} />;
  }

  if (route === 'forgot-password') {
    return <ForgotPasswordScreen onLogin={() => setRoute('login')} />;
  }

  if (route === 'settings') {
    return withChrome(
      <SettingsPage
        currentUser={currentUser}
        userProfile={userProfile}
        onNavigate={navigate}
        onSignOut={handleSignOut}
      />
    );
  }

  if (route === 'profile') {
    return withChrome(
      <UserProfilePage
        currentUser={currentUser}
        userProfile={userProfile}
        onBack={() => setRoute('settings')}
        onSignOut={handleSignOut}
      />
    );
  }

  if (route === 'reviewers') {
    return withChrome(
      <ReviewersPage
        key={reviewersVisit}
        onBack={() => setRoute('home')}
        onOpenHome={() => setRoute('home')}
        onCreateReviewer={(libraryId) => openCreateReviewer({ libraryId })}
        onOpenProgress={() => setRoute('progress')}
        onOpenAIChat={() => setRoute('ai-chat')}
        initialReviewerId={reviewerToOpenId}
        onStudyModeChange={setReviewersStudyOpen}
      />,
      { hideHeader: reviewersStudyOpen }
    );
  }

  if (route === 'create-reviewer') {
    return withChrome(
      <CreateReviewerFlow
        preset={createPreset}
        onBack={() => setRoute('home')}
        onOpenHome={() => setRoute('home')}
        onOpenReviewers={() => setRoute('reviewers')}
        onOpenProgress={() => setRoute('progress')}
        onOpenAIChat={openAIChat}
      />
    );
  }

  if (route === 'progress') {
    return withChrome(
      <ProgressAnalyticsPage
        onBack={() => setRoute('home')}
        onOpenHome={() => setRoute('home')}
        onOpenReviewers={() => setRoute('reviewers')}
        onOpenCreate={() => setRoute('create-reviewer')}
        onOpenAIChat={openAIChat}
      />
    );
  }

  if (route === 'ai-chat') {
    return withChrome(
      <AIChatPage
        initialPrompt={chatPrompt}
        onBack={() => setRoute('home')}
        onOpenHome={() => setRoute('home')}
        onOpenReviewers={() => setRoute('reviewers')}
        onOpenCreate={() => setRoute('create-reviewer')}
        onOpenProgress={() => setRoute('progress')}
      />
    );
  }

  return (
    <LoginScreen
      onForgotPassword={() => setRoute('forgot-password')}
      onRegister={() => setRoute('register')}
    />
  );
}
