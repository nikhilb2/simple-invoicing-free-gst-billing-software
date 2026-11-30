import type { CompanyAccount } from '../types/api';

interface PaymentModeAccountProps {
  mode: string;
  accounts: CompanyAccount[];
  /** False until the company's accounts have arrived, so no hint flashes before then. */
  accountsLoaded: boolean;
  value: number | null;
  onChange: (accountId: number | null) => void;
}

/**
 * Under the payment-mode chips (#1170). For UPI, bank transfer or cheque with
 * 2+ bank accounts it asks which bank got the money, so the payment cannot land
 * in Cash unseen; with no bank account it says the payment goes to Cash.
 */
export default function PaymentModeAccount({ mode, accounts, accountsLoaded, value, onChange }: PaymentModeAccountProps) {
  if (!mode || mode === 'cash' || !accountsLoaded) return null;
  const banks = accounts.filter((account) => account.account_type === 'bank');
  if (banks.length === 0) {
    return <small className="field-hint">No bank account added yet, so this goes to Cash.</small>;
  }
  if (banks.length < 2) return null;
  return (
    <div className="field">
      <label htmlFor="rcpt-account">Money went to</label>
      <select
        id="rcpt-account"
        className="input"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        {banks.map((account) => (
          <option key={account.id} value={account.id}>
            {account.display_name} ({account.account_type})
          </option>
        ))}
      </select>
    </div>
  );
}
