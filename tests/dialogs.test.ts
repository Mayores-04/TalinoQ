import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeDialog,
  getCurrentDialog,
  getDialogTone,
  showAlert,
  subscribeToDialogs,
} from '@/lib/dialogs';

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() }, Platform: { OS: 'android' } }));

describe('dialogs', () => {
  beforeEach(() => {
    for (let dialog = getCurrentDialog(); dialog; dialog = getCurrentDialog()) {
      closeDialog(dialog.id);
    }
  });

  it('shows dialogs one at a time, in order', () => {
    showAlert('First');
    showAlert('Second');

    expect(getCurrentDialog()).toMatchObject({ title: 'First', buttons: [{ text: 'OK' }] });
    closeDialog(getCurrentDialog()!.id);
    expect(getCurrentDialog()?.title).toBe('Second');
  });

  it('runs a button only once, even when it is tapped twice', () => {
    const onPress = vi.fn();
    const button = { text: 'Delete', style: 'destructive' as const, onPress };
    showAlert('Delete library?', undefined, [{ text: 'Cancel', style: 'cancel' }, button]);
    const { id } = getCurrentDialog()!;

    closeDialog(id, button);
    closeDialog(id, button);

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('lets a button open the next dialog', () => {
    showAlert('Report a problem', undefined, [
      { text: 'Open Page', onPress: () => showAlert('Unable to open the page') },
    ]);
    const { id, buttons } = getCurrentDialog()!;

    closeDialog(id, buttons[0]);

    expect(getCurrentDialog()?.title).toBe('Unable to open the page');
  });

  it('tells the screen about every change', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToDialogs(listener);

    showAlert('Link saved');
    closeDialog(getCurrentDialog()!.id);
    unsubscribe();
    showAlert('Not heard');

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('picks the look that fits the message', () => {
    expect(getDialogTone('Delete chat?', [{ text: 'Delete', style: 'destructive' }])).toBe(
      'danger'
    );
    expect(getDialogTone('Unable to save reviewer')).toBe('warning');
    expect(getDialogTone('Document upload failed')).toBe('warning');
    expect(getDialogTone('Reviewer saved')).toBe('success');
    expect(getDialogTone('Sync & Cloud')).toBe('info');
  });
});
