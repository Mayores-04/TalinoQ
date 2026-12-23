import JSZip from 'jszip';

import { getCorrectAnswer, isMultipleChoice } from '@/lib/reviewerQuestions';
import type { ReviewerExportSettings, ReviewerQuestion } from '@/lib/reviewers';

export type ReviewerDocumentInput = {
  title: string;
  subject: string;
  difficulty: string;
  questions: ReviewerQuestion[];
  settings: ReviewerExportSettings;
};

const COMPACT_THEME = 'Compact Review Sheet';

export function buildReviewerHtml(input: ReviewerDocumentInput) {
  const { questions, settings } = input;
  const compact = settings.theme === COMPACT_THEME;
  const header = settings.includeHeader
    ? '<div class="fields"><span>Name: ____________________________</span><span>Date: ______________</span><span>ID: ______________</span></div>'
    : '';
  const items = questions
    .map(
      (question) =>
        `<li><p class="prompt">${escapeXml(question.prompt)}</p>${
          isMultipleChoice(question)
            ? `<ol class="options">${question.options
                .map((option) => `<li>${escapeXml(option.label)}</li>`)
                .join('')}</ol>`
            : '<p class="blank">Answer: ______________________________________</p>'
        }</li>`
    )
    .join('');
  const answerKey = hasAnswerSection(settings)
    ? `<section class="key"><h2>${getAnswerHeading(settings)}</h2><ol>${questions
        .map(
          (question, index) =>
            `<li>${settings.includeAnswers ? `<strong>${escapeXml(getAnswerLabel(question))}</strong>` : ''}${
              settings.includeExplanations && question.explanation
                ? `<p>${escapeXml(question.explanation)}</p>`
                : settings.includeAnswers
                  ? ''
                  : `Item ${index + 1}`
            }</li>`
        )
        .join('')}</ol></section>`
    : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeXml(input.title)}</title><style>
@page { margin: ${compact ? '12mm' : '20mm'}; }
body { color: #0f172a; font-family: ${compact ? 'Arial, sans-serif' : 'Georgia, serif'}; font-size: ${compact ? 10 : 12}pt; line-height: ${compact ? 1.3 : 1.5}; margin: 0; }
h1 { color: #004f4c; font-size: 1.7em; margin: 0; }
h2 { color: #004f4c; font-size: 1.3em; }
.meta { color: #475569; margin: 4px 0 16px; }
.fields { border-bottom: 1px solid #cbd5e1; display: flex; gap: 20px; margin-bottom: 18px; padding-bottom: 14px; }
li { margin-bottom: ${compact ? 6 : 12}px; page-break-inside: avoid; }
.prompt { font-weight: bold; margin: 0 0 4px; }
.options { list-style-type: upper-alpha; }
.options li { margin-bottom: 2px; }
.blank { margin: 6px 0; }
.key { page-break-before: always; }
.key p { margin: 2px 0; }
</style></head><body><h1>${escapeXml(input.title)}</h1><p class="meta">${escapeXml(getMeta(input))}</p>${header}<ol>${items}</ol>${answerKey}</body></html>`;
}

export async function buildReviewerDocx(input: ReviewerDocumentInput) {
  const { questions, settings } = input;
  const compact = settings.theme === COMPACT_THEME;
  const size = compact ? 20 : 24;
  const paragraph = (
    text: string,
    options: { bold?: boolean; indent?: number; size?: number; color?: string } = {}
  ) =>
    `<w:p><w:pPr><w:spacing w:after="${compact ? 60 : 120}"/><w:ind w:left="${options.indent ?? 0}"/></w:pPr><w:r><w:rPr>${
      options.bold ? '<w:b/>' : ''
    }${options.color ? `<w:color w:val="${options.color}"/>` : ''}<w:sz w:val="${options.size ?? size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

  const body = [
    paragraph(input.title, { bold: true, color: '004F4C', size: 36 }),
    paragraph(getMeta(input), { color: '475569' }),
  ];

  if (settings.includeHeader) {
    body.push(
      paragraph('Name: ________________________   Date: ______________   ID: ______________')
    );
  }

  questions.forEach((question, index) => {
    body.push(paragraph(`${index + 1}. ${question.prompt}`, { bold: true }));

    if (isMultipleChoice(question)) {
      question.options.forEach((option, optionIndex) =>
        body.push(paragraph(`${getLetter(optionIndex)}. ${option.label}`, { indent: 480 }))
      );
    } else {
      body.push(paragraph('Answer: ______________________________', { indent: 480 }));
    }
  });

  if (hasAnswerSection(settings)) {
    body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    body.push(paragraph(getAnswerHeading(settings), { bold: true, color: '004F4C', size: 30 }));
    questions.forEach((question, index) => {
      body.push(
        paragraph(
          settings.includeAnswers
            ? `${index + 1}. ${getAnswerLabel(question)}`
            : `${index + 1}. ${question.explanation}`,
          { bold: settings.includeAnswers }
        )
      );
      if (settings.includeAnswers && settings.includeExplanations && question.explanation) {
        body.push(paragraph(question.explanation, { indent: 480 }));
      }
    });
  }

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`
  );

  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

export function getExportFileName(title: string, extension: string) {
  const safeTitle = title
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${safeTitle || 'TalinoQ Reviewer'}.${extension}`;
}

function getMeta({ subject, difficulty, questions }: ReviewerDocumentInput) {
  return `${subject} · ${difficulty} · ${questions.length} item${questions.length === 1 ? '' : 's'}`;
}

function hasAnswerSection(settings: ReviewerExportSettings) {
  return settings.includeAnswers || settings.includeExplanations;
}

function getAnswerHeading(settings: ReviewerExportSettings) {
  return settings.includeAnswers ? 'Answer Key' : 'Explanations';
}

function getAnswerLabel(question: ReviewerQuestion) {
  const correctIndex = question.options.findIndex((option) => option.isCorrect);
  const answer = getCorrectAnswer(question);
  return isMultipleChoice(question) ? `${getLetter(correctIndex)}. ${answer}` : answer;
}

function getLetter(index: number) {
  return String.fromCharCode(65 + index);
}

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
