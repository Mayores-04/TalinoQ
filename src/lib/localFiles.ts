import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

async function readBlob(uri: string) {
  const response = await fetch(uri);

  if (!response.ok) {
    throw new Error('The selected file could not be read.');
  }

  return response.blob();
}

export async function readFileAsText(uri: string) {
  if (Platform.OS === 'web') {
    return (await readBlob(uri)).text();
  }

  return FileSystem.readAsStringAsync(uri);
}

export async function readFileAsBase64(uri: string) {
  if (Platform.OS !== 'web') {
    return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  }

  const blob = await readBlob(uri);

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/** Some readers only accept a file, so this keeps the JPEG on disk just while it is being read. */
export async function withTemporaryImage<T>(base64: string, read: (uri: string) => Promise<T>) {
  if (Platform.OS === 'web') {
    return read(`data:image/jpeg;base64,${base64}`);
  }

  const uri = `${FileSystem.cacheDirectory}scanned-page-${Date.now()}.jpg`;

  try {
    await FileSystem.writeAsStringAsync(uri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return await read(uri);
  } finally {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}

/** React Native uploads files by URI; browsers need the actual bytes. */
export async function appendFileToForm(
  form: FormData,
  field: string,
  file: { uri: string; name: string; type: string }
) {
  if (Platform.OS === 'web') {
    form.append(field, await readBlob(file.uri), file.name);
    return;
  }

  form.append(field, file as unknown as Blob);
}
