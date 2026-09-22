import { Link } from 'react-router-dom';
import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import type { UserAudioListItem } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { formatDateTime } from '../utils/formatDateTime.js';

export type AccountAudioCardProps = {
  item: UserAudioListItem;
  usedInLabel: string;
  isActive: boolean;
  isPlaying: boolean;
  /** Fetch + decode in progress for this row (Web Audio). */
  isBuffering?: boolean;
  onPlayClick: () => void;
  onRenameClick: () => void;
  onDeleteClick: () => void;
  /** When true, the rename/delete buttons are replaced by a selection checkbox. */
  selectionMode?: boolean;
  selected?: boolean;
  onSelectToggle?: () => void;
};

export default function AccountAudioCard({
  item,
  usedInLabel,
  isActive,
  isPlaying,
  isBuffering = false,
  onPlayClick,
  onRenameClick,
  onDeleteClick,
  selectionMode = false,
  selected = false,
  onSelectToggle,
}: AccountAudioCardProps) {
  const { t } = useT();
  const ids = item.linkedProjectIds;
  const names = item.linkedProjectNames;
  const maxPills = 6;
  const pairs = names.slice(0, maxPills).map((name, i) => ({
    projectId: ids[i] ?? '',
    name,
    key: ids[i] ?? `${item.id}-n-${i}`,
  }));
  const overflow = names.length - pairs.length;
  const showPause = isActive && isPlaying && !isBuffering;

  return (
    <div
      className={`account-audio-item${isActive ? ' account-audio-item--active' : ''}${isBuffering ? ' account-audio-item--buffering' : ''}`}
    >
      <div className="account-audio-play-cell">
        <button
          type="button"
          className="player-btn account-audio-row-play"
          disabled={isBuffering}
          title={isBuffering ? t('myAudioTrackBuffering') : showPause ? t('pause') : t('play')}
          aria-label={isBuffering ? t('myAudioTrackBuffering') : showPause ? t('pause') : t('play')}
          aria-busy={isBuffering}
          onClick={() => void onPlayClick()}
        >
          {isBuffering ? (
            <span className="player-btn-spinner" aria-hidden="true" />
          ) : showPause ? (
            <Pause size={16} />
          ) : (
            <Play size={16} />
          )}
        </button>
      </div>
      <div className="account-audio-main">
        <div className="account-audio-top">
          <div className="account-audio-title" title={item.fileName}>
            {item.fileName}
          </div>
          <div className="account-audio-date">
            {formatDateTime(item.createdAt)}
          </div>
        </div>

        <div className="account-audio-projects">
          <div className="account-audio-projects-label">{usedInLabel}</div>
          <div className="account-audio-pills">
            {pairs.map(({ projectId, name, key }) =>
              projectId ? (
                <Link
                  key={key}
                  to={`/projects/${projectId}`}
                  className="account-audio-pill account-audio-pill--link"
                  title={name}
                >
                  {name || '—'}
                </Link>
              ) : (
                <span key={key} className="account-audio-pill" title={name}>
                  {name || '—'}
                </span>
              ),
            )}
            {overflow > 0 && (
              <span className="account-audio-pill account-audio-pill--more">+{overflow}</span>
            )}
          </div>
        </div>
      </div>
      <div className="account-audio-delete-cell">
        {selectionMode ? (
          <input
            type="checkbox"
            className="bulk-select-checkbox"
            checked={selected}
            onChange={onSelectToggle}
            aria-label={item.fileName}
          />
        ) : (
          <>
            <button
              type="button"
              className="btn-icon project-card-delete"
              title={t('myAudioRenameTitle')}
              aria-label={t('myAudioRenameTitle')}
              onClick={onRenameClick}
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              className="btn-icon project-card-delete"
              title={t('myAudioDeleteTitle')}
              aria-label={t('myAudioDeleteTitle')}
              onClick={onDeleteClick}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
