import { useId, useRef, useState, useEffect } from 'react';
import { useT } from '../i18n/index.js';
import Loader from './Loader.js';
import type { UserAudioListItem } from '../api/client.js';

/**
 * Hover-opened popover listing the account's audio library, wrapped around an arbitrary trigger
 * button passed as `children` (Sidebar.tsx's "Load File" button, QuickCreateTab.tsx's audio-attach
 * button). Extracted so both places share one implementation instead of reimplementing the same
 * hover-timing/list/row markup twice.
 */
export function AccountAudioLibraryButton({
  enabled,
  items,
  loading,
  onRequestList,
  selectedKey = null,
  onSelect,
  rowsDisabled = false,
  onRemove,
  showRemove = false,
  popoverClassName,
  children,
}: {
  enabled: boolean;
  items: UserAudioListItem[];
  loading: boolean;
  onRequestList: () => void;
  selectedKey?: string | null;
  onSelect: (item: UserAudioListItem) => void;
  rowsDisabled?: boolean;
  onRemove?: () => void | Promise<void>;
  showRemove?: boolean;
  popoverClassName?: string;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const titleId = useId();
  const enterTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);

  const clearTimers = () => {
    if (enterTRef.current) {
      clearTimeout(enterTRef.current);
      enterTRef.current = null;
    }
    if (leaveTRef.current) {
      clearTimeout(leaveTRef.current);
      leaveTRef.current = null;
    }
  };
  useEffect(() => () => clearTimers(), []);

  const onAreaEnter = () => {
    clearTimers();
    if (!enabled) return;
    onRequestList();
    enterTRef.current = setTimeout(() => setOpen(true), 48);
  };

  const onAreaLeave = () => {
    if (enterTRef.current) {
      clearTimeout(enterTRef.current);
      enterTRef.current = null;
    }
    leaveTRef.current = setTimeout(() => setOpen(false), 180);
  };

  return (
    <div
      className={`sb-file-source-hover${open ? ' sb-file-source-hover--open' : ''}`}
      onMouseEnter={onAreaEnter}
      onMouseLeave={onAreaLeave}
    >
      {children}
      {enabled && (
        <div
          className={`topbar-dropdown scroll-pane sb-account-audio-popover${open ? ' is-open' : ''}${popoverClassName ? ` ${popoverClassName}` : ''}`}
          role="region"
          aria-labelledby={titleId}
        >
          <div id={titleId} className="sb-file-audio-dropdown-title">
            {t('sidebarRecentAudio')}
          </div>
          {loading && (
            <div className="topbar-dropdown-empty">
              <Loader compact label={t('loading')} />
            </div>
          )}
          {!loading && items.length === 0 && (
            <div className="topbar-dropdown-empty">{t('sidebarRecentAudioEmpty')}</div>
          )}
          {!loading &&
            items.map((item) => {
              const rowKey = `asset:${item.id}`;
              return (
                <div
                  key={rowKey}
                  className={`topbar-dropdown-item${selectedKey === rowKey ? ' active' : ''}`}
                >
                  <button
                    type="button"
                    className="topbar-dropdown-item-load"
                    title={item.fileName}
                    disabled={rowsDisabled}
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                    }}
                  >
                    <span className="topbar-dropdown-item-name">{item.fileName}</span>
                    <span className="topbar-dropdown-item-date">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                </div>
              );
            })}
          {onRemove && showRemove && (
            <div className="sb-file-audio-popover-footer">
              <button
                type="button"
                className="sb-remove-project-audio-btn"
                disabled={rowsDisabled}
                onClick={() => {
                  setOpen(false);
                  void onRemove();
                }}
              >
                {t('sidebarRemoveProjectAudio')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default AccountAudioLibraryButton;
