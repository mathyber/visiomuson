import { useCallback } from 'react';
import type { Layer } from '../api/client.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

type UploadImageFn = (projectId: string, file: File) => Promise<{ imageUrl: string; imageName: string }>;

export function useInlineImageUpload(uploadImage: UploadImageFn) {
  const dataUrlToFile = useCallback(async (dataUrl: string, name: string) => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || 'application/octet-stream' });
  }, []);

  return useCallback(async (projectId: string, layersInput: Layer[]) => {
    let changed = false;
    const next: Layer[] = [];
    for (const layer of layersInput) {
      const url = layer.imageParams?.imageDataUrl as string | undefined;
      if (resolveGeneratorType(layer) !== 'image' || !url) {
        next.push(layer);
        continue;
      }
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        next.push(layer);
        continue;
      }
      const fileName = (layer.imageParams?.imageName as string | undefined) ?? `image-${layer.id}.png`;
      const file = await dataUrlToFile(url, fileName);
      const uploaded = await uploadImage(projectId, file);
      next.push({
        ...layer,
        imageParams: {
          ...layer.imageParams,
          imageDataUrl: uploaded.imageUrl,
          imageName: uploaded.imageName ?? layer.imageParams?.imageName,
        },
      });
      changed = true;
    }
    return { layers: next, changed };
  }, [dataUrlToFile, uploadImage]);
}
