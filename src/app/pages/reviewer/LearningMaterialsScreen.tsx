import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  PanResponder,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowRight,
  Camera,
  FileUp,
  Image as ImageIcon,
  Link2,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import {
  deleteLearningMaterial,
  saveLearningMaterialFileRecord,
  saveLearningMaterialLink,
  subscribeToLearningMaterials,
  type FileMaterialKind,
  type MaterialPreview,
} from '../../../lib/learningMaterials';
import { showAlert } from '@/lib/dialogs';
import { getErrorMessage } from '@/lib/errorMessages';
import {
  extractPickedMaterialText,
  formatFileSize,
  SUPPORTED_MATERIAL_TYPES,
} from '@/lib/materialExtraction';
import { FlowHeader } from './reviewerCommon';
import { styles } from './reviewerStyles';

/** Keeps text sharp for reading while large phone photos stay under the upload limit. */
const PHOTO_QUALITY = 0.7;

export default function LearningMaterialsScreen({
  libraryId,
  libraryName,
  onBack,
  onMaterialRemoved,
  onMaterialSaved,
  onNext,
  selectedIds,
}: {
  libraryId?: string | null;
  libraryName?: string | null;
  onBack: () => void;
  onMaterialRemoved?: (materialId: string) => void;
  onMaterialSaved?: (materialId: string) => void;
  onNext: () => void;
  selectedIds: string[];
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedMaterials, setSavedMaterials] = useState<MaterialPreview[]>([]);
  const [pendingMaterials, setPendingMaterials] = useState<MaterialPreview[]>([]);
  const materials = [...pendingMaterials, ...savedMaterials];

  useEffect(() => {
    return subscribeToLearningMaterials(libraryId ?? null, setSavedMaterials);
  }, [libraryId]);

  const pushMaterial = (item: MaterialPreview) => {
    setPendingMaterials((current) => [item, ...current]);
  };

  const updateMaterial = (id: string, updates: Partial<MaterialPreview>) => {
    setPendingMaterials((current) =>
      current.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const dropPendingMaterial = (id: string) => {
    setPendingMaterials((current) => current.filter((item) => item.id !== id));
  };

  const removeMaterial = (item: MaterialPreview) => {
    if (item.status === 'Failed' && pendingMaterials.includes(item)) {
      dropPendingMaterial(item.id);
      return;
    }

    if (pendingMaterials.includes(item)) {
      showAlert('Upload in progress', 'Wait until this material finishes uploading.');
      return;
    }

    showAlert('Delete material?', `${item.title} will be deleted from your account.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteMaterial(item) },
    ]);
  };

  const deleteMaterial = async (item: MaterialPreview) => {
    try {
      await deleteLearningMaterial(item.id);
      onMaterialRemoved?.(item.id);
    } catch (error) {
      showAlert('Remove failed', getErrorMessage(error));
    }
  };

  const uploadAsset = async ({
    uri,
    fileName,
    contentType,
    kind,
    title,
    subtitle,
    fileSize,
  }: {
    uri: string;
    fileName: string;
    contentType?: string;
    kind: FileMaterialKind;
    title: string;
    subtitle: string;
    fileSize?: number;
  }) => {
    const id = `${kind}-${Date.now()}`;
    pushMaterial({ id, kind, title, subtitle, status: 'Uploading', uri });
    setBusy(true);
    try {
      const extraction = await extractPickedMaterialText(
        { uri, name: fileName, mimeType: contentType, size: fileSize },
        (message) => updateMaterial(id, { subtitle: message })
      );
      updateMaterial(id, {
        status: extraction.extractedText ? 'Processing' : 'Uploading',
        subtitle: 'Reading material',
      });
      const savedMaterial = await saveLearningMaterialFileRecord({
        kind,
        title,
        fileName,
        localUri: uri,
        contentType,
        fileSize,
        extractedText: extraction.extractedText,
        libraryId,
        libraryName,
      });
      // From here the saved list shows it, with its real ID.
      onMaterialSaved?.(savedMaterial.id);
      dropPendingMaterial(id);
      showAlert(
        'Material added',
        extraction.extractedText
          ? 'Your learning material is saved and readable by TalinoQ AI.'
          : extraction.extractionMessage
      );
    } catch (error) {
      updateMaterial(id, { status: 'Failed', subtitle: 'Upload failed' });
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const pickDocument = async () => {
    try {
      const result: any = await DocumentPicker.getDocumentAsync({
        type: SUPPORTED_MATERIAL_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result?.canceled || result?.type === 'cancel') {
        return;
      }

      const asset = result?.assets?.[0] ?? result;
      if (!asset?.uri) {
        throw new Error('No document was selected');
      }

      await uploadAsset({
        uri: asset.uri,
        fileName: asset.name ?? 'document',
        contentType: asset.mimeType,
        fileSize: asset.size,
        kind: 'document',
        title: asset.name ?? 'Document',
        subtitle: 'Document preview',
      });
    } catch (error) {
      showAlert('Document upload failed', getErrorMessage(error));
    }
  };

  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showAlert('Permission needed', 'Allow photo library access to attach an image.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: PHOTO_QUALITY,
      });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];
      await uploadAsset({
        uri: asset.uri,
        fileName: asset.fileName ?? `image-${Date.now()}.jpg`,
        contentType: asset.mimeType,
        fileSize: asset.fileSize,
        kind: 'image',
        title: getPhotoTitle('Photo'),
        subtitle: 'Gallery preview',
      });
    } catch (error) {
      showAlert('Image upload failed', getErrorMessage(error));
    }
  };

  const openCamera = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        showAlert('Permission needed', 'Allow camera access to scan a document.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: PHOTO_QUALITY,
      });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];
      await uploadAsset({
        uri: asset.uri,
        fileName: asset.fileName ?? `camera-${Date.now()}.jpg`,
        contentType: asset.mimeType,
        fileSize: asset.fileSize,
        kind: 'camera',
        title: getPhotoTitle('Camera photo'),
        subtitle: 'Camera preview',
      });
    } catch (error) {
      showAlert('Camera upload failed', getErrorMessage(error));
    }
  };

  const saveLink = async () => {
    const trimmedUrl = linkUrl.trim();
    const trimmedTitle = linkTitle.trim();

    if (!trimmedUrl) {
      showAlert('Missing link', 'Paste a learning material link first.');
      return;
    }

    setBusy(true);
    try {
      const savedMaterial = await saveLearningMaterialLink(
        trimmedTitle || trimmedUrl,
        trimmedUrl,
        libraryId,
        libraryName
      );
      onMaterialSaved?.(savedMaterial.id);
      showAlert('Link saved', 'Your learning material link was added to the library.');
      setLinkTitle('');
      setLinkUrl('');
      setLinkOpen(false);
    } catch (error) {
      showAlert('Link save failed', getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <FlowHeader
        title="Learning Materials"
        subtitle="Add what you want to study"
        step={2}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.setupContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.setupTitle}>Add your notes and files</Text>
        <Text style={styles.setupCopy}>
          TalinoQ writes questions from the text it reads here. You can add more than one.
        </Text>

        <View style={styles.materialsGrid}>
          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={pickDocument}
            style={styles.materialsActionCard}>
            <View style={styles.materialsActionIcon}>
              <FileUp size={18} color="#004f4c" />
            </View>
            <Text style={styles.materialsActionTitle}>Upload Document</Text>
            <Text style={styles.materialsActionCopy}>PDF, DOCX or TXT, up to 10 MB.</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={openCamera}
            style={[styles.materialsActionCard, styles.materialsActionCardAccent]}>
            <View style={[styles.materialsActionIcon, styles.materialsActionIconAccent]}>
              <Camera size={18} color="#ffffff" />
            </View>
            <Text style={[styles.materialsActionTitle, styles.materialsActionTitleAccent]}>
              Use Camera
            </Text>
            <Text style={[styles.materialsActionCopy, styles.materialsActionCopyAccent]}>
              Take a photo of a page or the board.
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={pickImage}
            style={styles.materialsActionCard}>
            <View style={styles.materialsActionIcon}>
              <ImageIcon size={18} color="#004f4c" />
            </View>
            <Text style={styles.materialsActionTitle}>Upload Image</Text>
            <Text style={styles.materialsActionCopy}>
              Pick a photo or screenshot of your notes.
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: linkOpen }}
            activeOpacity={0.88}
            disabled={busy}
            onPress={() => setLinkOpen((current) => !current)}
            style={styles.materialsActionCard}>
            <View style={styles.materialsActionIcon}>
              <Link2 size={18} color="#004f4c" />
            </View>
            <Text style={styles.materialsActionTitle}>Save Link</Text>
            <Text style={styles.materialsActionCopy}>
              For reference only. TalinoQ cannot read web pages yet.
            </Text>
          </TouchableOpacity>
        </View>

        {linkOpen ? (
          <View style={styles.linkCard}>
            <Text style={styles.sectionTitle}>Link Details</Text>
            <TextInput
              value={linkTitle}
              onChangeText={setLinkTitle}
              placeholder="Link title or label"
              placeholderTextColor="#94a3b8"
              style={[styles.input, { marginTop: 12 }]}
            />
            <TextInput
              autoCapitalize="none"
              keyboardType="url"
              value={linkUrl}
              onChangeText={setLinkUrl}
              placeholder="Paste URL here"
              placeholderTextColor="#94a3b8"
              style={[styles.input, { marginTop: 10 }]}
            />

            <View style={styles.linkActionsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={busy}
                onPress={saveLink}
                style={[styles.linkButton, { flex: 1 }]}>
                <Sparkles size={15} color="#ffffff" />
                <Text style={styles.linkButtonText}>Save Link</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  setLinkTitle('');
                  setLinkUrl('');
                  setLinkOpen(false);
                }}
                style={[styles.linkButton, styles.linkButtonSecondary]}>
                <Text style={styles.linkButtonTextSecondary}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <View style={styles.materialsPreviewCard}>
          <View style={styles.materialsPreviewHeader}>
            <Text style={styles.sectionTitle}>Your Materials</Text>
            <Text style={styles.materialsPreviewCount}>{selectedIds.length} attached</Text>
          </View>

          {materials.length === 0 ? (
            <View style={styles.materialsPreviewEmpty}>
              <Text style={styles.materialsPreviewEmptyText}>
                No materials yet. Upload a file or take a photo above. You can also continue without
                one, and TalinoQ will use your subject.
              </Text>
            </View>
          ) : (
            <View style={styles.materialsPreviewList}>
              {materials.map((item) => (
                <SwipeableMaterialPreview
                  key={item.id}
                  item={item}
                  attached={selectedIds.includes(item.id)}
                  pending={pendingMaterials.includes(item)}
                  onToggleAttached={
                    pendingMaterials.includes(item)
                      ? undefined
                      : () =>
                          selectedIds.includes(item.id)
                            ? onMaterialRemoved?.(item.id)
                            : onMaterialSaved?.(item.id)
                  }
                  onRemove={() => removeMaterial(item)}
                />
              ))}
            </View>
          )}
        </View>

        {busy ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color="#004f4c" />
            <Text style={styles.busyText}>Saving your material...</Text>
          </View>
        ) : null}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          activeOpacity={0.86}
          disabled={busy}
          onPress={onNext}
          style={[styles.primaryButton, busy && styles.disabledButton]}>
          <Text style={styles.primaryButtonText}>
            {selectedIds.length > 0 || busy
              ? 'Next: Choose Questions'
              : 'Continue Without Materials'}
          </Text>
          <ArrowRight size={16} color="#ffffff" />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function getPhotoTitle(label: string) {
  const time = new Date().toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return `${label}, ${time}`;
}

function getMaterialDetails(item: MaterialPreview) {
  if (item.kind === 'link') {
    return item.url ?? 'Link';
  }

  const size = item.fileSize ? `${formatFileSize(item.fileSize)} - ` : '';
  return `${size}${item.extractedText ? 'Text found' : 'No readable text'}`;
}

function SwipeableMaterialPreview({
  attached,
  item,
  onRemove,
  onToggleAttached,
  pending,
}: {
  attached: boolean;
  item: MaterialPreview;
  pending: boolean;
  onToggleAttached?: () => void;
  onRemove: () => void;
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const lastX = useRef(0);

  const open = () => {
    lastX.current = -92;
    Animated.spring(translateX, {
      friction: 8,
      tension: 90,
      toValue: lastX.current,
      useNativeDriver: true,
    }).start();
  };

  const close = () => {
    lastX.current = 0;
    Animated.spring(translateX, {
      friction: 8,
      tension: 90,
      toValue: 0,
      useNativeDriver: true,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (_, gesture) => {
        translateX.setValue(Math.min(0, Math.max(-104, lastX.current + gesture.dx)));
      },
      onPanResponderRelease: (_, gesture) => {
        const nextX = lastX.current + gesture.dx;

        if (nextX < -46 || gesture.vx < -0.65) {
          open();
          return;
        }

        close();
      },
      onPanResponderTerminate: close,
    })
  ).current;

  return (
    <View style={styles.materialsSwipeWrap}>
      <TouchableOpacity
        activeOpacity={0.84}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${item.title}`}
        onPress={onRemove}
        style={styles.materialsDeleteAction}>
        <Trash2 size={18} color="#ffffff" />
        <Text style={styles.materialsDeleteText}>Remove</Text>
      </TouchableOpacity>

      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.materialsPreviewItem, { transform: [{ translateX }] }]}>
        {item.kind === 'image' || item.kind === 'camera' ? (
          item.previewUri ? (
            <Image source={{ uri: item.previewUri }} style={styles.materialsPreviewThumb} />
          ) : (
            <View style={styles.materialsPreviewIconWrap}>
              <ImageIcon size={18} color="#004f4c" />
            </View>
          )
        ) : (
          <View style={styles.materialsPreviewIconWrap}>
            {item.kind === 'link' ? (
              <Link2 size={18} color="#004f4c" />
            ) : (
              <FileUp size={18} color="#004f4c" />
            )}
          </View>
        )}

        <View style={styles.materialsPreviewBody}>
          <Text style={styles.materialsPreviewTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.materialsPreviewMeta} numberOfLines={2}>
            {pending ? item.subtitle : getMaterialDetails(item)}
          </Text>
        </View>

        {onToggleAttached ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: attached }}
            accessibilityLabel={`${attached ? 'Detach' : 'Attach'} ${item.title}`}
            hitSlop={10}
            onPress={onToggleAttached}
            style={[
              styles.materialsPreviewStatus,
              attached
                ? styles.materialsPreviewStatusSaved
                : styles.materialsPreviewStatusUploading,
            ]}>
            <Text style={styles.materialsPreviewStatusText}>
              {attached ? 'Attached' : 'Attach'}
            </Text>
          </TouchableOpacity>
        ) : (
          <View
            style={[
              styles.materialsPreviewStatus,
              (item.status === 'Saved' || item.status === 'Ready') &&
                styles.materialsPreviewStatusSaved,
              (item.status === 'Uploading' || item.status === 'Processing') &&
                styles.materialsPreviewStatusUploading,
              item.status === 'Failed' && styles.materialsPreviewStatusFailed,
            ]}>
            <Text
              style={[
                styles.materialsPreviewStatusText,
                item.status === 'Failed' && styles.materialsPreviewStatusTextFailed,
              ]}>
              {item.status}
            </Text>
          </View>
        )}
      </Animated.View>
    </View>
  );
}
