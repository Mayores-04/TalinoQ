import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const google = vi.hoisted(() => ({
  configure: vi.fn(),
  hasPlayServices: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: google,
  isErrorWithCode: (error: unknown) =>
    typeof error === 'object' && error !== null && 'code' in error,
  isSuccessResponse: (response: { type: string }) => response.type === 'success',
  statusCodes: {
    IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    SIGN_IN_CANCELLED: '12501',
  },
}));

const { forgetGoogleAccount, requestGoogleIdToken } =
  await import('../src/lib/googleAccount.android');

function failWith(code: string) {
  google.signIn.mockRejectedValue(Object.assign(new Error('native detail'), { code }));
}

describe('requestGoogleIdToken', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    google.hasPlayServices.mockResolvedValue(true);
  });

  it('returns the token and asks for one that Firebase accepts', async () => {
    google.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'token' } });

    await expect(requestGoogleIdToken('web-id')).resolves.toBe('token');
    expect(google.configure).toHaveBeenCalledWith({ webClientId: 'web-id' });
  });

  it('stays quiet when the user closes the account picker', async () => {
    google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    await expect(requestGoogleIdToken('web-id')).resolves.toBeNull();

    failWith('12501');
    await expect(requestGoogleIdToken('web-id')).resolves.toBeNull();
  });

  it('explains a missing token', async () => {
    google.signIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
    await expect(requestGoogleIdToken('web-id')).rejects.toThrow('did not finish');
  });

  it.each([
    ['PLAY_SERVICES_NOT_AVAILABLE', 'needs Google Play services'],
    ['7', 'No connection'],
    ['10', 'not set up for this version'],
    ['8', 'Please try again'],
  ])('turns code %s into a clear message', async (code, message) => {
    failWith(code);
    await expect(requestGoogleIdToken('web-id')).rejects.toThrow(message);
  });
});

describe('forgetGoogleAccount', () => {
  it('never blocks signing out', async () => {
    google.signOut.mockRejectedValue(new Error('no Play services'));
    await expect(forgetGoogleAccount()).resolves.toBeUndefined();
  });
});

describe('release signing', () => {
  const require = createRequire(import.meta.url);
  const { addReleaseSigning } = require('../plugins/withReleaseSigning.js');
  const template = readFileSync('tests/fixtures/build.gradle.txt', 'utf8');

  it('signs only release builds with the private key', () => {
    const result: string = addReleaseSigning(template);
    const [debug, release] = result.split('buildTypes {')[1].split('release {');

    expect(debug).toContain('signingConfig signingConfigs.debug');
    expect(release).toContain('? signingConfigs.release : signingConfigs.debug');
    expect(addReleaseSigning(result)).toBe(result);
  });

  it('stops the build when the layout is not recognised', () => {
    expect(() => addReleaseSigning('android {}')).toThrow('unexpected layout');
  });
});
