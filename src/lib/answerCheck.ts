import { getCorrectAnswer, isMultipleChoice } from '@/lib/reviewerQuestions';
import type { ReviewerQuestion } from '@/lib/reviewers';

/**
 * Asks for a second look at every answer. Multiple choice is solved again without showing the
 * marked answer, and the other types are judged together with theirs.
 */
export function buildAnswerCheckPrompt(questions: ReviewerQuestion[]) {
  const items = questions.map((question, index) =>
    [
      `${index + 1}. ${question.prompt}`,
      ...(isMultipleChoice(question)
        ? question.options.map((option) => `${option.id.toUpperCase()}) ${option.label}`)
        : [`Student answer: ${getCorrectAnswer(question)}`]),
    ].join('\n')
  );

  return [
    'You are checking an answer key for students. Use your own knowledge of the subject and be strict.',
    'If a question has lettered options, reply with the letter of the best answer, or X if none is right or two are equally right.',
    'If it has a student answer, reply OK if that answer is correct and really answers the question, or X if it is wrong, vague or about something else.',
    'Reply only with one line per question: its number, a colon, and the result. Example: "1: B" or "2: OK".',
    ...items,
  ].join('\n\n');
}

/** Drops the questions whose answer did not survive the second look. */
export function applyAnswerCheck(questions: ReviewerQuestion[], reply: string) {
  const results = new Map(
    Array.from(reply.matchAll(/^\W*(\d+)\W+([a-e]|x|ok)\b/gim), (match) => [
      Number(match[1]),
      match[2].toLowerCase(),
    ])
  );

  const kept = questions.filter((question, index) => {
    const result = results.get(index + 1);

    // No result for this one means it was not checked, not that it is wrong.
    if (!result || result === 'x') {
      return !result;
    }

    return (
      result === 'ok' ||
      !isMultipleChoice(question) ||
      question.options.some((option) => option.isCorrect && option.id === result)
    );
  });

  return {
    questions: kept,
    removedCount: questions.length - kept.length,
    isChecked: results.size > 0,
  };
}
