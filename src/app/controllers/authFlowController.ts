import type { AuthRoute } from '@/app/screens/AuthFlow';

export function resolveNextRoute(args: {
  route: AuthRoute;
  hasSeenOnboarding: boolean;
  isAuthenticated: boolean;
  /** The splash is done and the saved login and onboarding state are known. */
  isReady: boolean;
}): AuthRoute | null {
  const { route, hasSeenOnboarding, isAuthenticated, isReady } = args;

  if (!isReady) {
    return null;
  }

  if (route === 'splash' || route === 'onboarding') {
    const nextRoute = hasSeenOnboarding ? (isAuthenticated ? 'home' : 'login') : 'onboarding';
    return nextRoute === route ? null : nextRoute;
  }

  if (isAuthenticated) {
    if (route === 'login' || route === 'register' || route === 'forgot-password') {
      return 'home';
    }

    return null;
  }

  if (
    route === 'home' ||
    route === 'reviewers' ||
    route === 'create-reviewer' ||
    route === 'progress' ||
    route === 'ai-chat' ||
    route === 'profile' ||
    route === 'settings'
  ) {
    return 'login';
  }

  return null;
}

/** Where the Android Back button leads, or null when it should leave the app. */
export function getBackRoute(route: AuthRoute): AuthRoute | null {
  switch (route) {
    case 'splash':
    case 'onboarding':
    case 'login':
    case 'home':
      return null;
    case 'register':
    case 'forgot-password':
      return 'login';
    case 'profile':
      return 'settings';
    default:
      return 'home';
  }
}
