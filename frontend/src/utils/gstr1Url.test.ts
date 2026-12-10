import { describe, expect, test } from 'vitest';
import { isUsableGstr1Period, readGstr1Params, writeGstr1Params } from './gstr1Url';

const NOV = { fromDate: '2026-11-01', toDate: '2026-11-30' };

describe('isUsableGstr1Period', () => {
  test('accepts real dates when From is on or before To', () => {
    expect(isUsableGstr1Period(NOV)).toBe(true);
    expect(isUsableGstr1Period({ fromDate: '2026-11-30', toDate: '2026-11-30' })).toBe(true);
  });

  test('rejects empty, impossible and reversed dates', () => {
    expect(isUsableGstr1Period({ fromDate: '', toDate: '2026-11-30' })).toBe(false);
    expect(isUsableGstr1Period({ fromDate: '2026-11-01', toDate: '' })).toBe(false);
    expect(isUsableGstr1Period({ fromDate: '2026-02-30', toDate: '2026-03-01' })).toBe(false);
    expect(isUsableGstr1Period({ fromDate: '2026-12-01', toDate: '2026-11-30' })).toBe(false);
  });
});

describe('readGstr1Params', () => {
  test('a good address gives the period and the step', () => {
    expect(readGstr1Params('?from=2026-11-01&to=2026-11-30&step=validate')).toEqual({ period: NOV, step: 'validate' });
    expect(readGstr1Params('from=2026-10-01&to=2026-12-31&step=summary')).toEqual({
      period: { fromDate: '2026-10-01', toDate: '2026-12-31' },
      step: 'summary',
    });
  });

  test('no step means step 1, and the dates still count', () => {
    expect(readGstr1Params('?from=2026-11-01&to=2026-11-30')).toEqual({ period: NOV, step: 'select-period' });
  });

  test('an empty address is step 1 with no period', () => {
    expect(readGstr1Params('')).toEqual({ period: null, step: 'select-period' });
  });

  test('missing, malformed or impossible dates show step 1 with no period', () => {
    for (const search of [
      '?step=validate',
      '?from=2026-11-01&step=validate',
      '?from=bad&to=2026-11-30&step=validate',
      '?from=2026-11-31&to=2026-11-30&step=validate',
      '?from=2026-02-30&to=2026-03-01&step=summary',
    ]) {
      expect(readGstr1Params(search)).toEqual({ period: null, step: 'select-period' });
    }
  });

  test('from after to shows step 1 with no period', () => {
    expect(readGstr1Params('?from=2026-12-01&to=2026-11-01&step=validate')).toEqual({ period: null, step: 'select-period' });
  });

  test('an unknown step is step 1', () => {
    expect(readGstr1Params('?step=oops')).toEqual({ period: null, step: 'select-period' });
    expect(readGstr1Params('?from=2026-11-01&to=2026-11-30&step=oops')).toEqual({ period: NOV, step: 'select-period' });
  });
});

describe('writeGstr1Params', () => {
  test('writes the period and a step', () => {
    expect(writeGstr1Params({ ...NOV, step: 'validate' })).toBe('from=2026-11-01&to=2026-11-30&step=validate');
    expect(writeGstr1Params({ ...NOV, step: 'summary' })).toBe('from=2026-11-01&to=2026-11-30&step=summary');
  });

  test('step 1 leaves the step out', () => {
    expect(writeGstr1Params(NOV)).toBe('from=2026-11-01&to=2026-11-30');
    expect(writeGstr1Params({ ...NOV, step: 'select-period' })).toBe('from=2026-11-01&to=2026-11-30');
  });

  test('a half-typed date is left out', () => {
    expect(writeGstr1Params({ fromDate: '', toDate: '2026-11-30' })).toBe('to=2026-11-30');
  });

  test('what is written reads back the same', () => {
    expect(readGstr1Params(writeGstr1Params({ ...NOV, step: 'validate' }))).toEqual({ period: NOV, step: 'validate' });
  });
});
