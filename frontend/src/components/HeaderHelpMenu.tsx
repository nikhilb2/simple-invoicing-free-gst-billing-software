import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { buildWhatsAppUrl } from '../utils/phone';
import { GUIDE_URL } from './SetupLayout';
import { SUPPORT_WHATSAPP_NUMBER, WhatsAppIcon, reportWhatsAppClick } from './WhatsAppSupportBubble';

/**
 * The two ways to get help. `onChoose` closes the panel once one is picked.
 * Plain links in a disclosure (not `role="menu"`): Tab reaches them in order and
 * no arrow-key handling is needed (Naina, #1201).
 */
export function HelpMenuItems({ id, onChoose }: { id?: string; onChoose: () => void }) {
  return (
    <div className="action-dropdown__menu" id={id}>
      <a
        className="action-dropdown__item"
        href={GUIDE_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onChoose}
      >
        <CircleHelp size={16} aria-hidden="true" />
        User guide
      </a>
      <a
        className="action-dropdown__item"
        href={buildWhatsAppUrl(SUPPORT_WHATSAPP_NUMBER, '')}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          reportWhatsAppClick();
          onChoose();
        }}
      >
        <span className="header-help-menu__whatsapp">
          <WhatsAppIcon size={16} />
        </span>
        Help on WhatsApp
      </a>
    </div>
  );
}

/**
 * The header "?" on a phone (below 768px, see `.header-help-menu` in styles.css):
 * a menu with the user guide and a WhatsApp chat with support. The floating
 * WhatsApp bubble is hidden on phones because it covers content, so this is the
 * phone's route to a human. From 768px up the header keeps its plain guide link.
 */
export default function HeaderHelpMenu() {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        // Leave focus alone if the tap landed on something focusable (a field).
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) buttonRef.current?.focus();
        });
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, close]);

  return (
    <div className="action-dropdown header-help-menu page-header__help" ref={wrapperRef}>
      <button
        ref={buttonRef}
        type="button"
        className="button button--ghost button--small header-help-menu__button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Help"
        title="Help"
      >
        <CircleHelp size={16} aria-hidden="true" />
      </button>
      {open ? <HelpMenuItems id={panelId} onChoose={close} /> : null}
    </div>
  );
}
