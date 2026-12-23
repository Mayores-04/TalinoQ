import React from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Search } from 'lucide-react-native';
import { FlowHeader } from './reviewerCommon';
import { styles } from './reviewerStyles';
import { type LibraryRecord } from '@/lib/libraries';

type SetupScreenProps = {
  categories: string[];
  category: string;
  libraries: LibraryRecord[];
  selectedLibrary: LibraryRecord | null;
  subject: string;
  subjects: string[];
  suggestedTitle: string;
  title: string;
  onBack: () => void;
  onCategoryChange: (category: string) => void;
  onLibraryChange: (library: LibraryRecord | null) => void;
  onNext: () => void;
  onSubjectChange: (subject: string) => void;
  onTitleChange: (title: string) => void;
};

/** Step 1: what the reviewer is about and what it is for. */
export default function SetupScreen({
  categories,
  category,
  libraries,
  selectedLibrary,
  subject,
  subjects,
  suggestedTitle,
  title,
  onBack,
  onCategoryChange,
  onLibraryChange,
  onNext,
  onSubjectChange,
  onTitleChange,
}: SetupScreenProps) {
  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader title="New Reviewer" subtitle="Choose your subject" step={1} onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.setupContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Text style={styles.setupTitle}>What are you reviewing?</Text>
        <Text style={styles.setupCopy}>
          Your subject guides the questions. The library keeps this reviewer and its files together.
        </Text>

        <Text style={styles.fieldLabel}>Library</Text>
        <View style={styles.suggestionRow}>
          {libraries.map((library) => (
            <SuggestionChip
              key={library.id}
              active={selectedLibrary?.id === library.id}
              label={library.name}
              onPress={() => onLibraryChange(library)}
            />
          ))}
          <SuggestionChip
            active={!selectedLibrary}
            label="No library"
            onPress={() => onLibraryChange(null)}
          />
        </View>

        <Text style={styles.fieldLabel}>Subject</Text>
        <View style={styles.searchField}>
          <Search size={16} color="#64748b" />
          <TextInput
            accessibilityLabel="Subject"
            value={subject}
            onChangeText={onSubjectChange}
            placeholder={selectedLibrary?.name ?? 'Type or pick a subject'}
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />
        </View>
        {subjects.length > 0 ? (
          <View style={styles.suggestionRow}>
            {subjects.map((item) => (
              <SuggestionChip
                key={item}
                active={subject === item}
                label={item}
                onPress={() => onSubjectChange(item)}
              />
            ))}
          </View>
        ) : null}

        <Text style={styles.fieldLabel}>What is it for?</Text>
        <View style={styles.categoryGrid}>
          {categories.map((item) => (
            <TouchableOpacity
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected: category === item }}
              activeOpacity={0.8}
              onPress={() => onCategoryChange(item)}
              style={[styles.categoryChip, category === item && styles.categoryChipActive]}>
              <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.fieldLabel}>Title (optional)</Text>
        <TextInput
          accessibilityLabel="Reviewer title"
          value={title}
          onChangeText={onTitleChange}
          placeholder={suggestedTitle}
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />

        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.86}
          onPress={onNext}
          style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Next: Add Materials</Text>
          <ArrowRight size={16} color="#ffffff" />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function SuggestionChip({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      activeOpacity={0.78}
      onPress={onPress}
      style={[styles.suggestionChip, active && styles.suggestionChipActive]}>
      <Text style={[styles.suggestionText, active && styles.suggestionTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}
