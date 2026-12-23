import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getBackRoute, resolveNextRoute } from '@/app/controllers/authFlowController';
import { isSimilarAnswer } from '@/lib/answerMatching';
import { buildAppNotifications } from '@/lib/appNotifications';
import { getAuthErrorMessage } from '@/lib/authErrors';
import { getChatPreview, parseChatMarkdown } from '@/lib/chatMarkdown';
import { getAiErrorMessage, getErrorMessage, OFFLINE_MESSAGE } from '@/lib/errorMessages';
import { sanitizeForFirestore } from '@/lib/firestoreSanitize';
import {
  getAvailableTitle,
  getCorrectAnswer,
  getEnumerationAnswers,
  MAX_REVIEWER_ITEMS,
  parseReviewerQuestions,
  setCorrectOption,
} from '@/lib/reviewerQuestions';
import type { ReviewerRecord } from '@/lib/reviewers';
import { combineSources, sampleText } from '@/lib/sourceText';
import { buildCalculatedStudyContext, buildStudyAnalytics } from '@/lib/studyAnalytics';

function reviewer(overrides: Partial<ReviewerRecord>): ReviewerRecord {
  return {
    id: 'r1',
    ownerId: 'u1',
    title: 'Biology Reviewer',
    normalizedTitle: 'biology reviewer',
    subject: 'Biology',
    category: 'Midterm Prep',
    difficulty: 'Medium',
    status: 'Ready',
    estimatedItems: 10,
    masteryScore: 0,
    questionCounts: [],
    sourceMaterialIds: [],
    tags: [],
    generatedQuestions: [],
    exportSettings: {
      format: 'PDF',
      includeAnswers: true,
      includeExplanations: true,
      includeHeader: true,
      theme: 'Modern Academic',
    },
    ...overrides,
  };
}

describe('sanitizeForFirestore', () => {
  it('drops undefined but keeps sentinels and other class instances', () => {
    class Sentinel {}
    const sentinel = new Sentinel();
    const result = sanitizeForFirestore({
      a: undefined,
      b: sentinel,
      c: { d: undefined, e: null },
      f: [1, undefined, 2],
    });

    expect(result).toEqual({ b: sentinel, c: { e: null }, f: [1, 2] });
    expect((result as { b: unknown }).b).toBe(sentinel);
  });
});

describe('isSimilarAnswer', () => {
  it.each([
    ['Mitochondria', 'mitochondria', true],
    ['It is the mitochondria.', 'Mitochondria', true],
    ['José Rizal', 'Jose Rizal', true],
    ['m', 'Mitochondria', false],
    ['', 'Mitochondria', false],
    ['anything', '', false],
    ['cat', 'concatenate', false],
    ['the first newton law', "Newton's First Law of Motion", true],
    ['ribosome', 'Mitochondria', false],
    ['4', '4', true],
    ['14', '4', false],
    ['1.4', '14', false],
    ['Lapulapu', 'Lapu-Lapu', true],
    ['photo synthesis', 'Photosynthesis', true],
  ])('%s vs %s is %s', (answer, expected, result) => {
    expect(isSimilarAnswer(answer, expected)).toBe(result);
  });
});

describe('parseReviewerQuestions', () => {
  it('reads multiple choice and identification items and ignores surrounding text', () => {
    const questions = parseReviewerQuestions(
      `Here you go: ${JSON.stringify({
        questions: [
          { type: 'multiple-choice', prompt: '2+2?', options: ['3', '4'], answer: '4' },
          { type: 'identification', prompt: 'Powerhouse?', answer: 'Mitochondria' },
          { type: 'enumeration', prompt: 'States?', answer: 'Solid, liquid, gas' },
        ],
      })}`
    );

    expect(questions.map(getCorrectAnswer)).toEqual(['4', 'Mitochondria', 'Solid, liquid, gas']);
    expect(getEnumerationAnswers(questions[2])).toEqual(['Solid', 'liquid', 'gas']);
    expect(getEnumerationAnswers(questions[1])).toEqual([]);
  });

  it('keeps dates whole in list answers, and accepts answers sent as an array', () => {
    const [dates, array] = parseReviewerQuestions(
      JSON.stringify({
        questions: [
          { type: 'enumeration', prompt: 'Dates?', answer: 'April 27, 1521; June 12, 1898' },
          { type: 'enumeration', prompt: 'Colors?', answer: ['Red', 'White', 'Blue'] },
        ],
      })
    );

    expect(getEnumerationAnswers(dates)).toEqual(['April 27, 1521', 'June 12, 1898']);
    expect(getEnumerationAnswers(array)).toEqual(['Red', 'White', 'Blue']);
  });

  it('removes the letters the AI writes in front of options', () => {
    const lettered = ['A. Nucleus', 'B. Ribosome', 'C. Lysosome'];
    const questions = parseReviewerQuestions(
      JSON.stringify({
        questions: [
          { prompt: 'Full text', options: lettered, answer: 'B. Ribosome' },
          { prompt: 'Text only', options: lettered, answer: 'Ribosome' },
          { prompt: 'Letter only', options: lettered, answer: 'B' },
          { prompt: 'Plain options', options: ['Nucleus', 'Ribosome'], answer: 'B. Ribosome' },
          { prompt: 'Real initials', options: ['E. coli', 'B. subtilis'], answer: 'E. coli' },
        ],
      })
    );

    expect(questions.map(getCorrectAnswer)).toEqual([
      'Ribosome',
      'Ribosome',
      'Ribosome',
      'Ribosome',
      'E. coli',
    ]);
    expect(questions[0].options.map((option) => option.label)).toEqual([
      'Nucleus',
      'Ribosome',
      'Lysosome',
    ]);
  });

  it('skips items that cannot be graded', () => {
    const questions = parseReviewerQuestions(
      JSON.stringify({
        questions: [
          { prompt: 'No correct option', options: ['a', 'b'], answer: 'c' },
          { prompt: 'No answer' },
          { prompt: 'Good', answer: 'yes' },
        ],
      })
    );
    expect(questions).toHaveLength(1);
  });

  it('throws instead of inventing questions, and caps the total', () => {
    expect(() => parseReviewerQuestions('Sorry, I cannot help.')).toThrow(/no usable/);
    expect(() => parseReviewerQuestions('{"questions":[{"prompt":"cut off')).toThrow(/no usable/);
    const many = Array.from({ length: 30 }, (_, i) => ({ prompt: `Q${i}`, answer: 'a' }));
    expect(parseReviewerQuestions(JSON.stringify({ questions: many }))).toHaveLength(
      MAX_REVIEWER_ITEMS
    );
  });
});

describe('study analytics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 7, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('reports no streak and no weak subjects for a new user', () => {
    const analytics = buildStudyAnalytics([]);
    expect(analytics.studyStreak).toBe(0);
    expect(analytics.examReadiness).toBe(0);
  });

  it('does not treat unstudied reviewers as weak', () => {
    const analytics = buildStudyAnalytics([reviewer({})]);
    expect(analytics.weakSubjects).toEqual([]);
    expect(analytics.studiedCount).toBe(0);
  });

  it('averages only studied reviewers', () => {
    const analytics = buildStudyAnalytics([
      reviewer({ masteryScore: 60, lastQuizScore: 60, lastQuizTotal: 10 }),
      reviewer({ id: 'r2' }),
    ]);
    expect(analytics.examReadiness).toBe(60);
    expect(analytics.weakSubjects).toHaveLength(1);
    expect(analytics.questionsAnswered).toBe(10);
  });

  it('counts streak days on the local calendar', () => {
    const early = new Date(2026, 5, 10, 1, 0).toISOString();
    const lateYesterday = new Date(2026, 5, 9, 23, 30).toISOString();
    expect(
      buildStudyAnalytics([reviewer({ lastStudiedAt: early, updatedAt: lateYesterday })])
        .studyStreak
    ).toBe(2);
  });

  it('keeps the streak alive until today ends, then resets it', () => {
    const at = (day: number) => reviewer({ updatedAt: new Date(2026, 5, day, 12).toISOString() });
    expect(buildStudyAnalytics([at(9)]).studyStreak).toBe(1);
    expect(buildStudyAnalytics([at(8)]).studyStreak).toBe(0);
  });

  it('gives the weak-area alert the same ID on every recalculation', () => {
    const reviewers = [
      reviewer({
        masteryScore: 40,
        lastQuizScore: 40,
        lastQuizTotal: 5,
        lastStudiedAt: new Date(2026, 5, 10, 6).toISOString(),
      }),
    ];
    const insightIds = () =>
      buildAppNotifications({
        chats: [],
        libraries: [],
        materials: [],
        reviewers,
        studyContext: buildCalculatedStudyContext(reviewers),
      })
        .notifications.map((item) => item.id)
        .filter((id) => id.startsWith('insight-'));
    const first = insightIds();
    vi.advanceTimersByTime(60_000);
    expect(first).toHaveLength(1);
    expect(insightIds()).toEqual(first);
  });
});

describe('resolveNextRoute', () => {
  const base = { hasSeenOnboarding: true, isAuthenticated: false, isReady: true } as const;

  it('leaves onboarding once it is completed', () => {
    expect(resolveNextRoute({ ...base, route: 'onboarding' })).toBe('login');
    expect(resolveNextRoute({ ...base, route: 'onboarding', isAuthenticated: true })).toBe('home');
    expect(resolveNextRoute({ ...base, route: 'onboarding', hasSeenOnboarding: false })).toBeNull();
  });

  it('waits on the splash until the session is known', () => {
    expect(resolveNextRoute({ ...base, route: 'splash', isReady: false })).toBeNull();
  });

  it('protects signed-in screens', () => {
    expect(resolveNextRoute({ ...base, route: 'profile' })).toBe('login');
  });
});

describe('getAuthErrorMessage', () => {
  it('hides raw Firebase codes', () => {
    const error = Object.assign(new Error('Firebase: Error (auth/invalid-credential).'), {
      code: 'auth/invalid-credential',
    });
    expect(getAuthErrorMessage(error, 'fallback')).toBe('Incorrect email or password.');
    expect(getAuthErrorMessage({ code: 'auth/other' }, 'fallback')).toBe('fallback');
  });
});

describe('setCorrectOption', () => {
  const [question] = parseReviewerQuestions(
    JSON.stringify({
      questions: [
        {
          prompt: 'Which risk is a disabled 2FA?',
          options: ['M5', 'M10'],
          answer: 'M5',
          explanation: 'Because of M5.',
        },
      ],
    })
  );

  it('moves the right answer and drops the old explanation', () => {
    const fixed = setCorrectOption(question, 'b');

    expect(getCorrectAnswer(fixed)).toBe('M10');
    expect(fixed).toMatchObject({ answer: 'M10', explanation: '' });
    expect(fixed.options.filter((option) => option.isCorrect)).toHaveLength(1);
  });

  it('changes nothing for the current answer or an unknown choice', () => {
    expect(setCorrectOption(question, 'a')).toBe(question);
    expect(setCorrectOption(question, 'z')).toBe(question);
  });
});

describe('getAvailableTitle', () => {
  it('numbers a title that is already used, ignoring case', () => {
    expect(getAvailableTitle('Biology Reviewer', [])).toBe('Biology Reviewer');
    expect(getAvailableTitle('Biology Reviewer', ['biology reviewer', 'Biology Reviewer 2'])).toBe(
      'Biology Reviewer 3'
    );
  });
});

describe('getBackRoute', () => {
  it('goes back one screen, and leaves the app only from a top-level screen', () => {
    expect(getBackRoute('profile')).toBe('settings');
    expect(getBackRoute('register')).toBe('login');
    expect(getBackRoute('create-reviewer')).toBe('home');
    expect(getBackRoute('home')).toBeNull();
    expect(getBackRoute('login')).toBeNull();
  });
});

describe('parseChatMarkdown', () => {
  const plain = (message: string) =>
    parseChatMarkdown(message)
      .map((segment) => segment.text)
      .join('');

  it('formats bold text, headings, bullets and code', () => {
    expect(parseChatMarkdown('## Cells\n- **Nucleus**: stores `DNA`')).toEqual([
      { text: 'Cells', bold: true },
      { text: '\n\u2022 ', bold: false },
      { text: 'Nucleus', bold: true },
      { text: ': stores DNA', bold: false },
    ]);
  });

  it('shows a one-line preview without marks, even when the text was cut', () => {
    expect(getChatPreview('**Quiz**\n\n1. **What is the')).toBe('Quiz 1. What is the');
  });

  it('leaves math, code names and unfinished marks alone', () => {
    for (const message of ['2 * 3 * 4 = 24', 'x**2 + y', 'snake_case_name', '-5 + 3', '#1 tip']) {
      expect(plain(message)).toBe(message);
    }
  });
});

describe('source text', () => {
  it('keeps test questions together with their choices', () => {
    const items = Array.from(
      { length: 60 },
      (_, index) =>
        `${index + 1}. This is question ${index + 1} of the paper, long enough to wrap?\nA. First\nB. Second\nC. Third\nD. Last ${index + 1}`
    );
    const excerpts = sampleText(items.join('\n'), 3500).split('\n[...]\n');

    expect(excerpts.length).toBeGreaterThan(1);
    for (const excerpt of excerpts) {
      expect(excerpt).toMatch(/^\d+\. This is question/);
      expect(excerpt).toMatch(/D\. Last \d+$/);
    }
  });

  const pages = Array.from({ length: 40 }, (_, index) => `Page${index + 1} ${'word '.repeat(500)}`);
  const long = pages.join('\n');

  it('keeps short text whole and covers a long document from start to end', () => {
    expect(sampleText(' short ', 100)).toBe('short');

    const sample = sampleText(long, 9000);
    expect(sample.length).toBeLessThanOrEqual(9000);
    expect(sample.startsWith('Page1 ')).toBe(true);
    expect(sample.endsWith(long.trim().slice(-50))).toBe(true);
    expect(sample.split('[...]')).toHaveLength(6);
  });

  it('never lets a long source push out a short one', () => {
    const text = combineSources(
      [
        { title: 'Book', text: long },
        { title: 'Blank photo', text: ' ' },
        { title: 'Notes', text: 'Lapulapu won in Mactan.' },
      ],
      9000
    );

    expect(text.length).toBeLessThanOrEqual(9000);
    expect(text).toContain('SOURCE 2: Notes\nLapulapu won in Mactan.');
    expect(text).not.toContain('Blank photo');
    expect(combineSources([], 9000)).toBe('');
  });
});

describe('error messages', () => {
  it('hides service names, codes and setup steps', () => {
    expect(getErrorMessage(new TypeError('Network request failed'))).toBe(OFFLINE_MESSAGE);
    expect(getErrorMessage({ code: 'auth/network-request-failed' })).toBe(OFFLINE_MESSAGE);
    expect(
      getErrorMessage({
        code: 'permission-denied',
        message: 'Missing or insufficient permissions.',
      })
    ).toContain('sign in again');
    expect(getErrorMessage({ code: 'internal', message: 'x' }, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(new Error('Subject is required.'))).toBe('Subject is required.');
  });

  it('explains AI limits without the raw provider message', () => {
    expect(getAiErrorMessage(429, 'The free Groq limit was reached.')).toContain('about a minute');
    expect(getAiErrorMessage(502, 'Groq API key is missing or invalid.')).not.toContain('Groq');
    expect(getAiErrorMessage(413, 'This conversation is too long.')).toBe(
      'This conversation is too long.'
    );
  });
});
