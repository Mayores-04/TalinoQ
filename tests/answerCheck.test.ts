import { describe, expect, it } from 'vitest';

import { applyAnswerCheck, buildAnswerCheckPrompt } from '@/lib/answerCheck';
import { parseReviewerQuestions } from '@/lib/reviewerQuestions';

const questions = parseReviewerQuestions(
  JSON.stringify({
    questions: [
      {
        type: 'multiple-choice',
        prompt: 'Which attack injects content into pages other users view?',
        options: ['Man-in-the-middle', 'Brute-force', 'SQL Injection', 'Cross-site Scripting'],
        answer: 'Man-in-the-middle',
      },
      { type: 'identification', prompt: 'What is an AP?', answer: 'Access Point' },
      {
        type: 'multiple-choice',
        prompt: 'Which standard adds Quality of Service?',
        options: ['802.11e', '802.11g', '802.11n', '802.11d'],
        answer: '802.11e',
      },
    ],
  })
);

describe('answer check', () => {
  it('hides the marked choice and shows the other answers for judging', () => {
    const prompt = buildAnswerCheckPrompt(questions);

    expect(prompt).toContain('1. Which attack');
    expect(prompt).toContain('2. What is an AP?\nStudent answer: Access Point');
    expect(prompt).toContain('3. Which standard');
    expect(prompt).toContain('D) Cross-site Scripting');
    expect(prompt).not.toContain('Student answer: Man-in-the-middle');
  });

  it('removes a question whose answer was wrong and keeps the rest', () => {
    const result = applyAnswerCheck(questions, '1: D\n2: OK\n3: A');

    expect(result.removedCount).toBe(1);
    expect(result.questions.map((item) => item.prompt)).toEqual([
      'What is an AP?',
      'Which standard adds Quality of Service?',
    ]);
  });

  it('reads other reply styles and removes unclear questions', () => {
    expect(applyAnswerCheck(questions, '**1.** A\n2) x\n3: X').removedCount).toBe(2);
    expect(applyAnswerCheck(questions, '- 1: a\n- 2: ok\n- 3: (a)').removedCount).toBe(0);
  });

  it('keeps questions the reply skipped', () => {
    expect(applyAnswerCheck(questions, '3: A')).toMatchObject({ removedCount: 0, isChecked: true });
    expect(applyAnswerCheck(questions, 'Sorry, I cannot help.')).toMatchObject({
      removedCount: 0,
      isChecked: false,
    });
  });
});
