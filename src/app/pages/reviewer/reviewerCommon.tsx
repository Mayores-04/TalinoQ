import React from 'react';
import { Text, TouchableOpacity, View, Switch } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { styles } from './reviewerStyles';
import { useHardwareBack } from '@/hooks/useHardwareBack';

const CREATE_STEPS = ['Subject', 'Materials', 'Questions', 'Generate'];

export function FlowHeader({
  title,
  subtitle,
  step,
  onBack,
}: {
  title: string;
  subtitle: string;
  /** Shows progress through the steps of making a reviewer, starting at 1. */
  step?: number;
  onBack: () => void;
}) {
  useHardwareBack(onBack);

  const header = (
    <View style={[styles.flowHeader, step !== undefined && styles.flowHeaderWithSteps]}>
      <TouchableOpacity
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onBack}
        style={styles.flowBackButton}>
        <ArrowLeft size={21} color="#004f4c" />
      </TouchableOpacity>

      <View style={styles.flowHeaderText}>
        <Text style={styles.flowTitle}>{title}</Text>
        <Text style={styles.flowSubtitle}>{subtitle}</Text>
      </View>

      <View style={styles.flowHeaderSpacer} />
    </View>
  );

  if (step === undefined) {
    return header;
  }

  return (
    <View style={styles.flowSteps}>
      {header}
      <View
        accessible
        accessibilityLabel={`Step ${step} of ${CREATE_STEPS.length}, ${CREATE_STEPS[step - 1]}`}
        style={styles.flowStepsRow}>
        {CREATE_STEPS.map((label, index) => (
          <View key={label} style={styles.flowStep}>
            <View style={[styles.flowStepBar, index < step && styles.flowStepBarActive]} />
            <Text style={[styles.flowStepLabel, index === step - 1 && styles.flowStepLabelActive]}>
              {label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => (
        <TouchableOpacity
          key={option}
          activeOpacity={0.8}
          onPress={() => onChange(option)}
          style={[styles.segment, value === option && styles.segmentActive]}>
          <Text style={[styles.segmentText, value === option && styles.segmentTextActive]}>
            {option}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Stepper({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: number;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Fewer ${label} questions`}
        activeOpacity={0.78}
        onPress={onMinus}
        style={styles.stepButton}>
        <Text style={styles.stepSymbol}>−</Text>
      </TouchableOpacity>
      <Text style={styles.stepValue}>{value}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`More ${label} questions`}
        activeOpacity={0.78}
        onPress={onPlus}
        style={styles.stepButton}>
        <Text style={styles.stepSymbol}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

export function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

export function ExportToggle({
  label,
  subtitle,
  value,
  onValueChange,
}: {
  label: string;
  subtitle: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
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

export default {} as any;
