import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, test } from 'vitest';
import {
  PDF_DOWNLOAD_FAILED,
  beginOnce,
  pdfDownloadErrorMessage,
  pdfDownloadedMessage,
  pdfFileNameFor,
} from './pdfDownload';
import { toBlobRequestError } from '../api/client';

function axiosError(response?: { status: number; data: unknown }) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(
    response ? 'Request failed' : 'Network Error',
    response ? 'ERR_BAD_RESPONSE' : 'ERR_NETWORK',
    config,
    {},
    response ? { ...response, statusText: '', headers: {}, config } : undefined,
  );
}

describe('beginOnce', () => {
  test('lets the first tap through and ignores the ones while it runs', () => {
    const running = { current: false };
    expect(beginOnce(running)).toBe(true);
    expect(beginOnce(running)).toBe(false);
    expect(beginOnce(running)).toBe(false);
    running.current = false;
    expect(beginOnce(running)).toBe(true);
  });
});

describe('pdfFileNameFor', () => {
  test('uses the number as it is', () => {
    expect(pdfFileNameFor('invoice', 'INV-2026-001')).toBe('invoice_INV-2026-001.pdf');
  });

  test('shows a slash as the underscore the browser saves', () => {
    expect(pdfFileNameFor('invoice', 'INV/26-27/001')).toBe('invoice_INV_26-27_001.pdf');
  });

  test('falls back to a numeric id', () => {
    expect(pdfFileNameFor('invoice', 42)).toBe('invoice_42.pdf');
  });
});

test('the done message names the file and says where it went', () => {
  expect(pdfDownloadedMessage('invoice_INV-2026-001.pdf')).toBe('invoice_INV-2026-001.pdf downloaded. Check your Downloads.');
});

describe('pdfDownloadErrorMessage', () => {
  test('no answer from the server gets the plain sentence, not "Network Error"', async () => {
    expect(await pdfDownloadErrorMessage(axiosError())).toBe(PDF_DOWNLOAD_FAILED);
    expect(PDF_DOWNLOAD_FAILED).toBe("Couldn't make the PDF. Check your internet and try again.");
  });

  test('a readable reason from the server is shown as it is', async () => {
    const blob = new Blob([JSON.stringify({ detail: 'Invoice not found' })], { type: 'application/json' });
    expect(await pdfDownloadErrorMessage(axiosError({ status: 404, data: blob }))).toBe('Invoice not found');
  });

  test('an answer with nothing readable gets the plain sentence', async () => {
    const blob = new Blob(['<html>Bad gateway</html>'], { type: 'text/html' });
    expect(await pdfDownloadErrorMessage(axiosError({ status: 502, data: blob }))).toBe(PDF_DOWNLOAD_FAILED);
  });

  test('quotation and challan fetchers: the server reason survives, no answer becomes the plain sentence', async () => {
    const blob = new Blob([JSON.stringify({ detail: 'Quotation not found' })], { type: 'application/json' });
    const withReason = await toBlobRequestError(axiosError({ status: 404, data: blob }), PDF_DOWNLOAD_FAILED);
    expect(await pdfDownloadErrorMessage(withReason)).toBe('Quotation not found');

    const noAnswer = await toBlobRequestError(axiosError(), PDF_DOWNLOAD_FAILED);
    expect(await pdfDownloadErrorMessage(noAnswer)).toBe(PDF_DOWNLOAD_FAILED);
  });

  test('anything else gets the plain sentence', async () => {
    expect(await pdfDownloadErrorMessage('boom')).toBe(PDF_DOWNLOAD_FAILED);
  });
});
