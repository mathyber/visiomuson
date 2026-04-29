interface Props {
  icon: string;
  label: string;
  onClick: () => void;
}

export default function LayerPickerTriggerButton({ icon, label, onClick }: Props) {
  return (
    <button className="effect-trigger-btn" onClick={onClick}>
      <span className="effect-trigger-btn-icon">{icon}</span>
      <span className="effect-trigger-btn-name">{label}</span>
    </button>
  );
}
