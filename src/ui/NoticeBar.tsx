import { useNotice } from './notices';
import { IconButton } from './IconButton';

export function NoticeBar() {
  const message = useNotice((s) => s.message);
  const clear = useNotice((s) => s.clear);
  if (!message) return null;
  return (
    <div className="app-notice" role="status">
      <span>{message}</span>
      <IconButton icon="x" title="Dismiss" onClick={clear} />
    </div>
  );
}
