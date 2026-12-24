import {
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  writeBatch,
  type DocumentReference,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import { firebaseAuth, firebaseDb } from '@/lib/firebase';
import type { AccountData, SavedDocument } from '@/lib/accountBackup';
import {
  canConfirmGoogleAccount,
  forgetGoogleAccount,
  requestGoogleIdToken,
} from '@/lib/googleAccount';
import { assertOnline, confirmSave, retryRead } from '@/lib/networkService';
import { mapReviewerDocument } from '@/lib/reviewers';

/** Firestore accepts at most 500 changes at a time. */
const BATCH_SIZE = 400;
/** Firebase asks for a fresh sign-in before it deletes an account. */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;
/** Stopping early would leave an empty account behind, so a deletion waits longer than a save. */
const SLOW_DELETE = {
  timeoutMs: 60_000,
  slowMessage:
    'Your connection is very slow, so your account is not deleted yet, but some of your data may already be gone. Try again to finish.',
};
const USER_COLLECTIONS = ['documents', 'learningMaterials', 'libraries', 'reviewers'];

export function needsPasswordToDelete(user: User) {
  return user.providerData.some((provider) => provider.providerId === 'password');
}

/** Permanently removes everything saved under the account, then the account itself. */
export async function deleteAccount(user: User, password: string) {
  if (!firebaseAuth || !firebaseDb) {
    throw new Error('Account services are not available right now.');
  }

  if (needsPasswordToDelete(user)) {
    await reauthenticateWithCredential(
      user,
      EmailAuthProvider.credential(user.email ?? '', password)
    );
  } else if (!user.isAnonymous && !signedInRecently(user)) {
    await confirmWithGoogle(user);
  }

  const references = await findUserDocuments(user.uid);

  for (let index = 0; index < references.length; index += BATCH_SIZE) {
    const batch = writeBatch(firebaseDb);
    references.slice(index, index + BATCH_SIZE).forEach((reference) => batch.delete(reference));
    await confirmSave(() => batch.commit(), SLOW_DELETE);
  }

  try {
    await deleteUser(user);
  } catch (error) {
    // An old guest session cannot sign in again, and nothing is saved under it anymore.
    if (!user.isAnonymous) {
      throw error;
    }

    await signOut(firebaseAuth);
  }

  await forgetGoogleAccount();
}

/** Reads everything saved under the account straight from the server, for a backup. */
export async function readAccountData(user: User): Promise<AccountData> {
  if (!firebaseDb) {
    throw new Error('Account services are not available right now.');
  }

  await assertOnline();
  const { chats, messages, others, root } = await readUserDocuments(user.uid);
  const profile = await retryRead(() => getDocFromServer(root));

  return {
    profile: { email: user.email, ...profile.data() },
    collections: Object.fromEntries(
      USER_COLLECTIONS.map((name, index) => [name, others[index].docs.map(toSavedDocument)])
    ),
    chats: chats.docs.map((chat, index) => ({
      ...toSavedDocument(chat),
      messages: messages[index].docs.map(toSavedDocument),
    })),
    reviewers: others[USER_COLLECTIONS.indexOf('reviewers')].docs.map(mapReviewerDocument),
  };
}

function toSavedDocument(snapshot: QueryDocumentSnapshot): SavedDocument {
  return { id: snapshot.id, data: snapshot.data() };
}

async function confirmWithGoogle(user: User) {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

  if (!canConfirmGoogleAccount || !webClientId) {
    throw new Error('For your security, sign out and sign in again, then delete your account.');
  }

  // Forget the current choice first, so the account picker always opens.
  await forgetGoogleAccount();
  const idToken = await requestGoogleIdToken(webClientId);

  if (!idToken) {
    throw new Error('Choose your Google account to confirm. Nothing was deleted.');
  }

  try {
    await reauthenticateWithCredential(user, GoogleAuthProvider.credential(idToken));
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/user-mismatch') {
      throw new Error('That is a different Google account. Nothing was deleted.');
    }

    throw error;
  }
}

async function readUserDocuments(userId: string) {
  const root = doc(firebaseDb!, 'users', userId);
  const [chats, ...others] = await Promise.all(
    ['aiChats', ...USER_COLLECTIONS].map((name) =>
      retryRead(() => getDocsFromServer(collection(root, name)))
    )
  );
  const messages = await Promise.all(
    chats.docs.map((chat) => retryRead(() => getDocsFromServer(collection(chat.ref, 'messages'))))
  );

  return { chats, messages, others, root };
}

async function findUserDocuments(userId: string) {
  const { chats, messages, others, root } = await readUserDocuments(userId);
  const references: DocumentReference[] = [...messages, chats, ...others].flatMap((snapshot) =>
    snapshot.docs.map((item) => item.ref)
  );

  // The profile goes last, so an interrupted deletion can simply be run again.
  return [...references, root];
}

function signedInRecently(user: User) {
  const signedInAt = new Date(user.metadata.lastSignInTime ?? 0).getTime();
  return Date.now() - signedInAt < RECENT_SIGN_IN_MS;
}
