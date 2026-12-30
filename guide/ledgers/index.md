---
title: "Customer and supplier ledgers"
description: "Create ledgers for customers and suppliers, read ledger statements, export them as PDF or CSV, and send them on WhatsApp or email."
---

# Ledgers

A **ledger** is the account for someone you deal with. The same type of ledger covers customers and suppliers, and one party can be both. Every invoice, receipt and credit note posts to a ledger, so its statement is your full history with that party.

![The Ledger master page](/screens/ledgers.webp)

Everyone can view ledgers and statements. Only admins and managers can create, edit or delete ledgers or email statements and reminders.

## Create a ledger

1. Go to **Ledgers** and click **Create ledger**.
2. Fill in the details:

   | Field | Notes |
   |---|---|
   | **Ledger name** | Required. |
   | **Phone number** | Optional. Used for the call and WhatsApp links. |
   | **GSTIN** | Optional. Spaces are removed and letters capitalised. Once valid, it shows the PAN and state code. |
   | **Opening balance** and **Type** | Optional. **Debit** means they owe you; **Credit** means you owe them. |
   | **Address** | Optional. Leave it blank for a walk-in customer. |
   | **Email**, **Website** | Optional. The email is used for sending documents. |
   | **Bank name**, **Branch**, **Account holder**, **Account number**, **IFSC** | Optional. |

3. Click **Create ledger**.

![The Create ledger form](/screens/ledger-new.webp)

The opening balance is dated the first day of the active financial year. Entering 0 or leaving it blank removes it.

### How GSTINs are checked

The app checks the format, the state code and the final check digit, and it blocks saving if any of them fail. This catches typing errors but does **not** confirm that the GSTIN is registered on the GST portal.

Each GSTIN can belong to only one ledger per company. The app has no separate state field: the state comes from the first two digits of the GSTIN.

## Find a ledger

Search by name, GSTIN, phone or email, and sort by name, newest or highest balance.

Each card shows a **Balance**. **Dr** means the party owes you and **Cr** means you owe them.

**Export CSV** downloads every ledger matching your search, with its balance. In the file, positive balances are debit and negative balances are credit.

## Read a statement

Click a ledger to open its statement.

![A ledger statement with a period summary and voucher entries](/screens/ledger-view.webp)

**Period view** defaults to the active financial year, and you can set your own **From** and **To** dates. The summary shows:

- **Opening**: the balance from everything dated before the From date
- **Debit** and **Credit**: the movement in the period
- the closing balance, which is opening + debit − credit

| Entry | Side |
|---|---|
| Sales invoice | Debit |
| Purchase invoice | Credit |
| Receipt (money in) | Credit |
| Payment (money out) | Debit |

Cancelled invoices and payments are left out.

Each invoice is marked **Paid**, **Part paid** (with the amount left) or **Unpaid**. The mark shows how the invoice stands today, not at the end of the period. A purchase bill is titled with the supplier's bill number when it has one, with your own number beside it.

Receipts and payments show which bills they were made against, with the same marks. From an entry you can view the invoice, open the receipt PDF, or edit or cancel the payment.

### See only unpaid or paid bills

Use **All**, **Unpaid** and **Paid** above the entries. **Unpaid** includes part-paid bills and shows the total left to pay or collect. **Unpaid** and **Paid** list bills only, so payments and the running balance are hidden.

This changes the screen only. The PDF, CSV, email and shared link always have every entry.

## Actions on a ledger

The **Record Receipt / Payment** button records money in or out. See [Cash and bank](../sales/cash-bank).

Its arrow opens **Send Reminder**, **Create Invoice**, **New credit note**, **Share Statement** and **Public Links**.

### Share or export a statement

Click **Preview / PDF**, which appears when the period has entries. You can then:

- **Download** the PDF or **Print** it
- **Export CSV**, with date, type, reference, debit, credit, running balance, supplier bill number, paid status, amount left and the bills each payment was made against
- **Email** the PDF for the period shown
- **Share** a public link limited to that period, and send it on WhatsApp. You can revoke the link later

### See or revoke public links

**Public Links** lists every live statement link for this ledger, including links sent in payment reminders. You can copy or revoke a link. A revoked link stops opening for anyone who has it, including customers with an old reminder email.

### Send a payment reminder

**Send Reminder** emails a summary of all unpaid sales invoices, across all dates and not just the selected period. It uses the ledger's email unless you type another. Email must be [set up](../settings/email) first.

## Saved delivery addresses

Under **Shipping / delivery addresses**, click **Add address** to store a warehouse or site. You can then pick it as the shipping address on an invoice. Deleting a saved address happens straight away, with no confirmation.

## Phone and WhatsApp links

Phone chips call the number on your phone. WhatsApp links open a chat with the number:

- A 10-digit number is assumed to be Indian and gets +91.
- For a foreign number, enter it with its country code.
- A number with fewer than 10 digits shows no WhatsApp chip in the list.

## Delete a ledger

Click the bin icon on the ledger's row.

**A ledger with no entries** is deleted after a simple confirmation. Admins and managers can do this.

**A ledger with entries** can be deleted too, but only by an admin. An opening balance counts as an entry. Deleting it cancels everything on the ledger, so the app first shows a preview of what will be cancelled:

- invoices (sales and purchase)
- credit and debit notes
- receipts and payments
- delivery challans
- quotations
- public share links

What happens:

- Stock and serial numbers go back, the same as when you cancel an invoice yourself.
- The entries stay in your books and reports, marked as cancelled.
- Share links to the ledger's statement and documents stop working.
- The ledger disappears from your lists and pickers. Its GSTIN can be used again on a new ledger.
- If any invoice is from a past month, a warning says it may already be in a GSTR-1 you filed. You may need to amend that return.

To go ahead, type the ledger name and click **Delete ledger and cancel entries**. Click **Keep ledger** to stop.

If a document cannot be cancelled, the delete is refused. The message names that document and says nothing was changed. Fix or cancel that document first, then try again.

::: warning You cannot undo this
Cancelled entries cannot be brought back, and the ledger cannot be restored.
:::
