import { useT } from '../i18n/index.js';

interface Props {
  trackName: string;
  isMicActive: boolean;
  isRecording: boolean;
  recDurationMs: number;
}

function formatRecDuration(ms: number): string {
  if (ms <= 0) return '';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function Header({ trackName, isMicActive, isRecording, recDurationMs }: Props) {
  const { lang, setLang, t } = useT();

  const displayName = isMicActive ? t('microphone') : trackName;

  return (
    <header id="header">
      <span id="logo">MusicLights</span>
      {displayName && (
        <span id="track-name" title={displayName}>{displayName}</span>
      )}
      {isRecording && (
        <div id="rec-badge">
          <span id="rec-indicator" />
          <span>REC</span>
          {recDurationMs > 0 && <span id="rec-duration">{formatRecDuration(recDurationMs)}</span>}
        </div>
      )}
      <button
        className="lang-btn"
        onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}
        title="Switch language / Сменить язык"
      >
        {lang === 'en' ? 'RU' : 'EN'}
      </button>
    </header>
  );
}
