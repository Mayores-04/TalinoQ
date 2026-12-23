import { getFunctions, httpsCallable } from 'firebase/functions';

import { firebaseApp, firebaseAuth } from '@/lib/firebase';

export type AiMentorMessage = {
  role: 'user' | 'assistant';
  content: string;
};

type AiMentorResponse = {
  message: string;
  model?: string;
};

type AskMentorOptions = {
  /** "reviewer" asks for a longer, JSON-only reply. */
  mode?: 'chat' | 'reviewer';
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
    throw new Error(
      'AI proxy URL is missing. Deploy the free Cloudflare Worker and add EXPO_PUBLIC_AI_PROXY_URL to .env.'
    );
  }

  if (!firebaseApp) {
    throw new Error('Firebase is not initialized. Check your app Firebase configuration.');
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

  const token = await currentUser.getIdToken();
  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages, mode }),
  });
  const payload = await readAiProxyPayload(response);

  if (!response.ok) {
    throw new Error(payload.error || 'AI mentor is unavailable right now. Please try again.');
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
