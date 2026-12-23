import { useSyncExternalStore } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type AlertButton,
} from 'react-native';
import { AlertTriangle, CheckCircle2, Info, Trash2 } from 'lucide-react-native';

import { closeDialog, getCurrentDialog, subscribeToDialogs, type DialogTone } from '@/lib/dialogs';

const tones: Record<DialogTone, { icon: typeof Info; color: string; background: string }> = {
  success: { icon: CheckCircle2, color: '#047857', background: '#d1fae5' },
  warning: { icon: AlertTriangle, color: '#b45309', background: '#fef3c7' },
  danger: { icon: Trash2, color: '#dc2626', background: '#fee2e2' },
  info: { icon: Info, color: '#0f766e', background: '#d9fbf7' },
};

/** Draws every showAlert() call. Mounted once, at the root of the app. */
export function AppDialogHost() {
  const dialog = useSyncExternalStore(subscribeToDialogs, getCurrentDialog, getCurrentDialog);

  if (!dialog) {
    return null;
  }

  const { icon: Icon, color, background } = tones[dialog.tone];
  const cancel = dialog.buttons.find((button) => button.style === 'cancel');
  const sideBySide = dialog.buttons.length === 2;
  const dismiss = () => {
    // Leaving a question unanswered never counts as a yes.
    if (cancel || dialog.buttons.length === 1) {
      closeDialog(dialog.id, cancel ?? dialog.buttons[0]);
    }
  };

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={dismiss}>
      <View style={styles.root}>
        <Pressable
          accessibilityLabel="Close dialog"
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
        />

        <View accessibilityViewIsModal accessibilityRole="alert" style={styles.card}>
          <View style={[styles.icon, { backgroundColor: background }]}>
            <Icon size={26} color={color} />
          </View>
          <Text style={styles.title}>{dialog.title}</Text>
          {dialog.message ? (
            <ScrollView style={styles.messageScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.message}>{dialog.message}</Text>
            </ScrollView>
          ) : null}

          <View style={[styles.actions, sideBySide && styles.actionsRow]}>
            {dialog.buttons.map((button) => (
              <DialogButton
                key={button.text}
                button={button}
                fill={sideBySide}
                onPress={() => closeDialog(dialog.id, button)}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function DialogButton({
  button,
  fill,
  onPress,
}: {
  button: AlertButton;
  fill: boolean;
  onPress: () => void;
}) {
  const isCancel = button.style === 'cancel';

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.button,
        fill && styles.buttonFill,
        isCancel && styles.buttonCancel,
        button.style === 'destructive' && styles.buttonDanger,
      ]}>
      <Text style={[styles.buttonText, isCancel && styles.buttonTextCancel]}>{button.text}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 24,
    elevation: 12,
    maxHeight: '80%',
    maxWidth: 400,
    paddingBottom: 20,
    paddingHorizontal: 22,
    paddingTop: 24,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    width: '100%',
  },
  icon: {
    alignItems: 'center',
    borderRadius: 999,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  title: {
    color: '#0f172a',
    fontSize: 19,
    fontWeight: '900',
    marginTop: 16,
    textAlign: 'center',
  },
  messageScroll: {
    flexGrow: 0,
    marginTop: 8,
  },
  message: {
    color: '#475569',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  actions: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 22,
  },
  actionsRow: {
    flexDirection: 'row',
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#004f4c',
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonFill: {
    flex: 1,
  },
  buttonCancel: {
    backgroundColor: '#eef2f7',
  },
  buttonDanger: {
    backgroundColor: '#dc2626',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  buttonTextCancel: {
    color: '#334155',
  },
});
