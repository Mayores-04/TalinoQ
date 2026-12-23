import { useEffect } from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { getAuthErrorMessage } from '@/lib/authErrors';
import { loginWithGoogleIdToken } from '@/lib/firebase';

WebBrowser.maybeCompleteAuthSession();

type UseGoogleSignInOptions = {
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
};

/** Web and iOS. Android uses the account picker in useGoogleSignIn.android.ts. */
export function useGoogleSignIn({ onError, onSuccess }: UseGoogleSignInOptions) {
  const googleClientIds = {
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  };
  const platformClientId = Platform.select({
    ios: googleClientIds.ios,
    default: googleClientIds.web,
  });
  const isGoogleConfigured = Boolean(platformClientId);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: googleClientIds.ios ?? 'missing-google-ios-client-id',
    webClientId: googleClientIds.web ?? 'missing-google-web-client-id',
  });

  useEffect(() => {
    if (!response) {
      return;
    }

    if (response.type !== 'success') {
      if (response.type === 'cancel' || response.type === 'dismiss') {
        return;
      }

      onError('Google sign-in was not completed.');
      return;
    }

    const idToken = response.params.id_token;

    if (!idToken) {
      onError('Google sign-in did not finish. Please try again.');
      return;
    }

    loginWithGoogleIdToken(idToken)
      .then(() => onSuccess('Google sign-in complete. Your TalinoQ session is ready.'))
      .catch((error: unknown) => {
        onError(getAuthErrorMessage(error, 'Unable to sign in with Google.'));
      });
  }, [onError, onSuccess, response]);

  return {
    /** False when this build has no Google client ID, so the button should not be shown. */
    isGoogleConfigured,
    isGoogleReady: Boolean(request),
    signInWithGoogle: () => promptAsync(),
  };
}
