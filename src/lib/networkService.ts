import NetInfo from '@react-native-community/netinfo';

import { OFFLINE_MESSAGE } from '@/lib/errorMessages';

export function subscribeToNetworkStatus(callback: (online: boolean) => void) {
  // isConnected is null until the first check finishes; do not report that as offline.
  return NetInfo.addEventListener((state) => callback(state.isConnected !== false));
}

export async function isOnline() {
  return (await NetInfo.fetch()).isConnected !== false;
}

/** Call this before any lookup that comes ahead of a save, because lookups also wait offline. */
export async function assertOnline() {
  if (!(await isOnline())) {
    throw new Error(OFFLINE_MESSAGE);
  }
}

const SAVE_TIMEOUT_MS = 12_000;
const SLOW_SAVE_MESSAGE =
  'Your connection is very slow. This will finish saving once it recovers, so check before you try again.';

/**
 * Firestore writes wait silently for a connection, which leaves the screen loading forever.
 * This stops before the write when the phone is offline, and stops waiting when it is too slow.
 */
export async function confirmSave<T>(
  write: () => Promise<T>,
  { timeoutMs = SAVE_TIMEOUT_MS, slowMessage = SLOW_SAVE_MESSAGE } = {}
): Promise<T> {
  await assertOnline();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(slowMessage)), timeoutMs);
  });

  try {
    return await Promise.race([write(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Phones never give up on a stalled request by themselves. */
export async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
