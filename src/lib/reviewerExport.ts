import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  buildReviewerDocx,
  buildReviewerHtml,
  getExportFileName,
  type ReviewerDocumentInput,
} from '@/lib/reviewerDocument';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Creates the real PDF or DOCX, then opens the share sheet (or prints/downloads on web). */
export async function exportReviewerFile(input: ReviewerDocumentInput) {
  if (input.questions.length === 0) {
    throw new Error('Generate questions before exporting this reviewer.');
  }

  const isPdf = input.settings.format === 'PDF';
  const fileName = getExportFileName(input.title, isPdf ? 'pdf' : 'docx');

  if (Platform.OS === 'web') {
    if (isPdf) {
      await printHtmlOnWeb(buildReviewerHtml(input));
    } else {
      downloadOnWeb(await buildReviewerDocx(input), fileName);
    }
    return fileName;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing files is not available on this device.');
  }

  const target = `${FileSystem.cacheDirectory}${encodeURIComponent(fileName)}`;
  await FileSystem.deleteAsync(target, { idempotent: true });

  if (isPdf) {
    const { uri } = await Print.printToFileAsync({ html: buildReviewerHtml(input) });
    await FileSystem.moveAsync({ from: uri, to: target });
  } else {
    await FileSystem.writeAsStringAsync(target, await buildReviewerDocx(input), {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  await Sharing.shareAsync(target, {
    dialogTitle: fileName,
    mimeType: isPdf ? 'application/pdf' : DOCX_MIME,
    UTI: isPdf ? 'com.adobe.pdf' : 'org.openxmlformats.wordprocessingml.document',
  });

  return fileName;
}

function printHtmlOnWeb(html: string) {
  return new Promise<void>((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 60_000);
      resolve();
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

function downloadOnWeb(base64: string, fileName: string) {
  const link = document.createElement('a');
  link.href = `data:${DOCX_MIME};base64,${base64}`;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
