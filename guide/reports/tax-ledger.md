---
title: "Tax ledger and GST payable"
description: "Track CGST, SGST and IGST across every voucher and estimate the GST you owe for a period after input tax credit."
---

# Tax Ledger

**Reports → Tax Ledger** tracks CGST, SGST and IGST across every voucher, and estimates the GST you owe for a period after input credit.

![The Tax ledger](/screens/tax-ledger.webp)

## Choose what to see

Use the same date ranges as the [Day Book](./day-book), or your own **From** and **To**. You can also filter by **Voucher type** (sales or purchase) and **GST rate**. Unlike the Day Book, exports here follow all of these filters.

## The entries

There is one row per invoice per GST rate. Credit notes show with a **Credit Note** tag.

| Document | Side |
|---|---|
| Sales invoice | Debit (output tax) |
| Purchase invoice | Credit (input tax) |
| Credit note against a sale | Credit (reverses output tax) |
| Credit note against a purchase | Debit (reverses input tax) |

A credit note dated after the [GST deadline for its sale](../sales/credit-notes#gst-deadline-for-a-sales-credit-note) is listed with its taxable value but no GST, a **GST not counted** tag next to **Credit Note** says why, and the totals leave it out. GSTR-1 and the GSTR-3B worksheet leave it out too.

## Period totals and GST payable

**Period totals** shows **Sales** and **Purchases** apart: the taxable value of each, its GST, and the total with GST. Credit and debit notes are already taken off the side they belong to. If you filter to sales only or purchases only, it shows taxable value, GST and gross value for that side, and the balance for each of CGST, SGST and IGST.

![The GST payable and set-off panel](/screens/tax-payable.webp)

**GST payable** shows **Payable in cash** after credit set-off. The **Set-off** table shows, for each tax head, the output tax, input credit, amount set off and amount payable. Any credit left over is shown as carrying forward.

Credit is set off in the legally required order. IGST credit is used first, against IGST and then against CGST or SGST in whichever order leaves the least cash to pay. CGST credit pays CGST and then IGST. SGST credit pays SGST and then IGST. CGST and SGST credit never pay each other.

When sales returns exceed sales for a tax head, its negative output tax stays visible. That excess is not input tax credit and cannot pay another head. The portal carries negative liability forward separately for each tax head; this estimate does not track that balance.

::: warning This is an estimate for this period only
It does not include credit carried in from earlier periods, reverse charge or your cash ledger balance. If you filter to sales only, purchases only or one rate, the page warns you that the figure no longer shows what you actually owe.
:::

## Export

**Export PDF** and **Export CSV** download the entries using your current filters. The CSV ends with a **Direction** column (`Debit` or `Credit`, or `Not counted` for a credit note past the GST deadline), and the PDF shows Type and Direction columns, so the `Debit` rows minus the `Credit` rows match the net. A note against a sale is a Credit Note; a note against a purchase is a Debit Note.
