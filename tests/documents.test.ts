import { deflateSync } from 'node:zlib';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { buildReviewerDocx, buildReviewerHtml, getExportFileName } from '@/lib/reviewerDocument';
import type { ReviewerQuestion } from '@/lib/reviewers';
import { extractPdfText } from '../cloudflare/ai-proxy/src/pdfText.js';

const questions: ReviewerQuestion[] = [
  {
    id: 'q1',
    type: 'multiple-choice',
    concept: 'Tags',
    prompt: 'What does <b> & "x" mean?',
    options: [
      { id: 'a', label: 'Italic', isCorrect: false },
      { id: 'b', label: 'Bold', isCorrect: true },
    ],
    explanation: 'It is bold.',
  },
  {
    id: 'q2',
    type: 'identification',
    concept: 'Cells',
    prompt: 'Powerhouse?',
    options: [],
    answer: 'Mitochondria',
    explanation: '',
  },
];
const settings = {
  format: 'PDF' as const,
  includeAnswers: true,
  includeExplanations: true,
  includeHeader: true,
  theme: 'Modern Academic',
};
const input = { title: 'My <Reviewer>', subject: 'IT', difficulty: 'Easy', questions, settings };

describe('reviewer export', () => {
  it('escapes text and includes the answer key', () => {
    const html = buildReviewerHtml(input);
    expect(html).toContain('What does &lt;b&gt; &amp; &quot;x&quot; mean?');
    expect(html).toContain('B. Bold');
    expect(html).toContain('Mitochondria');
  });

  it('leaves answers out when they are turned off', () => {
    const html = buildReviewerHtml({
      ...input,
      settings: { ...settings, includeAnswers: false, includeExplanations: false },
    });
    expect(html).not.toContain('Mitochondria');
    expect(html).not.toContain('Answer Key');
  });

  it('builds a readable DOCX', async () => {
    const zip = await JSZip.loadAsync(await buildReviewerDocx(input), { base64: true });
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Mitochondria');
    expect(xml).toContain('My &lt;Reviewer&gt;');
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
  });

  it('makes safe file names', () => {
    expect(getExportFileName('A/B: C?', 'pdf')).toBe('AB C.pdf');
    expect(getExportFileName('///', 'docx')).toBe('TalinoQ Reviewer.docx');
  });
});

function pdf(content: string, font: string, extra = '', compress = true) {
  const stream = (value: string, dictionary = '') => {
    const data = compress
      ? deflateSync(Buffer.from(value, 'latin1'))
      : Buffer.from(value, 'latin1');
    // Multi-line dictionaries are what most generators write.
    return `<<\n/Length ${data.length}\n${compress ? '/Filter /FlateDecode\n' : ''}${dictionary}>>\nstream\n${data.toString('latin1')}\nendstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>',
    stream(content),
    font,
    stream(extra),
  ];
  const body = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`).join('');
  return Uint8Array.from(Buffer.from(`%PDF-1.4\n${body}%%EOF`, 'latin1'));
}

describe('extractPdfText', () => {
  const simpleFont = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  it('keeps kerned words whole and separates lines', async () => {
    const content =
      'BT /F1 12 Tf 72 700 Td [(Mito) 20 (chon) -15 (dria) -300 (make) -250 (ATP)] TJ 0 -14 Td (Line \\(two\\) \\\\ \\101) Tj ET';
    expect(await extractPdfText(pdf(content, simpleFont))).toBe(
      'Mitochondria make ATP\nLine (two) \\ A'
    );
    expect(await extractPdfText(pdf(content, simpleFont, '', false))).toContain('Mitochondria');
  });

  it('maps two-byte glyph codes through ToUnicode', async () => {
    const cmap =
      '1 beginbfrange <0003> <0004> <0048> endbfrange 1 beginbfchar <0009> <00660069> endbfchar';
    expect(
      await extractPdfText(
        pdf(
          'BT /F1 12 Tf <000300040009> Tj ET',
          '<< /Type /Font /Subtype /Type0 /ToUnicode 6 0 R >>',
          cmap
        )
      )
    ).toBe('HIfi');
  });

  it('uses glyph widths to tell letter spacing from word gaps', async () => {
    const font =
      '<< /Type /Font /Subtype /Type1 /FirstChar 32 /Widths [250 ' + '500 '.repeat(94) + '] >>';
    // Each letter is 5 units wide at size 10 and placed on its own, as Android and Chrome do.
    const content =
      'BT /F1 10 Tf 1 0 0 1 0 700 Tm (C) Tj 5.4 0 Td (e) Tj 5.4 0 Td (l) Tj 5.4 0 Td (l) Tj 8 0 Td (H) Tj 5 -1.5 Td (2) Tj ET q 1 0 0 1 0 -20 cm BT /F1 10 Tf 1 0 0 1 0 700 Tm (Next) Tj ET Q';
    expect(await extractPdfText(pdf(content, font))).toBe('Cell H2\nNext');
  });

  it('returns nothing for a file without text and rejects encrypted files', async () => {
    expect(await extractPdfText(pdf('0 0 10 10 re f', simpleFont))).toBe('');
    const encrypted = Uint8Array.from(Buffer.from('%PDF-1.4 trailer << /Encrypt 9 0 R >>'));
    await expect(extractPdfText(encrypted)).rejects.toThrow(/password/);
  });
});
