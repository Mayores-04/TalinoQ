import JSZip from 'jszip';

import { buildReviewerDocx, getExportFileName } from '@/lib/reviewerDocument';
import type { ReviewerRecord } from '@/lib/reviewers';

export type SavedDocument = { id: string; data: Record<string, unknown> };

export type AccountData = {
  profile: Record<string, unknown>;
  collections: Record<string, SavedDocument[]>;
  chats: (SavedDocument & { messages: SavedDocument[] })[];
  /** The same reviewers as in `collections`, cleaned up for printing. */
  reviewers: ReviewerRecord[];
};

export type BackupSummary = { reviewers: number; materials: number; chats: number };

const README = `TalinoQ backup

Reviewers  Every reviewer as a Word file, with the answers.
Notes      The text TalinoQ read from your files, photos and links.
Chats      Your conversations with TalinoQ AI.
talinoq-data.json  Everything above plus your profile, libraries and scores, for a computer to read.

The original files you uploaded are not inside. The Notes files list their links.
Keep this file private. It contains your study data and your email.
`;

export async function buildAccountBackup(account: AccountData, createdAt = new Date()) {
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const materials = account.collections.learningMaterials ?? [];
  const add = (folder: string, title: string, extension: string, content: string, base64 = false) =>
    zip.file(uniqueName(usedNames, folder, title, extension), content, { base64 });

  zip.file('READ ME.txt', README);
  zip.file(
    'talinoq-data.json',
    JSON.stringify(
      {
        app: 'TalinoQ',
        backupVersion: 1,
        createdAt: createdAt.toISOString(),
        profile: account.profile,
        ...account.collections,
        aiChats: account.chats,
      },
      toPlainValue,
      2
    )
  );

  for (const reviewer of account.reviewers) {
    if (reviewer.generatedQuestions.length > 0) {
      const docx = await buildReviewerDocx({
        title: reviewer.title,
        subject: reviewer.subject,
        difficulty: reviewer.difficulty,
        questions: reviewer.generatedQuestions,
        settings: { ...reviewer.exportSettings, includeAnswers: true, includeExplanations: true },
      });
      add('Reviewers', reviewer.title, 'docx', docx, true);
    }
  }

  materials.forEach(({ data }) => {
    const title = readText(data.title) || readText(data.fileName) || 'Untitled notes';
    const link = readText(data.fileUrl) || readText(data.url);
    const text = readText(data.extractedText) || '(No text was read from this item.)';
    add('Notes', title, 'txt', [title, link, '', text].join('\n'));
  });

  account.chats.forEach(({ data, messages }) => {
    const lines = [...messages]
      .sort((first, second) => getTime(first.data.createdAt) - getTime(second.data.createdAt))
      .map(
        ({ data: message }) =>
          `${message.role === 'user' ? 'You' : 'TalinoQ AI'}:\n${readText(message.content)}`
      );

    if (lines.length > 0) {
      add('Chats', readText(data.title) || 'Chat', 'txt', lines.join('\n\n'));
    }
  });

  const summary: BackupSummary = {
    reviewers: account.reviewers.length,
    materials: materials.length,
    chats: account.chats.length,
  };

  return {
    base64: await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' }),
    fileName: `TalinoQ Backup ${createdAt.toISOString().slice(0, 10)}.zip`,
    summary,
  };
}

export function describeBackup({ reviewers, materials, chats }: BackupSummary) {
  const count = (total: number, name: string) => `${total} ${name}${total === 1 ? '' : 's'}`;
  return `${count(reviewers, 'reviewer')}, ${count(materials, 'material')} and ${count(chats, 'chat')}`;
}

function uniqueName(used: Set<string>, folder: string, title: string, extension: string) {
  const name = getExportFileName(title, extension);
  const base = name.slice(0, -extension.length - 1);
  let path = `${folder}/${name}`;

  for (let copy = 2; used.has(path.toLowerCase()); copy += 1) {
    path = `${folder}/${base} (${copy}).${extension}`;
  }

  used.add(path.toLowerCase());
  return path;
}

function readText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

/** Firestore dates become plain text. JSON.stringify calls toJSON first, which keeps only seconds. */
function toPlainValue(_key: string, value: unknown) {
  if (value && typeof value === 'object' && 'seconds' in value && 'nanoseconds' in value) {
    return new Date(getTime(value)).toISOString();
  }

  return value;
}

function getTime(value: unknown) {
  if (typeof value === 'string') {
    return new Date(value).getTime() || 0;
  }

  const { seconds = 0, nanoseconds = 0 } = (value ?? {}) as Record<string, number>;
  return seconds * 1000 + Math.floor(nanoseconds / 1_000_000);
}
