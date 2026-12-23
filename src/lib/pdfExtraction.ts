import { firebaseAuth } from '@/lib/firebase';
import { readFileAsBase64 } from '@/lib/localFiles';
import { fetchWithTimeout } from '@/lib/networkService';

export type PdfExtractionResult = {
  text: string;
  warning?: string;
};

const SCANNED_PDF_MESSAGE =
  'The PDF is saved, but it has no selectable text, so it may be a scan. Take photos of the pages instead and TalinoQ can read those.';
const RETRY_MESSAGE =
  'The PDF is saved, but its text could not be read right now. Check your connection, then upload it again.';

/** Sends the PDF to the AI proxy, because phones have no built-in PDF text reader. */
export async function extractPdfText(uri: string): Promise<PdfExtractionResult> {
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
    const text = payload.text?.trim() ?? '';

    return { text, warning: text ? undefined : SCANNED_PDF_MESSAGE };
  } catch {
    // The file itself can still be saved, so report this as a warning.
    return { text: '', warning: RETRY_MESSAGE };
  }
}
