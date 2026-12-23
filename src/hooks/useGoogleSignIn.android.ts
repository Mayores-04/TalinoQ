import { getAuthErrorMessage } from '@/lib/authErrors';
import { loginWithGoogleIdToken } from '@/lib/firebase';
import { requestGoogleIdToken } from '@/lib/googleAccount.android';

type UseGoogleSignInOptions = {
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
};

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export function useGoogleSignIn({ onError, onSuccess }: UseGoogleSignInOptions) {
  const signInWithGoogle = async () => {
    if (!webClientId) {
      return;
    }

    try {
      const idToken = await requestGoogleIdToken(webClientId);

      if (!idToken) {
        return;
      }

      await loginWithGoogleIdToken(idToken);
      onSuccess('Google sign-in complete. Your TalinoQ session is ready.');
    } catch (error) {
      onError(getAuthErrorMessage(error, 'Unable to sign in with Google.'));
    }
  };

  return {
    /** False when this build has no Google client ID, so the button should not be shown. */
    isGoogleConfigured: Boolean(webClientId),
    isGoogleReady: true,
    signInWithGoogle,
  };
}
