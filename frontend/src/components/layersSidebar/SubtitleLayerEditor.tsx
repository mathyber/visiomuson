import { useRef, useState } from 'react';
import { ArrowRight, Plus, TriangleAlert, Upload, Wand2, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import LabeledToggle from '../LabeledToggle.js';
import ColorField from '../ColorField.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import type { SubtitleCue, SubtitleWord } from '@shared/renderUtils.js';
import { deriveEvenWordTiming } from '@shared/renderUtils.js';
import TextStyleControls from './TextStyleControls.js';
import { parseSubtitleFile, normalizeCues } from '../../layers/subtitleParse.js';
import { parseLrcFile } from '../../layers/lrcParse.js';
import { parseAssFile } from '../../layers/assParse.js';

interface Props {
  activeLayer: Layer;
  duration: number;
  timelineMode: boolean;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

const SUBTITLE_IMPORT_ACCEPT = '.srt,.vtt,.lrc,.ass,.ssa';
const DEFAULT_CUE_DURATION = 3;
const DEFAULT_KARAOKE_HIGHLIGHT_COLOR = '#ffd23f';

/** Re-tokenizes `cue.text` and merges by index with any existing `cue.words` (preserves timing
 *  across a typo fix); falls back to an even split when the token count no longer matches. */
function tokenizeCueWords(cue: SubtitleCue): SubtitleWord[] {
  const tokens = cue.text.split(/\s+/).filter(t => t.length > 0);
  if (cue.words && cue.words.length === tokens.length) {
    return cue.words.map((w, i) => ({ ...w, text: tokens[i]! }));
  }
  return deriveEvenWordTiming(cue);
}

function formatCueTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Keeps only digits plus a single ':' and a single '.', in that order — invalid characters are dropped as typed. */
function sanitizeCueTimeText(raw: string): string {
  let out = '';
  let hasColon = false;
  let hasDot = false;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === ':' && !hasColon && !hasDot) { out += ch; hasColon = true; }
    else if (ch === '.' && !hasDot) { out += ch; hasDot = true; }
  }
  return out.slice(0, 9);
}

/** Accepts `mm:ss(.ms)` (seconds 0-59) or a plain seconds number; anything else is rejected. */
function parseCueTime(raw: string): number | null {
  const trimmed = raw.trim();
  const mmss = /^(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/.exec(trimmed);
  if (mmss) {
    const minutes = parseInt(mmss[1], 10);
    const seconds = parseInt(mmss[2], 10);
    const frac = mmss[3] ? parseFloat(`0.${mmss[3]}`) : 0;
    return minutes * 60 + seconds + frac;
  }
  const plain = /^\d+(?:\.\d{1,3})?$/.exec(trimmed);
  return plain ? parseFloat(trimmed) : null;
}

function CueTimeInput({ value, onCommit }: { value: number; onCommit: (next: number) => void }) {
  const [text, setText] = useState(() => formatCueTime(value));
  return (
    <input
      type="text"
      inputMode="decimal"
      maxLength={9}
      className="subtitle-cue-time-input"
      value={text}
      onFocus={() => setText(formatCueTime(value))}
      onChange={e => setText(sanitizeCueTimeText(e.target.value))}
      onBlur={() => {
        const parsed = parseCueTime(text);
        if (parsed == null) { setText(formatCueTime(value)); return; }
        onCommit(Math.max(0, parsed));
      }}
    />
  );
}

export default function SubtitleLayerEditor({ activeLayer, duration, timelineMode, onLayerChange }: Props) {
  const { t } = useT();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importNotice, setImportNotice] = useState<{ text: string; tone: 'warning' | 'danger' } | null>(null);
  const cues = activeLayer.cues ?? [];

  const commitCues = (next: SubtitleCue[]) => {
    onLayerChange(activeLayer.id, { cues: normalizeCues(next).cues, subtitleSource: 'manual' });
  };

  const handleAddCue = () => {
    const last = cues[cues.length - 1];
    const startTime = last ? last.endTime : 0;
    const endTime = startTime + DEFAULT_CUE_DURATION;
    commitCues([...cues, { id: crypto.randomUUID(), startTime, endTime, text: '' }]);
  };

  const handleDeleteCue = (idx: number) => commitCues(cues.filter((_, i) => i !== idx));

  const handleCueChange = (idx: number, patch: Partial<SubtitleCue>) => {
    commitCues(cues.map((c, i) => i === idx ? { ...c, ...patch } : c));
  };

  /** Commits word `wordIdx`'s new start time; every word's `endTime` is derived (next word's
   *  start, last word's = cue.endTime), so a "tap to the beat" edit only ever sets a start. */
  const handleWordStartChange = (cueIdx: number, wordIdx: number, newStart: number) => {
    const cue = cues[cueIdx];
    if (!cue) return;
    const updatedStarts = tokenizeCueWords(cue).map((w, i) => i === wordIdx ? { ...w, startTime: newStart } : w);
    const words: SubtitleWord[] = updatedStarts.map((w, i) => ({
      text: w.text,
      startTime: w.startTime,
      endTime: i < updatedStarts.length - 1 ? updatedStarts[i + 1]!.startTime : cue.endTime,
    }));
    handleCueChange(cueIdx, { words });
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImportNotice(null);
    const content = await file.text();
    const ext = file.name.split('.').pop()?.toLowerCase();
    const { cues: parsed, warnings } =
      ext === 'lrc' ? parseLrcFile(content) :
      ext === 'ass' || ext === 'ssa' ? parseAssFile(content) :
      parseSubtitleFile(content);
    onLayerChange(activeLayer.id, { cues: parsed, subtitleSource: 'import' });
    if (parsed.length === 0) setImportNotice({ text: t('subtitleImportEmpty'), tone: 'danger' });
    else if (warnings.length > 0) setImportNotice({ text: `${t('subtitleImportedWithWarnings')} (${warnings.length})`, tone: 'warning' });
  };

  return (
    <>
      <TextStyleControls activeLayer={activeLayer} onLayerChange={onLayerChange} />
      <SidebarSection title={t('subtitleKaraoke')}>
        <LabeledToggle
          label={t('subtitleKaraokeEnable')}
          checked={!!activeLayer.karaokeEnabled}
          onChange={v => onLayerChange(activeLayer.id, { karaokeEnabled: v })}
        />
        {activeLayer.karaokeEnabled && (
          <ColorField
            label={t('subtitleKaraokeHighlightColor')}
            value={activeLayer.karaokeHighlightColor ?? DEFAULT_KARAOKE_HIGHLIGHT_COLOR}
            onChange={hex => onLayerChange(activeLayer.id, { karaokeHighlightColor: hex })}
          />
        )}
      </SidebarSection>
      <SidebarSection title={t('subtitleCues')} actions={
        <div className="sb-section-actions">
          <button className="sb-reset-btn btn-icon" title={t('subtitleImport')} onClick={() => fileInputRef.current?.click()}>
            <Upload size={13} />
          </button>
          <button className="sb-reset-btn btn-icon" title={t('subtitleAddCue')} onClick={handleAddCue}>
            <Plus size={13} />
          </button>
        </div>
      }>
        <input
          ref={fileInputRef}
          type="file"
          accept={SUBTITLE_IMPORT_ACCEPT}
          style={{ display: 'none' }}
          onChange={e => { void handleImportFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        {!timelineMode && <div className="subtitle-cue-notice subtitle-cue-notice--warning">{t('subtitleTimelineModeHint')}</div>}
        {importNotice && <div className={`subtitle-cue-notice subtitle-cue-notice--${importNotice.tone}`}>{importNotice.text}</div>}
        {cues.length === 0 && <div className="subtitle-cue-notice">{t('subtitleNoCues')}</div>}
        <div className="subtitle-cue-list">
          {cues.map((cue, idx) => ({ cue, idx })).reverse().map(({ cue, idx }) => {
            const outOfRange = duration > 0 && cue.endTime > duration;
            return (
            <div className="subtitle-cue-row" key={cue.id ?? idx}>
              <div className="subtitle-cue-row-header">
                <span className="subtitle-cue-index">{idx + 1}</span>
                <div className="subtitle-cue-times">
                  <CueTimeInput value={cue.startTime} onCommit={v => handleCueChange(idx, { startTime: v })} />
                  <ArrowRight size={11} className="subtitle-cue-arrow" />
                  <CueTimeInput value={cue.endTime} onCommit={v => handleCueChange(idx, { endTime: v })} />
                </div>
                {outOfRange && (
                  <span className="subtitle-cue-warning" title={t('subtitleCueOutOfRange')}>
                    <TriangleAlert size={13} />
                  </span>
                )}
                <button className="layer-remove subtitle-cue-delete" title={t('subtitleDeleteCue')} onClick={() => handleDeleteCue(idx)}>
                  <X size={13} />
                </button>
              </div>
              <textarea
                rows={2}
                className="sb-textarea subtitle-cue-text"
                placeholder={t('textContent')}
                value={cue.text}
                onChange={e => handleCueChange(idx, { text: e.target.value })}
              />
              {activeLayer.karaokeEnabled && cue.text.trim().length > 0 && (
                <div className="subtitle-cue-words">
                  <div className="subtitle-cue-words-header">
                    <span className="subtitle-cue-words-label">{t('subtitleKaraokeWords')}</span>
                    <button
                      className="sb-reset-btn btn-icon"
                      title={t('subtitleKaraokeAutoSplit')}
                      onClick={() => handleCueChange(idx, { words: deriveEvenWordTiming(cue) })}
                    >
                      <Wand2 size={12} />
                    </button>
                  </div>
                  {tokenizeCueWords(cue).map((word, wIdx) => (
                    <div className="subtitle-cue-word-row" key={wIdx}>
                      <span className="subtitle-cue-word-text">{word.text}</span>
                      <CueTimeInput value={word.startTime} onCommit={v => handleWordStartChange(idx, wIdx, v)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            );
          })}
        </div>
      </SidebarSection>
    </>
  );
}
