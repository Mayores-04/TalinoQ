import { askTalinoqMentor } from '@/lib/aiMentor';
import { fetchLearningMaterialsByIds } from '@/lib/learningMaterials';
import { MAX_REVIEWER_ITEMS, parseReviewerQuestions } from '@/lib/reviewerQuestions';
import type { CreateReviewerInput } from '@/lib/reviewers';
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

const MAX_SOURCE_LENGTH = 9000;

export async function generateReviewerQuestionsWithAi(input: GenerateReviewerQuestionsInput) {
  const sourceText = input.sourceContent?.trim() || (await loadMaterialText(input));
  const response = await askTalinoqMentor(
    [{ role: 'user', content: buildReviewerGenerationPrompt(input, sourceText) }],
    { mode: 'reviewer' }
  );

  return parseReviewerQuestions(response.message);
}

async function loadMaterialText({ sourceMaterialIds = [] }: GenerateReviewerQuestionsInput) {
  if (sourceMaterialIds.length === 0) {
    return '';
  }

  const materials = await fetchLearningMaterialsByIds(sourceMaterialIds);

  return materials
    .filter((material) => material.extractedText?.trim())
    .map((material) => `${material.title}\n${material.extractedText?.trim()}`)
    .join('\n\n');
}

function buildReviewerGenerationPrompt(input: GenerateReviewerQuestionsInput, sourceText: string) {
  const itemCount = Math.min(input.estimatedItems, MAX_REVIEWER_ITEMS);

  return [
    `Write exactly ${itemCount} reviewer questions for a student.`,
    'JSON shape: {"questions":[{"type":"multiple-choice","concept":"short topic name","prompt":"question","options":["A","B","C","D"],"answer":"exact text of the correct option","explanation":"one short sentence"},{"type":"identification","concept":"...","prompt":"...","answer":"the term","explanation":"..."}]}',
    'multiple-choice: exactly 4 options and one correct answer copied word for word from the options. Vary the position of the correct option.',
    'enumeration: no options; ask for 3 to 5 items and put them in "answer" separated by commas.',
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
      ? `Use only facts from this study material:\n"""\n${sourceText.slice(0, MAX_SOURCE_LENGTH)}\n"""`
      : 'No study material was provided. Use well-established facts about the subject and title.',
  ]
    .filter(Boolean)
    .join('\n');
}
