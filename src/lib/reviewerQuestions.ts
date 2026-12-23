import type { ReviewerQuestion, ReviewerQuestionOption } from '@/lib/reviewers';

/** The most items one AI request can reliably return within the free Groq limits. */
export const MAX_REVIEWER_ITEMS = 20;

export function getCorrectAnswer(question: ReviewerQuestion) {
  return (
    question.options.find((option) => option.isCorrect)?.label ||
    question.answer?.trim() ||
    question.concept
  );
}

export function isMultipleChoice(question: ReviewerQuestion) {
  return question.options.length >= 2 && question.options.some((option) => option.isCorrect);
}

/** Marks another choice as the right one, for when the student spots a wrong answer. */
export function setCorrectOption(question: ReviewerQuestion, optionId: string): ReviewerQuestion {
  const correct = question.options.find((option) => option.id === optionId);

  if (!correct || correct.isCorrect) {
    return question;
  }

  return {
    ...question,
    options: question.options.map((option) => ({ ...option, isCorrect: option.id === optionId })),
    answer: correct.label,
    // It explained the old answer, so it would now mislead.
    explanation: '',
  };
}

/** Adds a number when the title is taken, because reviewer titles must be unique. */
export function getAvailableTitle(title: string, takenTitles: string[]) {
  const taken = new Set(takenTitles.map((item) => item.trim().toLowerCase()));
  let candidate = title;

  for (let index = 2; taken.has(candidate.trim().toLowerCase()); index += 1) {
    candidate = `${title} ${index}`;
  }

  return candidate;
}

/** The separate items a list question expects, or none when it is not a list question. */
export function getEnumerationAnswers(question: ReviewerQuestion) {
  if (question.type !== 'enumeration') {
    return [];
  }

  const answer = question.answer ?? '';
  // Dates such as "June 12, 1898" hold commas, so those only split older lists without semicolons.
  const items = answer
    .split(/[;\n]/.test(answer) ? /[;\n]/ : /,/)
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length > 1 ? items.slice(0, 8) : [];
}

export function parseReviewerQuestions(message: string): ReviewerQuestion[] {
  const rawQuestions = parseJsonObject(message)?.questions;
  const questions = (Array.isArray(rawQuestions) ? rawQuestions : [])
    .map(parseQuestion)
    .filter((question): question is ReviewerQuestion => Boolean(question))
    .slice(0, MAX_REVIEWER_ITEMS)
    .map((question, index) => ({ ...question, id: `question-${index + 1}` }));

  if (questions.length === 0) {
    throw new Error('The AI reply had no usable reviewer questions. Please try generating again.');
  }

  return questions;
}

function parseQuestion(value: unknown): ReviewerQuestion | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const prompt = readText(raw.prompt) || readText(raw.question);
  const answer = readText(Array.isArray(raw.answer) ? raw.answer.join('; ') : raw.answer);

  if (!prompt) {
    return null;
  }

  const options = parseOptions(raw.options, answer);
  const type = readText(raw.type) || (options.length > 0 ? 'multiple-choice' : 'identification');

  // A question nobody can answer or grade is worse than one fewer question.
  if (options.length > 0 ? options.filter((item) => item.isCorrect).length !== 1 : !answer) {
    return null;
  }

  return {
    id: '',
    type,
    concept: readText(raw.concept) || 'Core concept',
    prompt,
    options,
    answer: options.find((option) => option.isCorrect)?.label ?? answer,
    explanation: readText(raw.explanation),
  };
}

const OPTION_LETTER = /^([a-e])[.):]\s+/i;

function parseOptions(value: unknown, answer: string): ReviewerQuestionOption[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const options = value
    .map((option) => {
      const raw = (typeof option === 'string' ? { label: option } : (option ?? {})) as Record<
        string,
        unknown
      >;
      return { label: readText(raw.label), isCorrect: raw.isCorrect === true };
    })
    .filter((option) => option.label)
    .slice(0, 5)
    .map((option, index) => ({ id: String.fromCharCode(97 + index), ...option }));

  // The AI often writes "A. Nucleus". The app draws its own letters, so drop the written ones.
  const hasLetters =
    options.length > 1 &&
    options.every((option) => option.label.match(OPTION_LETTER)?.[1].toLowerCase() === option.id);
  const normalizedAnswer = answer.toLowerCase();

  return options.map((option) => {
    const label = hasLetters ? option.label.replace(OPTION_LETTER, '') : option.label;
    const accepted = [label, `${option.id}. ${label}`, `${option.id}) ${label}`, option.label];

    if (hasLetters) {
      accepted.push(option.id);
    }

    return {
      ...option,
      label,
      isCorrect:
        option.isCorrect || accepted.some((text) => text.toLowerCase() === normalizedAnswer),
    };
  });
}

function parseJsonObject(message: string) {
  const jsonText = message.match(/\{[\s\S]*\}/)?.[0];

  try {
    return jsonText ? (JSON.parse(jsonText) as { questions?: unknown }) : null;
  } catch {
    return null;
  }
}

function readText(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 700) : '';
}
