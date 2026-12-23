import { getFunctions, httpsCallable } from 'firebase/functions';

import { AI_UNAVAILABLE_MESSAGE, getAiErrorMessage, OFFLINE_MESSAGE } from '@/lib/errorMessages';
import { firebaseApp, firebaseAuth } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/networkService';

export type AiMentorMessage = {
  role: 'user' | 'assistant';
  content: string;
};

type AiMentorResponse = {
  message: string;
  model?: string;
};

type AskMentorOptions = {
  /** "reviewer" asks for a longer, JSON-only reply. "check" uses the stronger model. */
  mode?: 'chat' | 'reviewer' | 'check';
};

const MAX_HISTORY_MESSAGES = 12;
const MAX_HISTORY_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_LENGTH = 8000;
const MAX_PROMPT_LENGTH = 15000;

/** Keeps the newest history that fits the AI proxy limits instead of having the request rejected. */
export function fitMessagesToLimits(messages: AiMentorMessage[]) {
  const usable = messages.filter((message) => message.content.trim());
  const latest = usable.at(-1);

  if (!latest) {
    return [];
  }

  const history: AiMentorMessage[] = [];
  let remaining = MAX_HISTORY_LENGTH;

  for (const { role, content } of usable.slice(-MAX_HISTORY_MESSAGES, -1).reverse()) {
    const trimmed = content.slice(0, MAX_HISTORY_MESSAGE_LENGTH);
    remaining -= trimmed.length;
    if (remaining < 0) break;
    history.unshift({ role, content: trimmed });
  }

  return [...history, { ...latest, content: latest.content.slice(0, MAX_PROMPT_LENGTH) }];
}

export async function askTalinoqMentor(
  allMessages: AiMentorMessage[],
  { mode = 'chat' }: AskMentorOptions = {}
) {
  const messages = fitMessagesToLimits(allMessages);
  const proxyUrl = process.env.EXPO_PUBLIC_AI_PROXY_URL?.trim();

  if (proxyUrl) {
    return askTalinoqMentorProxy(proxyUrl, messages, mode);
  }

  if (process.env.EXPO_PUBLIC_USE_FIREBASE_AI !== 'true') {
    console.warn('EXPO_PUBLIC_AI_PROXY_URL is missing. See the README to set up the AI proxy.');
    throw new Error(AI_UNAVAILABLE_MESSAGE);
  }

  if (!firebaseApp) {
    throw new Error(AI_UNAVAILABLE_MESSAGE);
  }

  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  const askMentor = httpsCallable<{ messages: AiMentorMessage[]; mode: string }, AiMentorResponse>(
    functions,
    'talinoqGroqChat'
  );
  const result = await askMentor({ messages, mode });

  return result.data;
}

async function askTalinoqMentorProxy(proxyUrl: string, messages: AiMentorMessage[], mode: string) {
  const currentUser = firebaseAuth?.currentUser;

  if (!currentUser) {
    throw new Error('Please sign in before using the AI mentor.');
  }

  let response: Response;

  try {
    const token = await currentUser.getIdToken();
    response = await fetchWithTimeout(
      proxyUrl,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages, mode }),
      },
      90_000
    );
  } catch {
    throw new Error(OFFLINE_MESSAGE);
  }

  const payload = await readAiProxyPayload(response);

  if (!response.ok) {
    throw new Error(getAiErrorMessage(response.status, payload.error));
  }

  if (!payload.message) {
    throw new Error('AI mentor returned an empty response. Please try again.');
  }

  return {
    message: payload.message,
    model: payload.model,
  };
}

async function readAiProxyPayload(response: Response) {
  try {
    return (await response.json()) as Partial<AiMentorResponse> & { error?: string };
  } catch {
    return {};
  }
}
