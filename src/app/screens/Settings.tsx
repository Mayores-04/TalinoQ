import React, { useState } from 'react';
import type { User as AuthUser } from 'firebase/auth';
import { RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bell,
  Cloud,
  FileText,
  Flag,
  HelpCircle,
  Info,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react-native';
import type { AuthRoute } from '@/app/screens/AuthFlow';
import { FlowHeader } from '@/app/pages/reviewer/reviewerCommon';
import { DeleteAccountScreen } from '@/app/screens/DeleteAccountScreen';
import {
  AboutScreen,
  APP_VERSION,
  HelpScreen,
  openProblemReport,
  PrivacyScreen,
  TermsScreen,
} from '@/app/screens/InfoScreens';
import { NotificationsPanel } from '@/components/app/NotificationsPanel';
import { showAlert } from '@/lib/dialogs';
import type { UserProfile } from '@/lib/firebase';
import { useLiveNotifications } from '@/hooks/useLiveNotifications';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { AppScreen } from '@/components/layout/AppScreen';
import { TqDivider, TqListRow, TqSection } from '@/components/ui/talinoq';
import { APP_SCREEN_CLASS } from '@/styles/appTheme';

type SettingsPageProps = {
  currentUser: AuthUser | null;
  userProfile?: UserProfile | null;
  onNavigate: (route: AuthRoute) => void;
  onSignOut?: () => void;
};

type SettingsView =
  | 'main'
  | 'notifications'
  | 'about'
  | 'help'
  | 'privacy'
  | 'terms'
  | 'delete-account';

function formatLastSync(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Automatic'
    : `Synced ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export function SettingsPage({
  currentUser,
  userProfile,
  onNavigate,
  onSignOut,
}: SettingsPageProps) {
  const [view, setView] = useState<SettingsView>('main');
  // Privacy and Terms open from both Settings and About, so Back returns to the right one.
  const [previousView, setPreviousView] = useState<SettingsView>('main');
  const { unreadCount } = useLiveNotifications();
  const { refreshing, refresh } = usePullToRefresh();
  const openView = (nextView: SettingsView) => {
    setPreviousView(view);
    setView(nextView);
  };
  const goToMain = () => setView('main');

  if (view === 'about') {
    return (
      <AboutScreen
        onBack={goToMain}
        onOpenPrivacy={() => openView('privacy')}
        onOpenTerms={() => openView('terms')}
      />
    );
  }

  if (view === 'help') {
    return <HelpScreen onBack={goToMain} />;
  }

  if (view === 'privacy') {
    return <PrivacyScreen onBack={() => setView(previousView)} />;
  }

  if (view === 'terms') {
    return <TermsScreen onBack={() => setView(previousView)} />;
  }

  if (view === 'delete-account' && currentUser) {
    return <DeleteAccountScreen user={currentUser} onBack={goToMain} />;
  }

  if (view === 'notifications') {
    return (
      <SafeAreaView className={APP_SCREEN_CLASS} edges={['top']}>
        <FlowHeader title="Notifications" subtitle="Your study updates" onBack={goToMain} />
        <View className="flex-1 px-page-x pb-bottom-nav pt-page-y">
          <NotificationsPanel onOpenRoute={onNavigate} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <AppScreen
      edges={['top']}
      scroll
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor="#172554"
            colors={['#172554']}
          />
        ),
      }}>
      <View className="pt-4">
        <Text className="text-3xl font-black tracking-[-0.5px] text-blue-950">Settings</Text>
        <Text className="mt-2 text-sm leading-5 text-slate-600">
          Manage your account, get help, and see how TalinoQ handles your data.
        </Text>
      </View>

      <TqSection title="ACCOUNT" className="mt-7">
        <TqListRow
          icon={<User size={17} color="#4338ca" />}
          iconClassName="bg-indigo-100"
          title={userProfile?.displayName ?? 'TalinoQ Scholar'}
          subtitle={userProfile?.email ?? 'Account details loading'}
          rightText={userProfile?.plan ?? 'Free Plan'}
          onPress={() => onNavigate('profile')}
        />

        <TqDivider />

        <TqListRow
          icon={<Bell size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="Notifications"
          rightText={unreadCount > 0 ? `${unreadCount} new` : undefined}
          onPress={() => openView('notifications')}
        />

        <TqDivider />

        <TqListRow
          icon={<Cloud size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="Sync & Cloud"
          rightText={
            userProfile?.lastSyncedAt ? formatLastSync(userProfile.lastSyncedAt) : 'Automatic'
          }
          onPress={() =>
            showAlert(
              'Sync & Cloud',
              'Your libraries, reviewers, materials and AI chats save to your account while you are online. Sign in on another phone to continue there.'
            )
          }
        />
      </TqSection>

      <TqSection title="HELP & SUPPORT" className="mt-6">
        <TqListRow
          icon={<HelpCircle size={17} color="#0f766e" />}
          iconClassName="bg-tq-mint"
          title="Help & FAQ"
          onPress={() => openView('help')}
        />

        <TqDivider />

        <TqListRow
          icon={<Flag size={17} color="#0f766e" />}
          iconClassName="bg-tq-mint"
          title="Report a Problem"
          onPress={openProblemReport}
        />
      </TqSection>

      <TqSection title="ABOUT" className="mt-6">
        <TqListRow
          icon={<Info size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="About TalinoQ"
          rightText={`v${APP_VERSION}`}
          onPress={() => openView('about')}
        />

        <TqDivider />

        <TqListRow
          icon={<ShieldCheck size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="Privacy Policy"
          onPress={() => openView('privacy')}
        />

        <TqDivider />

        <TqListRow
          icon={<FileText size={17} color="#172554" />}
          iconClassName="bg-blue-50"
          title="Terms of Use"
          onPress={() => openView('terms')}
        />
      </TqSection>

      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.85}
        onPress={onSignOut}
        className="mt-7 flex-row items-center justify-center gap-2 rounded-xl border border-red-300 bg-white py-4">
        <LogOut size={17} color="#ef4444" />
        <Text className="text-sm font-black text-red-600">Sign Out</Text>
      </TouchableOpacity>

      {currentUser ? (
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.7}
          onPress={() => openView('delete-account')}
          className="mt-2 flex-row items-center justify-center gap-2 py-4">
          <Trash2 size={15} color="#64748b" />
          <Text className="text-sm font-bold text-slate-500">Delete Account</Text>
        </TouchableOpacity>
      ) : null}
    </AppScreen>
  );
}
