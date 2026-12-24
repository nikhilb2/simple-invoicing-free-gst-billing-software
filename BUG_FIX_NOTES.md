# Frontend test fixes

| Area | Issue | Fix |
| --- | --- | --- |
| Quotation preview, item production, and first-invoice walkthrough | The first test in each file timed out at five seconds during the initial component import. | Import the components when Vitest loads the test files. Initialize mocks before the imports and reset test data before each render where needed. |
| Ledger statement | The first test used a longer timeout to allow for a dynamic import. Each case also reset the module cache and reloaded the page. | Import the page once and reset the mocked ledger statement state before each render. The tests use the default timeout and still cover PDF availability, voucher references, and invoice numbers. |
| Credit notes, catalogue row actions, and the invoice composer | Source and CSS assertions that look for literal line breaks can fail when a Windows checkout uses CRLF. | Normalize CRLF to LF before the assertions. |

## Verification

- `npm test -- --run` finished with 4,156 passed and 1 skipped.
- `npm run build` passed.
