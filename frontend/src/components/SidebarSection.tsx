import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface Props {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  noCollapse?: boolean;
}

export default function SidebarSection({ title, actions, children, defaultOpen = true, noCollapse = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const isOpen = noCollapse || open;

  return (
    <div className="sb-section">
      <div className="sb-section-header" onClick={() => { if (!noCollapse) setOpen(o => !o); }} style={noCollapse ? { cursor: 'default' } : undefined}>
        <div className="sb-section-header-left">
          {!noCollapse && (
            <span className="sb-section-chevron">
              {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            </span>
          )}
          <span className="sb-label">{title}</span>
        </div>
        {(isOpen && actions) && (
          <div onClick={e => e.stopPropagation()}>{actions}</div>
        )}
      </div>
      {isOpen && children}
    </div>
  );
}
