---
title: "Serial number in invoice: what GST asks"
description: "In a GST invoice the serial number is the bill's own number (Rule 46(b)), not the product's. When to print serials or IMEIs, and how to track them."
---

# Serial numbers and IMEIs

Serial tracking follows each individual unit, from the purchase that brought it in to the sale that sent it out. It suits phones, laptops, appliances and anything with a warranty.

Once a product is serial-tracked:

- its stock is always the number of serials you hold
- its inventory cannot be disabled by marking it inactive while serial tracking is on
- fractions are not allowed
- it can appear on only one line per invoice
- it cannot be produced through Produce Items yet

## Must a GST invoice show serial numbers or IMEIs?

No. The "serial number" in [Rule 46 of the CGST Rules](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html) is the invoice's own number: consecutive, up to 16 characters, and unique for the financial year (clause (b)). A product's serial number or IMEI is not in the rule's list. For the goods, the invoice must show their HSN code, description and quantity (clauses (g) to (i)).

Many phone and electronics shops print them anyway, so the bill shows which unit was sold when a customer comes back with a warranty claim or a return. Once a product is serial-tracked, the invoice PDF prints its serials under the item name, as **IMEI/SN:** followed by the numbers.

## Turn it on

**For a new product:** tick **Track individual serial numbers / IMEIs**. Then scan or type each serial in **Scan or type a serial to register** and click **Add**, or press Enter. The opening stock is the number of serials you enter.

**For a product that already has stock:** tick the same box in **All settings**. The **Enter the serials already in stock** dialog opens. Scan them one at a time or use **Or paste a list**, one per line or separated by commas. **Turn on serial tracking** stays disabled until the count matches your stock exactly. A product with fractional stock must be adjusted to a whole number first.

Turning tracking off is allowed, and the serial records stay for your history.

### Invoices from before you turned it on

An invoice or return saved while the product was not serial-tracked has no serials for it, and never asks for any. Cancelling it, restoring it or returning goods against it works without serials, as long as the units it takes off the shelf are units that have no serial.

When every unit on the shelf has a serial, restoring such a sale, or cancelling such a purchase or return, is refused: the app cannot tell which serials leave. Turn serial tracking off for the product, restore or cancel, then turn it back on and enter the serials of the units still on the shelf. Editing such an invoice needs no serials either: its line shows no serial picker, and you can save it as it is.

## Scan on an invoice

The scan bar appears on the invoice form once you have at least one serial-tracked product.

![Scanning serials into an invoice line](/screens/invoice-composer.webp)

**On a sale**, scan or type into **Scan serial / IMEI or product code**. The serial lands on the line for its product, and the line is created if it does not exist yet. The quantity follows the number of serials, so you cannot type it.

**On a purchase**, each scan in **Scan to register serial / IMEI** registers a new serial. **Paste list** adds many at once and shows a result for each one.

You can also use the box on each line, or click **Pick from stock** and **Select oldest** to choose from what you hold.

A hardware barcode scanner works without any setup. The app recognises its typing speed and submits by itself. If you type by hand, press Enter. The bar has a sound toggle for a beep on each scan.

Scanning a plain product barcode adds one unit of an untracked product. For a serial-tracked product, it adds the line and asks you to scan each serial.

## When a scan is refused

| Message | What it means |
|---|---|
| **Already added to line N.** | That serial is already on this invoice. |
| **Already sold on INV… (date)** | It was sold on that invoice. The **Open invoice** link takes you there. |
| **… belongs to …** | The serial is registered to a different product. |
| **No product or serial number found** | The code is not in your system. On a sale, check for a typing error or a missed purchase. |
| **Already registered to …** | On a purchase, this serial already exists. |
| **This product is serial tracked - scan or add at least one serial before saving.** | The line needs its serials before you can save. |

## Look up a serial

- Search for the serial in the **Products & Stock** search box. It finds the product even when the unit has been sold.
- Open **⋯** on a product's row and choose **Serial numbers** to list all its serials. Each shows **In stock** or **Sold**, with the invoice and date it came in and went out.

Cancelling a sale returns its serials to stock. A purchase cannot be cancelled while one of its serials has been sold, so cancel that sale first.

::: tip Returns of serial-tracked products
On a credit note for **Goods came back**, the line lists the serials on that bill: tick the ones going back. For a customer return they go back into stock; for a return to a supplier they leave it. A serial that cannot go back is greyed with the reason. See [Credit and debit notes](../sales/credit-notes#limits-to-keep-in-mind).
:::
