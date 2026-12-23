import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export type ShareableFile = { base64: string; fileName: string; mimeType: string; UTI: string };

/** Clears room for the file and returns where to write it before opening the share sheet. */
export async function prepareShareTarget(fileName: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing files is not available on this device.');
  }

  const target = `${FileSystem.cacheDirectory}${encodeURIComponent(fileName)}`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  return target;
}

export async function shareFile({ base64, fileName, mimeType, UTI }: ShareableFile) {
  const target = await prepareShareTarget(fileName);
  await FileSystem.writeAsStringAsync(target, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await Sharing.shareAsync(target, { dialogTitle: fileName, mimeType, UTI });
}

/** Android only: writes the file into a folder the user picks. False when they pick none. */
export async function saveFileToFolder({ base64, fileName, mimeType }: ShareableFile) {
  const { StorageAccessFramework: storage } = FileSystem;
  const permission = await storage.requestDirectoryPermissionsAsync(
    storage.getUriForDirectoryInRoot('Documents')
  );

  if (!permission.granted) {
    return false;
  }

  // Android adds the extension back from the file type.
  const uri = await storage.createFileAsync(
    permission.directoryUri,
    fileName.replace(/\.[^.]+$/, ''),
    mimeType
  );
  await storage.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  return true;
}

export function downloadOnWeb({
  base64,
  fileName,
  mimeType,
}: Pick<ShareableFile, 'base64' | 'fileName' | 'mimeType'>) {
  const link = document.createElement('a');
  link.href = `data:${mimeType};base64,${base64}`;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
