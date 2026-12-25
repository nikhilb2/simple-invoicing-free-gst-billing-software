import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isTextFieldElement, nextFocusIndex, pickInitialTarget, shouldInterceptTab } from './useDialogFocus';

describe('isTextFieldElement', () => {
  it('identifies textarea and select as text fields', () => {
    expect(isTextFieldElement({ tagName: 'textarea' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'select' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'SELECT' })).toBe(true);
  });

  it('identifies standard text inputs as text fields', () => {
    expect(isTextFieldElement({ tagName: 'input', type: 'text' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'input', type: 'email' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'input', type: 'number' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'input', type: 'search' })).toBe(true);
    expect(isTextFieldElement({ tagName: 'input' })).toBe(true);
  });

  it('identifies button-like and non-text inputs as NOT text fields', () => {
    const nonTextTypes = [
      'checkbox',
      'radio',
      'button',
      'submit',
      'reset',
      'file',
      'image',
      'range',
      'color',
    ];

    for (const type of nonTextTypes) {
      expect(isTextFieldElement({ tagName: 'input', type })).toBe(false);
    }
  });

  it('returns false for buttons or generic elements', () => {
    expect(isTextFieldElement({ tagName: 'button' })).toBe(false);
    expect(isTextFieldElement({ tagName: 'div' })).toBe(false);
  });
});

describe('pickInitialTarget', () => {
  type MockElement = { name: string; isText?: boolean };

  const isTextField = (elem: MockElement) => Boolean(elem.isText);

  it('selects initialTarget on desktop when provided', () => {
    const cancelBtn: MockElement = { name: 'cancel', isText: false };
    const amountInput: MockElement = { name: 'amount', isText: true };
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      initialTarget: cancelBtn,
      firstField: amountInput,
      panel,
      isCoarsePointer: false,
      isTextField,
    });

    expect(target).toBe(cancelBtn);
  });

  it('falls back to firstField when initialTarget is not provided', () => {
    const amountInput: MockElement = { name: 'amount', isText: true };
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      firstField: amountInput,
      panel,
      isCoarsePointer: false,
      isTextField,
    });

    expect(target).toBe(amountInput);
  });

  it('falls back to panel when neither initialTarget nor firstField are available', () => {
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      panel,
      isCoarsePointer: false,
      isTextField,
    });

    expect(target).toBe(panel);
  });

  it('returns null when no elements are provided', () => {
    const target = pickInitialTarget<MockElement>({
      isCoarsePointer: false,
      isTextField,
    });

    expect(target).toBeNull();
  });

  it('selects panel on coarse pointer if chosen initialTarget is a text field', () => {
    const amountInput: MockElement = { name: 'amount', isText: true };
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      initialTarget: amountInput,
      panel,
      isCoarsePointer: true,
      isTextField,
    });

    expect(target).toBe(panel);
  });

  it('keeps non-text initialTarget (e.g. Cancel button) even on coarse pointer', () => {
    const cancelBtn: MockElement = { name: 'cancel', isText: false };
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      initialTarget: cancelBtn,
      panel,
      isCoarsePointer: true,
      isTextField,
    });

    expect(target).toBe(cancelBtn);
  });

  it('selects panel on coarse pointer if chosen firstField is a text field', () => {
    const notesInput: MockElement = { name: 'notes', isText: true };
    const panel: MockElement = { name: 'panel' };

    const target = pickInitialTarget({
      firstField: notesInput,
      panel,
      isCoarsePointer: true,
      isTextField,
    });

    expect(target).toBe(panel);
  });
});

describe('nextFocusIndex', () => {
  it('returns -1 when totalCount is 0', () => {
    expect(nextFocusIndex(0, 0, false)).toBe(-1);
    expect(nextFocusIndex(0, 0, true)).toBe(-1);
  });

  it('advances forward on Tab within bounds', () => {
    expect(nextFocusIndex(0, 3, false)).toBe(1);
    expect(nextFocusIndex(1, 3, false)).toBe(2);
  });

  it('wraps from last to first on Tab', () => {
    expect(nextFocusIndex(2, 3, false)).toBe(0);
  });

  it('jumps to first if focus was outside or negative on Tab', () => {
    expect(nextFocusIndex(-1, 3, false)).toBe(0);
    expect(nextFocusIndex(5, 3, false)).toBe(0);
  });

  it('moves backward on Shift+Tab within bounds', () => {
    expect(nextFocusIndex(2, 3, true)).toBe(1);
    expect(nextFocusIndex(1, 3, true)).toBe(0);
  });

  it('wraps from first to last on Shift+Tab', () => {
    expect(nextFocusIndex(0, 3, true)).toBe(2);
  });

  it('jumps to last if focus was outside or negative on Shift+Tab', () => {
    expect(nextFocusIndex(-1, 3, true)).toBe(2);
    expect(nextFocusIndex(5, 3, true)).toBe(2);
  });
});

describe('shouldInterceptTab', () => {
  it('does not intercept if there are no focusable elements', () => {
    expect(shouldInterceptTab(0, 0, false)).toBe(false);
  });

  it('intercepts on the last element when tabbing forward', () => {
    expect(shouldInterceptTab(2, 3, false)).toBe(true);
    expect(shouldInterceptTab(1, 3, false)).toBe(false);
    expect(shouldInterceptTab(0, 3, false)).toBe(false);
  });

  it('intercepts on the first element when tabbing backward (Shift+Tab)', () => {
    expect(shouldInterceptTab(0, 3, true)).toBe(true);
    expect(shouldInterceptTab(1, 3, true)).toBe(false);
    expect(shouldInterceptTab(2, 3, true)).toBe(false);
  });

  it('intercepts when current focus is outside the focusable list', () => {
    expect(shouldInterceptTab(-1, 3, false)).toBe(true);
    expect(shouldInterceptTab(-1, 3, true)).toBe(true);
    expect(shouldInterceptTab(5, 3, false)).toBe(true);
  });
});

describe('dialogs on the bill and payment paths use the hook (issue 1198)', () => {
  const dialogs = [
    '../components/ShareModal.tsx',
    '../components/SendEmailModal.tsx',
    '../pages/invoices/components/LedgerQuickCreateModal.tsx',
    '../pages/invoices/components/ProductQuickCreateModal.tsx',
  ];

  for (const file of dialogs) {
    it(`${file.split('/').pop()} gives its panel to useDialogFocus`, () => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).toContain('useDialogFocus(panelRef');
      expect(source).toContain('ref={panelRef} tabIndex={-1}');
    });
  }

  it('the two always-mounted dialogs only trap focus while open', () => {
    const ledger = readFileSync(new URL(dialogs[2], import.meta.url), 'utf8');
    const product = readFileSync(new URL(dialogs[3], import.meta.url), 'utf8');
    expect(ledger).toContain('initialFocus: nameInput, active: showLedgerCreateModal');
    expect(product).toContain('active: showProductCreateModal');
  });
});

describe('catalogue dialogs keep keyboard focus inside (issue 1198)', () => {
  const catalogue = (file: string) =>
    readFileSync(new URL(`../pages/catalogue/${file}`, import.meta.url), 'utf8');

  const dialogs = [
    'ProductFormModal.tsx',
    'StockAdjustModal.tsx',
    'BulkUpdateModal.tsx',
    'ImportModal.tsx',
    'SerialHistoryDrawer.tsx',
  ];

  for (const file of dialogs) {
    it(`${file} gives its panel to useDialogFocus`, () => {
      const source = catalogue(file);
      expect(source).toContain('useDialogFocus(panelRef');
      expect(source).toContain('ref={panelRef}');
      expect(source).toContain('tabIndex={-1}');
      expect(source).toContain("outline: 'none'");
    });
  }

  it('ProductFormModal starts on the stock checkbox only when asked and enabled, otherwise the first field', () => {
    const source = catalogue('ProductFormModal.tsx');
    expect(source).toContain(
      "initialFocus === 'stock' && !form.track_serials ? stockCheckRef : firstFieldRef",
    );
    expect(source).not.toContain('firstFieldRef.current?.focus()');
  });

  it('StockAdjustModal leaves the first field to the hook so touch screens do not open the keyboard', () => {
    expect(catalogue('StockAdjustModal.tsx')).not.toContain('autoFocus');
  });

  it('ImportModal starts on the file picker through the hook', () => {
    const source = catalogue('ImportModal.tsx');
    expect(source).toContain('useDialogFocus(panelRef, { initialFocus: fileInputRef })');
    expect(source).not.toContain('fileInputRef.current?.focus()');
  });
});

describe('billing-path dialogs keep keyboard focus inside (issue 1198)', () => {
  const dialogs = [
    '../components/InvoicePreview.tsx',
    '../components/EwayBillModal.tsx',
    '../components/CreateInvoiceModal.tsx',
    '../pages/invoices/components/SerialPickerModal.tsx',
    '../pages/invoices/components/StockUpdateModal.tsx',
    '../pages/CreditNotesPage.tsx',
  ];

  for (const file of dialogs) {
    it(`${file.split('/').pop()} gives its panel to useDialogFocus`, () => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).toContain('useDialogFocus(panelRef');
      expect(source).toContain('ref={panelRef}');
      expect(source).toContain('tabIndex={-1}');
      expect(source).toContain("outline: 'none'");
    });
  }

  it('EwayBillModal reuses one persistent panel across loading, form, error, and json-done states', () => {
    const source = readFileSync(new URL('../components/EwayBillModal.tsx', import.meta.url), 'utf8');
    expect(source.match(/className="modal-panel"/g)?.length).toBe(1);
    expect(source).toContain('ref={panelRef} tabIndex={-1} className="modal-panel"');
  });

  it('SerialPickerModal leaves search focus to the hook so touch screens do not open the keyboard', () => {
    const source = readFileSync(new URL('../pages/invoices/components/SerialPickerModal.tsx', import.meta.url), 'utf8');
    expect(source).toContain('useDialogFocus(panelRef, { initialFocus: searchRef })');
    expect(source).not.toContain('searchRef.current?.focus()');
  });

  it('the two always-mounted billing dialogs only trap focus while open', () => {
    const stock = readFileSync(new URL('../pages/invoices/components/StockUpdateModal.tsx', import.meta.url), 'utf8');
    const creditNotes = readFileSync(new URL('../pages/CreditNotesPage.tsx', import.meta.url), 'utf8');
    expect(stock).toContain('useDialogFocus(panelRef, { active: showStockUpdateModal })');
    expect(creditNotes).toContain('useDialogFocus(panelRef, { active: formOpen })');
  });
});

describe('nested useDialogFocus runtime stacking', () => {
  type FakeEl = {
    tagName: string;
    type?: string;
    hidden?: boolean;
    tabIndex: number;
    disabled?: boolean;
    children: FakeEl[];
    focus: () => void;
    matches: (selector: string) => boolean;
    getClientRects: () => unknown[];
    querySelectorAll: (selector: string) => FakeEl[];
    contains: (target: FakeEl) => boolean;
  };

  function makeEnv() {
    const listeners = new Map<string, Set<(e: KeyboardEvent) => void>>();
    let activeElement: FakeEl | null = null;
    const makeEl = (tagName: string, children: FakeEl[] = [], opts: { disabled?: boolean; type?: string } = {}): FakeEl => {
      const el: FakeEl = {
        tagName,
        type: opts.type,
        tabIndex: 0,
        disabled: opts.disabled ?? false,
        children,
        focus: () => { activeElement = el; },
        matches: (selector: string) => selector === ':disabled' && Boolean(el.disabled),
        getClientRects: () => [{}],
        querySelectorAll: (selector: string) => {
          const wantFields = selector === 'input, select, textarea';
          const out: FakeEl[] = [];
          const walk = (node: FakeEl) => {
            for (const child of node.children) {
              const tag = child.tagName.toLowerCase();
              const isMatch = wantFields
                ? ['input', 'select', 'textarea'].includes(tag)
                : ['a', 'button', 'input', 'select', 'textarea'].includes(tag);
              if (isMatch) out.push(child);
              walk(child);
            }
          };
          walk(el);
          return out;
        },
        contains: (target: FakeEl) => el === target || el.children.some((c) => c.contains(target)),
      };
      return el;
    };
    const body = makeEl('body');
    const win = {
      addEventListener: (type: string, fn: (e: KeyboardEvent) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (e: KeyboardEvent) => void) => {
        listeners.get(type)?.delete(fn);
      },
      getComputedStyle: () => ({ visibility: 'visible' }),
      matchMedia: () => ({ matches: false }),
    };
    const mainEl = makeEl('main');
    const doc = {
      body,
      get activeElement() { return activeElement; },
      querySelector: (selector: string) => (selector === 'main' ? mainEl : null),
    };
    const dispatchTab = (shiftKey = false) => {
      let prevented = false;
      const event = { key: 'Tab', shiftKey, preventDefault: () => { prevented = true; } } as unknown as KeyboardEvent;
      for (const fn of [...(listeners.get('keydown') ?? [])]) fn(event);
      return prevented;
    };
    return { makeEl, body, mainEl, win, doc, dispatchTab, getActive: () => activeElement };
  }

  it('keeps Tab trapped in the nested modal and restores focus to the parent dialog on close', async () => {
    const env = makeEnv();
    const opener = env.makeEl('button');
    const previewClose = env.makeEl('button');
    const ewayButton = env.makeEl('button');
    const previewPanel = env.makeEl('div', [previewClose, ewayButton]);
    const ewayClose = env.makeEl('button');
    const ewayInput = env.makeEl('input', [], { type: 'text' });
    const ewayGenerate = env.makeEl('button');
    const ewayPanel = env.makeEl('div', [ewayClose, ewayInput, ewayGenerate]);
    env.body.children.push(opener, previewPanel, ewayPanel);
    opener.focus();

    vi.stubGlobal('window', env.win);
    vi.stubGlobal('document', env.doc);

    try {
      const cleanups: Array<() => void> = [];
      vi.resetModules();
      vi.doMock('react', async () => {
        const actual = await vi.importActual<typeof import('react')>('react');
        return {
          ...actual,
          useEffect: (fn: () => void | (() => void)) => {
            const teardown = fn();
            if (typeof teardown === 'function') cleanups.push(teardown);
          },
          useRef: <T,>(init: T) => ({ current: init }),
        };
      });
      const { useDialogFocus } = await import('./useDialogFocus');

      // Open outer dialog (InvoicePreview)
      useDialogFocus({ current: previewPanel as unknown as HTMLElement });
      expect(env.getActive()).toBe(previewPanel);

      // User activates the E-Way Bill button inside InvoicePreview
      ewayButton.focus();
      expect(env.getActive()).toBe(ewayButton);

      // Open nested dialog (EwayBillModal) on top
      useDialogFocus({ current: ewayPanel as unknown as HTMLElement });
      expect(env.getActive()).toBe(ewayInput);

      // Tab from last element in nested dialog wraps inside nested dialog, not back to preview
      ewayGenerate.focus();
      expect(env.dispatchTab(false)).toBe(true);
      expect(env.getActive()).toBe(ewayClose);

      // Shift+Tab from first element in nested dialog wraps to last element of nested dialog
      expect(env.dispatchTab(true)).toBe(true);
      expect(env.getActive()).toBe(ewayGenerate);

      // Closing nested dialog pops it from dialogStack and restores focus to ewayButton
      cleanups.pop()!();
      expect(env.getActive()).toBe(ewayButton);

      // Outer dialog now traps Tab again
      expect(env.dispatchTab(false)).toBe(true);
      expect(env.getActive()).toBe(previewClose);

      // Closing outer dialog restores focus to opener
      cleanups.pop()!();
      expect(env.getActive()).toBe(opener);

      vi.doUnmock('react');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('restores focus to the top open dialog instead of <main> when the opener unmounted (mobile More menu)', async () => {
    const env = makeEnv();
    const outerOpener = env.makeEl('button');
    const menuItem = env.makeEl('button');
    const moreButton = env.makeEl('button');
    const previewPanel = env.makeEl('div', [moreButton, menuItem]);
    const ewayPanel = env.makeEl('div', [env.makeEl('button')]);
    env.body.children.push(env.mainEl, outerOpener, previewPanel, ewayPanel);
    outerOpener.focus();

    vi.stubGlobal('window', env.win);
    vi.stubGlobal('document', env.doc);

    try {
      const cleanups: Array<() => void> = [];
      vi.resetModules();
      vi.doMock('react', async () => {
        const actual = await vi.importActual<typeof import('react')>('react');
        return {
          ...actual,
          useEffect: (fn: () => void | (() => void)) => {
            const teardown = fn();
            if (typeof teardown === 'function') cleanups.push(teardown);
          },
          useRef: <T,>(init: T) => ({ current: init }),
        };
      });
      const { useDialogFocus } = await import('./useDialogFocus');

      // Open outer dialog (InvoicePreview), focus a transient menu item inside it
      useDialogFocus({ current: previewPanel as unknown as HTMLElement });
      menuItem.focus();

      // Opening the nested dialog unmounts the mobile More menu item
      useDialogFocus({ current: ewayPanel as unknown as HTMLElement });
      previewPanel.children = [moreButton];

      // Closing nested dialog must focus the still-open previewPanel, not <main>
      cleanups.pop()!();
      expect(env.getActive()).toBe(previewPanel);

      // Closing outer dialog when its opener also unmounted falls back to <main>
      env.body.children = [env.mainEl];
      cleanups.pop()!();
      expect(env.getActive()).toBe(env.mainEl);

      vi.doUnmock('react');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
