import { appendFileToForm } from '@/lib/localFiles';
import { fetchWithTimeout } from '@/lib/networkService';

export type CloudinaryUploadResourceType = 'image' | 'video' | 'raw';

export type CloudinaryUploadResult = {
  bytes?: number;
  format?: string;
  originalFilename?: string;
  publicId: string;
  resourceType: CloudinaryUploadResourceType;
  secureUrl: string;
};

const fallbackCloudName = 'dqqcdkx83';
const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() || fallbackCloudName;
const uploadPreset =
  process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() || 'TalinoQ_Unsigned_upload_preset';

function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function readNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function getResourceType(value: unknown): CloudinaryUploadResourceType {
  return value === 'video' || value === 'raw' ? value : 'image';
}

function getCloudinaryErrorMessage(payload: unknown) {
  const message = readString((payload as { error?: { message?: unknown } } | null)?.error?.message);

  if (/file size too large/i.test(message)) {
    return 'This file is too large. Please upload a file smaller than 10 MB.';
  }

  console.warn(`Cloudinary upload failed: ${message}`);
  return 'The file could not be uploaded right now. Please try again in a moment.';
}

export async function uploadLearningMaterialToCloudinary({
  contentType,
  fileName,
  folder,
  uri,
}: {
  contentType?: string;
  fileName: string;
  folder: string;
  uri: string;
}) {
  const formData = new FormData();

  await appendFileToForm(formData, 'file', {
    name: fileName,
    type: contentType ?? 'application/octet-stream',
    uri,
  });
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', folder);

  const response = await fetchWithTimeout(
    `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
    {
      body: formData,
      method: 'POST',
    },
    120_000
  );

  const payload = (await response.json()) as Record<string, unknown>;

  if (!response.ok) {
    throw new Error(getCloudinaryErrorMessage(payload));
  }

  const secureUrl = readString(payload.secure_url);
  const publicId = readString(payload.public_id);

  if (!secureUrl || !publicId) {
    throw new Error('Cloudinary upload succeeded but did not return a usable file URL.');
  }

  return {
    bytes: readNumber(payload.bytes),
    format: readString(payload.format) || undefined,
    originalFilename: readString(payload.original_filename) || fileName,
    publicId,
    resourceType: getResourceType(payload.resource_type),
    secureUrl,
  } satisfies CloudinaryUploadResult;
}
