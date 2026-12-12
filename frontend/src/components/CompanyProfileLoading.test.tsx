import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CompanyProfileLoading, { COMPANY_LOAD_FAILED, COMPANY_LOADING_TEXT } from './CompanyProfileLoading';
import FirstBusinessSetup from './FirstBusinessSetup';

describe('CompanyProfileLoading (issue 1733)', () => {
  it('shows the loading text in the .empty-state box', () => {
    expect(renderToStaticMarkup(<CompanyProfileLoading failed={false} onRetry={() => undefined} />)).toBe(
      `<div class="empty-state">${COMPANY_LOADING_TEXT}</div>`,
    );
  });

  it('turns into the failure text, a muted line and a 44px primary Try again in the same box', () => {
    const html = renderToStaticMarkup(<CompanyProfileLoading failed onRetry={() => undefined} />);
    expect(html.startsWith('<div class="empty-state">')).toBe(true);
    expect(COMPANY_LOAD_FAILED.title).toBe("We couldn't load your business details.");
    expect(html).toContain('<h3 class="empty-state__title">We couldn&#x27;t load your business details.</h3>');
    expect(html).toContain('<p>Check your internet and try again.</p>');
    // .empty-state__cta is the 44px min-height rule on buttons in an empty state.
    expect(html).toContain('<button type="button" class="button button--primary empty-state__cta">Try again</button>');
    expect(html).not.toContain(COMPANY_LOADING_TEXT);
  });
});

describe('FirstBusinessSetup while the profile loads', () => {
  const props = {
    name: '',
    onNameChange: () => undefined,
    gst: '',
    onGstChange: () => undefined,
    gstOpen: false,
    onOpenGst: () => undefined,
    busy: false,
    onSubmit: () => undefined,
  };

  it('keeps the hero and shows Try again once the load failed', () => {
    const html = renderToStaticMarkup(<FirstBusinessSetup {...props} loading loadFailed onRetryLoad={() => undefined} />);
    expect(html).toContain('Add your business');
    expect(html).toContain('Try again');
    expect(html).not.toContain('Business name');
  });

  it('shows the loading text before then', () => {
    const html = renderToStaticMarkup(<FirstBusinessSetup {...props} loading />);
    expect(html).toContain(COMPANY_LOADING_TEXT);
    expect(html).not.toContain('Try again');
  });
});
