import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { buildAccountBackup, describeBackup, type AccountData } from '@/lib/accountBackup';
import type { ReviewerRecord } from '@/lib/reviewers';

const at = (seconds: number) => ({ seconds, nanoseconds: 0 });

const reviewer = {
  id: 'r1',
  title: 'Cells: Part 1',
  subject: 'Biology',
  difficulty: 'Easy',
  generatedQuestions: [
    {
      id: 'q1',
      type: 'identification',
      concept: 'Cells',
      prompt: 'Powerhouse?',
      options: [],
      answer: 'Mitochondria',
      explanation: 'It makes ATP.',
    },
  ],
  exportSettings: {
    format: 'PDF',
    includeAnswers: false,
    includeExplanations: false,
    includeHeader: false,
    theme: 'Modern Academic',
  },
} as unknown as ReviewerRecord;

const account: AccountData = {
  profile: { email: 'student@example.com', createdAt: at(1) },
  collections: {
    documents: [],
    libraries: [{ id: 'l1', data: { name: 'Biology' } }],
    learningMaterials: [
      { id: 'm1', data: { title: 'Notes', extractedText: 'Cells are small.', fileUrl: 'link' } },
      { id: 'm2', data: { title: 'notes' } },
    ],
    reviewers: [{ id: 'r1', data: { title: 'Cells: Part 1' } }],
  },
  chats: [
    {
      id: 'c1',
      data: { title: 'Help' },
      messages: [
        { id: '2', data: { role: 'assistant', content: 'Hi!', createdAt: at(20) } },
        { id: '1', data: { role: 'user', content: 'Hello', createdAt: at(10) } },
      ],
    },
    { id: 'c2', data: { title: 'Empty' }, messages: [] },
  ],
  reviewers: [reviewer, { ...reviewer, id: 'r2' }],
};

async function openBackup() {
  const backup = await buildAccountBackup(account, new Date('2026-12-23T00:00:00Z'));
  return { ...backup, zip: await JSZip.loadAsync(backup.base64, { base64: true }) };
}

describe('buildAccountBackup', () => {
  it('keeps items with the same title apart', async () => {
    const { fileName, zip } = await openBackup();
    const files = Object.values(zip.files)
      .filter((file) => !file.dir)
      .map((file) => file.name);

    expect(fileName).toBe('TalinoQ Backup 2026-12-23.zip');
    expect(files.sort()).toEqual(
      [
        'READ ME.txt',
        'talinoq-data.json',
        'Reviewers/Cells Part 1.docx',
        'Reviewers/Cells Part 1 (2).docx',
        'Notes/Notes.txt',
        'Notes/notes (2).txt',
        'Chats/Help.txt',
      ].sort()
    );
  });

  it('prints reviewers with answers even when their export settings hide them', async () => {
    const { zip } = await openBackup();
    const docx = await JSZip.loadAsync(
      await zip.file('Reviewers/Cells Part 1.docx')!.async('uint8array')
    );
    const text = await docx.file('word/document.xml')!.async('string');

    expect(text).toContain('Mitochondria');
    expect(text).toContain('It makes ATP.');
  });

  it('writes chats in order and dates as text', async () => {
    const { zip } = await openBackup();
    const data = JSON.parse(await zip.file('talinoq-data.json')!.async('string'));

    expect(await zip.file('Chats/Help.txt')!.async('string')).toBe(
      'You:\nHello\n\nTalinoQ AI:\nHi!'
    );
    expect(await zip.file('Notes/Notes.txt')!.async('string')).toContain('Cells are small.');
    expect(data.profile.createdAt).toBe('1970-01-01T00:00:01.000Z');
    expect(data.libraries[0].data.name).toBe('Biology');
    expect(data.aiChats[0].messages).toHaveLength(2);
  });
});

describe('describeBackup', () => {
  it('counts what is inside', () => {
    expect(describeBackup({ reviewers: 1, materials: 0, chats: 2 })).toBe(
      '1 reviewer, 0 materials and 2 chats'
    );
  });
});
