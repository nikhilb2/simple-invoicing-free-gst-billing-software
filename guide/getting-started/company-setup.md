---
description: "Set your GSTIN, logo, bank details, invoice terms, e-way bill settings and invoice number series for GST invoices in Simple Invoicing."
---

# Company setup

**Settings → Company** controls what appears on your invoices and how they are numbered. Everyone can open this page. Admins and managers can save changes, and only admins can see the invoice series.

![The Billing identity page](/screens/company.webp)

## Create your first business

The first time you sign in, **Add your business** asks only for your **Business name**. It starts with the name on your account (your Google name, or the name you confirmed when you verified your email), and you can change it. The box under the field shows how it will look at the top of your bills.

To add your GSTIN now, click **Have a GSTIN? Add it**. Leave it out if you are not registered. Click **Start billing**: the invoice composer opens with the first-invoice walkthrough running. Address, PAN, bank details and logo can be added on this page later.

While you have no business yet, the screen shows only this step, with **Sign out** and the help button. Settings and the rest of the app open once the business is added.

The dashboard's **Add your business address** reminder links directly to the address field in Settings → Company. Add it before generating an e-way bill; that screen also has an **Add address** button when the address is missing. New invoices use the address saved when they are created.

## Invoice header details

| Field | Notes |
|---|---|
| **Company name** | Required. |
| **Address** | Can be left for later when creating your first business. Complete it on this page for future invoices and e-way bills. |
| **GSTIN** | Optional. You need it to export GSTR-1 and join the marketplace. If you enter one, its format, state code and check digit are checked. |
| **Currency** | Starts on **INR - Indian Rupee**. USD, EUR, GBP and AED are also available. If you change it after creating invoices, the app asks you to confirm. Those invoices stay in the old currency and their amounts are not converted. Only new invoices use the new one. |
| **Phone number**, **Email**, **Website** | Optional, shown on your documents. |

Options below the form:

- **Default paper size**: A4, A5, 80 mm roll or 58 mm roll. It is used for downloads, emailed PDFs and share links. See [Printing on A5 and thermal printers](../settings/printing).
- **Show SKU column on invoice PDFs**: when off, the item description gets more width.
- **Show pay-online QR on invoice PDFs**: adds a QR code that opens a page where your customer can pay by UPI. See [Pay by UPI](../sales/sending#pay-by-upi).
- **Show "Pay by UPI" button on shared invoices**: adds tap-to-pay shortcuts. Turn it on only if your UPI ID is registered as a merchant, because otherwise apps such as Paytm warn your customer. The QR code works either way.

Click **Save company details**.

## Logo

Click **Choose file** under **Company Logo**. The logo must be a PNG or JPEG, no larger than **100 KB**. It appears on all generated PDFs.

Larger logos are refused, even though one on-screen message mentions 512 KB. The logo is resized to fit and saved as a JPEG, so a transparent background becomes solid.

## Additional Company Information

This text appears below the logo on all PDFs. Use it for taglines, registration numbers or compliance statements.

## Bank details

Bank details live with your accounts, not on this page. Go to **Sales → Cash & Bank → Manage Account**, or click the **Cash & Bank Accounts** link under the company details. If you have unsaved changes, the app offers to save them first. Only accounts with **Display on invoice PDF** ticked appear on invoices. See [Cash and bank](../sales/cash-bank#bank-and-cash-accounts).

If no account is displayed, the invoice preview tells you that customers cannot see where to pay. That note does not appear on the PDF.

## Invoice Terms

Add the terms that appear on your invoices. They are numbered automatically, in the order you add them. You can edit or delete a term, but not reorder it, so add them in the order you want.

## E-Way Bill Configuration

| Setting | What it does |
|---|---|
| **Enable E-Way Bill Generation** | When off, the e-way bill button is hidden everywhere. |
| **Local E-Way Threshold Amount** | The limit for deliveries within your state. Defaults to 50,000. |
| **Interstate E-Way Threshold Amount** | The limit for deliveries to other states. Defaults to 50,000. |
| **Always Show E-Way Button** | When off, the button is hidden on invoices below the limit. |

The thresholds are a guide and never block generation. States can set their own local limit, so check yours. See [E-way bills](../sales/sending#e-way-bills).

## Invoice series

This section sets how documents are numbered in the active [financial year](./financial-years). It has a card for each type: Sales, Purchase, Payment, Credit Note, Debit Note, Quotation and Proforma Invoice.

![Invoice series settings](/screens/invoice-series.webp)

| Setting | Meaning |
|---|---|
| **Prefix**, **Suffix** | Text before and after the number, in capitals. |
| **Separator** | Up to 3 characters between the parts. Defaults to `-`. |
| **Pad digits** | 001 has 3 digits. |
| **Include year**, **Year format** | YYYY (2026), MM-YYYY (04-2026) or FY (2025-26). YYYY is the year your financial year starts in, so January to March 2027 in FY 2026-27 prints 2026. MM-YYYY uses the calendar year of the document date (01-2027). |
| **Next number** | The next number to use. |

The **Preview** line shows the result. The default for sales is `INV-2026-001`. Click **Save** on the card.

- Changes apply to the next document. Numbers already issued do not change.
- A new financial year restarts at 1 and copies the format.
- Sales and purchase bills must use number formats that differ, for example `INV` and `PINV`. The app refuses a sales or purchase format that would print the same numbers as the other, because sales numbers must run without gaps.

::: warning Keep sales numbers GSTR-1 friendly
If your company has a GSTIN, sales and credit note numbers can have **at most 16 characters**, must start with a letter or digit, and can only use letters, digits, `-` and `/`. The app refuses a format that breaks this, and warns you when a series is about to run out of room.
:::
