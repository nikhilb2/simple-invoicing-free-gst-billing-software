---
title: "Credit notes and debit notes under GST"
description: "Issue a GST credit note or debit note against an invoice for a return or discount, and see how it changes stock, ledgers and returns."
---

# Credit and debit notes

Use a credit note to correct an invoice after it has been issued, for a return or a discount.

| Voucher | Use it when | Number |
|---|---|---|
| **Sales — credit note we issue** | You give a customer credit. | `CN-…` |
| **Purchase — credit note from a supplier** | A supplier gives you credit. It is recorded as a debit note on your side. | `DN-…` |

![The Credit notes page](/screens/credit-notes.webp)

## Issue a credit note

1. Go to **Sales → Credit / Debit Notes**, or open **Create Credit Note** from a [ledger](../ledgers/).
2. Choose the **Voucher** and **Ledger**.
3. Choose the **Type**:
   - **Return**: goods came back. Stock is restored.
   - **Discount**: a price reduction after the sale. Stock does not change.
4. Check the **Credit note date**, which cannot be in the future or before the invoice's date.
5. For a supplier's note, enter the **Supplier credit note #** and **Supplier credit note date** so it can be matched with GSTR-2B.
6. Enter a **Reason** if you like.
7. Under **Select invoice set**, tick one or more invoices.
8. Enter the amounts:
   - **Return**: **Credit qty** for each line. For a serial-tracked product (a phone with its IMEI, for example), the line lists the serial numbers that went out on that bill instead: tick the ones coming back, and **Credit qty** follows what you tick.
   - **Discount**: **Discount (incl tax)** for each line. The app splits it into taxable value and tax.
9. Click **Create Credit Note** or **Record Supplier Credit Note**.

Tax is reversed in the same CGST, SGST and IGST split as the original invoice.

## What it changes

| | Credit note you issue | Note from a supplier |
|---|---|---|
| **Ledger** | Credits the customer | Debits the supplier |
| **GST** | Lowers output tax, and is filed in GSTR-1, subject to the Section 34 deadline below | Lowers input credit. Nothing to file: the supplier declares it. |
| **Stock (Return)** | Goes up | Goes down |
| **Invoice dues** | Reduces the amount owed | |

::: warning Mind the date on GSTR-1
A note dated in an earlier month changes the GSTR-1 for that month, and later returns will not carry it. If that return is already filed, date the note in the current month. The app reminds you.
:::

## Limits to keep in mind

### GST deadline for a sales credit note

The outer Section 34 deadline is **30 November after the original sale's financial year ends**.
For example, a sale on 10 March 2025 has a deadline of 30 November 2025. That day is included;
a note dated 1 December is past the limit.

The app allows the note as a **commercial credit note** and shows a warning after creation.
It still changes the customer's balance and, for returns, stock. GSTR-1 validation names it,
but the JSON and CSV exports, HSN summary and GSTR-3B worksheet exclude its GST reduction.
Its issued number remains in GSTR-1 Table 13.

![Warning after creating a credit note past the GST deadline](/screens/credit-note-deadline.png)

Each original invoice is checked. If any is past its deadline, the whole note is excluded
from GST reductions; raise separate notes for eligible invoices and expired invoices.
This check does not change how supplier credit notes reduce input credit.

The law uses the **declaration date**, and an earlier annual return can bring the deadline
forward. The app only has the note date, so uses that as a proxy and does not check an
earlier annual return. A note within this date limit still needs those filing checks.

### Other limits

- One note covers **one ledger**, and all sales or all purchases.
- All its invoices must share one place of supply, and for sales, one GSTR-1 table such as B2B or B2CL. Otherwise raise one note for each.
- You cannot return more than was invoiced, or credit more than a line's total, across all notes.
- Cancelled invoices cannot be credited.
- Credit notes cannot be edited. Cancel and raise a new one.
- Returning stock to a supplier needs that stock to be on hand.
- **Serial-tracked products:** a customer Return takes back only the serials that went out on that bill and are still with the customer. A serial already returned, or sold again on another bill, is shown greyed with the note or bill it is on, and cannot be ticked. The returned units go back into stock. A Discount note takes no serials and does not put a unit back in stock. A return to a supplier of a serial-tracked product cannot be completed on this screen yet.

## Find, share and cancel

The **Credit note feed** on the right lets you search by note number, supplier note number, or customer or supplier name. You can filter by status, voucher and dates. **Export CSV** downloads the current page.

**View / Share** opens the note's PDF, with **Share**, **Print** and **Download**.

- A sales note prints as your **Credit Note**, addressed to the customer.
- A purchase note prints as your **Debit Note** with its `DN-…` number, addressed to the supplier. It cites the supplier's invoice number, and the supplier's credit note number if you entered one. Send it with the goods you return, so the supplier knows what to credit.

**View** on a Credit Note or Debit Note row in a [ledger](../ledgers/) opens the same preview.

::: danger Cancelling is immediate and permanent
**Cancel credit note** has no confirmation step and cannot be undone. Its stock movement is reversed and the invoice's balance is restored, so the same goods can be credited again on a new note. The cancelled note stays in the feed, marked **Cancelled**, and keeps its number. GSTR-1 counts it in Table 13 as issued and cancelled.
:::
