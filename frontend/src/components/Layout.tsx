import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CircleHelp, MessageSquarePlus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { NAV_SHORTCUTS, resolveDocumentTitle } from '../config/navigation';
import { useShortcuts } from '../context/ShortcutsContext';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { isCheatSheetKey } from '../utils/keyboard';
import { useMarketplaceSync } from '../features/marketplace/useMarketplaceSync';
import { useSidebarStore } from '../store/useSidebarStore';
import Sidebar from './Sidebar';
import FeedbackDialog from './FeedbackDialog';
import FirstInvoiceTourCoach, { TourPausedStrip } from './FirstInvoiceTourCoach';
import GitHubStarButton from './GitHubStarButton';
import HeaderHelpMenu from './HeaderHelpMenu';
import InvoiceCancelDialog from './InvoiceCancelDialog';
import PageErrorBoundary from './PageErrorBoundary';
import ShortcutCheatSheet from './ShortcutCheatSheet';
import ThemeToggle from './ThemeToggle';
import { GUIDE_URL } from './SetupLayout';
import UpdateAvailableToast from './UpdateAvailableToast';

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { registerAction, shortcutsMap } = useShortcuts();
  const navigate = useNavigate();
  const collapsed = useSidebarStore((state) => state.collapsed);

  // Mounted here rather than on the marketplace pages: the central server can
  // never reach a self-hosted instance, so orders only arrive while something
  // polls — and that has to keep happening wherever the user is in the app.
  useMarketplaceSync();

  // The mobile drawer is ephemeral; only the desktop rail persists.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpen = useRef(false);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // Closing the drawer returns focus to the control that opened it. Escape and
  // the close button both land here, and without this focus stays on a node that
  // is now behind the overlay (or, for Escape, on the button being removed).
  useEffect(() => {
    if (wasSidebarOpen.current && !sidebarOpen) {
      sidebarToggleRef.current?.focus({ preventScroll: true });
    }
    wasSidebarOpen.current = sidebarOpen;
  }, [sidebarOpen]);
  useEscapeClose(closeSidebar);

  useEffect(() => {
    const cleanups = NAV_SHORTCUTS.map(({ action, to }) =>
      registerAction(action, () => navigate(to)),
    );
    return () => cleanups.forEach(fn => fn());
  }, [registerAction, navigate]);

  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const closeCheatSheet = useCallback(() => setCheatSheetOpen(false), []);

  // Rendered outside the header: its backdrop-filter would trap the fixed overlay.
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isCheatSheetKey(e, Object.values(shortcutsMap))) return;
      // A dialog that is already open keeps the keyboard; this one included.
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setCheatSheetOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcutsMap]);

  useEffect(() => {
    document.title = `${resolveDocumentTitle(location.pathname)} | Simple Invoicing`;
  }, [location.pathname]);

  return (
    <div className={`app-shell${collapsed ? ' app-shell--rail' : ''}`}>
      <div className="app-shell__sidebar">
        <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} onOpen={() => setSidebarOpen(true)} />
      </div>
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}
      <div className="app-shell__main">
        <div className="app-shell__backdrop app-shell__backdrop--left" />
        <div className="app-shell__backdrop app-shell__backdrop--right" />
        <header className="page-header">
          <button
            ref={sidebarToggleRef}
            className="sidebar-toggle"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
          >
            <span className="sidebar-toggle__bar" />
            <span className="sidebar-toggle__bar" />
            <span className="sidebar-toggle__bar" />
          </button>
          <button
            type="button"
            className="page-header__shortcut-hint"
            onClick={() => setCheatSheetOpen(true)}
          >
            Press <kbd>?</kbd> for shortcuts
          </button>
          <GitHubStarButton className="page-header__github" />
          <a
            className="button button--ghost button--small page-header__help header-help-link"
            href={GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the user guide"
            title="Open the user guide"
          >
            <CircleHelp size={16} aria-hidden="true" />
            <span className="page-header__help-label">Help</span>
          </a>
          <HeaderHelpMenu />
          <button
            type="button"
            className="button button--ghost button--small page-header__feedback"
            onClick={() => setFeedbackOpen(true)}
            aria-label="Request a feature or report a bug"
            title="Request a feature or report a bug"
          >
            <MessageSquarePlus size={16} aria-hidden="true" />
            <span className="page-header__feedback-label">Request a feature or report a bug</span>
          </button>
          <ThemeToggle />
        </header>

        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className="page-frame"
        >
          <TourPausedStrip />
          <PageErrorBoundary key={location.pathname}>{children}</PageErrorBoundary>
        </motion.main>
      </div>
      {cheatSheetOpen && <ShortcutCheatSheet onClose={closeCheatSheet} />}
      {feedbackOpen && <FeedbackDialog onClose={() => setFeedbackOpen(false)} />}
      <InvoiceCancelDialog />
      <UpdateAvailableToast />
      <FirstInvoiceTourCoach />
    </div>
  );
}
