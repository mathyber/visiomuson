import { useRef, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { useT } from '../i18n/index.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { formatBytes } from '../utils/formatBytes.js';
import type { StorageUsage } from '../api/client.js';

interface StorageWarningBadgeProps {
  storageUsage: StorageUsage | null;
}

export default function StorageWarningBadge({ storageUsage }: StorageWarningBadgeProps) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapRef, open, () => setOpen(false));

  if (!storageUsage || (!storageUsage.nearLimit && !storageUsage.exceeded)) return null;

  const { exceeded, usagePercent } = storageUsage;

  return (
    <div className="topbar-render-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`badge topbar-render-badge topbar-render-badge--button${exceeded ? ' topbar-render-badge--error' : ' topbar-render-badge--warning'}`}
        onClick={() => setOpen(v => !v)}
        title={exceeded ? t('storageTopbarExceeded') : t('storageTopbarNearLimit')}
      >
        <HardDrive size={11} />
        {usagePercent}%
      </button>

      {open && (
        <div className="topbar-render-popover">
          <div className="topbar-render-block">
            <div className="topbar-render-row">
              <strong>{t('storageSectionTitle')}</strong>
              <span className="topbar-render-detail">
                {formatBytes(storageUsage.totalBytes)} / {formatBytes(storageUsage.maxStorageBytesPerUser)}
              </span>
            </div>
            <div className="topbar-render-warning">
              {exceeded ? t('storageExceededWarning') : t('storageNearLimitWarning')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
