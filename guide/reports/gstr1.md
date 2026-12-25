---
title: "GSTR-1 format: tables and JSON upload"
description: "The GSTR-1 tables and what goes in each, how to upload the JSON file on the GST portal, how to read its error report, and when to use GSTR-1A."
---

# GSTR-1 filing: format and JSON upload

**Reports → GSTR-1 Filing** checks your sales for a period and produces the JSON file for the GST portal. It does not file for you and does not connect to the portal. You upload the file yourself.

::: info For regular GST dealers
GSTR-1 is filed by regular taxpayers. A business on the **composition scheme** does not file GSTR-1 or GSTR-3B: this page is replaced by [CMP-08 and GSTR-4](./cmp08-gstr4). See [Composition scheme](../settings/composition-scheme).
:::

## GSTR-1 format: the tables

GSTR-1 is your list of sales for the period, sorted into numbered tables. These are the tables on the GST portal's GSTR-1 page ([GST portal user manual](https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm), checked 25 December 2026), and which of them the JSON file from Simple Invoicing fills:

| Table | What goes in it | In our JSON file |
|---|---|---|
| **4A, 4B, 6B, 6C** | B2B invoices: sales to buyers with a GSTIN (also SEZ and deemed exports) | Yes, as regular invoices without reverse charge |
| **5** | B2C (Large): inter-state invoices to buyers without a GSTIN above ₹1,00,000 | Yes |
| **6A** | Exports | No |
| **7** | B2C (Others): all other sales to buyers without a GSTIN, one line per state and rate | Yes |
| **8** | Nil-rated, exempt and non-GST supplies | No (0% sales go in as taxable rows at rate 0; see the warnings below) |
| **9B** | Credit and debit notes, to registered and to unregistered buyers | Credit notes only. A note to a buyer without a GSTIN lowers its Table 7 row instead, unless it is for an inter-state sale above the B2C (Large) limit |
| **9A, 9C, 10** | Changes to invoices, notes and B2C sales of earlier periods | No |
| **11** | Advances received and adjusted | No |
| **12** | HSN-wise summary, with separate B2B and B2C tabs | Yes, net of credit notes |
| **13** | Documents issued (invoice and note number ranges) | Yes |
| **14, 15** | Sales through e-commerce operators | No |

The B2B, B2CL and B2CS codes are explained in the [glossary](../help/glossary). Anything marked "No" you add on the portal yourself, after you upload the file.

**What is `ctin`?** If you open the JSON file, every B2B invoice and credit note sits under a `ctin` value. In our file that is the buyer's GSTIN: invoices are grouped by buyer.

## 1. Choose the period

The page opens on last month. A return covers **one whole calendar month**, or **one whole quarter** starting in January, April, July or October if you file quarterly.

Click **Validate & proceed**.

![Step 1 of GSTR-1 filing](/screens/gstr1-period.webp)

Changing a date sends you back to this step and clears the earlier results.

## 2. Fix any problems

The table lists each issue with its invoice, field and severity. Click an invoice number to open it.

![GSTR-1 validation results](/screens/gstr1-validate.webp)

**Errors** must be fixed, because the portal would reject them. **Warnings** let you continue, but read them.

| Error | How to fix it |
|---|---|
| **Not a return period** | Choose one whole month or quarter. |
| **Invoice number** too long or with invalid characters | GSTR-1 allows at most 16 characters: letters, digits, `-` and `/`, starting with a letter or digit. |
| **Duplicate invoice number** | Each number must be unique. |
| **Invalid GSTIN**, state code or check digit | Correct the GSTIN on the customer's ledger, then save the invoice again. |
| **Missing HSN**, wrong length, or not on GST's list | Correct it on the product, then save the invoice again. |
| **Not a GST slab** | The rate must be 0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28 or 40. |
| **Missing or zero taxable value** | Check the invoice's lines. |
| **CGST/SGST charged, but the place of supply is another state** (or the reverse) | Edit the invoice's place of supply so the tax heads match. |
| **The buyer's GSTIN is your own** | A sale to yourself is not a B2B supply. |

Credit notes get the same checks. The fix is different because they cannot be edited: cancel the note, correct the invoice, then raise the note again with the same date. It gets a new number.

Existing invoices keep the GSTIN saved when they were issued. GSTR-1 checks that saved value, including its state code and check digit, just as GSTR-3B does. An invalid saved GSTIN blocks JSON export until it is corrected; changing the ledger alone does not update old invoices. If a credit note prevents editing its source invoice, cancel the note before correcting the ledger and saving that invoice again.

Common **warnings**:

- **No GSTIN**: the invoice is filed as B2C.
- **Zero value**: the invoice is counted only in Table 13 (documents issued).
- **0% sales**: these are filed as taxable rows at rate 0, not in Table 8 (nil-rated or exempt) or Table 6 (zero-rated). Check with your accountant and correct them on the portal if needed.

After fixing, click **Re-run validation**. Once there are no errors, click **View summary**.

::: tip Skipping validation
**Skip validation** in step 1 jumps straight to the summary, which is useful for a dry run. The JSON and CSV exports still check again. JSON refuses to download while blocking errors exist, and CSV refuses if any item is missing an HSN.
:::

## 3. Review and export

The summary shows taxable value and tax for each category:

| Category | Includes |
|---|---|
| **B2B** | Sales to buyers with a GSTIN. |
| **B2CL** | Inter-state sales to unregistered buyers above ₹1,00,000 (₹2,50,000 for invoices dated before 1 August 2024). |
| **B2CS** | All other sales without a GSTIN. |
| **Credit notes** | Credit notes issued in the period. |

**Debit notes** always shows empty. The **HSN-wise summary** below is net of credit notes.

![The GSTR-1 summary with return categories and export buttons](/screens/gstr1-summary.webp)

There are three downloads:

- **Export JSON** is the file to upload to the portal. It needs a valid company GSTIN in [Company settings](../getting-started/company-setup), and is refused if the period is not a whole month or quarter.
- **Export CSV** is a copy for review and reconciliation, not for upload. It is refused if any item in the period has no HSN. Add the HSN on the product, then try again.
- **Export PDF** is a report for your records.

## 4. Upload the JSON file on the GST portal

These steps happen on the government portal, not in Simple Invoicing, and its screens may change:

1. Sign in at [gst.gov.in](https://www.gst.gov.in) and open **Services → Returns → Returns Dashboard**.
2. Choose the financial year and return period, then click **Search**.
3. In the GSTR-1 tile, click **Prepare Offline**, then **Choose File**, and pick the JSON file.
4. The portal shows the upload as **In Progress**, then **Processed** or **Processed with Error**.
5. If there are errors, click **Generate error report**. When it is ready, the link changes to **Download error report**. The file lists only the records that failed.
6. Correct those entries in Simple Invoicing, then export and upload again. The app does not read portal error reports, so match them up by invoice number.
7. Generate the summary (below), review the return, then file it on the portal.

The portal's [Returns Offline Tool manual](https://tutorial.gst.gov.in/downloads/invoiceuploadofflineutility.pdf) adds:

- A JSON file can be at most **5 MB**, and a file with up to 10,000 line items can be uploaded at one go. Split bigger returns into several uploads.
- To read the error report on a computer, open it in the free **Returns Offline Tool**: on its home page choose **Open Downloaded Error file from GST portal**. Each error is shown against its invoice number.

### "Summary for filing is not generated or is not available"

The GST portal's help pages we checked (16 December 2026) do not explain this message. This is what they do say about the summary:

- After your records are saved, click **Generate Summary**, then refresh the GSTR-1 dashboard. The status should change from **Not filed** to **Ready to file**.
- If you add or change records, click **Generate Summary** again.
- The portal's [GSTR-1 FAQ](https://tutorial.gst.gov.in/contextualhelp/Einv/GSTR_1.htm) says you can generate a summary only once every 10 minutes, so wait before you retry.
- According to the [GSTR-1 user manual](https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm), the portal stops the summary if the B2B tab of the HSN summary (Table 12) is empty while you have B2B sales. Table 13 (documents issued) is also required when you report invoices.
- Clear or correct any records the portal marks as errored or still processing.

- The portal also makes the summary by itself about every 30 minutes ([GSTR-1 FAQ](https://tutorial.gst.gov.in/userguide/returns/GSTR_1.htm)). Its [known issues list](https://tutorial.gst.gov.in/offlineutilities/gsterrorandresolution/gstissuesandsuggestedsolutions.pdf) suggests clearing the browser cache, clicking **Generate Summary**, and waiting 15 minutes before you refresh.

If it still fails, raise a ticket on the GST helpdesk with the exact message and a screenshot.

## Found a mistake after filing? GSTR-1A

**GSTR-1A** lets you correct records in a GSTR-1 you have already filed, or add ones you missed, for the same tax period. You can file it after GSTR-1 and until you file GSTR-3B for that period. It is optional and has no due date, and you can file only one GSTR-1A per period. It cannot change a buyer's GSTIN: that is corrected in a later GSTR-1. Source: the portal's [GSTR-1A FAQ](https://tutorial.gst.gov.in/userguide/returns/FAQs_Creation_of_Outward_Supplies_Return_in_GSTR-1A.htm), and rule 59(4A) of the CGST Rules, added by [Notification 12/2024-Central Tax](https://www.gstcouncil.gov.in/sites/default/files/2024-09/central-tax-12-2024-11072024.pdf).

Simple Invoicing does not make a GSTR-1A file. Correct the invoice or note in the app first, so your books match, then enter the same change in GSTR-1A on the portal.

Check the figures with your accountant before filing. Filing is your responsibility, and the portal's values are the ones that count.

Next, check your tax for the month with the [GSTR-3B worksheet](./gstr3b), so both returns agree before you file.
