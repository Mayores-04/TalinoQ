import TextRecognition from '@react-native-ml-kit/text-recognition';
import JSZip from 'jszip';
import { NativeModules, Platform } from 'react-native';

import type { MaterialSourceType } from '@/lib/learningMaterials';
import { readFileAsBase64 } from '@/lib/localFiles';

export type OcrResult = {
  text: string;
  sourceType: MaterialSourceType;
  warning?: string;
};

export async function extractTextFromFile(input: {
  uri: string;
  fileName: string;
  mimeType?: string;
  sourceType?: MaterialSourceType;
}): Promise<OcrResult> {
  const sourceType = input.sourceType ?? detectSourceType(input.fileName, input.mimeType);

  if (sourceType === 'image') {
    return extractTextFromImage(input.uri);
  }

  if (sourceType === 'docx') {
    return extractTextFromDocx(input.uri);
  }

  if (sourceType === 'pdf') {
    return {
      text: '',
      sourceType,
      warning: 'PDF uploaded. TalinoQ will extract readable text after it is saved.',
    };
  }

  return {
    text: '',
    sourceType: 'unknown',
    warning: 'Unsupported file type. Please upload a PDF, DOCX, or image file.',
  };
}

export async function extractTextFromImage(uri: string): Promise<OcrResult> {
  if (Platform.OS === 'web' || !NativeModules.TextRecognition) {
    return {
      text: '',
      sourceType: 'image',
      warning:
        'Image saved. Reading text from images needs the installed TalinoQ app, not Expo Go or the web version.',
    };
  }

  try {
    const result = await TextRecognition.recognize(uri);
    const text = normalizeText(result?.text ?? '');

    return {
      text,
      sourceType: 'image',
      warning: text ? undefined : 'No readable text was found. You can edit it manually.',
    };
  } catch (error) {
    return {
      text: '',
      sourceType: 'image',
      warning:
        error instanceof Error
          ? error.message
          : 'OCR failed on this image. You can paste the text manually.',
    };
  }
}

export async function extractTextFromDocx(uri: string): Promise<OcrResult> {
  try {
    const data = await readFileAsBase64(uri);
    const zip = await JSZip.loadAsync(data, { base64: true });
    const documentXml = await zip.file('word/document.xml')?.async('string');

    if (!documentXml) {
      return {
        text: '',
        sourceType: 'docx',
        warning: 'Unable to read DOCX contents. Please paste or edit the text manually.',
      };
    }

    const text = normalizeText(stripDocxXml(documentXml));

    return {
      text,
      sourceType: 'docx',
      warning: text ? undefined : 'No readable text was found. You can edit it manually.',
    };
  } catch (error) {
    return {
      text: '',
      sourceType: 'docx',
      warning:
        error instanceof Error
          ? error.message
          : 'DOCX extraction failed. You can paste the text manually.',
    };
  }
}

function detectSourceType(fileName: string, mimeType?: string): MaterialSourceType {
  const normalizedMime = mimeType?.toLowerCase() ?? '';
  const normalizedName = fileName.toLowerCase();

  if (normalizedMime.includes('pdf') || normalizedName.endsWith('.pdf')) {
    return 'pdf';
  }

  if (
    normalizedMime.includes('wordprocessingml') ||
    normalizedName.endsWith('.docx') ||
    normalizedName.endsWith('.doc')
  ) {
    return 'docx';
  }

  if (normalizedMime.startsWith('image/') || /\.(jpg|jpeg|png|heic|heif)$/i.test(normalizedName)) {
    return 'image';
  }

  return 'unknown';
}

function stripDocxXml(xml: string) {
  // Word splits words across runs, so only paragraphs, breaks and tabs may add whitespace.
  return Array.from(
    xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<\/w:p>|<w:br\b[^>]*>|<w:tab\/>/g)
  )
    .map((match) => {
      if (match[1] !== undefined) return decodeXmlEntities(match[1]);
      return match[0] === '<w:tab/>' ? ' ' : '\n';
    })
    .join('');
}

function decodeXmlEntities(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function normalizeText(value: string) {
  return value
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}
