import { firebaseAuth } from '@/lib/firebase';
import { readFileAsBase64, withTemporaryImage } from '@/lib/localFiles';
import { fetchWithTimeout } from '@/lib/networkService';
import { extractTextFromImage } from '@/lib/ocrService';
import { extractScannedPages } from '@/lib/pdfImages';

export type PdfExtractionResult = {
  text: string;
  warning?: string;
};

const SCANNED_PDF_MESSAGE =
  'The PDF is saved, but no text could be read from its pages. Take clear photos of the pages instead and TalinoQ can read those.';
const RETRY_MESSAGE =
  'The PDF is saved, but its text could not be read right now. Check your connection, then upload it again.';

/** Scanned pages take about a second each to read, so very long scans stop here. */
const MAX_SCANNED_PAGES = 40;
/** A scan may still carry a few words, such as the scanner app's name. */
const MIN_TEXT_LENGTH = 200;

/** Sends the PDF to the AI proxy, because phones have no built-in PDF text reader. */
export async function extractPdfText(
  uri: string,
  onProgress?: (message: string) => void
): Promise<PdfExtractionResult> {
  const proxyUrl = process.env.EXPO_PUBLIC_AI_PROXY_URL?.trim();
  const currentUser = firebaseAuth?.currentUser;

  if (!proxyUrl || !currentUser) {
    return { text: '', warning: RETRY_MESSAGE };
  }

  try {
    const [base64, token] = await Promise.all([readFileAsBase64(uri), currentUser.getIdToken()]);
    const response = await fetchWithTimeout(
      `${proxyUrl.replace(/\/+$/, '')}/extract-pdf`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ base64 }),
      },
      90_000
    );

    if (!response.ok) {
      return { text: '', warning: RETRY_MESSAGE };
    }

    const payload = (await response.json()) as { text?: string };
    const selectableText = payload.text?.trim() ?? '';
    const scannedText =
      selectableText.length < MIN_TEXT_LENGTH ? await readScannedPages(base64, onProgress) : '';
    const text = scannedText.length > selectableText.length ? scannedText : selectableText;

    return { text, warning: text ? undefined : SCANNED_PDF_MESSAGE };
  } catch {
    // The file itself can still be saved, so report this as a warning.
    return { text: '', warning: RETRY_MESSAGE };
  }
}

/** Reads each scanned page on the phone, the same way as a photo. */
async function readScannedPages(base64: string, onProgress?: (message: string) => void) {
  const pages = extractScannedPages(atob(base64), MAX_SCANNED_PAGES);
  const texts: string[] = [];

  for (const [index, page] of pages.entries()) {
    onProgress?.(`Reading page ${index + 1} of ${pages.length}`);
    const { text } = await withTemporaryImage(page, extractTextFromImage);
    texts.push(text);
  }

  return texts.filter(Boolean).join('\n\n');
}
