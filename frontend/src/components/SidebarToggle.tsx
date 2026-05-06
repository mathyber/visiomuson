import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  side: 'left' | 'right';
  isOpen: boolean;
  onToggle: () => void;
  titleWhenOpen: string;
  titleWhenClosed: string;
}

export default function SidebarToggle({
  side,
  isOpen,
  onToggle,
  titleWhenOpen,
  titleWhenClosed,
}: Props) {
  const icon = side === 'left'
    ? (isOpen ? <ChevronLeft size={11} /> : <ChevronRight size={11} />)
    : (isOpen ? <ChevronRight size={11} /> : <ChevronLeft size={11} />);

  return (
    <button
      className={`sidebar-toggle sidebar-toggle--${side} sidebar-toggle--${isOpen ? 'open' : 'closed'}`}
      onClick={onToggle}
      title={isOpen ? titleWhenOpen : titleWhenClosed}
    >
      {icon}
    </button>
  );
}
