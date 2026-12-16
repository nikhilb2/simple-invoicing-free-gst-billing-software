import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ComposerNextStepHint } from './ComposerNextStep';

vi.mock('../store/useAuthStore', () => ({ useAuthStore: () => null }));
vi.mock('../store/useFirstInvoiceTourStore', () => ({ useFirstInvoiceTourStore: () => undefined }));

describe('ComposerNextStepHint', () => {
  it('says what is next, then offers to show how', () => {
    const html = renderToString(<ComposerNextStepHint ledgerChosen={false} productChosen={false} onShowMeHow={() => undefined} />);
    expect(html).toContain('<p class="field-hint composer-next-step__line">Your first bill needs 2 things: a customer and an item.</p>');
    expect(html).toContain('<button type="button" class="link-button link-button--tap composer-next-step__action">Show me how</button>');
    expect(html.indexOf('Your first bill needs')).toBeLessThan(html.indexOf('Show me how'));
  });

  it('with only an item, still asks for the customer', () => {
    expect(renderToString(<ComposerNextStepHint ledgerChosen={false} productChosen onShowMeHow={() => undefined} />)).toContain(
      'Next: pick your customer or add a new one.</p>',
    );
  });

  it('puts the reassurance between the line and "Show me how" while Add your first item is on the page', () => {
    const html = renderToString(<ComposerNextStepHint ledgerChosen={false} productChosen={false} showFirstItemHint onShowMeHow={() => undefined} />);
    expect(html).toContain('<p class="field-hint composer-next-step__hint">It takes about a minute. You can edit or cancel the bill later.</p>');
    expect(html.indexOf('Your first bill needs')).toBeLessThan(html.indexOf('It takes about a minute'));
    expect(html.indexOf('It takes about a minute')).toBeLessThan(html.indexOf('Show me how'));
    expect(renderToString(<ComposerNextStepHint ledgerChosen productChosen={false} onShowMeHow={() => undefined} />)).not.toContain('It takes about a minute');
  });

  it('picks the line from what the form holds', () => {
    expect(renderToString(<ComposerNextStepHint ledgerChosen productChosen={false} onShowMeHow={() => undefined} />)).toContain('Next: add the first item.</p>');
    expect(renderToString(<ComposerNextStepHint ledgerChosen productChosen onShowMeHow={() => undefined} />)).toContain(
      'Next: check the total, then tap Create invoice.</p>',
    );
  });

  it('leaves out "Show me how" for someone who could not finish the walkthrough', () => {
    const html = renderToString(<ComposerNextStepHint ledgerChosen={false} productChosen={false} />);
    expect(html).toContain('Your first bill needs 2 things');
    expect(html).not.toContain('Show me how');
  });
});
