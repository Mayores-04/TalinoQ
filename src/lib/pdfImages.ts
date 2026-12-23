import { inflate } from 'pako';

const MIN_PAGE_PIXELS = 600;
const BASE64_CHUNK = 0x8000 * 3;

/**
 * Scanned PDFs hold one JPEG per page. This returns those JPEGs as base64, in file order, so the
 * phone can read them like photos. Takes the PDF as a binary string (one character per byte).
 */
export function extractScannedPages(pdf: string, maxPages: number) {
  const pages: string[] = [];

  // Encrypted files keep their images scrambled.
  if (pdf.includes('/Encrypt')) {
    return pages;
  }

  let position = pdf.indexOf('/DCTDecode');

  while (position !== -1 && pages.length < maxPages) {
    const streamAt = pdf.indexOf('stream', position);

    if (streamAt === -1) {
      break;
    }

    const page = readPageImage(pdf, pdf.lastIndexOf(' obj', position), streamAt);

    if (page) {
      pages.push(page);
    }

    position = pdf.indexOf('/DCTDecode', streamAt);
  }

  return pages;
}

function readPageImage(pdf: string, objectAt: number, streamAt: number) {
  const dictionary = pdf.slice(Math.max(objectAt, 0), streamAt);
  const width = readNumber(dictionary, 'Width');
  const height = readNumber(dictionary, 'Height');

  // Logos and icons are images too, but they are never as large as a page.
  if (!/\/Subtype\s*\/Image\b/.test(dictionary) || Math.min(width, height) < MIN_PAGE_PIXELS) {
    return null;
  }

  // The keyword is followed by CRLF or LF, which is not part of the image.
  const start = streamAt + 'stream'.length + (pdf.startsWith('\r\n', streamAt + 6) ? 2 : 1);
  const end = readStreamEnd(pdf, dictionary, start);
  const filters = dictionary.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1].match(/\w+/g) ?? [];

  if (filters.length === 1 && filters[0] === 'DCTDecode') {
    return toBase64(pdf.slice(start, end));
  }

  if (filters.length === 2 && filters[0] === 'FlateDecode' && filters[1] === 'DCTDecode') {
    try {
      return toBase64(inflate(toBytes(pdf.slice(start, end))));
    } catch {
      return null;
    }
  }

  return null;
}

function readStreamEnd(pdf: string, dictionary: string, start: number) {
  // "/Length 12 0 R" points to another object, so only a plain number is usable.
  const length = Number(dictionary.match(/\/Length\s+(\d+)(?!\s+\d+\s+R|\d)/)?.[1] ?? 0);

  if (length > 0 && pdf.slice(start + length, start + length + 16).includes('endstream')) {
    return start + length;
  }

  const end = pdf.indexOf('endstream', start);
  return end === -1 ? pdf.length : end;
}

function readNumber(dictionary: string, key: string) {
  return Number(dictionary.match(new RegExp(`/${key}\\s+(\\d+)`))?.[1] ?? 0);
}

function toBytes(binary: string) {
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

/** Works in parts, because phones cannot turn a whole page into one string at once. */
function toBase64(data: string | Uint8Array) {
  let result = '';

  for (let index = 0; index < data.length; index += BASE64_CHUNK) {
    const part = data.slice(index, index + BASE64_CHUNK);
    result += btoa(typeof part === 'string' ? part : bytesToBinary(part));
  }

  return result;
}

function bytesToBinary(bytes: Uint8Array) {
  let binary = '';

  for (let index = 0; index < bytes.length; index += 0x2000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x2000));
  }

  return binary;
}
