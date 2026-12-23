const messages: Record<string, string> = {
  'auth/email-already-in-use': 'An account with this email already exists. Try logging in instead.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/operation-not-allowed':
    'This sign-in method is turned off. Enable it in Firebase Authentication.',
  'auth/admin-restricted-operation':
    'Guest sign-in is turned off. Enable Anonymous sign-in in Firebase Authentication.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'Incorrect email or password.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/wrong-password': 'Incorrect email or password.',
};

export function getAuthErrorMessage(error: unknown, fallback: string) {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (messages[code]) {
    return messages[code];
  }

  return !code && error instanceof Error && error.message ? error.message : fallback;
}
