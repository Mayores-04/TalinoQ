import { deflate } from 'pako';
import { describe, expect, it } from 'vitest';

import { extractScannedPages } from '@/lib/pdfImages';

const JPEG = '\xff\xd8\xff\xe0 page one \xff\xd9';

function image({
  data = JPEG,
  filter = '/DCTDecode',
  length = String(data.length),
  size = [1200, 1700],
  newline = '\n',
} = {}) {
  return `4 0 obj\n<<\n/Type /XObject\n/Subtype /Image\n/Width ${size[0]}\n/Height ${size[1]}\n/Filter ${filter}\n/Length ${length}\n>>\nstream${newline}${data}\nendstream\nendobj\n`;
}

const decode = (pages: string[]) => pages.map((page) => atob(page));

describe('extractScannedPages', () => {
  it('returns every page image in order', () => {
    const second = '\xff\xd8 page two \xff\xd9';
    const pdf = `%PDF-1.7\n${image()}${image({ data: second, newline: '\r\n' })}`;

    expect(decode(extractScannedPages(pdf, 40))).toEqual([JPEG, second]);
    expect(extractScannedPages(pdf, 1)).toHaveLength(1);
  });

  it('opens images that were compressed again, as iLovePDF does', () => {
    const packed = String.fromCharCode(
      ...deflate(Uint8Array.from(JPEG, (character) => character.charCodeAt(0)))
    );
    const pdf = `%PDF-1.7\n${image({ data: packed, filter: '[/FlateDecode /DCTDecode]' })}`;

    expect(decode(extractScannedPages(pdf, 40))).toEqual([JPEG]);
  });

  it('finds the end of an image whose length is stored elsewhere', () => {
    const [page] = decode(extractScannedPages(`%PDF-1.7\n${image({ length: '9 0 R' })}`, 40));

    expect(page.trimEnd()).toBe(JPEG);
  });

  it('skips logos, unsupported formats, broken data and encrypted files', () => {
    const pdf = `%PDF-1.7\n${image({ size: [300, 80] })}${image({ filter: '/JPXDecode' })}${image({ filter: '[/FlateDecode /DCTDecode]' })}`;

    expect(extractScannedPages(pdf, 40)).toEqual([]);
    expect(extractScannedPages(`%PDF-1.7\n/Encrypt 5 0 R\n${image()}`, 40)).toEqual([]);
    expect(extractScannedPages('%PDF-1.7\nplain text only', 40)).toEqual([]);
  });
});
