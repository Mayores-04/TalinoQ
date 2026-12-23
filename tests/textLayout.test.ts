import { describe, expect, it } from 'vitest';

import { joinLinesInReadingOrder } from '@/lib/textLayout';

const line = (text: string, left: number, top: number, width: number) => ({
  text,
  left,
  top,
  width,
  height: 20,
});

describe('joinLinesInReadingOrder', () => {
  it('reads the left column before the right one, after the page header', () => {
    const text = joinLinesInReadingOrder([
      line('A. Router', 60, 160, 200),
      line('B. Switch', 60, 190, 200),
      line('1. Which device joins networks?', 40, 130, 440),
      line('C. Phishing', 560, 190, 200),
      line('2. Which attack uses fake emails?', 540, 130, 440),
      line('D. Smishing', 560, 220, 200),
      line('Midterm Examination in Networks', 300, 40, 420),
    ]);

    expect(text.split('\n')).toEqual([
      'Midterm Examination in Networks',
      '1. Which device joins networks?',
      'A. Router',
      'B. Switch',
      '2. Which attack uses fake emails?',
      'C. Phishing',
      'D. Smishing',
    ]);
  });

  it('keeps separate question numbers with their own column', () => {
    const text = joinLinesInReadingOrder([
      line('First question', 60, 100, 420),
      line('its second line', 60, 130, 410),
      line('its third line', 60, 160, 400),
      line('29.', 488, 101, 20),
      line('Second question', 540, 100, 420),
      line('more of it', 540, 130, 420),
      line('the end of it', 540, 160, 420),
    ]);

    expect(text.split('\n')).toEqual([
      'First question',
      'its second line',
      'its third line',
      '29. Second question',
      'more of it',
      'the end of it',
    ]);
  });

  it('reads a page with one column from top to bottom', () => {
    const text = joinLinesInReadingOrder([
      line('The second line of the notes is long', 50, 130, 880),
      line('A short last line', 50, 160, 240),
      line('The first line of the notes is long', 50, 100, 900),
    ]);

    expect(text).toBe(
      'The first line of the notes is long\nThe second line of the notes is long\nA short last line'
    );
  });

  it('returns nothing for an empty page', () => {
    expect(joinLinesInReadingOrder([])).toBe('');
  });
});
