import {
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocsFromServer,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';

import { firebaseAuth, firebaseDb } from '@/lib/firebase';
import { confirmSave } from '@/lib/networkService';

/** Firestore accepts at most 500 changes at a time. */
const BATCH_SIZE = 400;
/** Firebase asks for a fresh sign-in before it deletes an account. */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;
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
    throw new Error('For your security, sign out and sign in again, then delete your account.');
  }

  const references = await findUserDocuments(user.uid);

  for (let index = 0; index < references.length; index += BATCH_SIZE) {
    const batch = writeBatch(firebaseDb);
    references.slice(index, index + BATCH_SIZE).forEach((reference) => batch.delete(reference));
    await confirmSave(() => batch.commit());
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
}

async function findUserDocuments(userId: string) {
  const root = doc(firebaseDb!, 'users', userId);
  const [chats, ...others] = await Promise.all(
    ['aiChats', ...USER_COLLECTIONS].map((name) => getDocsFromServer(collection(root, name)))
  );
  const messages = await Promise.all(
    chats.docs.map((chat) => getDocsFromServer(collection(chat.ref, 'messages')))
  );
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
