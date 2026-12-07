import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type ReceiptSource = 'camera' | 'library' | 'pdf';

/** A file chosen on the device, ready to go into FormData. */
export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
  /** Web only: the browser File object */
  file?: File;
}

export const MAX_RECEIPT_MB = 10;

/** Opens the camera, the photo library or a file picker. Returns null if cancelled or not allowed. */
export async function pickReceipt(source: ReceiptSource): Promise<PickedFile | null> {
  if (source === 'pdf') {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
    const a = r.canceled ? null : r.assets[0];
    return a ? { uri: a.uri, name: a.name, mimeType: a.mimeType ?? 'application/pdf', file: a.file } : null;
  }
  if (Platform.OS !== 'web') {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error(source === 'camera' ? 'Allow camera access in Settings to photograph receipts' : 'Allow photo access in Settings to attach receipts');
  }
  // Quality 0.6 keeps a phone photo of a bill around 300–800 KB and still readable
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const mimeType = a.mimeType ?? 'image/jpeg';
  return { uri: a.uri, name: a.fileName ?? `receipt-${Date.now()}.${mimeType.split('/')[1] ?? 'jpg'}`, mimeType, file: a.file };
}

/** FormData for the upload endpoint, built the way each platform's fetch expects. */
export async function receiptForm(f: PickedFile, paymentId?: string) {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = f.file ?? (await (await fetch(f.uri)).blob());
    form.append('file', blob, f.name);
  } else {
    // React Native's FormData takes { uri, name, type } and streams the file
    form.append('file', { uri: f.uri, name: f.name, type: f.mimeType } as unknown as Blob);
  }
  if (paymentId) form.append('paymentId', paymentId);
  return form;
}
