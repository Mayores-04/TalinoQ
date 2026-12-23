/** Asking for the Google account again is only possible with the Android account picker. */
export const canConfirmGoogleAccount = false;

export async function requestGoogleIdToken(_webClientId: string): Promise<string | null> {
  return null;
}

/** The browser keeps the Google session on web, so there is nothing to forget here. */
export async function forgetGoogleAccount() {}
