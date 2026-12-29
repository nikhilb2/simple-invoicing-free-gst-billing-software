import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import CompanySelector from './CompanySelector';
import NewFinancialYearDialog from './NewFinancialYearDialog';
import { useAuth } from '../context/AuthContext';
import { useFY } from '../context/FYContext';

/**
 * Company selector + financial-year dropdown + "New FY" (NewFinancialYearDialog).
 *
 * Extracted from Sidebar.tsx — behaviour and styling are unchanged — so that
 * the sidebar's own file stays about navigation.
 *
 * The dialog portals itself to document.body (see NewFinancialYearDialog): this
 * component renders inside <aside class="sidebar">, which takes a transform on mobile.
 *
 * Switching and creating a financial year are admin-only on the backend (the
 * active year is shared by everyone in the company), so other roles see the
 * active year as plain text instead of a dropdown that would only return 403.
 */

export default function SidebarFYSwitcher({ onCompanyDialogOpen, onCompanyDialogClose }: {
  onCompanyDialogOpen?: () => void;
  onCompanyDialogClose?: () => void;
}) {
  const { isAuthenticated, isAdmin } = useAuth();
  const showCompanySwitcher = isAuthenticated;
  const { activeFY, fyList, switchFY } = useFY();

  const [fyDropdownOpen, setFyDropdownOpen] = useState(false);
  const [newFYModalOpen, setNewFYModalOpen] = useState(false);

  const closeNewFY = useCallback(() => setNewFYModalOpen(false), []);
  const fyDropdownRef = useRef<HTMLDivElement>(null);
  const fyListRef = useRef<HTMLDivElement>(null);

  /* Match CompanySelector: cap height against the viewport and scroll the
     sidebar just enough to keep the open list and "+ New FY" in view. */
  useLayoutEffect(() => {
    if (!fyDropdownOpen) return;
    fyListRef.current?.scrollIntoView({ block: 'nearest' });
  }, [fyDropdownOpen]);

  useEffect(() => {
    if (!fyDropdownOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (fyDropdownRef.current && !fyDropdownRef.current.contains(e.target as Node)) {
        setFyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [fyDropdownOpen]);

  return (
    <>
      <div className="sidebar__fy">
        {showCompanySwitcher && <CompanySelector onDialogOpen={onCompanyDialogOpen} onDialogClose={onCompanyDialogClose} />}

        <p className="sidebar__group-label" style={{ marginBottom: '6px' }}>Financial Year</p>
        {!isAdmin ? (
          <p
            data-testid="fy-current"
            title="Only an admin can switch or add financial years"
            style={{ margin: 0, padding: '0.5rem 0.75rem', fontSize: '0.875rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {activeFY ? activeFY.label : 'No active FY'}
          </p>
        ) : (
          <div ref={fyDropdownRef} style={{ position: 'relative' }}>
            <button
              className="button button--ghost"
              data-testid="fy-switcher"
              style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={() => setFyDropdownOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={fyDropdownOpen}
            >
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {activeFY ? activeFY.label : 'No active FY'}
              </span>
              <span style={{ fontSize: '0.75rem', opacity: 0.8 }}>▾</span>
            </button>
            {fyDropdownOpen && (
              <div
                ref={fyListRef}
                role="listbox"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: 'calc(100% + 4px)',
                  background: 'var(--bg-card-strong)',
                  border: '1px solid var(--line-strong)',
                  borderRadius: '0.5rem',
                  boxShadow: '0 4px 24px rgb(var(--rgb-shadow) / 0.45)',
                  zIndex: 100,
                  overflowY: 'auto',
                  maxHeight: 'min(320px, calc(100vh - 32px))',
                  color: 'var(--text)',
                }}
              >
                {fyList.length === 0 && (
                  <p style={{ padding: '0.5rem 0.75rem', fontSize: '0.85rem', opacity: 0.8 }}>No financial years</p>
                )}
                {fyList.map((fy) => (
                  <button
                    key={fy.id}
                    role="option"
                    aria-selected={fy.is_active}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      width: '100%',
                      textAlign: 'left',
                      padding: '0.5rem 0.75rem',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontWeight: fy.is_active ? 700 : 400,
                      fontSize: '0.875rem',
                      color: 'inherit',
                    }}
                    onClick={() => {
                      switchFY(fy.id);
                      setFyDropdownOpen(false);
                    }}
                  >
                    <span style={{ width: '1rem' }}>{fy.is_active ? '✓' : ''}</span>
                    {fy.label}
                  </button>
                ))}
                <hr style={{ margin: '0.25rem 0', border: 'none', borderTop: '1px solid var(--line)' }} />
                <button
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.5rem 0.75rem',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '0.875rem',
                    color: 'inherit',
                    fontWeight: 500,
                  }}
                  onClick={() => {
                    setFyDropdownOpen(false);
                    setNewFYModalOpen(true);
                  }}
                >
                  + New FY
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <NewFinancialYearDialog open={newFYModalOpen} onClose={closeNewFY} />
    </>
  );
}
