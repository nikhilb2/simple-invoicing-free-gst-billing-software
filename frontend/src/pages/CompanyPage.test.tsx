import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
      },
    });
  }
});

import { LogoUploadCard } from './CompanyPage';
import {
  LOGO_HELP_TEXT,
  MAX_LOGO_SIZE_BYTES,
  formatLogoFileSize,
  logoFileProblem,
} from './companyLogoRules';

describe('Company logo validation (issue 1502)', () => {
  test('formats KB rounded up under 1 MB and MB with one decimal at 1 MB or above', () => {
    expect(formatLogoFileSize(150_000)).toBe('147 KB');
    expect(formatLogoFileSize(146_432)).toBe('143 KB');
    expect(formatLogoFileSize(3_000_000)).toBe('2.9 MB');
    expect(formatLogoFileSize(2_500_000)).toBe('2.4 MB');
  });

  test('rejects files over 100 KB with actual size and 100 KB limit', () => {
    const msg = logoFileProblem({ size: 150_000, type: 'image/png' });
    expect(msg).toBe(
      'This file is 147 KB. A logo must be under 100 KB. Make the picture smaller (400 pixels wide is plenty) and choose it again.',
    );
    expect(msg).not.toContain('512');
  });

  test('rejects unsupported file types and accepts valid logos up to 100 KB', () => {
    expect(logoFileProblem({ size: 20_000, type: 'image/webp' })).toBe(
      'Only PNG, JPG, and JPEG formats are supported.',
    );
    expect(logoFileProblem({ size: MAX_LOGO_SIZE_BYTES, type: 'image/png' })).toBe('');
    expect(logoFileProblem({ size: 50_000, type: 'image/jpeg' })).toBe('');
  });

  test('renders the help line and alert error below the Choose file button', () => {
    const html = renderToStaticMarkup(
      <LogoUploadCard logoUrl={null} onLogoChanged={() => {}} initialError="This file is 147 KB." />,
    );
    const choosePos = html.indexOf('Choose file');
    const errorPos = html.indexOf('role="alert"');
    const hintPos = html.indexOf(LOGO_HELP_TEXT);

    expect(choosePos).toBeGreaterThan(-1);
    expect(errorPos).toBeGreaterThan(choosePos);
    expect(hintPos).toBeGreaterThan(errorPos);
    expect(html).toContain('class="field-error field-error--block"');
    expect(html).toContain('class="field-hint"');
    expect(html).not.toContain('512 KB');
  });
});
