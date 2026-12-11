---
title: "Quotations and proforma invoices"
description: "Make quotations and proforma invoices as PDF, follow them up, and convert them into a GST invoice when the customer accepts."
head:
  - - script
    - type: application/ld+json
    - '{"@context":"https://schema.org","@type":"VideoObject","name":"Quotation Kaise Banaye Mobile Se | Free App | Simple Invoicing","description":"A short Hinglish video: how to make a quotation on your phone with Simple Invoicing, send it on WhatsApp and convert it into a GST invoice.","thumbnailUrl":["https://i.ytimg.com/vi/GdfstMKmUYk/hqdefault.jpg"],"uploadDate":"2026-12-07T07:36:02-08:00","duration":"PT2M5S","embedUrl":"https://www.youtube-nocookie.com/embed/GdfstMKmUYk","contentUrl":"https://youtu.be/GdfstMKmUYk"}'
---

# Quotations and proforma invoices

A **quotation** or **proforma invoice** is an offer. Nothing here affects stock, ledgers, reports or GST returns until you convert it to an invoice. They have their own numbers (`QT-…` and `PI-…`), so they never use up an invoice number.

<div class="video-embed">
  <iframe src="https://www.youtube-nocookie.com/embed/GdfstMKmUYk" title="Quotation Kaise Banaye Mobile Se | Simple Invoicing" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

[Watch on YouTube](https://youtu.be/GdfstMKmUYk): quotation kaise banaye mobile se (Hinglish, about 2 minutes)

![The Quotations list](/screens/quotations.webp)

## Create one

1. Go to **Sales → Quotations** and click **New quotation** or **New proforma**.
2. Choose the **Ledger** and add lines, as with an [invoice](./invoices).
3. Check **Valid until**. It defaults to 30 days after the document date. Leave it blank for no expiry.
4. Click **Create quotation** or **Create proforma invoice**.

Stock is not checked, so you can quote items you do not have yet.

The bill discount works as on an [invoice](./invoices#bill-discount): it comes off the subtotal before GST. A quotation saved before this change keeps its discount after GST until you switch it.

The PDF states that it is not a tax invoice and cannot be used to claim input tax credit, and that the GST shown is an estimate.

A quotation or proforma has a **Place of supply**, as a sales bill does. It sits under **Customer** and starts at the state on the customer's GSTIN. For a customer with no GSTIN it starts at the state of their last sales bill, or else at your own state. Tap **Change** to pick another state. Another state gives IGST; your own state gives CGST + SGST. The place of supply is saved with the document, printed on the PDF and the share page, and kept by **Convert to invoice** and **Duplicate**.

Quotations saved before this field existed have no place of supply. They keep their totals, and their tax is split by comparing the two GSTINs. When you convert one for a customer with no GSTIN whose last sales bill went to another state, the invoice starts at that state, and the box at the top says the tax is now IGST instead of CGST + SGST. The total tax stays the same.

## Follow it up

Click a number to open its preview, where you can **Share**, **Print** or **Download** it. The **⋯** menu holds the actions.

| Status | Meaning | Available actions |
|---|---|---|
| **Open** | Waiting for an answer. | Edit, Convert, Mark accepted, Mark declined, Duplicate, Share, Cancel |
| **Accepted** | The customer agreed. | Edit, Convert, Reopen, Duplicate, Share, Cancel |
| **Declined** | The customer said no. | Reopen, Duplicate, Share, Cancel |
| **Expired** | Open or accepted, past **Valid until**. | You can still edit it to extend, or convert it. |
| **Converted** | An invoice was made from it. Restoring that invoice after cancelling it brings this status back. | Duplicate, Share |
| **Cancelled** | Withdrawn. It keeps its number. | Duplicate |

You can add a note when you change status, such as "PO 123 by email". If you edit an accepted quotation, it stays accepted, so reopen it first if the customer needs to agree to the changes.

Filter by status, search by number or party, or narrow to one document type.

## Convert to an invoice

1. Click **Convert**, or **Convert to invoice** in the menu.

   ![Converting a quotation to an invoice](/screens/quotation-convert.webp)

2. Review the form. The date is today, and the reference says which quotation it came from. You can change the lines. Warnings point out anything that has changed, such as a GST rate, a tax split or a stock shortfall.
3. Scan serials for any serial-tracked products.
4. Click **Create invoice**.

The invoice takes stock out, uses the next invoice number, and marks the quotation as converted.

Good to know:

- The invoice keeps the quoted price. If it differs from the current list price, the conversion box shows both prices in a note. The GST rate uses the current rate.
- A quotation can only have one live invoice.
- If you quote 10 and invoice 6, the remaining 4 do not stay open on the quotation.
- If you cancel the invoice, the quotation returns to Open or Accepted.
- If you restore the cancelled invoice, the quotation is marked Converted again, even if you cancelled it in the meantime. A share link you did not revoke works again; a revoked link stays revoked. None of this happens if the customer was deleted: that quotation stays Cancelled and the invoice still restores.
