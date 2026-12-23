import { useId } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Switch } from '@/components/ui/Switch';
import { useMenuStrings } from '@/i18n/menuModulesStrings';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import { MENU_MODULES, type ModuleId } from '@/lib/navModules';

interface Props {
  open: boolean;
  selected: readonly ModuleId[];
  /** Pages this person may open. A module with none of them is not offered. */
  available: ReadonlySet<string>;
  onToggle: (id: ModuleId) => void;
  onShowEverything: () => void;
  onClose: () => void;
}

export function MenuModulesDialog(props: Props) {
  return props.open ? <Panel {...props} /> : null;
}

function Panel({ selected, available, onToggle, onShowEverything, onClose }: Props) {
  const text = useMenuStrings();
  const trapRef = useFocusTrap(true);
  const titleId = useId();
  useEscapeToClose(true, onClose);
  const offered = MENU_MODULES.filter((m) => m.hrefs.some((h) => available.has(h)));

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden="true" className="absolute inset-0 bg-overlay/40" onClick={onClose} />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-t-overlay border border-border bg-bg-primary shadow-xl sm:rounded-overlay"
      >
        <header className="flex items-start justify-between gap-3 p-5 pb-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-text-primary">{text.title}</h2>
            <p className="mt-1 text-sm text-text-secondary">{text.intro}</p>
          </div>
          <IconButton label={text.close} icon={X} onClick={onClose} />
        </header>
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
          {offered.map((m) => (
            <li key={m.id} className="py-3">
              <Switch
                checked={selected.includes(m.id)}
                onChange={() => onToggle(m.id)}
                label={text.modules[m.id][0]}
                hint={text.modules[m.id][1]}
              />
            </li>
          ))}
        </ul>
        <footer className="flex flex-wrap justify-between gap-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="ghost" size="sm" onClick={onShowEverything}>{text.showAll}</Button>
          <Button size="sm" onClick={onClose}>{text.done}</Button>
        </footer>
      </div>
    </div>
  );
}
