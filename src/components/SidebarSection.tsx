import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface Props {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

export default function SidebarSection({ title, actions, children, defaultOpen = true }: Props) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="sb-section">
      <div className="sb-section-header" onClick={() => setOpen(o => !o)}>
        <div className="sb-section-header-left">
          <span className="sb-section-chevron">
            {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </span>
          <span className="sb-label">{title}</span>
        </div>
        {(open && actions) && (
          <div onClick={e => e.stopPropagation()}>{actions}</div>
        )}
      </div>
      {open && children}
    </div>
  );
}
