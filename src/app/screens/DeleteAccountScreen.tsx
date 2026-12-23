import { useState } from 'react';
import type { User } from 'firebase/auth';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';

import { InfoPage } from '@/app/screens/InfoScreens';
import { TqCard } from '@/components/ui/talinoq';
import { deleteAccount, needsPasswordToDelete } from '@/lib/account';
import { showAlert } from '@/lib/dialogs';
import { getErrorMessage } from '@/lib/errorMessages';

const removedItems = [
  'Your profile and sign-in',
  'All libraries and learning materials',
  'All reviewers and quiz scores',
  'All AI chats',
];

export function DeleteAccountScreen({ onBack, user }: { onBack: () => void; user: User }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const asksPassword = needsPasswordToDelete(user);
  const disabled = busy || (asksPassword && password.length === 0);

  const runDelete = async () => {
    setBusy(true);

    try {
      await deleteAccount(user, password);
      // The app returns to the sign-in screen by itself once the account is gone.
      showAlert('Account deleted', 'Your account and study data were removed.');
    } catch (error) {
      setBusy(false);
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
    showAlert('Delete your account?', 'Everything in it will be gone. This cannot be undone.', [
      { text: 'Keep Account', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void runDelete() },
    ]);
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
          Export any reviewer you want to keep first. Copies of files you uploaded may stay in file
          storage. Use Report a Problem to ask for their removal.
        </Text>
      </TqCard>

      {asksPassword ? (
        <View className="mt-6">
          <Text className="mb-2 text-sm font-bold text-slate-800">
            Enter your password to continue
          </Text>
          <TextInput
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoComplete="current-password"
            editable={!busy}
            onChangeText={setPassword}
            placeholder="Your password"
            placeholderTextColor="#94a3b8"
            secureTextEntry
            value={password}
            className="h-12 rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900"
          />
        </View>
      ) : null}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        activeOpacity={0.85}
        disabled={disabled}
        onPress={confirmDelete}
        className={`mt-6 min-h-[50px] flex-row items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 ${disabled ? 'opacity-50' : ''}`}>
        {busy ? <ActivityIndicator color="#ffffff" size="small" /> : null}
        <Text className="text-sm font-black text-white">
          {busy ? 'Deleting your data...' : 'Delete My Account'}
        </Text>
      </TouchableOpacity>
    </InfoPage>
  );
}
