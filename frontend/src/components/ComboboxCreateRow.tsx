type ComboboxCreateRowProps = {
  /** `<box id>-option-<index>`, so `aria-activedescendant` can point at it. */
  id: string;
  /** "Add new item" or `Add new item "Basmati"`, from `createOption`. */
  label: string;
  active: boolean;
  /** Draw the top border: true when matches or a message sit above the row. */
  divider: boolean;
  onCreate: () => void;
};

/**
 * The "+ Add new …" row (#1272): the last option of ProductCombobox's and
 * LedgerCombobox's listbox, pinned to the bottom so it stays in view while the
 * list scrolls. `data-combobox-create` lets tests tell it from a match.
 */
export default function ComboboxCreateRow({ id, label, active, divider, onCreate }: ComboboxCreateRowProps) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      data-combobox-create=""
      // mousedown, like the match rows: keeps focus in the input and runs
      // before the outside-click handler.
      onMouseDown={(e) => { e.preventDefault(); onCreate(); }}
      style={{
        position: 'sticky',
        bottom: 0,
        minHeight: 44,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        padding: '8px 12px',
        cursor: 'pointer',
        fontWeight: 600,
        background: active ? 'var(--accent)' : 'var(--surface)',
        color: active ? 'var(--on-accent)' : 'var(--accent)',
        borderTop: divider ? '1px solid var(--border)' : undefined,
      }}
    >
      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        + {label}
      </span>
    </li>
  );
}
