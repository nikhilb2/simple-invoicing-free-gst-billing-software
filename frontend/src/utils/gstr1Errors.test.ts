import { describe, expect, it } from 'vitest';
import { downloadErrorDisplay } from './gstr1Errors';

describe('downloadErrorDisplay', () => {
  it('sends a company GSTIN refusal to the callout, not a toast', () => {
    expect(downloadErrorDisplay({
      message: 'Your company GSTIN is missing. GSTR-1 needs it to work out your state.',
      fieldErrors: [],
      code: 'company_gstin',
    })).toEqual({
      companyGstin: 'Your company GSTIN is missing. GSTR-1 needs it to work out your state.',
      toast: '',
    });
  });

  it('keeps every other failure a toast', () => {
    expect(downloadErrorDisplay({ message: 'Unable to download GSTR-1 PDF', fieldErrors: [] })).toEqual({
      companyGstin: '',
      toast: 'Unable to download GSTR-1 PDF',
    });
    expect(downloadErrorDisplay({ message: 'Create a company first.', fieldErrors: [], code: 'company_required' })).toEqual({
      companyGstin: '',
      toast: 'Create a company first.',
    });
  });

  it('never matches the text: a GSTIN message without the code stays a toast', () => {
    expect(downloadErrorDisplay({ message: 'Your company GSTIN is missing.', fieldErrors: [] }).companyGstin).toBe('');
  });
});
