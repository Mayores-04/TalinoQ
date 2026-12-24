import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ActivityIndicator,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputProps,
} from 'react-native';
import { AlertTriangle, Check, Download, Share2 } from 'lucide-react-native';

import { InfoPage } from '@/app/screens/InfoScreens';
import { TqCard } from '@/components/ui/talinoq';
import { deleteAccount, needsPasswordToDelete, readAccountData } from '@/lib/account';
import { buildAccountBackup, describeBackup } from '@/lib/accountBackup';
import { showAlert } from '@/lib/dialogs';
import { getErrorMessage } from '@/lib/errorMessages';
import { downloadOnWeb, saveFileToFolder, shareFile } from '@/lib/shareFile';

const CONFIRM_WORD = 'DELETE';
const removedItems = [
  'Your profile and sign-in',
  'All libraries and learning materials',
  'All reviewers and quiz scores',
  'All AI chats',
];

type BusyStep = 'save' | 'share' | 'delete';

export function DeleteAccountScreen({ onBack, user }: { onBack: () => void; user: User }) {
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState<BusyStep | null>(null);
  const [backup, setBackup] = useState<string | null>(null);
  const [skipsBackup, setSkipsBackup] = useState(false);
  const asksPassword = needsPasswordToDelete(user);
  const backupDecided = backup !== null || skipsBackup;
  const canDelete =
    backupDecided &&
    confirmText.trim().toUpperCase() === CONFIRM_WORD &&
    (!asksPassword || password.length > 0);

  const makeBackup = async (step: 'save' | 'share') => {
    setBusy(step);

    try {
      const { summary, ...file } = await buildAccountBackup(await readAccountData(user));
      const shareable = {
        ...file,
        mimeType: 'application/zip',
        UTI: 'public.zip-archive',
      };

      if (Platform.OS === 'web') {
        downloadOnWeb(shareable);
      } else if (step === 'share') {
        await shareFile(shareable);
      } else if (!(await saveFileToFolder(shareable))) {
        return;
      }

      const contents = describeBackup(summary);
      const markBackedUp = () => {
        setBackup(contents);
        setSkipsBackup(false);
      };

      if (step === 'share') {
        // The share screen never says whether a file was sent, so ask before counting it.
        showAlert(
          'Check your backup',
          `Did ${file.fileName} arrive in the app you chose? Open it there to be sure.`,
          [
            { text: 'Not Yet', style: 'cancel' },
            { text: 'Yes, I Have It', onPress: markBackedUp },
          ]
        );
        return;
      }

      markBackedUp();
      showAlert(
        'Backup saved',
        `${file.fileName} has ${contents}. Open it once to make sure it works before you delete anything.`
      );
    } catch (error) {
      showAlert('Unable to make a backup', getErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const runDelete = async () => {
    setBusy('delete');

    try {
      await deleteAccount(user, password);
      // The app returns to the sign-in screen by itself once the account is gone.
      showAlert('Account deleted', 'Your account and study data were removed.');
    } catch (error) {
      setBusy(null);
      showAlert(
        'Unable to delete account',
        getErrorMessage(
          error,
          asksPassword
            ? 'Check your password and try again.'
            : 'Please try again in a moment. Anything not yet deleted is still in your account.'
        )
      );
    }
  };

  const confirmDelete = () => {
    showAlert(
      backup ? 'Delete your account?' : 'Delete without a backup?',
      backup
        ? 'Everything in it will be gone from TalinoQ. This cannot be undone, and the backup cannot be loaded back into the app.'
        : 'You have no backup. Your reviewers, notes, scores and chats will be gone forever.',
      [
        { text: 'Keep Account', style: 'cancel' },
        { text: 'Delete Forever', style: 'destructive', onPress: () => void runDelete() },
      ]
    );
  };

  return (
    <InfoPage
      title="Delete Account"
      subtitle="Permanent and cannot be undone"
      onBack={() => {
        if (!busy) {
          onBack();
        }
      }}>
      <TqCard className="p-5">
        <View className="h-12 w-12 items-center justify-center rounded-full bg-red-100">
          <AlertTriangle size={22} color="#dc2626" />
        </View>
        <Text className="mt-4 text-lg font-black text-slate-900">This will be removed</Text>
        <View className="mt-2 gap-2">
          {removedItems.map((item) => (
            <Text key={item} className="text-sm leading-5 text-slate-600">
              {'\u2022'} {item}
            </Text>
          ))}
        </View>
        <Text className="mt-4 text-sm leading-5 text-slate-600">
          Copies of files you uploaded may stay in file storage. Use Report a Problem to ask for
          their removal.
        </Text>
      </TqCard>

      <TqCard className="mt-5 p-5">
        <Text className="text-lg font-black text-slate-900">1. Save a backup</Text>
        <Text className="mt-1 text-sm leading-5 text-slate-600">
          One ZIP file with your reviewers as Word files, your notes and your chats. You can read
          and print it, but not load it back into TalinoQ.
        </Text>

        {backup ? (
          <View className="mt-4 flex-row items-center gap-2 rounded-xl bg-tq-mint px-3 py-3">
            <Check size={18} color="#0f766e" />
            <Text className="flex-1 text-sm font-bold text-teal-900">
              Backup made with {backup}
            </Text>
          </View>
        ) : null}

        <View className="mt-4 gap-3">
          {Platform.OS !== 'ios' ? (
            <BackupButton
              Icon={Download}
              busy={busy === 'save'}
              disabled={busy !== null}
              label={Platform.OS === 'web' ? 'Download Backup' : 'Save Backup to Phone'}
              onPress={() => void makeBackup('save')}
              primary
            />
          ) : null}
          {Platform.OS !== 'web' ? (
            <BackupButton
              Icon={Share2}
              busy={busy === 'share'}
              disabled={busy !== null}
              label="Send to Drive or Another App"
              onPress={() => void makeBackup('share')}
              primary={Platform.OS === 'ios'}
            />
          ) : null}
        </View>

        {backup ? null : (
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: skipsBackup, disabled: busy !== null }}
            activeOpacity={0.8}
            disabled={busy !== null}
            onPress={() => setSkipsBackup((current) => !current)}
            className="mt-3 min-h-[44px] flex-row items-center gap-3">
            <View
              className={`h-6 w-6 items-center justify-center rounded-md border-2 ${skipsBackup ? 'border-red-600 bg-red-600' : 'border-slate-400 bg-white'}`}>
              {skipsBackup ? <Check size={16} color="#ffffff" /> : null}
            </View>
            <Text className="flex-1 text-sm text-slate-700">I do not need a backup</Text>
          </TouchableOpacity>
        )}
      </TqCard>

      <TqCard className={`mt-5 p-5 ${backupDecided ? '' : 'opacity-50'}`}>
        <Text className="text-lg font-black text-slate-900">2. Confirm it is you</Text>
        <ConfirmField
          accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={backupDecided && !busy}
          label={`Type ${CONFIRM_WORD} to confirm`}
          onChangeText={setConfirmText}
          placeholder={CONFIRM_WORD}
          value={confirmText}
        />
        {asksPassword ? (
          <ConfirmField
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoComplete="current-password"
            editable={backupDecided && !busy}
            label="Enter your password"
            onChangeText={setPassword}
            placeholder="Your password"
            secureTextEntry
            value={password}
          />
        ) : null}
        {backupDecided ? null : (
          <Text className="mt-3 text-sm text-slate-600">Finish step 1 first.</Text>
        )}
      </TqCard>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: !canDelete || busy !== null }}
        activeOpacity={0.85}
        disabled={!canDelete || busy !== null}
        onPress={confirmDelete}
        className={`mt-6 min-h-[50px] flex-row items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 ${canDelete && !busy ? '' : 'opacity-50'}`}>
        {busy === 'delete' ? <ActivityIndicator color="#ffffff" size="small" /> : null}
        <Text className="text-sm font-black text-white">
          {busy === 'delete' ? 'Deleting your data...' : 'Delete My Account'}
        </Text>
      </TouchableOpacity>
    </InfoPage>
  );
}

function BackupButton({
  Icon,
  busy,
  disabled,
  label,
  onPress,
  primary,
}: {
  Icon: typeof Download;
  busy: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const color = primary ? '#ffffff' : '#004f4c';

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      activeOpacity={0.85}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-[48px] flex-row items-center justify-center gap-2 rounded-xl px-4 py-3 ${primary ? 'bg-tq-primary' : 'border border-slate-300 bg-white'} ${disabled && !busy ? 'opacity-50' : ''}`}>
      {busy ? <ActivityIndicator color={color} size="small" /> : <Icon size={18} color={color} />}
      <Text className={`text-sm font-black ${primary ? 'text-white' : 'text-tq-primary'}`}>
        {busy ? 'Making your backup...' : label}
      </Text>
    </TouchableOpacity>
  );
}

function ConfirmField({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View className="mt-4">
      <Text className="mb-2 text-sm font-bold text-slate-800">{label}</Text>
      <TextInput
        placeholderTextColor="#94a3b8"
        className="h-12 rounded-xl border border-slate-300 bg-white px-4 text-[16px] text-slate-900"
        {...props}
      />
    </View>
  );
}
