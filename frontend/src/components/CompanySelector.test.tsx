import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { companyRowPickAction } from './CompanySelector';

/* #1259. No DOM in these tests: the pick decision is a pure function, and
   the wiring the markup cannot show (the guard returning before the switch
   call, the list height cap) is read from the source. */

const source = readFileSync(
  fileURLToPath(new URL('./CompanySelector.tsx', import.meta.url)),
  'utf8',
);

describe('picking a company in the sidebar list', () => {
  it('picking the active company only closes the list, with no /company/select call', () => {
    expect(companyRowPickAction({ is_active: true })).toBe('close');
    const guard = source.indexOf("companyRowPickAction(company) === 'close'");
    const switchCall = source.indexOf('void handleCompanySwitch(company.id)');
    expect(guard).toBeGreaterThan(-1);
    expect(switchCall).toBeGreaterThan(guard);
    const guardBlock = source.slice(guard, switchCall);
    expect(guardBlock).toContain('setCompanyDropdownOpen(false)');
    expect(guardBlock).toContain('switcherRef.current?.focus()');
    expect(guardBlock).toContain('return;');
    expect(guardBlock).not.toContain('/company/select');
    expect(guardBlock).not.toContain('window.location.reload');
  });

  it('picking another company still switches', () => {
    expect(companyRowPickAction({ is_active: false })).toBe('switch');
  });

  it('marks the active row with Current text and aria-current', () => {
    expect(source).toContain("aria-current={company.is_active ? 'true' : undefined}");
    expect(source).toContain('>Current</span>');
    expect(source).toContain("color: 'var(--muted)', fontSize: '0.75rem', fontWeight: 500");
  });

  it('caps the list height, scrolls inside it, and keeps rows at least 44px tall', () => {
    expect(source).toContain("overflowY: 'auto'");
    /* Capped against the viewport, not the switcher position: a top-based
       cap collapsed the list to 2px when the switcher sat low. The sidebar
       scrolls to the open list instead. */
    expect(source).toContain("maxHeight: 'min(320px, calc(100vh - 32px))'");
    expect(source).not.toContain('companyListTop');
    expect(source).toContain("companyListRef.current?.scrollIntoView({ block: 'nearest' })");
    expect(source.match(/minHeight: 44/g)).toHaveLength(2);
  });

  it('wraps a long company name with no spaces instead of running over Current', () => {
    expect(source).toContain("overflowWrap: 'anywhere'");
  });
});
