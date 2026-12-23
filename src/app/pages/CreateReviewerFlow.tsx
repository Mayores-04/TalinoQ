import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowDownToLine,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Library,
  RefreshCcw,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react-native';
import SetupScreen from './reviewer/SetupScreen';
import ExtractionScreen from './reviewer/ExtractionScreen';
import { FlowHeader } from './reviewer/reviewerCommon';
import QuestionMixScreen from './reviewer/QuestionMixScreen';
import LearningMaterialsScreen from './reviewer/LearningMaterialsScreen';
import { exportReviewerFile } from '@/lib/reviewerExport';
import {
  getAvailableTitle,
  getCorrectAnswer,
  isMultipleChoice,
  MAX_REVIEWER_ITEMS,
  setCorrectOption,
} from '@/lib/reviewerQuestions';
import { showAlert } from '@/lib/dialogs';
import { getErrorMessage } from '@/lib/errorMessages';
import { subscribeToLibraries, type LibraryRecord } from '@/lib/libraries';
import { fetchLearningMaterialsByIds, type MaterialPreview } from '@/lib/learningMaterials';
import {
  createReviewer,
  subscribeToReviewers,
  updateReviewer,
  validateReviewerDraft,
  type ReviewerDifficulty,
  type ReviewerExportFormat,
  type ReviewerQuestion,
  type ReviewerRecord,
  type ReviewerStatus,
} from '@/lib/reviewers';
import {
  generateReviewerQuestionsWithAi,
  MAX_SOURCE_LENGTH,
  type GeneratedReviewer,
} from '@/lib/reviewerAi';
import { combineSources } from '@/lib/sourceText';
import { ReviewerStudyPage, type ReviewerStudyMode } from '@/app/pages/reviewer/ReviewerStudyPage';
import {
  buildCalculatedStudyContext,
  getCategorySuggestions,
  getSubjectSuggestions,
  isStudied,
} from '@/lib/studyAnalytics';
import {
  APP_FLOW_BOTTOM_PADDING,
  APP_PAGE_BACKGROUND,
  APP_PAGE_HORIZONTAL_PADDING,
} from '@/styles/appTheme';

export type CreateReviewerPreset = { category?: string; libraryId?: string };

type CreateReviewerFlowProps = {
  /** Choices already made on the screen that opened this one. */
  preset?: CreateReviewerPreset;
  onBack: () => void;
  onOpenHome: () => void;
  onOpenReviewers: () => void;
  onOpenProgress: () => void;
  onOpenAIChat: (prompt?: string) => void;
};

type FlowStep = 'setup' | 'materials' | 'mix' | 'extracting' | 'questions' | 'export' | 'detail';
type Difficulty = ReviewerDifficulty;
type ExportFormat = ReviewerExportFormat;

type ExtractionSummary = {
  characterCount: number;
  detectedSubject: string;
  detectedTopics: string[];
  materialCount: number;
  materials: MaterialPreview[];
  previewText: string;
  readableCount: number;
  sourceText: string;
  warnings: string[];
};

type QuestionConfig = {
  id: string;
  title: string;
  subtitle: string;
  count: number;
};

const initialQuestions: QuestionConfig[] = [
  {
    id: 'multiple-choice',
    title: 'Multiple Choice',
    subtitle: 'Standard 4-option items',
    count: 10,
  },
  {
    id: 'identification',
    title: 'Identification',
    subtitle: 'Exact term matching',
    count: 5,
  },
  {
    id: 'flashcards',
    title: 'Flashcards',
    subtitle: 'Active recall study deck',
    count: 5,
  },
  {
    id: 'enumeration',
    title: 'Enumeration',
    subtitle: 'List 3 to 5 answers',
    count: 0,
  },
];

const recommendedMixes: Record<Difficulty, Record<string, number>> = {
  Easy: { 'multiple-choice': 10, identification: 0, flashcards: 10, enumeration: 0 },
  Medium: { 'multiple-choice': 10, identification: 5, flashcards: 5, enumeration: 0 },
  Hard: { 'multiple-choice': 5, identification: 10, flashcards: 0, enumeration: 5 },
};

const categories = ['Midterm Prep', 'Final Exam Prep', 'Board Exam', 'Lecture Review'];

function mergeSuggestion(suggestions: string[], currentValue: string) {
  const cleanedValue = currentValue.trim();

  if (!cleanedValue || suggestions.includes(cleanedValue)) {
    return suggestions;
  }

  return [cleanedValue, ...suggestions].slice(0, 8);
}

export function CreateReviewerFlow({
  preset,
  onBack,
  onOpenReviewers,
  onOpenAIChat,
  onOpenHome: _onOpenHome,
  onOpenProgress: _onOpenProgress,
}: CreateReviewerFlowProps) {
  const [step, setStep] = useState<FlowStep>('setup');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState(preset?.category ?? categories[0]);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(
    preset?.libraryId ?? null
  );
  const [libraries, setLibraries] = useState<LibraryRecord[]>([]);
  const [savedReviewers, setSavedReviewers] = useState<ReviewerRecord[]>([]);
  const [subjectSuggestions, setSubjectSuggestions] = useState<string[]>([]);
  const [categorySuggestions, setCategorySuggestions] = useState(categories);
  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [questions, setQuestions] = useState<QuestionConfig[]>(initialQuestions);
  const [format, setFormat] = useState<ExportFormat>('PDF');
  const [includeAnswers, setIncludeAnswers] = useState(true);
  const [includeExplanations, setIncludeExplanations] = useState(true);
  const [includeHeader, setIncludeHeader] = useState(true);
  const [theme, setTheme] = useState('Modern Academic');
  const [sourceMaterialIds, setSourceMaterialIds] = useState<string[]>([]);
  const [generatedQuestions, setGeneratedQuestions] = useState<ReviewerQuestion[]>([]);
  const [draftNote, setDraftNote] = useState('');
  const [createdReviewer, setCreatedReviewer] = useState<ReviewerRecord | null>(null);
  const [studyReviewer, setStudyReviewer] = useState<ReviewerRecord | null>(null);
  const [studyMode, setStudyMode] = useState<ReviewerStudyMode>('quiz');
  const [extractionSummary, setExtractionSummary] = useState<ExtractionSummary | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const estimatedItems = useMemo(
    () => questions.reduce((total, item) => total + item.count, 0),
    [questions]
  );

  React.useEffect(() => {
    return subscribeToReviewers((reviewers) => {
      setSavedReviewers(reviewers);
      setSubjectSuggestions(getSubjectSuggestions(reviewers));
      setCategorySuggestions(
        Array.from(new Set([...categories, ...getCategorySuggestions(reviewers)])).slice(0, 8)
      );
    });
  }, []);

  React.useEffect(() => {
    return subscribeToLibraries(setLibraries);
  }, []);

  const selectedLibrary = libraries.find((library) => library.id === selectedLibraryId) ?? null;
  const effectiveSubject =
    subject.trim() ||
    extractionSummary?.detectedSubject ||
    selectedLibrary?.name ||
    'General Study';
  // Weak topics from another subject must not steer this one.
  const calculatedContext = useMemo(
    () =>
      buildCalculatedStudyContext(
        savedReviewers.filter(
          (reviewer) => reviewer.subject.toLowerCase() === effectiveSubject.toLowerCase()
        )
      ),
    [effectiveSubject, savedReviewers]
  );
  const otherTitles = savedReviewers
    .filter((reviewer) => reviewer.id !== createdReviewer?.id)
    .map((reviewer) => reviewer.title);
  const reviewerTitle =
    title.trim() || getAvailableTitle(`${effectiveSubject} Reviewer`, otherTitles);
  const exportSettings = useMemo(
    () => ({
      format,
      includeAnswers,
      includeExplanations,
      includeHeader,
      theme,
    }),
    [format, includeAnswers, includeExplanations, includeHeader, theme]
  );

  const buildReviewerInput = (status: ReviewerStatus = 'Ready') => ({
    title: reviewerTitle,
    subject: effectiveSubject,
    category,
    difficulty,
    questionCounts: questions,
    libraryId: selectedLibrary?.id ?? null,
    libraryName: selectedLibrary?.name ?? null,
    sourceMaterialIds,
    generatedQuestions,
    exportSettings,
    status,
  });

  const updateQuestionCount = (id: string, delta: number) => {
    setQuestions((current) => {
      const total = current.reduce((sum, item) => sum + item.count, 0);
      const change = Math.min(delta, MAX_REVIEWER_ITEMS - total);

      return current.map((item) =>
        item.id === id ? { ...item, count: Math.max(0, item.count + change) } : item
      );
    });
  };

  const applyRecommendedMix = () => {
    const nextDifficulty = calculatedContext.recommendedDifficulty;
    const mix = recommendedMixes[nextDifficulty];

    setDifficulty(nextDifficulty);
    setQuestions((current) => current.map((item) => ({ ...item, count: mix[item.id] ?? 0 })));
  };

  const trackSavedMaterial = (materialId: string) => {
    setSourceMaterialIds((current) =>
      current.includes(materialId) ? current : [...current, materialId]
    );
  };

  const untrackSavedMaterial = (materialId: string) => {
    setSourceMaterialIds((current) => current.filter((id) => id !== materialId));
  };

  const confirmSetup = () => {
    const typedTitle = title.trim();

    // Checked now, because saving is the last step and the questions are made before it.
    if (typedTitle && typedTitle.length < 3) {
      showAlert('Check the title', 'Use at least 3 characters, or leave it blank.');
      return;
    }

    if (otherTitles.some((item) => item.trim().toLowerCase() === typedTitle.toLowerCase())) {
      showAlert('Title already used', 'You have a reviewer with this title. Choose another one.');
      return;
    }

    setStep('materials');
  };

  const leaveFlow = () => {
    if (createdReviewer || (generatedQuestions.length === 0 && !isGenerating)) {
      onBack();
      return;
    }

    showAlert('Discard this draft?', 'Your generated questions are not saved yet.', [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onBack },
    ]);
  };

  const confirmRegenerate = () => {
    if (generatedQuestions.length === 0) {
      void generateAiQuestions();
      return;
    }

    showAlert('Replace these questions?', 'TalinoQ will write a new set from the same materials.', [
      { text: 'Keep These', style: 'cancel' },
      { text: 'Replace', style: 'destructive', onPress: () => void generateAiQuestions() },
    ]);
  };

  const prepareExtraction = async () => {
    setStep('extracting');
    setIsExtracting(true);
    setSaveError(null);

    try {
      const summary = await buildExtractionSummary({
        currentSubject: subject,
        materialIds: sourceMaterialIds,
        selectedLibrary,
      });
      setExtractionSummary(summary);

      if (!subject.trim() && summary.detectedSubject) {
        setSubject(summary.detectedSubject);
      }

      validateReviewerDraft({
        ...buildReviewerInput(),
        title:
          title.trim() || getAvailableTitle(`${summary.detectedSubject} Reviewer`, otherTitles),
        subject: summary.detectedSubject,
        generatedQuestions: [],
      });
    } catch (error) {
      const message = getErrorMessage(error);
      setSaveError(message);
      showAlert('Check reviewer source', message);
    } finally {
      setIsExtracting(false);
    }
  };

  const generateAiQuestions = async () => {
    setDraftNote('');
    setIsGenerating(true);
    setSaveError(null);
    setStep('questions');

    try {
      const generated = await generateReviewerQuestionsWithAi({
        ...buildReviewerInput(),
        estimatedItems,
        sourceContent: extractionSummary?.readableCount ? extractionSummary.sourceText : '',
        topic: getSourceTopic(extractionSummary?.materials ?? []),
        calculatedContext,
      });
      setGeneratedQuestions(generated.questions);
      setDraftNote(getDraftNote(generated));
      setStep('questions');
    } catch (error) {
      const message = getErrorMessage(error);
      setSaveError(message);
      showAlert('AI generation failed', message);
    } finally {
      setIsGenerating(false);
    }
  };

  const saveReviewer = async (status: ReviewerStatus = 'Ready', existing = createdReviewer) => {
    if (isSaving) {
      return null;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      const input = buildReviewerInput(status);
      const reviewer = existing
        ? await updateReviewer(existing.id, input)
        : await createReviewer(input);
      setCreatedReviewer(reviewer);
      return reviewer;
    } catch (error) {
      const message = getErrorMessage(error);
      setSaveError(message);
      showAlert('Unable to save reviewer', message);
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveReviewer = async () => {
    const reviewer = await saveReviewer('Ready');

    if (!reviewer) {
      return;
    }

    showAlert('Reviewer saved', `${reviewer.title} is ready in your library.`);
    setStep('detail');
  };

  const handleExportReviewer = async () => {
    // Save first, so an export problem never loses the questions.
    const saved = await saveReviewer(createdReviewer?.status ?? 'Ready');

    if (!saved) {
      return;
    }

    setIsSaving(true);

    try {
      await exportReviewerFile({
        title: saved.title,
        subject: saved.subject,
        difficulty: saved.difficulty,
        questions: saved.generatedQuestions,
        settings: exportSettings,
      });
    } catch (error) {
      const message = getErrorMessage(error);
      setSaveError(message);
      showAlert('Unable to export reviewer', message);
      return;
    } finally {
      setIsSaving(false);
    }

    if (await saveReviewer('Exported', saved)) {
      setStep('detail');
    }
  };

  if (step === 'materials') {
    return (
      <LearningMaterialsScreen
        libraryId={selectedLibrary?.id ?? null}
        libraryName={selectedLibrary?.name ?? null}
        onBack={() => setStep('setup')}
        onMaterialRemoved={untrackSavedMaterial}
        onMaterialSaved={trackSavedMaterial}
        onNext={() => setStep('mix')}
        selectedIds={sourceMaterialIds}
      />
    );
  }

  if (step === 'mix') {
    return (
      <QuestionMixScreen
        difficulty={difficulty}
        estimatedItems={estimatedItems}
        guidanceText={buildSetupGuidance(calculatedContext, effectiveSubject)}
        materialCount={sourceMaterialIds.length}
        questions={questions}
        subject={effectiveSubject}
        onApplyRecommendedMix={applyRecommendedMix}
        onBack={() => setStep('materials')}
        onDifficultyChange={setDifficulty}
        onNext={() => void prepareExtraction()}
        onQuestionCountChange={updateQuestionCount}
      />
    );
  }

  if (studyReviewer) {
    return (
      <ReviewerStudyPage
        initialMode={studyMode}
        reviewer={studyReviewer}
        onBack={() => {
          setCreatedReviewer(
            savedReviewers.find((reviewer) => reviewer.id === studyReviewer.id) ?? studyReviewer
          );
          setStudyReviewer(null);
        }}
      />
    );
  }

  if (step === 'extracting') {
    return (
      <ExtractionScreen
        errorMessage={saveError}
        isExtracting={isExtracting}
        onAddMaterials={() => setStep('materials')}
        onKeepQuestions={
          generatedQuestions.length > 0
            ? () => {
                setSaveError(null);
                setStep('questions');
              }
            : undefined
        }
        onBack={() => setStep('mix')}
        isGenerating={isGenerating}
        summary={extractionSummary}
        onContinue={generateAiQuestions}
        onRescan={prepareExtraction}
      />
    );
  }

  if (step === 'questions') {
    return (
      <QuestionGenerationScreen
        category={category}
        difficulty={difficulty}
        estimatedItems={estimatedItems}
        draftNote={draftNote}
        generatedQuestions={generatedQuestions}
        extractionSummary={extractionSummary}
        reviewerTitle={reviewerTitle}
        subject={effectiveSubject}
        errorMessage={saveError}
        isGenerating={isGenerating}
        isSaving={isSaving}
        onBack={() => {
          setSaveError(null);
          setStep('extracting');
        }}
        onCorrectAnswer={(questionId, optionId) =>
          setGeneratedQuestions((current) =>
            current.map((question) =>
              question.id === questionId ? setCorrectOption(question, optionId) : question
            )
          )
        }
        onDeleteQuestion={(id) =>
          setGeneratedQuestions((current) => current.filter((question) => question.id !== id))
        }
        onExport={() => setStep('export')}
        onSave={handleSaveReviewer}
        onRegenerate={confirmRegenerate}
      />
    );
  }

  if (step === 'export') {
    return (
      <ExportSettingsScreen
        format={format}
        includeAnswers={includeAnswers}
        includeExplanations={includeExplanations}
        includeHeader={includeHeader}
        reviewerTitle={reviewerTitle}
        theme={theme}
        isSaving={isSaving}
        errorMessage={saveError}
        questions={generatedQuestions}
        subtitle={`${effectiveSubject} · ${difficulty}`}
        onBack={() => setStep('questions')}
        onDownload={handleExportReviewer}
        onFormatChange={setFormat}
        onToggleAnswers={setIncludeAnswers}
        onToggleExplanations={setIncludeExplanations}
        onToggleHeader={setIncludeHeader}
        onThemeChange={() =>
          setTheme((current) =>
            current === 'Modern Academic' ? 'Compact Review Sheet' : 'Modern Academic'
          )
        }
      />
    );
  }

  if (step === 'detail') {
    return (
      <ReviewerDetailScreen
        category={category}
        reviewer={createdReviewer}
        generatedQuestions={createdReviewer?.generatedQuestions ?? generatedQuestions}
        reviewerTitle={reviewerTitle}
        subject={effectiveSubject}
        onEdit={() => setStep('setup')}
        onExport={() => setStep('export')}
        onOpenAIChat={() => onOpenAIChat(buildImprovePrompt(createdReviewer, reviewerTitle))}
        onStartQuiz={() => {
          if (createdReviewer) {
            setStudyMode('quiz');
            setStudyReviewer(createdReviewer);
          }
        }}
        onStudyFlashcards={() => {
          if (createdReviewer) {
            setStudyMode('flashcards');
            setStudyReviewer(createdReviewer);
          }
        }}
        onBack={onOpenReviewers}
      />
    );
  }

  return (
    <SetupScreen
      categories={mergeSuggestion(categorySuggestions, category)}
      category={category}
      libraries={libraries}
      selectedLibrary={selectedLibrary}
      subject={subject}
      subjects={mergeSuggestion(subjectSuggestions, subject)}
      suggestedTitle={getAvailableTitle(`${effectiveSubject} Reviewer`, otherTitles)}
      title={title}
      onBack={leaveFlow}
      onCategoryChange={setCategory}
      onLibraryChange={(library) => {
        setSelectedLibraryId(library?.id ?? null);
        // Follow the library, unless the student typed a subject of their own.
        setSubject((current) =>
          !current.trim() || libraries.some((item) => item.name === current.trim())
            ? (library?.name ?? '')
            : current
        );
      }}
      onNext={confirmSetup}
      onSubjectChange={setSubject}
      onTitleChange={setTitle}
    />
  );
}

async function buildExtractionSummary({
  currentSubject,
  materialIds,
  selectedLibrary,
}: {
  currentSubject: string;
  materialIds: string[];
  selectedLibrary: LibraryRecord | null;
}): Promise<ExtractionSummary> {
  const materials = materialIds.length > 0 ? await fetchLearningMaterialsByIds(materialIds) : [];
  const readableMaterials = materials.filter((material) => material.extractedText?.trim());
  const sourceText = combineSources(
    materials.map(({ title, extractedText = '' }) => ({ title, text: extractedText })),
    MAX_SOURCE_LENGTH
  );
  const readableText = readableMaterials.map((material) => material.extractedText).join('\n');
  const detectedTopics = detectTopics(
    readableText || materials.map((material) => material.title).join('\n')
  );
  const detectedSubject =
    currentSubject.trim() ||
    selectedLibrary?.name ||
    detectSubject(sourceText, materials, detectedTopics) ||
    'General Study';
  const warnings: string[] = [];

  if (materials.length === 0) {
    warnings.push(
      'No learning material is attached. TalinoQ will generate from your subject setup.'
    );
  }

  if (materials.length > 0 && readableMaterials.length === 0) {
    warnings.push(
      'No text could be read from your materials, so questions will come from your subject only. Clearer photos or files with selectable text give better questions.'
    );
  }

  return {
    characterCount: readableText.length,
    detectedSubject,
    detectedTopics,
    materialCount: materials.length,
    materials,
    previewText: readableText
      ? readableText.replace(/\s+/g, ' ').trim().slice(0, 360)
      : `No extracted text yet. The reviewer will use ${detectedSubject} and your configuration.`,
    readableCount: readableMaterials.length,
    sourceText,
    warnings,
  };
}

/** Photo titles are only a date, so they say nothing about the topic. */
function getSourceTopic(materials: MaterialPreview[]) {
  return materials
    .filter((material) => material.kind === 'document' || material.kind === 'link')
    .map((material) => material.title)
    .join(', ');
}

function detectSubject(text: string, materials: MaterialPreview[], topics: string[]) {
  const haystack = `${text} ${materials.map((material) => material.title).join(' ')} ${topics.join(
    ' '
  )}`.toLowerCase();
  const subjectSignals = [
    {
      subject: 'Biology',
      terms: ['cell', 'mitochondria', 'protein', 'photosynthesis', 'respiration', 'organism'],
    },
    {
      subject: 'Physics',
      terms: ['quantum', 'force', 'energy', 'momentum', 'wave', 'electron', 'motion'],
    },
    {
      subject: 'Chemistry',
      terms: ['molecule', 'compound', 'reaction', 'acid', 'base', 'chemical', 'organic'],
    },
    {
      subject: 'Mathematics',
      terms: ['derivative', 'integral', 'equation', 'function', 'calculus', 'algebra'],
    },
    {
      subject: 'Computer Science',
      terms: ['program', 'algorithm', 'database', 'python', 'code', 'javascript', 'software'],
    },
    {
      subject: 'History',
      terms: ['revolution', 'war', 'empire', 'colonial', 'ancient', 'industrial'],
    },
    {
      subject: 'Law',
      terms: ['civil law', 'contract', 'statute', 'court', 'legal', 'rights'],
    },
  ];

  const ranked = subjectSignals
    .map((signal) => ({
      subject: signal.subject,
      score: signal.terms.reduce(
        (total, term) =>
          total + (new RegExp(`\\b${term}(?:s|es)?\\b`).test(haystack) ? term.length : 0),
        0
      ),
    }))
    .sort((a, b) => b.score - a.score);

  return ranked[0]?.score ? ranked[0].subject : '';
}

function detectTopics(text: string) {
  const candidates = new Map<string, number>();
  // Matching line by line keeps a heading from merging with the text under it.
  const phraseMatches = text
    .slice(0, 10000)
    .split(/\n+/)
    .flatMap((line) => line.match(/\b[A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+){0,2}\b/g) ?? []);
  const stopWords = new Set([
    'This',
    'That',
    'The',
    'And',
    'For',
    'Your',
    'These',
    'Those',
    'There',
    'They',
    'When',
    'What',
    'Where',
    'Which',
    'While',
    'With',
    'From',
    'Document',
    'Image',
  ]);

  phraseMatches.forEach((phrase) => {
    const cleaned = phrase.trim();
    if (cleaned.length < 4 || stopWords.has(cleaned)) {
      return;
    }

    candidates.set(cleaned, (candidates.get(cleaned) ?? 0) + 1);
  });

  return Array.from(candidates.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([topic]) => topic)
    .slice(0, 6);
}

function buildImprovePrompt(reviewer: ReviewerRecord | null, title: string) {
  const topics = Array.from(
    new Set(reviewer?.generatedQuestions.map((question) => question.concept) ?? [])
  ).slice(0, 12);

  return [
    `Help me improve my "${reviewer?.title ?? title}" study set.`,
    topics.length > 0 ? `It covers: ${topics.join(', ')}.` : '',
    'What important topics are missing, and what should I study next?',
  ]
    .filter(Boolean)
    .join(' ');
}

function getDraftNote({ isChecked, removedCount }: GeneratedReviewer) {
  if (removedCount > 0) {
    return `${removedCount} question${removedCount === 1 ? ' was' : 's were'} left out because the AI was not sure of the answer.`;
  }

  return !isChecked
    ? 'TalinoQ could not double-check these answers. Compare them with your notes.'
    : '';
}

function buildSetupGuidance(
  context: ReturnType<typeof buildCalculatedStudyContext>,
  subject: string
) {
  const focus = context.focusAreas[0];

  if (focus) {
    return `Your ${subject} scores suggest ${context.recommendedDifficulty} difficulty with extra practice on ${focus.name}.`;
  }

  if (context.analytics.studiedCount > 0) {
    return `You are ${context.analytics.examReadiness}% ready in ${subject}. Try ${context.recommendedDifficulty} difficulty next.`;
  }

  return `You have no ${subject} quiz scores yet. Start with ${context.recommendedDifficulty} difficulty, and TalinoQ will adjust once you finish a quiz.`;
}

function QuestionGenerationScreen({
  category,
  difficulty,
  errorMessage,
  extractionSummary,
  estimatedItems,
  draftNote,
  generatedQuestions,
  isGenerating,
  isSaving,
  reviewerTitle,
  subject,
  onBack,
  onCorrectAnswer,
  onDeleteQuestion,
  onExport,
  onRegenerate,
  onSave,
}: {
  category: string;
  difficulty: Difficulty;
  errorMessage?: string | null;
  extractionSummary: ExtractionSummary | null;
  estimatedItems: number;
  draftNote: string;
  generatedQuestions: ReviewerQuestion[];
  isGenerating: boolean;
  isSaving: boolean;
  reviewerTitle: string;
  subject: string;
  onBack: () => void;
  onCorrectAnswer: (questionId: string, optionId: string) => void;
  onDeleteQuestion: (questionId: string) => void;
  onExport: () => void;
  onRegenerate: () => void;
  onSave: () => void;
}) {
  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader title="Your Questions" subtitle="Check, then save" step={4} onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.questionContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.aiHeroIcon}>
          <Bot size={26} color="#004f4c" />
        </View>
        <Text style={styles.igniteTitle}>
          {isGenerating
            ? 'Writing Your Questions...'
            : generatedQuestions.length > 0
              ? 'Your Draft Is Ready'
              : 'No Questions Yet'}
        </Text>
        <Text style={styles.igniteCopy}>
          {extractionSummary?.readableCount
            ? `Based on ${extractionSummary.readableCount} readable source${extractionSummary.readableCount === 1 ? '' : 's'}. Check the answers before you study.`
            : 'Based on your subject only, with no source text. Check the answers before you study.'}
        </Text>

        {draftNote && !isGenerating ? (
          <View style={styles.draftNote}>
            <Text style={styles.draftNoteText}>{draftNote}</Text>
          </View>
        ) : null}

        {generatedQuestions.length === 0 || isGenerating ? (
          <View style={styles.processingList}>
            <ProcessingRow
              done={Boolean(extractionSummary)}
              title="Scanning source material"
              subtitle={
                extractionSummary
                  ? `${extractionSummary.readableCount}/${extractionSummary.materialCount} readable source(s)`
                  : 'Preparing sources...'
              }
            />
            <ProcessingRow
              done={Boolean(extractionSummary)}
              title="Analyzing key topics"
              subtitle={
                extractionSummary?.detectedTopics.length
                  ? extractionSummary.detectedTopics.slice(0, 3).join(', ')
                  : extractionSummary
                    ? 'No source text to analyze'
                    : 'Finding core concepts...'
              }
            />
            <ProcessingRow
              active={isGenerating}
              done={!isGenerating && generatedQuestions.length > 0}
              title="Generating exam reviewer"
              subtitle={
                generatedQuestions.length > 0
                  ? `${generatedQuestions.length} AI questions ready`
                  : isGenerating
                    ? 'Writing questions, then double-checking the answers...'
                    : 'Not generated yet'
              }
            />
          </View>
        ) : null}

        <View style={styles.generatedHeader}>
          <Text style={styles.generatedTitle}>{reviewerTitle}</Text>
          <Text style={styles.generatedMeta}>
            {generatedQuestions.length > 0
              ? `${generatedQuestions.length} questions`
              : `${estimatedItems} questions planned`}{' '}
            - {subject} - {difficulty}
          </Text>
        </View>

        {isGenerating && generatedQuestions.length === 0 ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color="#004f4c" />
            <Text style={styles.busyText}>This can take up to a minute...</Text>
          </View>
        ) : (
          <View style={styles.actionRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isSaving || generatedQuestions.length === 0}
              onPress={onSave}
              style={[
                styles.saveButton,
                (isSaving || generatedQuestions.length === 0) && styles.disabledButton,
              ]}>
              {isSaving ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Library size={13} color="#ffffff" />
              )}
              <Text style={styles.exportButtonText}>
                {isSaving ? 'Saving...' : 'Save Reviewer'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isSaving || generatedQuestions.length === 0}
              onPress={onExport}
              style={[
                styles.exportButton,
                (isSaving || generatedQuestions.length === 0) && styles.disabledButton,
              ]}>
              <ArrowDownToLine size={13} color="#ffffff" />
              <Text style={styles.exportButtonText}>Export</Text>
            </TouchableOpacity>
          </View>
        )}

        {errorMessage ? <Text style={styles.inlineErrorText}>{errorMessage}</Text> : null}

        {generatedQuestions.some(isMultipleChoice) && !isGenerating ? (
          <Text style={styles.answerHint}>
            If an answer is wrong, tap the right choice to correct it.
          </Text>
        ) : null}

        {generatedQuestions.map((question, index) => (
          <View key={question.id} style={styles.questionCard}>
            <Text style={styles.questionType}>
              Question {index + 1} - {question.concept}
            </Text>
            <View style={styles.questionTools}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Delete question ${index + 1}`}
                disabled={isGenerating || isSaving}
                hitSlop={12}
                onPress={() => onDeleteQuestion(question.id)}>
                <Trash2 size={17} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={styles.questionPrompt}>{question.prompt}</Text>
            {question.options.length > 0 ? (
              question.options.map((option, optionIndex) => (
                <AnswerOption
                  key={option.id}
                  correct={option.isCorrect}
                  letter={String.fromCharCode(65 + optionIndex)}
                  label={option.label}
                  disabled={isGenerating || isSaving}
                  onPress={() => onCorrectAnswer(question.id, option.id)}
                />
              ))
            ) : (
              <Text style={styles.questionExplanation}>Answer: {getCorrectAnswer(question)}</Text>
            )}
          </View>
        ))}

        {generatedQuestions.length > 0 && !isGenerating ? (
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.86}
            disabled={isSaving}
            onPress={onSave}
            style={[styles.bottomSaveButton, isSaving && styles.disabledButton]}>
            <Library size={16} color="#ffffff" />
            <Text style={styles.primaryButtonText}>{isSaving ? 'Saving...' : 'Save Reviewer'}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          activeOpacity={0.86}
          disabled={isGenerating}
          onPress={onRegenerate}
          style={[styles.regenerateButton, isGenerating && styles.disabledButton]}>
          {isGenerating ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <RefreshCcw size={15} color="#ffffff" />
          )}
          <Text style={styles.primaryButtonText}>
            {isGenerating
              ? 'Generating...'
              : generatedQuestions.length > 0
                ? 'Regenerate All Questions'
                : 'Try Again'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function ExportSettingsScreen({
  errorMessage,
  questions,
  subtitle,
  format,
  includeAnswers,
  includeExplanations,
  includeHeader,
  isSaving,
  reviewerTitle,
  theme,
  onBack,
  onDownload,
  onFormatChange,
  onThemeChange,
  onToggleAnswers,
  onToggleExplanations,
  onToggleHeader,
}: {
  errorMessage?: string | null;
  questions: ReviewerQuestion[];
  subtitle: string;
  format: ExportFormat;
  includeAnswers: boolean;
  includeExplanations: boolean;
  includeHeader: boolean;
  isSaving: boolean;
  reviewerTitle: string;
  theme: string;
  onBack: () => void;
  onDownload: () => void;
  onFormatChange: (format: ExportFormat) => void;
  onThemeChange: () => void;
  onToggleAnswers: (value: boolean) => void;
  onToggleExplanations: (value: boolean) => void;
  onToggleHeader: (value: boolean) => void;
}) {
  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader title="Export Reviewer" subtitle="Format and preview" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.exportContent} showsVerticalScrollIndicator={false}>
        <View style={styles.exportPanel}>
          <Text style={styles.exportTitle}>Export Settings</Text>
          <Text style={styles.exportLabel}>FILE FORMAT</Text>
          <View style={styles.formatRow}>
            <FormatButton
              active={format === 'PDF'}
              label="PDF"
              onPress={() => onFormatChange('PDF')}
            />
            <FormatButton
              active={format === 'DOCX'}
              label="DOCX"
              onPress={() => onFormatChange('DOCX')}
            />
          </View>

          <ExportToggle
            label="Answer Key"
            subtitle="Include solutions at the end"
            value={includeAnswers}
            onValueChange={onToggleAnswers}
          />
          <ExportToggle
            label="AI Explanations"
            subtitle="A short explanation per question"
            value={includeExplanations}
            onValueChange={onToggleExplanations}
          />
          <ExportToggle
            label="Student Header"
            subtitle="Fields for name, date, and ID"
            value={includeHeader}
            onValueChange={onToggleHeader}
          />

          <Text style={styles.exportLabel}>TYPOGRAPHY THEME</Text>
          <TouchableOpacity activeOpacity={0.82} onPress={onThemeChange} style={styles.themeSelect}>
            <Text style={styles.themeText}>{theme}</Text>
            <ChevronDown size={17} color="#004f4c" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          activeOpacity={0.86}
          disabled={isSaving}
          onPress={onDownload}
          style={[styles.downloadButton, isSaving && styles.disabledButton]}>
          {isSaving ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <ArrowDownToLine size={15} color="#ffffff" />
          )}
          <Text style={styles.primaryButtonText}>
            {isSaving ? 'Preparing file...' : `Export ${format}`}
          </Text>
        </TouchableOpacity>

        {errorMessage ? <Text style={styles.inlineErrorText}>{errorMessage}</Text> : null}

        <View style={styles.previewHeader}>
          <Text style={styles.previewLabel}>Preview (first 3 of {questions.length} items)</Text>
        </View>

        <View style={styles.previewPage}>
          <View style={styles.previewTop}>
            <View style={styles.readyTextBlock}>
              <Text style={styles.previewTitle}>{reviewerTitle}</Text>
              <Text style={styles.previewSub}>{subtitle}</Text>
            </View>
            <View style={styles.previewIcon}>
              <Library size={20} color="#ffffff" />
            </View>
          </View>
          {questions.slice(0, 3).map((question, index) => (
            <Text key={question.id} style={styles.previewQuestion}>
              {index + 1}. {question.prompt}
            </Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ReviewerDetailScreen({
  category,
  generatedQuestions,
  reviewer,
  reviewerTitle,
  subject,
  onBack,
  onEdit,
  onExport,
  onOpenAIChat,
  onStartQuiz,
  onStudyFlashcards,
}: {
  category: string;
  generatedQuestions: ReviewerQuestion[];
  reviewer: ReviewerRecord | null;
  reviewerTitle: string;
  subject: string;
  onBack: () => void;
  onEdit: () => void;
  onExport: () => void;
  onOpenAIChat: () => void;
  onStartQuiz: () => void;
  onStudyFlashcards: () => void;
}) {
  const mastery = reviewer?.masteryScore ?? 0;
  const studied = reviewer ? isStudied(reviewer) : false;

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader title="Reviewer Ready" subtitle="Study or export" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.detailEyebrow}>
          {(reviewer?.subject ?? subject).toUpperCase()} - {category.toUpperCase()}
        </Text>
        <Text style={styles.detailTitle}>{reviewer?.title ?? reviewerTitle}</Text>
        <View style={styles.tagRow}>
          {(reviewer?.tags?.length ? reviewer.tags : ['reviewer', subject || 'study']).map(
            (tag) => (
              <Tag key={tag} label={`#${tag}`} />
            )
          )}
        </View>

        <View style={styles.detailStatsRow}>
          <View style={styles.detailStat}>
            <Text style={styles.detailStatLabel}>Mastery Score</Text>
            <Text style={styles.masteryValue}>{studied ? `${mastery}%` : 'New'}</Text>
            <View style={styles.masteryTrack}>
              <View style={[styles.masteryFill, { width: `${mastery}%` as `${number}%` }]} />
            </View>
          </View>
          <View style={styles.detailStat}>
            <Text style={styles.detailStatLabel}>Saved Items</Text>
            <Text style={styles.streakValue}>
              {reviewer?.generatedQuestions.length ?? generatedQuestions.length}
            </Text>
          </View>
        </View>

        <View style={styles.readyCard}>
          <View style={styles.readyIcon}>
            <BookOpen size={22} color="#ffffff" />
          </View>
          <View style={styles.readyTextBlock}>
            <Text style={styles.readyTitle}>Ready for Quiz</Text>
            <Text style={styles.readySubtitle}>
              {reviewer
                ? `${reviewer.generatedQuestions.length} saved AI question(s)`
                : `${generatedQuestions.length} generated question(s)`}
            </Text>
          </View>
          <Sparkles size={17} color="#facc15" />
        </View>

        <TouchableOpacity activeOpacity={0.86} onPress={onStartQuiz} style={styles.startQuizButton}>
          <Zap size={16} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Start Quiz</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.84}
          onPress={onStudyFlashcards}
          style={styles.flashcardButton}>
          <Library size={16} color="#004f4c" />
          <Text style={styles.flashcardText}>Study Flashcards</Text>
        </TouchableOpacity>

        <View style={styles.detailActionRow}>
          <TouchableOpacity activeOpacity={0.8} onPress={onEdit} style={styles.miniButton}>
            <Text style={styles.miniButtonText}>Edit Reviewer</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} onPress={onExport} style={styles.miniButtonActive}>
            <Text style={styles.miniButtonActiveText}>Export</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onOpenAIChat}
            style={styles.miniButtonActive}>
            <Text style={styles.miniButtonActiveText}>Ask AI to Improve</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeaderCompact}>
          <Text style={styles.topicsTitle}>Topics Covered</Text>
        </View>
        {Array.from(new Set(generatedQuestions.map((question) => question.concept))).map(
          (topic) => (
            <TopicRow
              key={topic}
              title={topic}
              subtitle={`${
                generatedQuestions.filter((question) => question.concept === topic).length
              } question(s)`}
            />
          )
        )}

        <View style={styles.generatedArtwork}>
          <View style={styles.artBurst} />
          <Text style={styles.artText}>
            Generated{' '}
            {reviewer?.createdAt ? new Date(reviewer.createdAt).toLocaleDateString() : 'today'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

function ProcessingRow({
  active,
  done,
  title,
  subtitle,
}: {
  active?: boolean;
  done?: boolean;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.processingRow}>
      <View style={[styles.processingIcon, done && styles.processingIconDone]}>
        {active ? (
          <ActivityIndicator color="#008c84" size="small" />
        ) : done ? (
          <Check size={12} color="#008c84" />
        ) : (
          <RefreshCcw size={11} color="#008c84" />
        )}
      </View>
      <View>
        <Text style={styles.processingTitle}>{title}</Text>
        <Text style={[styles.processingSubtitle, done && styles.processingSubtitleDone]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function AnswerOption({
  letter,
  label,
  correct,
  disabled,
  onPress,
}: {
  letter: string;
  label: string;
  correct?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ checked: Boolean(correct), disabled }}
      activeOpacity={0.8}
      disabled={disabled}
      onPress={onPress}
      style={[styles.answerOption, correct && styles.answerOptionCorrect]}>
      <View style={[styles.answerLetter, correct && styles.answerLetterCorrect]}>
        <Text style={[styles.answerLetterText, correct && styles.answerLetterTextCorrect]}>
          {letter}
        </Text>
      </View>
      <Text style={[styles.answerLabel, correct && styles.answerLabelCorrect]}>{label}</Text>
      {correct ? <Check size={14} color="#00a56a" /> : null}
    </TouchableOpacity>
  );
}

function FormatButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: ExportFormat;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      style={[styles.formatButton, active && styles.formatButtonActive]}>
      <Text style={styles.formatIcon}>{label === 'PDF' ? 'PDF' : 'DOCX'}</Text>
      <Text style={[styles.formatText, active && styles.formatTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ExportToggle({
  label,
  subtitle,
  value,
  onValueChange,
}: {
  label: string;
  subtitle: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.exportToggle}>
      <View>
        <Text style={styles.exportToggleLabel}>{label}</Text>
        <Text style={styles.exportToggleSubtitle}>{subtitle}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

function TopicRow({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.topicRow}>
      <View style={styles.topicIcon}>
        <BookOpen size={17} color="#008c84" />
      </View>
      <View style={styles.topicTextBlock}>
        <Text style={styles.topicTitle}>{title}</Text>
        <Text style={styles.topicSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: APP_PAGE_BACKGROUND,
    flex: 1,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
  },
  disabledButton: {
    opacity: 0.68,
  },
  inlineErrorText: {
    color: '#b91c1c',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 19,
    marginTop: 10,
  },
  busyRow: {
    alignItems: 'center',
    backgroundColor: '#eefafa',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    padding: 13,
  },
  busyText: {
    color: '#004f4c',
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 11,
  },
  tag: {
    backgroundColor: '#d9fbf7',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  tagText: {
    color: '#008c84',
    fontSize: 10,
    fontWeight: '800',
  },
  questionContent: {
    paddingHorizontal: APP_PAGE_HORIZONTAL_PADDING,
    paddingTop: 18,
    paddingBottom: APP_FLOW_BOTTOM_PADDING,
  },
  aiHeroIcon: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#d9fbf7',
    borderColor: '#9ee8df',
    borderRadius: 12,
    borderWidth: 1,
    height: 66,
    justifyContent: 'center',
    marginTop: 20,
    width: 66,
  },
  igniteTitle: {
    color: '#004f4c',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 18,
    textAlign: 'center',
  },
  igniteCopy: {
    color: '#64748b',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 5,
    textAlign: 'center',
  },
  processingList: {
    gap: 10,
    marginTop: 22,
  },
  processingRow: {
    alignItems: 'center',
    backgroundColor: '#e1f8ed',
    borderColor: '#a2e8cd',
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  processingIcon: {
    alignItems: 'center',
    borderColor: '#008c84',
    borderRadius: 999,
    borderWidth: 1,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  processingIconDone: {
    backgroundColor: '#d9fbf7',
  },
  processingTitle: {
    color: '#004f4c',
    fontSize: 12,
    fontWeight: '900',
  },
  processingSubtitle: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 2,
  },
  processingSubtitleDone: {
    color: '#00a56a',
  },
  generatedHeader: {
    marginTop: 20,
  },
  generatedTitle: {
    color: '#004f4c',
    fontSize: 20,
    fontWeight: '900',
  },
  generatedMeta: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  exportButton: {
    alignItems: 'center',
    backgroundColor: '#00a56a',
    borderRadius: 12,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: '#005c58',
    borderRadius: 12,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  exportButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '900',
  },
  questionCard: {
    backgroundColor: '#ffffff',
    borderLeftColor: '#008c84',
    borderLeftWidth: 4,
    borderRadius: 8,
    marginTop: 18,
    padding: 15,
  },
  questionTools: {
    flexDirection: 'row',
    gap: 12,
    position: 'absolute',
    right: 15,
    top: 15,
  },
  questionType: {
    color: '#00a56a',
    fontSize: 10,
    fontWeight: '900',
  },
  questionPrompt: {
    color: '#004f4c',
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 19,
    marginTop: 14,
  },
  questionExplanation: {
    color: '#64748b',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },
  answerOption: {
    alignItems: 'center',
    backgroundColor: '#f4f7fb',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    padding: 13,
  },
  answerOptionCorrect: {
    backgroundColor: '#fffbea',
    borderColor: '#facc15',
    borderWidth: 1,
  },
  answerLetter: {
    alignItems: 'center',
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  answerLetterCorrect: {
    backgroundColor: '#facc15',
  },
  answerLetterText: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '900',
  },
  answerLetterTextCorrect: {
    color: '#ffffff',
  },
  answerLabel: {
    color: '#64748b',
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  answerLabelCorrect: {
    color: '#004f4c',
  },
  answerHint: { color: '#475569', fontSize: 13, lineHeight: 19, marginTop: 16 },
  draftNote: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
    padding: 12,
  },
  draftNoteText: { color: '#92400e', fontSize: 13, lineHeight: 19 },
  bottomSaveButton: {
    alignItems: 'center',
    backgroundColor: '#007a48',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 22,
    paddingVertical: 15,
  },
  regenerateButton: {
    alignItems: 'center',
    backgroundColor: '#005c58',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 15,
  },
  exportContent: {
    paddingHorizontal: APP_PAGE_HORIZONTAL_PADDING,
    paddingTop: 18,
    paddingBottom: APP_FLOW_BOTTOM_PADDING,
  },
  exportPanel: {
    backgroundColor: '#f2fbfb',
    borderColor: '#d3eeee',
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
  },
  exportTitle: {
    color: '#004f4c',
    fontSize: 22,
    fontWeight: '900',
  },
  exportLabel: {
    color: '#64748b',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginTop: 22,
  },
  formatRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  formatButton: {
    alignItems: 'center',
    backgroundColor: '#f7fafc',
    borderColor: 'transparent',
    borderRadius: 10,
    borderWidth: 2,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  formatButtonActive: {
    backgroundColor: '#ffffff',
    borderColor: '#006f6a',
  },
  formatIcon: {
    color: '#ef4444',
    fontSize: 10,
    fontWeight: '900',
  },
  formatText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '900',
  },
  formatTextActive: {
    color: '#004f4c',
  },
  exportToggle: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 17,
  },
  exportToggleLabel: {
    color: '#004f4c',
    fontSize: 12,
    fontWeight: '900',
  },
  exportToggleSubtitle: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 3,
  },
  themeSelect: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#d9e6ea',
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    padding: 14,
  },
  themeText: {
    color: '#004f4c',
    fontSize: 12,
    fontWeight: '800',
  },
  downloadButton: {
    alignItems: 'center',
    backgroundColor: '#006f6a',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 18,
    paddingVertical: 16,
  },
  previewHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  previewLabel: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '700',
  },
  previewPage: {
    backgroundColor: '#ffffff',
    borderColor: '#e2e8f0',
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 12,
    minHeight: 270,
    padding: 22,
  },
  previewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  previewTitle: {
    color: '#004f4c',
    fontSize: 19,
    fontWeight: '900',
    maxWidth: 230,
  },
  previewSub: {
    color: '#94a3b8',
    fontSize: 8,
    fontWeight: '900',
    marginTop: 8,
  },
  previewIcon: {
    alignItems: 'center',
    backgroundColor: '#006f6a',
    borderRadius: 8,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  previewQuestion: {
    color: '#334155',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 40,
  },
  detailContent: {
    paddingHorizontal: APP_PAGE_HORIZONTAL_PADDING,
    paddingTop: 18,
    paddingBottom: APP_FLOW_BOTTOM_PADDING,
  },
  detailEyebrow: {
    color: '#008c84',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  detailTitle: {
    color: '#004f4c',
    fontSize: 23,
    fontWeight: '900',
    lineHeight: 28,
    marginTop: 8,
  },
  detailStatsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  detailStat: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    flex: 1,
    minHeight: 91,
    padding: 15,
  },
  detailStatLabel: {
    color: '#94a3b8',
    fontSize: 10,
    fontWeight: '800',
  },
  masteryValue: {
    color: '#007a48',
    fontSize: 27,
    fontWeight: '900',
    marginTop: 5,
  },
  masteryTrack: {
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    height: 6,
    marginTop: 8,
    overflow: 'hidden',
  },
  masteryFill: {
    backgroundColor: '#00c96f',
    height: '100%',
  },
  streakValue: {
    color: '#004f4c',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 11,
  },
  readyCard: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 14,
    marginTop: 16,
    padding: 16,
  },
  readyIcon: {
    alignItems: 'center',
    backgroundColor: '#006f6a',
    borderRadius: 8,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  readyTextBlock: {
    flex: 1,
  },
  readyTitle: {
    color: '#004f4c',
    fontSize: 13,
    fontWeight: '900',
  },
  readySubtitle: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 3,
  },
  startQuizButton: {
    alignItems: 'center',
    backgroundColor: '#006f6a',
    borderRadius: 11,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 17,
  },
  flashcardButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#006f6a',
    borderRadius: 11,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 10,
    paddingVertical: 15,
  },
  flashcardText: {
    color: '#004f4c',
    fontSize: 12,
    fontWeight: '900',
  },
  detailActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  miniButton: {
    alignItems: 'center',
    backgroundColor: '#eef2f7',
    borderRadius: 7,
    flex: 1,
    paddingVertical: 11,
  },
  miniButtonText: {
    color: '#64748b',
    fontSize: 10,
    fontWeight: '900',
  },
  miniButtonActive: {
    alignItems: 'center',
    backgroundColor: '#23d16e',
    borderRadius: 7,
    flex: 1,
    paddingVertical: 11,
  },
  miniButtonActiveText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '900',
  },
  sectionHeaderCompact: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  topicsTitle: {
    color: '#004f4c',
    fontSize: 17,
    fontWeight: '900',
  },
  topicRow: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 12,
    marginTop: 11,
    padding: 14,
  },
  topicIcon: {
    alignItems: 'center',
    backgroundColor: '#e3fbff',
    borderRadius: 8,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  topicTextBlock: {
    flex: 1,
  },
  topicTitle: {
    color: '#004f4c',
    fontSize: 12,
    fontWeight: '900',
  },
  topicSubtitle: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 3,
  },
  generatedArtwork: {
    backgroundColor: '#004f4c',
    borderRadius: 16,
    height: 154,
    marginTop: 20,
    overflow: 'hidden',
    padding: 16,
  },
  artBurst: {
    alignSelf: 'center',
    backgroundColor: '#e2b15d',
    borderRadius: 999,
    height: 190,
    opacity: 0.35,
    position: 'absolute',
    top: -50,
    width: 190,
  },
  artText: {
    color: '#dffcf9',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 'auto',
  },
});
