import {
  startOfflineRender,
  type OfflineRenderProgress,
  type OfflineRenderSettings,
} from './OfflineRenderer.js';

type BrowserRenderPayload = {
  audioBase64: string;
  audioName: string;
  audioType: string;
  outputFileName: string;
  settings: OfflineRenderSettings;
};

type BrowserRenderProgress = OfflineRenderProgress & {
  message?: string;
};

declare global {
  interface Window {
    runVisiomusonBrowserRender?: (payload: BrowserRenderPayload) => Promise<void>;
    cancelVisiomusonBrowserRender?: () => void;
    __VISIOMUSON_BROWSER_RENDER_PROGRESS__?: BrowserRenderProgress;
  }
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

window.runVisiomusonBrowserRender = async (payload: BrowserRenderPayload) => {
  const bytes = base64ToBytes(payload.audioBase64);
  const audioBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const file = new File([audioBuffer], payload.audioName || 'audio', {
    type: payload.audioType || 'application/octet-stream',
  });

  window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ = {
    framesEncoded: 0,
    totalFrames: 0,
    phase: 'preparing',
  };

  await new Promise<void>((resolve, reject) => {
    void startOfflineRender(
      file,
      {
        ...payload.settings,
        outputFileName: payload.outputFileName,
        userOutputHandle: null,
        userOutputName: undefined,
      },
      {
        onProgress: (progress) => {
          window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ = progress;
        },
        onComplete: (result) => {
          if (result.kind !== 'download') {
            reject(new Error(`Unexpected browser render result: ${result.kind}`));
            return;
          }

          const ext = result.mime === 'video/webm' ? 'webm' : 'mp4';
          const url = URL.createObjectURL(result.blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = payload.outputFileName.replace(/\.[^.]+$/, `.${ext}`);
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          resolve();
        },
        onError: (message) => {
          window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ = {
            ...(window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ ?? {
              framesEncoded: 0,
              totalFrames: 0,
              phase: 'preparing',
            }),
            message,
          };
          reject(new Error(message));
        },
        onCancelled: () => {
          reject(new Error('cancelled'));
        },
        onWarning: (message) => {
          window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ = {
            ...(window.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ ?? {
              framesEncoded: 0,
              totalFrames: 0,
              phase: 'preparing',
            }),
            message,
          };
        },
      },
    ).then((handle) => {
      window.cancelVisiomusonBrowserRender = () => handle.cancel();
    }).catch((err) => {
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
};
