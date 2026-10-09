import { Icon } from './Icon';

interface IconButtonProps {
  icon: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
}

export function IconButton({ icon, title, onClick, disabled }: IconButtonProps) {
  return (
    <button type="button" className="icon-button" title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      <Icon name={icon} size={16} />
    </button>
  );
}
