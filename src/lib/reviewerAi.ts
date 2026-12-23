import { askTalinoqMentor } from '@/lib/aiMentor';
import { applyAnswerCheck, buildAnswerCheckPrompt } from '@/lib/answerCheck';
import { fetchLearningMaterialsByIds } from '@/lib/learningMaterials';
import { MAX_REVIEWER_ITEMS, parseReviewerQuestions } from '@/lib/reviewerQuestions';
import type { CreateReviewerInput, ReviewerQuestion } from '@/lib/reviewers';
import { combineSources, sampleText } from '@/lib/sourceText';
import {
  formatCalculatedStudyContextForAi,
  type CalculatedStudyContext,
} from '@/lib/studyAnalytics';

type GenerateReviewerQuestionsInput = CreateReviewerInput & {
  estimatedItems: number;
  sourceContent?: string;
  topic?: string;
  calculatedContext?: CalculatedStudyContext;
};

/** Keeps one request inside the free Groq limit of about 8,000 tokens a minute. */
export const MAX_SOURCE_LENGTH = 9000;

export async function generateReviewerQuestionsWithAi(input: GenerateReviewerQuestionsInput) {
  const sourceText = input.sourceContent?.trim() || (await loadMaterialText(input));
  const response = await askTalinoqMentor(
    [{ role: 'user', content: buildReviewerGenerationPrompt(input, sourceText) }],
    { mode: 'reviewer' }
  );

  return checkAnswers(parseReviewerQuestions(response.message));
}

export type GeneratedReviewer = {
  questions: ReviewerQuestion[];
  /** How many questions were left out because their answer looked wrong. */
  removedCount: number;
  /** False when the second look at the answers could not be done. */
  isChecked: boolean;
};

async function checkAnswers(questions: ReviewerQuestion[]): Promise<GeneratedReviewer> {
  let reply: string;

  try {
    const response = await askTalinoqMentor(
      [{ role: 'user', content: buildAnswerCheckPrompt(questions) }],
      { mode: 'check' }
    );
    reply = response.message;
  } catch {
    // The draft is still useful, so show it and say that it was not checked.
    return { questions, removedCount: 0, isChecked: false };
  }

  const result = applyAnswerCheck(questions, reply);

  if (result.questions.length === 0) {
    throw new Error('The AI was not sure of its answers. Please try generating again.');
  }

  return result;
}

async function loadMaterialText({ sourceMaterialIds = [] }: GenerateReviewerQuestionsInput) {
  if (sourceMaterialIds.length === 0) {
    return '';
  }

  const materials = await fetchLearningMaterialsByIds(sourceMaterialIds);

  return combineSources(
    materials.map(({ title, extractedText = '' }) => ({ title, text: extractedText })),
    MAX_SOURCE_LENGTH
  );
}

function buildReviewerGenerationPrompt(input: GenerateReviewerQuestionsInput, sourceText: string) {
  const itemCount = Math.min(input.estimatedItems, MAX_REVIEWER_ITEMS);

  return [
    `Write exactly ${itemCount} reviewer questions for a student.`,
    'JSON shape: {"questions":[{"type":"multiple-choice","concept":"short topic name","prompt":"question","options":["A","B","C","D"],"explanation":"one short sentence on why the correct option is right","answer":"exact text of that option"},{"type":"identification","concept":"...","prompt":"...","explanation":"...","answer":"the term"}]}',
    'multiple-choice: exactly 4 options and one correct answer copied word for word from the options. Vary the position of the correct option.',
    'Every question must be about a different concept. Never ask about the same concept twice, even in another question type, and take them from all parts of the material.',
    'enumeration: no options; ask for 3 to 5 items and put them in "answer" separated by semicolons. If the answer is a single item, ask something else.',
    'identification, flashcards and short-answer: no options, and always a short "answer".',
    `Mix: ${input.questionCounts
      .filter((item) => item.count > 0)
      .map((item) => `${item.count} ${item.id}`)
      .join(', ')}`,
    `Title: ${input.title}`,
    `Subject: ${input.subject}`,
    input.topic ? `Topic: ${input.topic}` : '',
    `Category: ${input.category}`,
    `Difficulty: ${input.difficulty}`,
    input.calculatedContext ? formatCalculatedStudyContextForAi(input.calculatedContext) : '',
    sourceText
      ? 'The material may be a scan: ignore names, scores, exam rules, page headers and stray marks, and correct misread words. If it is a test paper, turn its items into questions, ignore any marked answers, and work out each correct answer yourself. Skip items that are cut off or that you are not sure about.'
      : '',
    sourceText
      ? `Use only facts from this study material:\n"""\n${sampleText(sourceText, MAX_SOURCE_LENGTH)}\n"""`
      : 'No study material was provided. Use well-established facts about the subject and title.',
  ]
    .filter(Boolean)
    .join('\n');
}
