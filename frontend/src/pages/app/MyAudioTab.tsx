import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, type UserAudioListItem } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AccountAudioCard from '../../components/AccountAudioCard.js';
import AccountAudioTabPlayer from '../../components/AccountAudioTabPlayer.js';
import { readMlVolume, writeMlVolume } from '../../utils/mlVolumeStorage.js';

function streamUrlForItem(item: UserAudioListItem): string {
  return `/api/audio-assets/${item.id}/stream`;
}

/** Prefer finite `duration`; otherwise use buffered seekable end (streams / late metadata). */
function effectiveAudioDuration(a: HTMLAudioElement): number {
  const d = a.duration;
  if (Number.isFinite(d) && d > 0 && d !== Number.POSITIVE_INFINITY) return d;
  try {
    const s = a.seekable;
    for (let i = s.length - 1; i >= 0; i--) {
      const end = s.end(i);
      if (Number.isFinite(end) && end > 0) return end;
    }
  } catch {
    /* ignore */
  }
  return 0;
}

export default function MyAudioTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const [items, setItems] = useState<UserAudioListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  /** Native `<audio>` is 0…1; slider matches so thumb position = loudness. */
  const [volume, setVolume] = useState(() => Math.min(1, readMlVolume()));
  const [isMuted, setIsMuted] = useState(false);
  const volumeRef = useRef(volume);
  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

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

  useLayoutEffect(() => {
    if (loading) return;
    const a = audioRef.current;
    if (!a) return;
    a.volume = Math.min(1, volume);
  }, [volume, activeItemId, loading]);

  useEffect(() => {
    if (loading) return;
    const a = audioRef.current;
    if (!a) return;
    a.muted = isMuted;
  }, [isMuted, loading]);

  /** While `TabContentBlock` shows the loader, `<audio>` is not mounted — `[]` would miss listeners forever. */
  useEffect(() => {
    if (loading) return;
    const a = audioRef.current;
    if (!a) return;
    const bumpTime = () => setCurrentTime(a.currentTime);
    const bumpDuration = () => {
      setDuration(effectiveAudioDuration(a));
      a.volume = Math.min(1, volumeRef.current);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    a.addEventListener('timeupdate', bumpTime);
    a.addEventListener('loadedmetadata', bumpDuration);
    a.addEventListener('durationchange', bumpDuration);
    a.addEventListener('progress', bumpDuration);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onEnded);
    return () => {
      a.removeEventListener('timeupdate', bumpTime);
      a.removeEventListener('loadedmetadata', bumpDuration);
      a.removeEventListener('durationchange', bumpDuration);
      a.removeEventListener('progress', bumpDuration);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onEnded);
    };
  }, [loading]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a || !activeItemId) return;
    setDuration(effectiveAudioDuration(a));
  }, [activeItemId]);

  useEffect(() => {
    if (!activeItemId) return;
    if (!items.some((i) => i.id === activeItemId)) {
      const a = audioRef.current;
      if (a) {
        a.pause();
        a.removeAttribute('src');
        a.load();
      }
      setActiveItemId(null);
      setActiveFileName(null);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
    }
  }, [items, activeItemId]);

  const playTrack = useCallback(
    async (item: UserAudioListItem) => {
      const a = audioRef.current;
      if (!a) return;
      const url = streamUrlForItem(item);
      const same = activeItemId === item.id;

      if (same && !a.paused) {
        a.pause();
        setIsPlaying(false);
        return;
      }
      if (same && a.paused) {
        a.volume = Math.min(1, volume);
        try {
          await a.play();
          setIsPlaying(true);
        } catch {
          showToast(t('failedToLoadAudio'), 'error');
        }
        return;
      }

      a.src = url;
      a.volume = Math.min(1, volume);
      setActiveItemId(item.id);
      setActiveFileName(item.fileName);
      setCurrentTime(0);
      setDuration(0);
      try {
        await a.play();
        setIsPlaying(true);
        setDuration(effectiveAudioDuration(a));
      } catch {
        showToast(t('failedToLoadAudio'), 'error');
        setActiveItemId(null);
        setActiveFileName(null);
        setIsPlaying(false);
      }
    },
    [activeItemId, volume, showToast, t],
  );

  const onTogglePlay = useCallback(async () => {
    const a = audioRef.current;
    if (!a || !activeItemId) return;
    if (a.paused) {
      a.volume = Math.min(1, volume);
      try {
        await a.play();
        setIsPlaying(true);
      } catch {
        showToast(t('failedToLoadAudio'), 'error');
      }
    } else {
      a.pause();
      setIsPlaying(false);
    }
  }, [activeItemId, volume, showToast, t]);

  const onVolumeChange = useCallback((v: number) => {
    const next = Math.max(0, Math.min(1, v));
    setVolume(next);
    writeMlVolume(next);
    if (audioRef.current) audioRef.current.volume = next;
  }, []);

  const onMuteToggle = useCallback(() => {
    setIsMuted((m) => !m);
  }, []);

  const onSeek = useCallback((timeSec: number) => {
    const a = audioRef.current;
    if (!a) return;
    const maxT = effectiveAudioDuration(a);
    const t = maxT > 0 ? Math.min(Math.max(0, timeSec), maxT) : Math.max(0, timeSec);
    a.currentTime = t;
    setCurrentTime(a.currentTime);
  }, []);

  const hasTrack = Boolean(activeItemId);

  return (
    <TabContentBlock
      label="tabMyAudio"
      loading={loading}
      noData={!loading && items.length === 0 ? t('myAudioEmpty') : false}
      description={t('myAudioTabHint')}
    >
      <>
        <AccountAudioTabPlayer
          audioRef={audioRef}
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
        <div className="account-audio-list">
          {items.map((item) => (
            <AccountAudioCard
              key={item.id}
              item={item}
              usedInLabel={t('myAudioUsedIn')}
              isActive={activeItemId === item.id}
              isPlaying={isPlaying}
              onPlayClick={() => void playTrack(item)}
            />
          ))}
        </div>
      </>
    </TabContentBlock>
  );
}
