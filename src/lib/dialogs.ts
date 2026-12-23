import { Alert, Platform, type AlertButton } from 'react-native';

/** Alert.alert does nothing on web, so fall back to the browser's own dialogs there. */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }

  const text = [title, message].filter(Boolean).join('\n\n');
  const action = buttons?.find((button) => button.style !== 'cancel');
  const cancel = buttons?.find((button) => button.style === 'cancel');

  if (!cancel) {
    window.alert(text);
    action?.onPress?.();
    return;
  }

  if (window.confirm(text)) {
    action?.onPress?.();
  } else {
    cancel.onPress?.();
  }
}
