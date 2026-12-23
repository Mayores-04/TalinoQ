import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  createEmptyAiChat,
  deleteAiChat,
  fetchAiChatMessages,
  renameAiChat,
  saveAiChatMessage,
  subscribeToAiChats,
  updateAiChatLatestMessage,
  updateAiChatMessageAttachment,
  updateAiChatMessageContent,
  updateAiChatLinks,
  type AiChatRecord,
  type AiChatMessageType,
} from '@/lib/aiChats';
import { showAlert } from '@/lib/dialogs';
import { askTalinoqMentor } from '@/lib/aiMentor';
import { createLibrary, subscribeToLibraries, type LibraryRecord } from '@/lib/libraries';
import {
  saveLearningMaterialFileRecord,
  updateLearningMaterial,
  type MaterialPreview,
} from '@/lib/learningMaterials';
import {
  extractPickedMaterialText,
  formatFileSize,
  getFileMaterialKind,
  SUPPORTED_MATERIAL_TYPES,
  validatePickedMaterial,
  type PickedMaterialFile,
} from '@/lib/materialExtraction';
import { extractPdfTextFromRemote } from '@/lib/pdfExtraction';
import { generateReviewerQuestionsWithAi } from '@/lib/reviewerAi';
import { getAvailableTitle } from '@/lib/reviewerQuestions';
import { createReviewer, subscribeToReviewers, type ReviewerRecord } from '@/lib/reviewers';
import {
  buildCalculatedStudyContext,
  formatCalculatedStudyContextForAi,
  shouldAttachStudyContextToAi,
} from '@/lib/studyAnalytics';
import { ChatHistoryModal } from '@/components/aiChatComponents/ChatHistoryModal';
import { AIChatComposer } from '../../components/aiChatComponents/AIChatComposer';
import { AIChatFlowBar } from '../../components/aiChatComponents/AIChatFlowBar';
import { AIChatHeader } from '../../components/aiChatComponents/AIChatHeader';
import { AIChatMessages } from '../../components/aiChatComponents/AIChatMessages';
import { emptyDraft, materialActionSuggestions } from './aiChat/constants';
import {
  buildConfirmationMessage,
  buildLibraryQuestion,
  buildLocalChatTitle,
  buildMaterialContextPrompt,
  buildQuestionCounts,
  buildSaveMaterialQuestion,
  CREATE_SUBJECT_OPTION,
  cleanText,
  createChatMessage,
  findLastMaterial,
  findLibrary,
  getFriendlyAiError,
  getRevisionPrompt,
  getRevisionStep,
  getSavedMaterialId,
  getStepOptions,
  isConfirmation,
  isCreateReviewerIntent,
  isNoLibraryChoice,
  isMaterialQuestion,
  normalize,
  parseContentSource,
  parseDifficulty,
  parseReviewerFormat,
  savedMessageToChatMessage,
  stripFileExtension,
} from './aiChat/helpers';
import { styles } from './aiChat/styles';
import type {
  AIChatPageProps,
  ChatMessage,
  CreationStep,
  DraftReviewer,
  MentorMode,
} from './aiChat/types';

export function AIChatPage({
  initialPrompt = '',
  onBack,
  onOpenReviewers,
  onOpenHome: _onOpenHome,
  onOpenCreate: _onOpenCreate,
  onOpenProgress: _onOpenProgress,
}: AIChatPageProps) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState(initialPrompt);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [libraries, setLibraries] = useState<LibraryRecord[]>([]);
  const [savedReviewers, setSavedReviewers] = useState<ReviewerRecord[]>([]);
  const [mode, setMode] = useState<MentorMode>('normal_chat');
  const [step, setStep] = useState<CreationStep>('select_library');
  const [draft, setDraft] = useState<DraftReviewer>(emptyDraft);
  const [createdReviewer, setCreatedReviewer] = useState<ReviewerRecord | null>(null);
  const [activeMaterial, setActiveMaterial] = useState<MaterialPreview | null>(null);
  const [isUploadingMaterial, setIsUploadingMaterial] = useState(false);
  const [chats, setChats] = useState<AiChatRecord[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [currentChatTitle, setCurrentChatTitle] = useState('New Chat');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [draftChatStarted, setDraftChatStarted] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  // Local message IDs mapped to their Firestore IDs once saved.
  const savedMessageIds = useRef<Record<string, string>>({});

  const trimmedMessage = message.trim();
  const canSend =
    trimmedMessage.length > 0 && !isSending && !isUploadingMaterial && step !== 'saving';
  const activeOptions = useMemo(
    () => getStepOptions({ activeMaterial, libraries, mode, step }),
    [activeMaterial, libraries, mode, step]
  );
  const calculatedContext = useMemo(
    () => buildCalculatedStudyContext(savedReviewers),
    [savedReviewers]
  );
  const hasConversation = messages.length > 0;

  useEffect(() => subscribeToLibraries(setLibraries), []);
  useEffect(() => subscribeToReviewers(setSavedReviewers), []);

  useEffect(
    () =>
      subscribeToAiChats((nextChats) => {
        setChats(nextChats);
        setHistoryError(null);
      }, setHistoryError),
    []
  );

  useEffect(() => {
    if (currentChatId || draftChatStarted || messages.length > 0 || chats.length === 0) {
      return;
    }

    void loadChat(chats[0]);
  }, [chats, currentChatId, draftChatStarted, messages.length]);

  useEffect(() => {
    const chat = chats.find((item) => item.id === currentChatId);

    if (chat) {
      setCurrentChatTitle(chat.title);
    }
  }, [chats, currentChatId]);

  async function loadChat(chat: AiChatRecord) {
    setMessagesLoading(true);
    setErrorMessage(null);

    try {
      const savedMessages = await fetchAiChatMessages(chat.id);
      setMessages(savedMessages.map(savedMessageToChatMessage));
      setCurrentChatId(chat.id);
      setCurrentChatTitle(chat.title);
      setDraftChatStarted(false);
      setHistoryOpen(false);
      setMode('normal_chat');
      setStep('select_library');
      setActiveMaterial(findLastMaterial(savedMessages));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load this chat.');
    } finally {
      setMessagesLoading(false);
    }
  }

  function startNewChat() {
    if (!currentChatId && messages.length === 0) {
      setHistoryOpen(false);
      return;
    }

    setCurrentChatId(null);
    setCurrentChatTitle('New Chat');
    setMessages([]);
    setMode('normal_chat');
    setStep('select_library');
    setDraft(emptyDraft);
    setCreatedReviewer(null);
    setActiveMaterial(null);
    setErrorMessage(null);
    setDraftChatStarted(true);
    setHistoryOpen(false);
  }

  async function removeChat(chat: AiChatRecord) {
    showAlert('Delete chat?', `${chat.title} will be removed from your AI history.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setHistoryError(null);

          try {
            await deleteAiChat(chat.id);

            if (currentChatId === chat.id) {
              startNewChat();
            }
          } catch (error) {
            setHistoryError(error instanceof Error ? error.message : 'Failed to delete chat.');
          }
        },
      },
    ]);
  }

  function beginTitleEdit() {
    setDraftTitle(currentChatTitle || 'New Chat');
    setIsEditingTitle(true);
  }

  function cancelTitleEdit() {
    setIsEditingTitle(false);
    setDraftTitle('');
  }

  async function saveTitleEdit() {
    const nextTitle = draftTitle.trim();

    if (!nextTitle) {
      cancelTitleEdit();
      return;
    }

    let chatId = currentChatId;

    try {
      if (!chatId) {
        chatId = await createEmptyAiChat();
        setCurrentChatId(chatId);
        setDraftChatStarted(false);
      }

      await renameAiChat(chatId, nextTitle);
      setCurrentChatTitle(nextTitle);
      setChats((current) =>
        current.map((chat) => (chat.id === chatId ? { ...chat, title: nextTitle } : chat))
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to rename chat.');
    } finally {
      cancelTitleEdit();
    }
  }

  async function renameChat(chatId: string, title: string) {
    const nextTitle = title.trim();

    if (!nextTitle) {
      setHistoryError('Chat title cannot be empty.');
      return;
    }

    setHistoryError(null);

    try {
      await renameAiChat(chatId, nextTitle);
      setChats((current) =>
        current.map((chat) => (chat.id === chatId ? { ...chat, title: nextTitle } : chat))
      );
      if (currentChatId === chatId) {
        setCurrentChatTitle(nextTitle);
      }
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Failed to rename chat.');
    }
  }

  function appendLocalMessage(chatMessage: ChatMessage) {
    setMessages((current) => [...current, chatMessage]);
  }

  async function persistMessage(
    chatMessage: ChatMessage,
    type: AiChatMessageType = chatMessage.attachment ? 'file' : 'text',
    targetChatId = currentChatId
  ) {
    try {
      const saved = await saveAiChatMessage({
        attachment: chatMessage.attachment,
        chatId: targetChatId,
        content: chatMessage.content,
        mode,
        role: chatMessage.role,
        type,
      });

      savedMessageIds.current[chatMessage.id] = saved.messageId;
      setMessages((current) =>
        current.map((item) =>
          item.id === chatMessage.id ? { ...item, id: saved.messageId } : item
        )
      );

      if (!currentChatId) {
        setCurrentChatId(saved.chatId);
      }

      setDraftChatStarted(false);
      return saved.chatId;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to save chat message.');
      return targetChatId;
    }
  }

  async function handleEditUserMessage(messageId: string, nextContent: string) {
    if (!currentChatId || isSending) {
      return;
    }

    const editedContent = nextContent.trim();

    if (!editedContent) {
      return;
    }

    const userIndex = messages.findIndex((item) => item.id === messageId && item.role === 'user');

    if (userIndex === -1) {
      return;
    }

    const userMessage = messages[userIndex];

    if (userMessage.id.startsWith('user-')) {
      setErrorMessage('Please wait a moment for this message to finish saving before editing.');
      return;
    }

    if (userMessage.attachment) {
      setErrorMessage('Messages with file attachments cannot be edited.');
      return;
    }

    // Only the reply directly after this message answers it.
    const assistantIndex = messages[userIndex + 1]?.role === 'assistant' ? userIndex + 1 : -1;
    const previousMessages = messages.slice(0, userIndex);
    const aiUserPrompt = buildCalculationFirstMentorPrompt(editedContent);

    setEditingMessageId(messageId);
    setIsSending(true);
    setErrorMessage(null);

    try {
      const response = await askTalinoqMentor([
        ...previousMessages.map(({ role, content }) => ({ role, content })),
        { role: 'user', content: aiUserPrompt },
      ]);

      let replacedAssistantId: string | null = null;

      if (assistantIndex !== -1) {
        replacedAssistantId = messages[assistantIndex].id;
      }

      setMessages((current) => {
        const next = [...current];
        const localUserIndex = next.findIndex(
          (item) => item.id === messageId && item.role === 'user'
        );

        if (localUserIndex === -1) {
          return current;
        }

        next[localUserIndex] = {
          ...next[localUserIndex],
          content: editedContent,
        };

        const localAssistantIndex = localUserIndex + 1;

        if (next[localAssistantIndex]?.role === 'assistant') {
          next[localAssistantIndex] = {
            ...next[localAssistantIndex],
            content: response.message,
            tone: undefined,
          };
        }

        return next;
      });

      await updateAiChatMessageContent(currentChatId, messageId, editedContent, 'text');

      if (replacedAssistantId && !replacedAssistantId.startsWith('assistant-')) {
        await updateAiChatMessageContent(
          currentChatId,
          replacedAssistantId,
          response.message,
          'text'
        );
      } else if (!replacedAssistantId) {
        await pushAssistant(response.message, undefined, 'text', currentChatId);
      }

      setCurrentChatTitle((currentTitle) =>
        currentTitle === 'New Chat' ? buildLocalChatTitle(editedContent) : currentTitle
      );

      const shouldRefreshLatest = assistantIndex === messages.length - 1;

      if (shouldRefreshLatest) {
        await updateAiChatLatestMessage(currentChatId, response.message);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to edit this message.');
    } finally {
      setIsSending(false);
      setEditingMessageId(null);
    }
  }

  async function pushAssistant(
    content: string,
    tone?: ChatMessage['tone'],
    type: AiChatMessageType = tone === 'warning' ? 'error' : 'text',
    targetChatId = currentChatId
  ) {
    const assistantMessage = createChatMessage('assistant', content, tone);
    appendLocalMessage(assistantMessage);
    return persistMessage(assistantMessage, type, targetChatId);
  }

  async function pushUser(content: string, type: AiChatMessageType = 'text') {
    const userMessage = createChatMessage('user', content);
    appendLocalMessage(userMessage);
    return persistMessage(userMessage, type);
  }

  async function startReviewerFlow() {
    setMode('creating_reviewer');
    setStep('select_library');
    setDraft(emptyDraft);
    setCreatedReviewer(null);
    setErrorMessage(null);
    const chatId = await pushUser('Create a reviewer', 'suggestion');
    await pushAssistant(
      buildLibraryQuestion(libraries),
      libraries.length > 0 ? undefined : 'warning',
      'reviewer_flow',
      chatId
    );
  }

  function cancelReviewerFlow() {
    setMode('normal_chat');
    setStep('select_library');
    setDraft(emptyDraft);
    setCreatedReviewer(null);
    void pushAssistant('Current AI flow cancelled. You can start again whenever you are ready.');
  }

  async function sendMessage() {
    if (!canSend) {
      return;
    }

    const text = trimmedMessage;
    setMessage('');
    setErrorMessage(null);

    const activeChatId = await pushUser(text);

    if (mode === 'creating_reviewer') {
      await processReviewerReply(text, activeChatId);
      return;
    }

    if (mode === 'saving_material') {
      await processMaterialSaveReply(text, activeChatId);
      return;
    }

    if (isCreateReviewerIntent(text)) {
      if (activeMaterial) {
        await handleMaterialAction('Create reviewer', activeChatId);
        return;
      }

      setMode('creating_reviewer');
      setStep('select_library');
      setDraft(emptyDraft);
      await pushAssistant(
        buildLibraryQuestion(libraries),
        libraries.length > 0 ? undefined : 'warning',
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    // The attached file stays in context for follow-up questions until it is removed.
    if (activeMaterial && (activeMaterial.extractedText || isMaterialQuestion(text))) {
      await answerWithMaterialContext(text, activeChatId);
      return;
    }

    setIsSending(true);
    try {
      const aiUserPrompt = buildCalculationFirstMentorPrompt(text);
      const response = await askTalinoqMentor([
        ...messages.map(({ role, content }) => ({ role, content })),
        { role: 'user', content: aiUserPrompt },
      ]);
      await pushAssistant(response.message, undefined, 'text', activeChatId);
    } catch (error) {
      setErrorMessage(getFriendlyAiError(error));
    } finally {
      setIsSending(false);
    }
  }

  async function processReviewerReply(text: string, activeChatId = currentChatId) {
    const normalized = normalize(text);

    if (normalized === 'cancel') {
      cancelReviewerFlow();
      return;
    }

    if (step === 'confirm' && normalized.startsWith('revise')) {
      const targetStep = getRevisionStep(normalized);
      setStep(targetStep);
      await pushAssistant(
        getRevisionPrompt(targetStep, libraries),
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'select_library') {
      const library = findLibrary(text, libraries);
      const subject =
        library?.name ??
        (isNoLibraryChoice(text) ? 'General Study' : cleanText(text, 'General Study'));
      setDraft((current) => ({
        ...current,
        libraryId: library?.id ?? null,
        libraryName: library?.name ?? null,
        subject,
      }));
      setStep('title');
      await pushAssistant(
        'What is the title of your reviewer?',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'title') {
      const title = cleanText(text, '');
      if (title.length < 3) {
        await pushAssistant(
          'Please give the reviewer title at least 3 characters.',
          'warning',
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      setDraft((current) => ({ ...current, title }));
      setStep('topic');
      await pushAssistant(
        'What topic or lesson should this reviewer cover?',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'topic') {
      const topic = cleanText(text, '');
      if (topic.length < 2) {
        await pushAssistant(
          'Please tell me the topic or lesson so the reviewer has a clear focus.',
          'warning',
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      setDraft((current) => ({ ...current, topic }));
      setStep('content_source');
      await pushAssistant(
        'Do you want to paste notes, upload a file, type the content manually, or create from the topic only?',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'content_source') {
      const source = parseContentSource(text);
      setDraft((current) => ({ ...current, contentSource: source }));

      if (source === 'topic only') {
        setStep('format');
        await pushAssistant(
          'Got it. I can create a basic reviewer from the topic. Adding notes later will make it more accurate. What reviewer format do you want?',
          undefined,
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      setStep('content');
      await pushAssistant(
        source === 'upload scanned text'
          ? 'Tap the paperclip to attach a PDF, DOCX, TXT, or photo. You can also paste the text, or type "skip".'
          : 'Paste or type the content you want me to use. If you want to skip notes, type "skip".',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'content') {
      const sourceContent = normalized === 'skip' ? '' : text.trim();
      setDraft((current) => ({ ...current, sourceContent }));
      setStep('format');
      await pushAssistant(
        'What reviewer format do you want?',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'format') {
      const format = parseReviewerFormat(text);
      setDraft((current) => ({ ...current, format }));
      setStep('difficulty');
      await pushAssistant(
        'What difficulty level should I use?',
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'difficulty') {
      const difficulty = parseDifficulty(text);
      const nextDraft = { ...draft, difficulty };
      setDraft(nextDraft);
      setStep('confirm');
      await pushAssistant(
        buildConfirmationMessage(nextDraft),
        undefined,
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    if (step === 'confirm') {
      if (!isConfirmation(text)) {
        await pushAssistant(
          'Type "create" to save it, "cancel" to stop, or "revise title/topic/library/format/difficulty/content" to change something.',
          'warning',
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      await saveAiReviewer(activeChatId);
    }
  }

  async function saveAiReviewer(activeChatId = currentChatId) {
    if (step === 'saving') {
      return;
    }

    setStep('saving');
    setIsSending(true);
    setErrorMessage(null);

    try {
      const format = draft.format ?? 'mixed';
      const difficulty = draft.difficulty ?? 'Medium';
      const subject = draft.subject || draft.libraryName || 'General Study';
      const questionCounts = buildQuestionCounts(format);
      // Settled before generating, so a duplicate name never wastes an AI request.
      const title = getAvailableTitle(
        draft.title,
        savedReviewers.map((reviewer) => reviewer.title)
      );
      const estimatedItems = questionCounts.reduce((total, item) => total + item.count, 0);
      const materialIds = draft.sourceMaterialId ? [draft.sourceMaterialId] : [];
      const generatedQuestions = await generateReviewerQuestionsWithAi({
        title,
        subject,
        category: draft.libraryName ?? draft.topic,
        difficulty,
        questionCounts,
        libraryId: draft.libraryId,
        libraryName: draft.libraryName,
        sourceMaterialIds: materialIds,
        sourceContent: draft.sourceContent,
        topic: draft.topic,
        exportSettings: {
          format: 'PDF',
          includeAnswers: true,
          includeExplanations: true,
          includeHeader: true,
          theme: 'Modern Academic',
        },
        estimatedItems,
        calculatedContext,
      });
      const reviewer = await createReviewer({
        title,
        subject,
        category: draft.libraryName ?? draft.topic,
        difficulty,
        questionCounts,
        libraryId: draft.libraryId,
        libraryName: draft.libraryName,
        sourceMaterialIds: materialIds,
        generatedQuestions,
        exportSettings: {
          format: 'PDF',
          includeAnswers: true,
          includeExplanations: true,
          includeHeader: true,
          theme: 'Modern Academic',
        },
      });

      setCreatedReviewer(reviewer);
      setActiveMaterial(null);
      setMode('normal_chat');
      setStep('completed');
      if (activeChatId) {
        await updateAiChatLinks(activeChatId, {
          linkedMaterialId: draft.sourceMaterialId,
          linkedReviewerId: reviewer.id,
          linkedSubjectId: reviewer.libraryId ?? null,
          mode: 'normal_chat',
        });
      }

      await pushAssistant(
        `Reviewer created successfully.\n\n${reviewer.title} is saved${reviewer.libraryName ? ` in ${reviewer.libraryName}` : ''} and will appear on your Reviewers page.`,
        'success',
        'reviewer_flow',
        activeChatId
      );
    } catch (error) {
      setStep('confirm');
      setErrorMessage(getFriendlyAiError(error));
      await pushAssistant(
        'I could not save that reviewer yet. You can retry by typing "create".',
        'warning',
        'reviewer_flow',
        activeChatId
      );
    } finally {
      setIsSending(false);
    }
  }

  async function pickMaterialFile() {
    if (isUploadingMaterial || isSending) {
      return;
    }

    setErrorMessage(null);
    let activeChatId = currentChatId;
    let uploadingMaterial: MaterialPreview | null = null;
    let uploadMessageId = '';

    // Updates the attachment on screen and in the saved chat message.
    const finishAttachment = async (material: MaterialPreview) => {
      if (uploadingMaterial) {
        replaceAttachment(uploadingMaterial.id, material);
      }

      const savedMessageId = savedMessageIds.current[uploadMessageId];
      if (activeChatId && savedMessageId) {
        await updateAiChatMessageAttachment(activeChatId, savedMessageId, material);
      }
    };

    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: SUPPORTED_MATERIAL_TYPES,
      });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];
      const pickedFile: PickedMaterialFile = {
        uri: asset.uri,
        name: asset.name ?? `material-${Date.now()}`,
        mimeType: asset.mimeType,
        size: asset.size,
      };
      const sourceType = validatePickedMaterial(pickedFile);
      const optimisticMaterial: MaterialPreview = {
        id: `upload-${Date.now()}`,
        kind: getFileMaterialKind(sourceType),
        title: pickedFile.name,
        subtitle: `${sourceType.toUpperCase()} - ${formatFileSize(pickedFile.size)}`,
        status: 'Uploading',
        fileName: pickedFile.name,
        fileSize: pickedFile.size,
        mimeType: pickedFile.mimeType,
        sourceType,
        uri: pickedFile.uri,
      };

      const uploadMessage = createChatMessage(
        'user',
        'Attached a learning material',
        undefined,
        optimisticMaterial
      );
      uploadingMaterial = optimisticMaterial;
      uploadMessageId = uploadMessage.id;
      setIsUploadingMaterial(true);
      setActiveMaterial(optimisticMaterial);
      appendLocalMessage(uploadMessage);
      activeChatId = await persistMessage(uploadMessage, 'file');

      const extraction = await extractPickedMaterialText(pickedFile);
      const savedMaterial = await saveLearningMaterialFileRecord({
        kind: getFileMaterialKind(extraction.sourceType),
        title: pickedFile.name,
        fileName: pickedFile.name,
        localUri: pickedFile.uri,
        contentType: pickedFile.mimeType,
        fileSize: pickedFile.size,
        extractedText: extraction.extractedText,
      });
      const remoteExtraction =
        extraction.sourceType === 'pdf' && !extraction.extractedText
          ? await extractPdfTextFromRemote(savedMaterial.remoteUrl)
          : null;
      const extractedText = remoteExtraction?.text || extraction.extractedText;
      const extractionMessage = remoteExtraction?.text
        ? 'I extracted readable text from this PDF.'
        : remoteExtraction?.warning || extraction.extractionMessage;

      if (remoteExtraction) {
        await updateLearningMaterial(savedMaterial.id, {
          extractedText,
          status: extractedText ? 'Ready' : 'Saved',
        });
      }

      const readyMaterial: MaterialPreview = {
        ...optimisticMaterial,
        id: savedMaterial.id,
        status: extractedText ? 'Ready' : (savedMaterial.status ?? 'Saved'),
        remoteUrl: savedMaterial.remoteUrl,
        fileUrl: savedMaterial.fileUrl ?? savedMaterial.remoteUrl,
        previewUri: savedMaterial.remoteUrl,
        extractedText,
        subtitle: `${extraction.sourceType.toUpperCase()} - ${formatFileSize(
          savedMaterial.fileSize ?? pickedFile.size
        )}`,
      };

      setActiveMaterial(readyMaterial);
      await finishAttachment(readyMaterial);
      if (activeChatId) {
        await updateAiChatLinks(activeChatId, {
          linkedMaterialId: readyMaterial.id,
          linkedSubjectId: readyMaterial.libraryId ?? null,
        });
      }

      if (mode === 'creating_reviewer' && ['content_source', 'content'].includes(step)) {
        setDraft((current) => ({
          ...current,
          contentSource: 'upload scanned text',
          sourceContent: extractedText ?? '',
          sourceMaterialId: savedMaterial.id,
        }));
        setStep(extractedText ? 'format' : 'content');
        await pushAssistant(
          extractedText
            ? `I read ${pickedFile.name}. What reviewer format do you want?`
            : `${extractionMessage}\n\nPaste the text here, or type "skip" to use the topic only.`,
          extractedText ? 'success' : 'warning',
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      await pushAssistant(
        `I received your file: ${pickedFile.name}.\n\n${extractionMessage}\n\nWhat would you like me to do with it?`,
        extractedText ? 'success' : 'warning',
        'file',
        activeChatId
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'File upload failed.');
      setActiveMaterial(null);

      if (uploadingMaterial) {
        await finishAttachment({
          ...(uploadingMaterial as MaterialPreview),
          status: 'Failed',
        }).catch(() => undefined);
        await pushAssistant(
          'I could not upload that file. Please try again.',
          'warning',
          'error',
          activeChatId
        );
      }
    } finally {
      setIsUploadingMaterial(false);
    }
  }

  function replaceAttachment(tempId: string, material: MaterialPreview) {
    setMessages((current) =>
      current.map((item) =>
        item.attachment?.id === tempId
          ? {
              ...item,
              attachment: material,
            }
          : item
      )
    );
  }

  async function answerWithMaterialContext(userText: string, activeChatId = currentChatId) {
    if (!activeMaterial) {
      return;
    }

    if (!activeMaterial.extractedText) {
      await pushAssistant(
        'I can see the uploaded file metadata, but I do not have readable text from it yet. Paste the important text here and I can summarize, explain, quiz, or turn it into a reviewer.',
        'warning',
        'file',
        activeChatId
      );
      return;
    }

    setIsSending(true);
    try {
      const response = await askTalinoqMentor([
        ...messages.map(({ role, content }) => ({ role, content })),
        { role: 'user', content: buildMaterialContextPrompt(activeMaterial, userText) },
      ]);
      await pushAssistant(response.message, undefined, 'text', activeChatId);
    } catch (error) {
      setErrorMessage(getFriendlyAiError(error));
    } finally {
      setIsSending(false);
    }
  }

  async function processMaterialSaveReply(text: string, activeChatId = currentChatId) {
    if (!activeMaterial) {
      setMode('normal_chat');
      await pushAssistant(
        'There is no active material to save. Attach a file first.',
        'warning',
        'file',
        activeChatId
      );
      return;
    }

    if (normalize(text) === 'cancel') {
      setMode('normal_chat');
      await pushAssistant('Material save cancelled.', undefined, 'file', activeChatId);
      return;
    }

    if (normalize(text) === normalize(CREATE_SUBJECT_OPTION)) {
      await pushAssistant(
        'What should the new subject be called?',
        undefined,
        'file',
        activeChatId
      );
      return;
    }

    setIsSending(true);
    setErrorMessage(null);

    try {
      const existingLibrary = findLibrary(text, libraries);
      const library =
        existingLibrary ??
        (await createLibrary({
          name: cleanText(text, 'New Subject'),
          description: 'Created from TalinoQ AI chat',
          color: '#004f4c',
        }));

      await updateLearningMaterial(activeMaterial.id, {
        libraryId: library.id,
        libraryName: library.name,
        status: activeMaterial.extractedText ? 'Ready' : 'Saved',
      });

      const updatedMaterial = {
        ...activeMaterial,
        libraryId: library.id,
        libraryName: library.name,
        status: activeMaterial.extractedText ? 'Ready' : 'Saved',
      } satisfies MaterialPreview;

      setActiveMaterial(updatedMaterial);
      replaceAttachment(activeMaterial.id, updatedMaterial);
      setMode('normal_chat');
      if (activeChatId) {
        await updateAiChatLinks(activeChatId, {
          linkedMaterialId: activeMaterial.id,
          linkedSubjectId: library.id,
          mode: 'normal_chat',
        });
      }
      await pushAssistant(
        `Saved successfully to ${library.name}.`,
        'success',
        'file',
        activeChatId
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Material save failed.');
      await pushAssistant(
        'I could not save that material to a subject yet. Please try again.',
        'warning',
        'file',
        activeChatId
      );
    } finally {
      setIsSending(false);
    }
  }

  async function handleMaterialAction(action: string, activeChatId = currentChatId) {
    if (!activeMaterial) {
      await pushAssistant(
        'Attach a learning material first, then I can help with it.',
        'warning',
        'file',
        activeChatId
      );
      return;
    }

    if (action === 'Save to subject') {
      setMode('saving_material');
      await pushAssistant(buildSaveMaterialQuestion(libraries), undefined, 'file', activeChatId);
      return;
    }

    if (action === 'Create reviewer' || action === 'Make flashcards') {
      const format = action === 'Make flashcards' ? 'flashcards' : null;
      setMode('creating_reviewer');
      setDraft({
        ...emptyDraft,
        libraryId: activeMaterial.libraryId ?? null,
        libraryName: activeMaterial.libraryName ?? null,
        subject: activeMaterial.libraryName ?? 'General Study',
        title: `${stripFileExtension(activeMaterial.fileName ?? activeMaterial.title)} Reviewer`,
        topic: stripFileExtension(activeMaterial.fileName ?? activeMaterial.title),
        contentSource: 'paste notes',
        sourceContent: activeMaterial.extractedText ?? '',
        sourceMaterialId: getSavedMaterialId(activeMaterial),
        format,
      });

      if (activeMaterial.extractedText) {
        setStep(format ? 'difficulty' : 'format');
        await pushAssistant(
          format ? 'What difficulty level should I use?' : 'What reviewer format do you want?',
          undefined,
          'reviewer_flow',
          activeChatId
        );
        return;
      }

      setStep('content');
      await pushAssistant(
        'I can create a reviewer from this file after I have readable text. Paste the file text here, or type "skip" to create a basic reviewer from the file name.',
        'warning',
        'reviewer_flow',
        activeChatId
      );
      return;
    }

    await answerWithMaterialContext(action, activeChatId);
  }

  function handleSuggestion(prompt: string) {
    if (isSending) {
      return;
    }

    if (activeMaterial && materialActionSuggestions.includes(prompt)) {
      void (async () => {
        const activeChatId = await pushUser(prompt, 'suggestion');
        await handleMaterialAction(prompt, activeChatId);
      })();
      return;
    }

    if (prompt === 'Create a reviewer') {
      void startReviewerFlow();
      return;
    }

    setMessage(prompt);
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
        style={styles.keyboardArea}>
        <AIChatHeader
          currentChatTitle={currentChatTitle}
          draftTitle={draftTitle}
          isEditingTitle={isEditingTitle}
          isFlowActive={mode === 'creating_reviewer' || mode === 'saving_material'}
          onBack={onBack}
          onBeginTitleEdit={beginTitleEdit}
          onCancelFlow={cancelReviewerFlow}
          onDraftTitleChange={setDraftTitle}
          onOpenHistory={() => setHistoryOpen(true)}
          onSaveTitleEdit={saveTitleEdit}
          onStartNewChat={startNewChat}
        />

        {mode === 'creating_reviewer' ? <AIChatFlowBar step={step} /> : null}

        <AIChatMessages
          editingMessageId={editingMessageId}
          hasConversation={hasConversation}
          isSending={isSending}
          loading={messagesLoading}
          messages={messages}
          onEditUserMessage={handleEditUserMessage}
          onSuggestion={handleSuggestion}
          paddingBottom={Math.max(180, insets.bottom + 156)}
        />

        <AIChatComposer
          activeMaterial={activeMaterial}
          activeOptions={activeOptions}
          bottomPadding={Math.max(12, insets.bottom + 10)}
          canSend={canSend}
          createdReviewer={createdReviewer}
          errorMessage={errorMessage}
          hasConversation={hasConversation}
          isSending={isSending}
          isUploadingMaterial={isUploadingMaterial}
          message={message}
          onMessageChange={setMessage}
          onOpenReviewers={onOpenReviewers}
          onPickMaterial={pickMaterialFile}
          onRemoveMaterial={() => setActiveMaterial(null)}
          onSendMessage={sendMessage}
          onStepChipPress={handleStepChip}
        />
      </KeyboardAvoidingView>

      <ChatHistoryModal
        chats={chats}
        currentChatId={currentChatId}
        errorMessage={historyError}
        onClose={() => setHistoryOpen(false)}
        onDelete={removeChat}
        onNewChat={startNewChat}
        onRename={renameChat}
        onSelect={loadChat}
        visible={historyOpen}
      />
    </SafeAreaView>
  );

  function handleStepChip(value: string) {
    if (mode === 'normal_chat') {
      handleSuggestion(value);
      return;
    }

    setMessage(value);
  }

  function buildCalculationFirstMentorPrompt(userText: string) {
    if (!shouldAttachStudyContextToAi(userText)) {
      return userText;
    }

    return [
      'You are TalinoQ AI. Follow calculation-first guidance.',
      formatCalculatedStudyContextForAi(calculatedContext, userText),
      `User request: ${userText}`,
    ].join('\n\n');
  }
}
