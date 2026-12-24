import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmSave, retryRead } from '@/lib/networkService';

const network = vi.hoisted(() => ({ isConnected: true }));

vi.mock('@react-native-community/netinfo', () => ({
  default: { fetch: async () => network, addEventListener: () => () => {} },
}));

/** Answers after the given time, like a slow server. */
const answerAfter = (ms: number) => () =>
  new Promise<string>((resolve) => setTimeout(() => resolve('saved'), ms));

describe('confirmSave', () => {
  beforeEach(() => {
    network.isConnected = true;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns what was saved', async () => {
    const result = confirmSave(answerAfter(5_000));
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(result).resolves.toBe('saved');
  });

  it('stops waiting for a save after 12 seconds', async () => {
    const result = expect(confirmSave(answerAfter(13_000))).rejects.toThrow('finish saving');
    await vi.advanceTimersByTimeAsync(12_000);

    await result;
  });

  it('can wait longer and explain itself differently', async () => {
    const options = { timeoutMs: 60_000, slowMessage: 'Not deleted yet.' };
    const slow = confirmSave(answerAfter(13_000), options);
    const stuck = expect(confirmSave(answerAfter(90_000), options)).rejects.toThrow(
      'Not deleted yet.'
    );
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(slow).resolves.toBe('saved');
    await stuck;
  });

  it('does not start a save while offline', async () => {
    network.isConnected = false;
    const write = vi.fn(answerAfter(0));

    await expect(confirmSave(write)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });
});

describe('retryRead', () => {
  const dropped = Object.assign(new Error('dropped'), { code: 'unavailable' });

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads again after a dropped connection', async () => {
    const read = vi.fn().mockRejectedValueOnce(dropped).mockResolvedValue('notes');
    const result = retryRead(read);
    await vi.runAllTimersAsync();

    await expect(result).resolves.toBe('notes');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('gives up when the connection stays away', async () => {
    const read = vi.fn().mockRejectedValue(dropped);
    const result = expect(retryRead(read)).rejects.toBe(dropped);
    await vi.runAllTimersAsync();

    await result;
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('does not repeat a lookup that is not allowed', async () => {
    const denied = Object.assign(new Error('denied'), { code: 'permission-denied' });
    const read = vi.fn().mockRejectedValue(denied);

    await expect(retryRead(read)).rejects.toBe(denied);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
