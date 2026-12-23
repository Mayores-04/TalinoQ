import { useState, type ReactNode } from 'react';
import Constants from 'expo-constants';
import { Image, Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flag,
  ScanLine,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FlowHeader } from '@/app/pages/reviewer/reviewerCommon';
import { TqCard, TqDivider, TqListRow, TqSection } from '@/components/ui/talinoq';
import {
  APP_FEATURES,
  FAQS,
  HELP_STEPS,
  LEGAL_UPDATED,
  PRIVACY_SECTIONS,
  SUPPORT_URL,
  TERMS_SECTIONS,
  type InfoSection,
} from '@/lib/appInfo';
import { showAlert } from '@/lib/dialogs';
import { APP_SCREEN_CLASS, APP_SCROLL_CONTENT_CLASS } from '@/styles/appTheme';

type InfoScreenProps = {
  onBack: () => void;
};

const featureIcons = [ScanLine, Sparkles, TrendingUp];

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** Reports are public, so say that before leaving the app. */
export function openProblemReport() {
  showAlert(
    'Report a problem',
    'This opens a public page on GitHub, where you need an account to post. Do not include passwords or private details.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Open Page',
        onPress: () => {
          Linking.openURL(SUPPORT_URL).catch(() =>
            showAlert('Unable to open the page', `Visit ${SUPPORT_URL} in your browser.`)
          );
        },
      },
    ]
  );
}

export function InfoPage({
  children,
  onBack,
  subtitle,
  title,
}: InfoScreenProps & { children: ReactNode; subtitle: string; title: string }) {
  return (
    <SafeAreaView className={APP_SCREEN_CLASS} edges={['top']}>
      <FlowHeader title={title} subtitle={subtitle} onBack={onBack} />
      <ScrollView
        className="flex-1"
        contentContainerClassName={APP_SCROLL_CONTENT_CLASS}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function AboutScreen({
  onBack,
  onOpenPrivacy,
  onOpenTerms,
}: InfoScreenProps & { onOpenPrivacy: () => void; onOpenTerms: () => void }) {
  return (
    <InfoPage title="About TalinoQ" subtitle={`Version ${APP_VERSION}`} onBack={onBack}>
      <TqCard className="items-center px-5 py-6">
        <Image
          accessibilityLabel="TalinoQ"
          source={require('../../../assets/LightModeHorizontalLockupLogo.png')}
          resizeMode="contain"
          style={{ height: 64, width: 190 }}
        />
        <Text className="mt-4 text-center text-sm leading-6 text-slate-600">
          TalinoQ is a study app for students. It turns your notes, handouts and scanned pages into
          reviewers you can practice with, then shows you what to study next.
        </Text>
      </TqCard>

      <Text className="mb-2 mt-7 px-4 text-xs font-black tracking-[0.8px] text-tq-primary">
        WHAT YOU CAN DO
      </Text>
      <View className="gap-3">
        {APP_FEATURES.map((feature, index) => {
          const Icon = featureIcons[index];

          return (
            <TqCard key={feature.title} className="flex-row gap-3 p-4">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-tq-mint">
                <Icon size={19} color="#0f766e" />
              </View>
              <View className="flex-1">
                <Text className="text-base font-black text-slate-900">{feature.title}</Text>
                <Text className="mt-1 text-sm leading-5 text-slate-600">{feature.body}</Text>
              </View>
            </TqCard>
          );
        })}
      </View>

      <TqSection title="MORE" className="mt-7">
        <PlainRow title="Privacy Policy" onPress={onOpenPrivacy} />
        <TqDivider />
        <PlainRow title="Terms of Use" onPress={onOpenTerms} />
      </TqSection>

      <Text className="mt-6 text-center text-xs leading-5 text-slate-500">
        Made by Jake Mayores in the Philippines.{'\n'}AI answers can be wrong. Always check
        important facts.
      </Text>
    </InfoPage>
  );
}

export function HelpScreen({ onBack }: InfoScreenProps) {
  const [openTitle, setOpenTitle] = useState<string | null>(null);

  return (
    <InfoPage title="Help & FAQ" subtitle="Guides and common questions" onBack={onBack}>
      <Text className="mb-2 px-4 text-xs font-black tracking-[0.8px] text-tq-primary">
        MAKE YOUR FIRST REVIEWER
      </Text>
      <TqCard className="gap-4 p-4">
        {HELP_STEPS.map((step, index) => (
          <View key={step.title} className="flex-row gap-3">
            <View className="h-7 w-7 items-center justify-center rounded-full bg-tq-primary">
              <Text className="text-xs font-black text-white">{index + 1}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-sm font-black text-slate-900">{step.title}</Text>
              <Text className="mt-0.5 text-sm leading-5 text-slate-600">{step.body}</Text>
            </View>
          </View>
        ))}
      </TqCard>

      <TqSection title="COMMON QUESTIONS" className="mt-7">
        {FAQS.map((faq, index) => {
          const open = openTitle === faq.title;
          const Chevron = open ? ChevronUp : ChevronDown;

          return (
            <View key={faq.title}>
              {index > 0 ? <TqDivider /> : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                activeOpacity={0.75}
                className="flex-row items-center gap-3 px-4 py-4"
                onPress={() => setOpenTitle(open ? null : faq.title)}>
                <Text className="flex-1 text-sm font-bold leading-5 text-slate-800">
                  {faq.title}
                </Text>
                <Chevron size={18} color="#64748b" />
              </TouchableOpacity>
              {open ? (
                <Text className="px-4 pb-4 text-sm leading-6 text-slate-600">{faq.body}</Text>
              ) : null}
            </View>
          );
        })}
      </TqSection>

      <TqSection title="STILL NEED HELP?" className="mt-7">
        <TqListRow
          icon={<Flag size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="Report a Problem"
          subtitle="Tell us what went wrong"
          onPress={openProblemReport}
        />
      </TqSection>
    </InfoPage>
  );
}

export function PrivacyScreen({ onBack }: InfoScreenProps) {
  return <LegalPage title="Privacy Policy" sections={PRIVACY_SECTIONS} onBack={onBack} />;
}

export function TermsScreen({ onBack }: InfoScreenProps) {
  return <LegalPage title="Terms of Use" sections={TERMS_SECTIONS} onBack={onBack} />;
}

function LegalPage({
  onBack,
  sections,
  title,
}: InfoScreenProps & { sections: InfoSection[]; title: string }) {
  return (
    <InfoPage title={title} subtitle={`Updated ${LEGAL_UPDATED}`} onBack={onBack}>
      <TqCard className="gap-5 p-5">
        {sections.map((section) => (
          <View key={section.title}>
            <Text className="text-base font-black text-slate-900">{section.title}</Text>
            <Text className="mt-1.5 text-sm leading-6 text-slate-600">{section.body}</Text>
          </View>
        ))}
      </TqCard>
    </InfoPage>
  );
}

function PlainRow({ onPress, title }: { onPress: () => void; title: string }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.75}
      className="flex-row items-center px-4 py-4"
      onPress={onPress}>
      <Text className="flex-1 text-sm font-bold text-slate-800">{title}</Text>
      <ChevronRight size={17} color="#94a3b8" />
    </TouchableOpacity>
  );
}
