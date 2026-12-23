import { Alert, Platform, type AlertButton } from 'react-native';

export type DialogTone = 'success' | 'warning' | 'danger' | 'info';

export type DialogRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  tone: DialogTone;
};

let nextId = 1;
let queue: DialogRequest[] = [];
const listeners = new Set<() => void>();

/** Shows a dialog in the app's own style. Same arguments as React Native's Alert.alert. */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  // iOS cannot open a dialog from the root while another modal is open, so use its own alert.
  if (Platform.OS === 'ios') {
    Alert.alert(title, message, buttons);
    return;
  }

  queue = [
    ...queue,
    {
      id: nextId++,
      title,
      message,
      buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      tone: getDialogTone(title, buttons),
    },
  ];
  notify();
}

/** Closes the dialog on screen, then runs the button that was pressed. */
export function closeDialog(id: number, button?: AlertButton) {
  if (!queue.some((dialog) => dialog.id === id)) {
    return;
  }

  queue = queue.filter((dialog) => dialog.id !== id);
  notify();
  button?.onPress?.();
}

export function getCurrentDialog(): DialogRequest | null {
  return queue[0] ?? null;
}

export function subscribeToDialogs(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDialogTone(title: string, buttons?: AlertButton[]): DialogTone {
  if (buttons?.some((button) => button.style === 'destructive')) {
    return 'danger';
  }

  if (/fail|unable|unavailable|missing|needed|check|progress|more detail|already/i.test(title)) {
    return 'warning';
  }

  return /saved|created|updated|added|complete|deleted/i.test(title) ? 'success' : 'info';
}

function notify() {
  listeners.forEach((listener) => listener());
}
