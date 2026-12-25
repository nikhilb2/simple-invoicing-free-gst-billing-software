import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import EwayThresholdNotice, {
  ewayIssuesTitle,
  ewayThresholdTitle,
} from './EwayThresholdNotice';
import { EWAY_SERVICES_ONLY_TEXT, ewayServicesOnlyTitle } from '../utils/ewayBillForm';

const TEXT = 'They are usually for goods worth more than ₹50,000.00. This bill is ₹1,344.00.';

describe('EwayThresholdNotice', () => {
  it('shows the title, the server sentence and a Close button, in that order, with no warning icon', () => {
    const html = renderToStaticMarkup(<EwayThresholdNotice text={TEXT} isChallan={false} onClose={() => undefined} />);
    expect(html).toContain('marketplace-note marketplace-note--emphasis in-app-notice');
    expect(html).toContain('This bill probably doesn’t need an E-Way Bill.');
    expect(html).toContain(TEXT);
    expect(html).toContain('button button--ghost button--small');
    expect(html).toContain('>Close</button>');
    expect(html).not.toContain('⚠️');
    expect(html).not.toContain('Threshold Notice');
    expect(html.indexOf('probably')).toBeLessThan(html.indexOf('They are usually'));
    expect(html.indexOf('They are usually')).toBeLessThan(html.indexOf('>Close<'));
  });

  it('says challan for a delivery challan', () => {
    expect(ewayThresholdTitle(true)).toBe('This challan probably doesn’t need an E-Way Bill.');
    expect(ewayThresholdTitle(false)).toBe('This bill probably doesn’t need an E-Way Bill.');
  });
});

describe('ewayIssuesTitle', () => {
  it('is singular for one issue and plural for two or more when the notice shows', () => {
    expect(ewayIssuesTitle(1, true)).toBe('Still need one? Fix this first');
    expect(ewayIssuesTitle(2, true)).toBe('Still need one? Fix these first');
    expect(ewayIssuesTitle(5, true)).toBe('Still need one? Fix these first');
  });

  it('keeps "⚠️ Issues to fix" when the notice is not shown', () => {
    expect(ewayIssuesTitle(1, false)).toBe('⚠️ Issues to fix');
    expect(ewayIssuesTitle(3, false)).toBe('⚠️ Issues to fix');
  });
});

describe('services-only E-Way notice (issue 1913)', () => {
  it('renders the challan and bill services-only notice with a Close button and no "Fix this first"', () => {
    for (const [isChallan, expectedHeading] of [
      [true, 'This challan has only services, so it doesn’t need an E-Way Bill.'],
      [false, 'This bill has only services, so it doesn’t need an E-Way Bill.'],
    ] as const) {
      const html = renderToStaticMarkup(
        <EwayThresholdNotice
          title={ewayServicesOnlyTitle(isChallan)}
          text={EWAY_SERVICES_ONLY_TEXT}
          isChallan={isChallan}
          testId="eway-services-only-notice"
          onClose={() => undefined}
        />,
      );
      expect(html).toContain('data-testid="eway-services-only-notice"');
      expect(html).toContain(expectedHeading);
      expect(html).toContain(EWAY_SERVICES_ONLY_TEXT);
      expect(html).toContain('>Close</button>');
      expect(html).not.toContain('probably doesn’t need');
      expect(html).not.toContain('Fix this first');
    }
  });
});
