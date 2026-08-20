import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, type SiteNotice } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';

const DISMISSED_STORAGE_KEY = 'ml_dismissed_notices';

function readLocallyDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function rememberLocallyDismissed(id: string): void {
  const next = readLocallyDismissed();
  next.add(id);
  try {
    localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify([...next]));
  } catch {
    // storage unavailable (private browsing quota, etc.) - dismissal still applies for this session
  }
}

export default function SiteNotices() {
  const { user } = useAuth();
  const [items, setItems] = useState<SiteNotice[]>([]);

  useEffect(() => {
    let mounted = true;
    api.announcements.list()
      .then((list) => {
        if (!mounted) return;
        const locallyDismissed = readLocallyDismissed();
        setItems(list.filter((notice) => !locallyDismissed.has(notice.id)));
      })
      .catch(() => { /* non-critical - just don't show notices */ });
    return () => { mounted = false; };
  }, [user?.id]);

  const handleClose = (id: string) => {
    setItems((prev) => prev.filter((notice) => notice.id !== id));
    rememberLocallyDismissed(id);
    if (user) {
      void api.announcements.dismiss(id).catch(() => { /* best-effort */ });
    }
  };

  if (items.length === 0) return null;

  return (
    <div className="site-notices">
      {items.map((notice) => (
        <div key={notice.id} className={`site-notice site-notice--${notice.severity}`} role="status">
          <div className="site-notice-body">
            {notice.title && <div className="site-notice-title">{notice.title}</div>}
            <div className="site-notice-message">{notice.message}</div>
          </div>
          <button
            type="button"
            className="site-notice-close"
            aria-label="Close"
            title="Close"
            onClick={() => handleClose(notice.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
