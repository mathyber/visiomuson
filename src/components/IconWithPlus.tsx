import React from 'react';
import { Plus } from 'lucide-react';

interface Props {
  icon: React.ReactNode;
}

export function IconWithPlus({ icon }: Props) {
  return (
    <span className="icon-with-plus">
      {icon}
      <Plus size={8} className="icon-with-plus__badge" strokeWidth={3} />
    </span>
  );
}
