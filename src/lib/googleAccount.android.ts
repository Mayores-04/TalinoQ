import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

/** Codes from Google Play services that the library does not name. */
const NETWORK_ERROR = '7';
const DEVELOPER_ERROR = '10';

export const canConfirmGoogleAccount = true;

/** Opens the Google account picker. Resolves to null when the user closes it. */
export async function requestGoogleIdToken(webClientId: string) {
  // The web client ID is what makes Google return a token that Firebase accepts.
  GoogleSignin.configure({ webClientId });

  try {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();

    if (!isSuccessResponse(response)) {
      return null;
    }

    if (!response.data.idToken) {
      throw new Error('Google sign-in did not finish. Please try again.');
    }

    return response.data.idToken;
  } catch (error) {
    if (!isErrorWithCode(error)) {
      throw error;
    }

    if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) {
      return null;
    }

    throw new Error(getGoogleErrorMessage(error.code));
  }
}

/** Signing out also clears the chosen account, so the next person can pick their own. */
export async function forgetGoogleAccount() {
  try {
    await GoogleSignin.signOut();
  } catch {
    // Nothing to clear when Google was not used or Play services is missing.
  }
}

function getGoogleErrorMessage(code: string) {
  switch (code) {
    case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
      return 'Google sign-in needs Google Play services on this phone. Use your email instead.';
    case NETWORK_ERROR:
      return 'No connection. Check your internet and try again.';
    case DEVELOPER_ERROR:
      return 'Google sign-in is not set up for this version of the app. Use your email instead.';
    default:
      return 'Unable to sign in with Google. Please try again.';
  }
}
