import { useCallback, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ImageLayerEditor from './ImageLayerEditor.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MAX_SIZES = [4096, 3072, 2560, 2048, 1536, 1024];

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
}

async function compressImageToLimit(file: File): Promise<{ file: File; compressed: boolean }> {
  if (file.size <= MAX_IMAGE_BYTES) return { file, compressed: false };
  const baseOptions = { maxSizeMB: 5, useWebWorker: true, maxIteration: 12, initialQuality: 0.92 };
  const tryCompress = async (fileType: string) => {
    let current = file;
    for (const maxWidthOrHeight of IMAGE_MAX_SIZES) {
      // eslint-disable-next-line no-await-in-loop
      current = await imageCompression(current, { ...baseOptions, maxWidthOrHeight, fileType });
      if (current.size <= MAX_IMAGE_BYTES) return current;
    }
    return current;
  };
  try {
    const webp = await tryCompress('image/webp');
    if (webp.size <= MAX_IMAGE_BYTES) return { file: webp, compressed: true };
  } catch { /* fall through */ }
  const png = await tryCompress('image/png');
  if (png.size <= MAX_IMAGE_BYTES) return { file: png, compressed: true };
  throw new Error('image_too_large');
}

export default function ImageLayerPanel({ activeLayer, commonProps, onLayerChange, onImageUpload }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const [showImageCompressedNote, setShowImageCompressedNote] = useState(false);
  const compressNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onImageFileInputChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    try {
      const result = await compressImageToLimit(file);
      if (result.compressed) {
        setShowImageCompressedNote(true);
        if (compressNoticeTimerRef.current !== null) clearTimeout(compressNoticeTimerRef.current);
        compressNoticeTimerRef.current = setTimeout(() => setShowImageCompressedNote(false), 2400);
      }
      await onImageUpload(activeLayer.id, result.file, file.name);
    } catch (err) {
      if (err instanceof Error && err.message === 'image_too_large') showToast(t('imageTooLarge'));
      else if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
      else showToast(t('imageCompressFailed'));
    }
  }, [activeLayer.id, onImageUpload, showToast, t]);

  return (
    <LayerEditorFrame
      specific={(
        <ImageLayerEditor
          activeLayer={activeLayer}
          onLayerChange={onLayerChange}
          onImageFileInputChange={onImageFileInputChange}
          showImageCompressedNote={showImageCompressedNote}
        />
      )}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
