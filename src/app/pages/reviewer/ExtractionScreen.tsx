import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FileCheck2, Check, Zap } from 'lucide-react-native';
import { FlowHeader, Tag } from './reviewerCommon';
import { styles } from './reviewerStyles';

export default function ExtractionScreen({
  errorMessage,
  isExtracting,
  summary,
  isGenerating,
  onBack,
  onContinue,
  onRescan,
  onAddMaterials,
  onKeepQuestions,
}: {
  errorMessage?: string | null;
  isExtracting?: boolean;
  summary: {
    characterCount: number;
    detectedSubject: string;
    detectedTopics: string[];
    materialCount: number;
    previewText: string;
    readableCount: number;
    warnings: string[];
  } | null;
  isGenerating?: boolean;
  onBack: () => void;
  onContinue: () => void;
  onRescan: () => void;
  onAddMaterials: () => void;
  /** Set when there is already a draft, so changing the title does not force a new one. */
  onKeepQuestions?: () => void;
}) {
  const hasNoMaterials = summary?.materialCount === 0;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isExtracting) {
      return;
    }

    const animation = Animated.loop(
      Animated.timing(spin, {
        duration: 1200,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      })
    );

    animation.start();
    return () => animation.stop();
  }, [isExtracting, spin]);

  const spinStyle = {
    transform: [
      {
        rotate: spin.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', '360deg'],
        }),
      },
    ],
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader
        title="Check and Generate"
        subtitle="See what TalinoQ read"
        step={4}
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={styles.extractionContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.scanHero}>
          {/* A new view when reading ends, because the native spin keeps its last angle. */}
          <Animated.View
            key={isExtracting ? 'spinning' : 'still'}
            style={[styles.scanRing, isExtracting && spinStyle]}>
            <View style={styles.scanIcon}>
              <FileCheck2 size={31} color="#ffffff" />
            </View>
          </Animated.View>
          <Text style={styles.scanTitle}>
            {isExtracting
              ? 'Reading your sources...'
              : hasNoMaterials
                ? 'No materials attached'
                : summary
                  ? 'Your materials are ready'
                  : 'Something went wrong'}
          </Text>
          <Text style={styles.scanCopy}>
            {isExtracting
              ? 'TalinoQ is reading your attached materials.'
              : hasNoMaterials
                ? 'Questions will come from general knowledge of your subject. Add your notes for a closer match to your class.'
                : 'Check that the text looks right, then generate your questions.'}
          </Text>
        </View>

        {hasNoMaterials ? null : (
          <>
            <View style={styles.statusGrid}>
              <View style={[styles.statusTile, styles.statusTileActive]}>
                <Text style={styles.statusLabel}>Status</Text>
                <Text style={styles.statusValue}>
                  {isExtracting ? 'Scanning Sources' : summary ? 'Ready' : 'Waiting'}
                </Text>
              </View>
              <View style={styles.statusTile}>
                <Text style={styles.statusLabel}>Readable</Text>
                <Text style={styles.statusValue}>
                  {summary ? `${summary.readableCount}/${summary.materialCount} source(s)` : '0'}
                </Text>
              </View>
            </View>

            <View style={styles.extractedCard}>
              <View style={styles.extractedTop}>
                <Text style={styles.extractedLabel}>EXTRACTED CONTENT</Text>
                <Text style={styles.characterCount}>
                  {(summary?.characterCount ?? 0).toLocaleString()} characters
                </Text>
              </View>
              <Text style={styles.extractedText}>
                {isExtracting
                  ? 'Scanning source material...'
                  : summary?.previewText ||
                    'No readable text yet. Add a PDF, DOCX, image, camera scan, or link first.'}
              </Text>
            </View>
          </>
        )}

        <Text style={styles.detectedLabel}>Subject</Text>
        <View style={styles.detectedCard}>
          {isExtracting ? (
            <ActivityIndicator color="#008c84" size="small" />
          ) : (
            <Check size={18} color="#008c84" />
          )}
          <Text style={styles.detectedText}>{summary?.detectedSubject ?? 'Detecting...'}</Text>
        </View>

        <View style={styles.tagRow}>
          {summary?.detectedTopics.map((topic) => (
            <Tag key={topic} label={topic} />
          ))}
        </View>

        {(hasNoMaterials ? [] : (summary?.warnings ?? [])).map((warning) => (
          <Text key={warning} style={styles.inlineErrorText}>
            {warning}
          </Text>
        ))}
        {errorMessage ? <Text style={styles.inlineErrorText}>{errorMessage}</Text> : null}

        <TouchableOpacity
          activeOpacity={0.86}
          disabled={isGenerating || isExtracting || Boolean(errorMessage)}
          onPress={onContinue}
          style={[
            styles.primaryButton,
            (isGenerating || isExtracting || Boolean(errorMessage)) && styles.disabledButton,
          ]}>
          {isGenerating ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Zap size={15} color="#ffffff" />
          )}
          <Text style={styles.primaryButtonText}>
            {isGenerating ? 'Generating AI Questions...' : 'Generate Questions'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.82}
          disabled={isGenerating || isExtracting}
          onPress={hasNoMaterials ? onAddMaterials : onRescan}
          style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>
            {isGenerating || isExtracting
              ? 'Please wait...'
              : hasNoMaterials
                ? 'Add Materials'
                : 'Read Again'}
          </Text>
        </TouchableOpacity>
        {onKeepQuestions && !isGenerating && !isExtracting ? (
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.82}
            onPress={onKeepQuestions}
            style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Keep Current Questions</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
