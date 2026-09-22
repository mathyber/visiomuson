import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, type UserAudioListItem } from '../../api/client.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import { isSupersededAudioLoad } from '../../audio/audioLoadAbort.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AccountAudioCard from '../../components/AccountAudioCard.js';
import AccountAudioTabPlayer from '../../components/AccountAudioTabPlayer.js';
import { readMlVolume, writeMlVolume } from '../../utils/mlVolumeStorage.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));
const RenameModal = lazy(() => import('../../components/RenameModal.js'));

function streamUrlForItem(item: UserAudioListItem): string {
  return `/api/audio-assets/${item.id}/stream`;
}

export default function MyAudioTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const [items, setItems] = useState<UserAudioListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const previewLoadGenRef = useRef(0);
  /** Same track: ignore extra play clicks while `loadUrl`+decode is in flight (`sourceType` is still `none`). */
  const loadingPreviewIdRef = useRef<string | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [volume, setVolume] = useState(() => Math.min(1, readMlVolume()));
  const [isMuted, setIsMuted] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserAudioListItem | null>(null);
  const [renameTarget, setRenameTarget] = useState<UserAudioListItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    const am = new AudioSourceManager();
    am.setVolume(Math.min(1, readMlVolume()));
    audioManagerRef.current = am;

    const sync = () => {
      const s = am.getState();
      setCurrentTime(s.currentTime);
      setDuration(s.duration);
      setIsPlaying(s.isPlaying);
    };

    am.on('statechange', sync);
    am.on('timeupdate', sync);
    am.on('ended', sync);

    return () => {
      am.destroy();
      audioManagerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().sourceType !== 'file') return;
    am.setVolume(isMuted ? 0 : Math.min(1, volume));
  }, [isMuted, volume]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.audioAssets.list();
      setItems(res.items);
    } catch {
      showToast(t('myAudioLoadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!activeItemId) return;
    if (!items.some((i) => i.id === activeItemId)) {
      void audioManagerRef.current?.stopAll();
      loadingPreviewIdRef.current = null;
      setActiveItemId(null);
      setActiveFileName(null);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
    }
  }, [items, activeItemId]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => items.some((i) => i.id === id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const playTrack = useCallback(
    async (item: UserAudioListItem) => {
      const am = audioManagerRef.current;
      if (!am) return;
      const url = streamUrlForItem(item);
      const same = activeItemId === item.id;
      const st = am.getState();

      if (same && st.isPlaying) {
        am.pause();
        return;
      }
      if (same && !st.isPlaying && st.sourceType === 'file') {
        am.setVolume(isMuted ? 0 : Math.min(1, volume));
        await am.unlockAudio();
        await am.play();
        return;
      }

      const previewLoadId = item.id;
      if (loadingPreviewIdRef.current === previewLoadId) {
        return;
      }
      loadingPreviewIdRef.current = previewLoadId;

      setActiveItemId(item.id);
      setActiveFileName(item.fileName);
      setCurrentTime(0);
      setDuration(0);
      const gen = ++previewLoadGenRef.current;
      setIsPreviewLoading(true);
      try {
        await am.unlockAudio();
        await am.loadUrl(url);
        am.setVolume(isMuted ? 0 : Math.min(1, volume));
        await am.play();
      } catch (e) {
        if (isSupersededAudioLoad(e)) return;
        showToast(t('failedToLoadAudio'), 'error');
        setActiveItemId(null);
        setActiveFileName(null);
        await am.stopAll();
      } finally {
        if (loadingPreviewIdRef.current === previewLoadId) {
          loadingPreviewIdRef.current = null;
        }
        if (gen === previewLoadGenRef.current) {
          setIsPreviewLoading(false);
        }
      }
    },
    [activeItemId, volume, isMuted, showToast, t],
  );

  const onTogglePlay = useCallback(() => {
    const run = async () => {
      const am = audioManagerRef.current;
      if (!am || !activeItemId) return;
      const st = am.getState();
      if (st.isPlaying) {
        am.pause();
        return;
      }
      if (st.sourceType !== 'file') return;
      am.setVolume(isMuted ? 0 : Math.min(1, volume));
      await am.unlockAudio();
      await am.play();
    };
    void run().catch(() => showToast(t('failedToLoadAudio'), 'error'));
  }, [activeItemId, volume, isMuted, showToast, t]);

  const onVolumeChange = useCallback((v: number) => {
    const next = Math.max(0, Math.min(1, v));
    setVolume(next);
    writeMlVolume(next);
    const am = audioManagerRef.current;
    if (am) am.setVolume(isMuted ? 0 : next);
  }, [isMuted]);

  const onMuteToggle = useCallback(() => {
    setIsMuted((m) => !m);
  }, []);

  const onSeek = useCallback((timeSec: number) => {
    audioManagerRef.current?.seek(timeSec);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.audioAssets.delete(deleteTarget.id);
      setItems((prev) => prev.filter((i) => i.id !== deleteTarget.id));
    } catch {
      showToast(t('myAudioDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }, [deleteTarget, showToast, t]);

  const handleRenameConfirm = useCallback(async (fileName: string) => {
    if (!renameTarget) return;
    const updated = await api.audioAssets.rename(renameTarget.id, fileName);
    setItems((prev) => prev.map((i) => (i.id === updated.id ? { ...i, fileName: updated.fileName } : i)));
    // The player header shows the name of whatever is loaded — keep it in sync if that's this track.
    setActiveFileName((prev) => (activeItemId === updated.id ? updated.fileName : prev));
    setRenameTarget(null);
  }, [renameTarget, activeItemId]);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((v) => !v);
    setSelectedIds(new Set());
  }, []);

  const toggleItemSelected = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => (prev.size === items.length ? new Set() : new Set(items.map((i) => i.id))));
  }, [items]);

  const handleBulkDeleteConfirm = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkDeleting(true);
    const failedIds: string[] = [];
    for (const id of ids) {
      try {
        await api.audioAssets.delete(id);
      } catch {
        failedIds.push(id);
      }
    }
    const failedSet = new Set(failedIds);
    setItems((prev) => prev.filter((i) => !ids.includes(i.id) || failedSet.has(i.id)));
    setSelectedIds(new Set(failedIds));
    if (failedIds.length > 0) {
      showToast(t('bulkDeleteSelectedFailed'), 'error');
    } else {
      setSelectionMode(false);
    }
    setBulkDeleting(false);
    setBulkDeleteOpen(false);
  }, [selectedIds, showToast, t]);

  const hasTrack = Boolean(activeItemId);

  return (
    <TabContentBlock
      label="tabMyAudio"
      loading={loading}
      noData={!loading && items.length === 0 ? t('myAudioEmpty') : false}
      description={t('myAudioTabHint')}
      onClickButton={items.length > 0 && !selectionMode ? toggleSelectionMode : undefined}
      buttonLabel={items.length > 0 && !selectionMode ? 'bulkSelectMode' : undefined}
    >
      <>
        <AccountAudioTabPlayer
          renderAudioElement={false}
          playbackDisabled={isPreviewLoading}
          activeFileName={activeFileName}
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          hasTrack={hasTrack}
          volume={volume}
          volumeRangeMax={1}
          isMuted={isMuted}
          onTogglePlay={onTogglePlay}
          onVolumeChange={onVolumeChange}
          onMuteToggle={onMuteToggle}
          onSeek={onSeek}
        />
        {selectionMode && (
          <div className="bulk-toolbar">
            <label className="bulk-select-all">
              <input
                type="checkbox"
                checked={items.length > 0 && selectedIds.size === items.length}
                onChange={toggleSelectAll}
              />
              {t('bulkSelectAll')}
            </label>
            <span className="bulk-selected-count">
              {t('bulkSelectedCount').replace('{count}', String(selectedIds.size))}
            </span>
            <div className="bulk-actions">
              <button type="button" className="btn" onClick={toggleSelectionMode}>
                {t('cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={selectedIds.size === 0}
                onClick={() => setBulkDeleteOpen(true)}
              >
                {t('bulkDeleteSelectedBtn').replace('{count}', String(selectedIds.size))}
              </button>
            </div>
          </div>
        )}
        <div className="account-audio-list">
          {items.map((item) => (
            <AccountAudioCard
              key={item.id}
              item={item}
              usedInLabel={t('myAudioUsedIn')}
              isActive={activeItemId === item.id}
              isPlaying={isPlaying}
              isBuffering={isPreviewLoading && activeItemId === item.id}
              onPlayClick={() => void playTrack(item)}
              onRenameClick={() => setRenameTarget(item)}
              onDeleteClick={() => setDeleteTarget(item)}
              selectionMode={selectionMode}
              selected={selectedIds.has(item.id)}
              onSelectToggle={() => toggleItemSelected(item.id)}
            />
          ))}
        </div>
      </>
      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('myAudioDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('myAudioDeleteWarning')}
              context={deleteTarget.fileName}
              confirmLabel={t('myAudioDeleteConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}
      {renameTarget && (
        <Suspense fallback={null}>
          <RenameModal
            title={t('myAudioRenameTitle')}
            initialName={renameTarget.fileName}
            errorFallback={t('myAudioRenameFailed')}
            onSave={handleRenameConfirm}
            onClose={() => setRenameTarget(null)}
          />
        </Suspense>
      )}
      {bulkDeleteOpen && (
        <Suspense fallback={null}>
          <Modal title={t('myAudioDeleteSelectedTitle')} onClose={() => { if (!bulkDeleting) setBulkDeleteOpen(false); }}>
            <DangerConfirmContent
              warning={t('myAudioDeleteSelectedWarning').replace('{count}', String(selectedIds.size))}
              confirmLabel={t('bulkDeleteSelectedBtn').replace('{count}', String(selectedIds.size))}
              cancelLabel={t('cancel')}
              confirmDisabled={bulkDeleting}
              onCancel={() => setBulkDeleteOpen(false)}
              onConfirm={() => void handleBulkDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}
