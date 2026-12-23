import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { getAuthErrorMessage } from '@/lib/authErrors';
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react-native';

import { AuthShell, ScreenFooter } from '@/components/auth/AuthShell';
import { AuthStatus } from '@/components/auth/AuthStatus';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { Button, ButtonIcon, ButtonText } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { resetPassword } from '@/lib/firebase';

type ForgotPasswordScreenProps = {
  onLogin: () => void;
};

/** Worded the same whether or not the account exists, so nobody can look up who uses TalinoQ. */
const RESET_SENT_MESSAGE =
  'If this email has an account, a reset link is on its way. Check your inbox and spam folder.';

export function ForgotPasswordScreen({ onLogin }: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [tone, setTone] = useState<'info' | 'error' | 'success'>('info');

  const normalizedEmail = email.trim();

  const canSubmit = useMemo(() => normalizedEmail.length > 0 && !isBusy, [normalizedEmail, isBusy]);

  const handleReset = async () => {
    if (!canSubmit) return;

    setIsBusy(true);
    setMessage(undefined);

    try {
      await resetPassword(normalizedEmail);
      setTone('success');
      setMessage(RESET_SENT_MESSAGE);
    } catch (error) {
      if ((error as { code?: string }).code === 'auth/user-not-found') {
        setTone('success');
        setMessage(RESET_SENT_MESSAGE);
        return;
      }

      setTone('error');
      setMessage(getAuthErrorMessage(error, 'Unable to send reset link right now.'));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <AuthShell background="plain" footer={<ScreenFooter>Powered by TalinoQ</ScreenFooter>}>
      <View className="w-full max-w-[440px] self-center py-8">
        <Text className="text-center text-4xl font-extrabold text-teal-950">TalinoQ</Text>

        <Card className="mt-5 gap-5 rounded-3xl p-5">
          <View className="gap-2">
            <Text className="text-2xl font-extrabold text-slate-900">Reset Password</Text>
            <Text className="text-sm leading-6 text-slate-600">
              Enter the email associated with your account and we&apos;ll send a link to reset your
              password.
            </Text>
          </View>

          <AuthStatus message={message} tone={tone} />

          <AuthTextField
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            icon={Mail}
            keyboardType="email-address"
            label="Email Address"
            onChangeText={setEmail}
            placeholder="name@example.com"
            returnKeyType="done"
            textContentType="emailAddress"
            value={email}
          />

          <Button isDisabled={!canSubmit} onPress={handleReset}>
            <ButtonText>{isBusy ? 'Sending Link...' : 'Send Reset Link'}</ButtonText>
            <ButtonIcon as={ArrowRight} />
          </Button>

          <Button action="secondary" variant="ghost" onPress={onLogin} isDisabled={isBusy}>
            <ButtonIcon as={ArrowLeft} color="#334155" size={16} />
            <ButtonText className="text-slate-700">Back to Login</ButtonText>
          </Button>
        </Card>
      </View>
    </AuthShell>
  );
}
