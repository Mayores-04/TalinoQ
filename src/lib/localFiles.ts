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
