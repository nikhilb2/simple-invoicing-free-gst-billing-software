import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { showsComposerLoadError } from './composerLoadError';

describe('showsComposerLoadError (#1733)', () => {
  it('shows the error when the first load fails', () => {
    expect(showsComposerLoadError(new Error('409'), false)).toBe(true);
  });

  it('shows nothing when a background refetch fails and the data is still held', () => {
    expect(showsComposerLoadError(new Error('409'), true)).toBe(false);
  });

  it('shows nothing without an error', () => {
    expect(showsComposerLoadError(null, false)).toBe(false);
    expect(showsComposerLoadError(undefined, true)).toBe(false);
  });
});

describe('composer load error wiring', () => {
  const view = fs.readFileSync(path.resolve(__dirname, 'InvoicesPageView.tsx'), 'utf8');

  it('raises the toast only through showsComposerLoadError with the held data', () => {
    expect(view).toContain('if (!showsComposerLoadError(composerQuery.error, composerQuery.data !== undefined))');
    expect(view).toContain("setError(getApiErrorMessage(composerQuery.error, 'Unable to load invoice data'));");
  });
});
