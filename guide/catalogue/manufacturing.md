---
description: "List the parts that go into a product you make, and record production that uses those parts and adds finished goods to stock."
---

# Manufacturing

If you assemble or make products, a product's **Parts** list says what goes into one finished unit (this is also called a bill of materials, or BOM). **Produce Items** then records each production run, taking the parts out of stock and adding the finished product.

Only admins and managers can change a product's parts or record production.

## List a product's parts

1. In **Products & Stock**, open the product's settings and tick **This product is manufactured in-house**. It then shows a **Made in-house** tag.
2. Open **⋯** on its row and choose **Parts**. You can also click **Edit parts** in the product's settings.
3. Choose a **Part**, enter its **Qty for one** (how much goes into **one** finished unit), and click **Add part**.
4. Repeat for each part.

![The Produce items page](/screens/produce-items.webp)

The **Parts cost for one** at the bottom uses the parts' selling prices, not their purchase prices, so treat it as a rough guide.

A product cannot be a part of itself, directly or through another product. The app refuses a part that would create such a loop. Adding a part that is already on the list is refused too: change its quantity in the list instead.

## Record production

1. Go to **Catalogue → Produce Items**.
2. Choose the **Product to produce**. The panel lists the parts needed and how many you have in stock.
3. Enter the **Quantity to produce** and any **Notes (optional)**, such as a batch number.
4. Click **Produce**.

In one step, each part's stock falls by the required amount and the finished product's stock rises. The run is logged under **Production history**.

The run is refused, with no stock changed, if any part is short. The message tells you which part and how much you need and have.

## Limits

- **Sub-assemblies are not broken down.** If a part is also made in-house, produce it first as its own run.
- **Serial-tracked products cannot be produced yet**, whether as the finished product or a part.
- **There is no undo.** To correct a mistaken run, [adjust the stock](./products#adjust-stock) of each product with a reason.
