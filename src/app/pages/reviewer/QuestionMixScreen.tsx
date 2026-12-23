import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Bot } from 'lucide-react-native';
import { FlowHeader, Segmented, Stepper, SummaryRow } from './reviewerCommon';
import { styles } from './reviewerStyles';
import { MAX_REVIEWER_ITEMS } from '@/lib/reviewerQuestions';
import type { ReviewerDifficulty } from '@/lib/reviewers';

type QuestionMixScreenProps = {
  difficulty: ReviewerDifficulty;
  estimatedItems: number;
  guidanceText: string;
  materialCount: number;
  questions: { id: string; title: string; subtitle: string; count: number }[];
  subject: string;
  onApplyRecommendedMix: () => void;
  onBack: () => void;
  onDifficultyChange: (difficulty: ReviewerDifficulty) => void;
  onNext: () => void;
  onQuestionCountChange: (id: string, delta: number) => void;
};

/** Step 3: how hard the questions are and how many of each type to write. */
export default function QuestionMixScreen({
  difficulty,
  estimatedItems,
  guidanceText,
  materialCount,
  questions,
  subject,
  onApplyRecommendedMix,
  onBack,
  onDifficultyChange,
  onNext,
  onQuestionCountChange,
}: QuestionMixScreenProps) {
  const isEmpty = estimatedItems === 0;

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader
        title="Question Types"
        subtitle="Set the difficulty and count"
        step={3}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.setupContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.setupTitle}>How do you want to practice?</Text>

        <View style={styles.guidanceCard}>
          <View style={styles.guidanceHeader}>
            <Bot size={17} color="#dffcf9" />
            <Text style={styles.guidanceTitle}>Suggested for you</Text>
          </View>
          <Text style={styles.guidanceText}>{guidanceText}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.82}
            onPress={onApplyRecommendedMix}
            style={styles.guidanceButton}>
            <Text style={styles.guidanceButtonText}>Use This Mix</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>Difficulty</Text>
        <Segmented
          options={['Easy', 'Medium', 'Hard']}
          value={difficulty}
          onChange={(value) => onDifficultyChange(value as ReviewerDifficulty)}
        />

        <Text style={styles.fieldLabel}>Number of questions</Text>
        <View style={styles.configList}>
          {questions.map((item) => (
            <View key={item.id} style={styles.configRow}>
              <View style={styles.configText}>
                <Text style={styles.configTitle}>{item.title}</Text>
                <Text style={styles.configSubtitle}>{item.subtitle}</Text>
              </View>
              <Stepper
                label={item.title}
                value={item.count}
                onMinus={() => onQuestionCountChange(item.id, -5)}
                onPlus={() => onQuestionCountChange(item.id, 5)}
              />
            </View>
          ))}
        </View>

        <Text style={styles.compositionLabel}>Summary</Text>
        <View style={styles.compositionCard}>
          <SummaryRow label="Subject" value={subject} />
          <SummaryRow
            label="Materials"
            value={materialCount > 0 ? `${materialCount} attached` : 'None'}
          />
          <SummaryRow
            label="Total questions"
            value={`${estimatedItems} of ${MAX_REVIEWER_ITEMS} max`}
          />
        </View>
        {isEmpty ? <Text style={styles.inlineErrorText}>Add at least one question.</Text> : null}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: isEmpty }}
          activeOpacity={0.86}
          disabled={isEmpty}
          onPress={onNext}
          style={[styles.primaryButton, isEmpty && styles.disabledButton]}>
          <Text style={styles.primaryButtonText}>Next: Check and Generate</Text>
          <ArrowRight size={16} color="#ffffff" />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
