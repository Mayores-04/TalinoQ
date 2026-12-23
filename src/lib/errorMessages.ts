export const OFFLINE_MESSAGE = 'No internet connection. Check your connection and try again.';
export const AI_UNAVAILABLE_MESSAGE =
  'TalinoQ AI is unavailable right now. Please try again in a moment.';

const firebaseMessages: Record<string, string> = {
  'permission-denied': 'You do not have access to this. Sign out, sign in again, then retry.',
  unauthenticated: 'Your session ended. Please sign in again.',
  unavailable: OFFLINE_MESSAGE,
  'auth/network-request-failed': OFFLINE_MESSAGE,
  'resource-exhausted': 'TalinoQ is very busy right now. Please try again later.',
};

/** Turns any thrown value into text a student can act on, without service names or codes. */
export function getErrorMessage(error: unknown, fallback = 'Please try again in a moment.') {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).replace(/^firestore\//, '')
      : '';

  if (code) {
    return firebaseMessages[code] ?? fallback;
  }

  if (!(error instanceof Error) || !error.message) {
    return fallback;
  }

  return /network request failed|failed to fetch|aborted/i.test(error.message)
    ? OFFLINE_MESSAGE
    : error.message;
}

/** The proxy's own errors name keys and services, so only pass on the ones about the request. */
export function getAiErrorMessage(status: number, message?: string) {
  if (status === 429) {
    return 'TalinoQ AI is busy because many requests came in. Wait about a minute, then try again.';
  }

  if (status === 401 || status === 403) {
    return 'Your session ended. Please sign in again to use TalinoQ AI.';
  }

  return ((status === 400 || status === 413) && message) || AI_UNAVAILABLE_MESSAGE;
}
