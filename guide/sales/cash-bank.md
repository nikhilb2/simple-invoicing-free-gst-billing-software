---
description: "Record receipts and payments, allocate them to invoices, and track the balance of each cash and bank account."
---

# Cash and bank

Record money coming in and going out, allocate it to invoices, and see the balance of each account.

Admins, managers and staff can record receipts and payments. Only admins and managers can edit or cancel them, or record an opening balance; staff get "Insufficient permissions" for those.

## Bank and cash accounts

**Sales → Cash & Bank → Manage Account** opens your accounts. Every new company starts with a **Cash** account. Add your bank accounts here.

![Cash & Bank Accounts](/screens/accounts.webp)

1. Under **Add account**, choose the **Type**: **Bank** or **Cash**.
2. Enter a **Display name** and the **Opening available balance**.
3. For a bank account, enter the **Bank name**, **Branch name**, **Account number**, **Bank account name** and **IFSC**.
4. Optional: enter a **UPI ID** in the form `name@bank`, for [Pay by UPI](./sending#pay-by-upi).
5. Tick **Display on invoice PDF** to print the bank details on invoices.
6. Click **Add account**.

Accounts cannot be deleted. **Deactivate** asks first, showing the account's balance, then hides it from new receipts and payments. A deactivated account stays viewable in **Cash & Bank**, under **Inactive accounts** in the account list, so you can still see its balance and past entries. The form is only editable by admins.

## Money received for one bill

When a customer pays a bill, record it from the bill itself. Use **Payment received** on the bill's row in [Invoice Dues](./dues), or **Record payment** on its card in the [Invoice Feed](./invoice-feed) or in its [preview](./sending). A short **Payment received** sheet opens for that bill.

1. **Amount received** starts at the full amount still due. Change it if they paid part.
2. Under **How did they pay?**, choose **Cash**, **UPI**, **Bank transfer** or **Cheque**. Next time the sheet starts on the one you chose.
3. The date is today. To change it, click **Change date**.
4. Click **Save payment**.

Above the button, a line tells you what is left, such as "After this, nothing is due on this bill." After saving, a message shows the amount received and what is still due, or that the bill is paid.

The money goes to the account that matches how they paid. **Cash** goes to your Cash account. **UPI**, **Bank transfer** and **Cheque** go to the bank account you used last, or your first bank account. To choose another account, click **More details: account, reference, note, other bills** and change **Money went to**. You can also add a **Reference (optional)**, such as a UPI or cheque number, and a **Note (optional)** there.

The payment is allocated to this bill, so its balance on [Invoice Dues](./dues) goes down straight away.

- **Paid more than the bill?** The sheet says how much more. The extra stays with the customer as advance.
- **One payment for several bills?** Under **More details**, click **Settle other bills of this customer**. This shows the same allocation list as the full receipt form below.

## Record a receipt against invoices

A receipt is money you receive. You can start one from a [ledger's page](../ledgers/) with **Record Receipt / Payment**, or by choosing **Receipt** as the bill type on the Invoices page.

![Recording a receipt](/screens/receipt-modal.webp)

1. Enter the **Amount**.
2. Choose the **Account** it went into. It starts on your Cash account.
3. Check the **Date**, and choose the **Mode**: Cash, Bank Transfer, UPI or Cheque.
4. Add a **Reference (optional)**, such as a cheque number or transaction ID.
5. Under **Invoice Allocation**, click **Auto Select Oldest** to settle the oldest invoices first, or tick invoices and enter the **Allocated amount** yourself.
6. Click **Save Receipt**.

The status line shows what is allocated and unallocated. You can allocate part of the amount, and pay part of an invoice. You cannot allocate more than the receipt or more than an invoice has remaining.

::: tip Always allocate when you can
Only allocated money reduces an invoice's remaining balance on [Invoice Dues](./dues), and marks the invoice as paid. An unallocated receipt still counts on the ledger's balance.
:::

Each receipt has a PDF you can open from the ledger's statement, using **Receipt**, then share, print or download.

## Record a payment

A payment is money you pay out, usually to a supplier.

**From a ledger,** choose **Payment** in the **Record Receipt / Payment** dialog. You can allocate it against that supplier's purchase invoices.

**From the Invoices page,** choose **Payment** as the bill type, then enter the **Account**, **Payment mode**, **Reference #** and **Amount**, and click **Create payment voucher**. This route has no allocation, so use the ledger when you want to settle particular bills.

## The register

**Sales → Cash & Bank** lists the entries for one account.

![The Cash & Bank register](/screens/cash-bank.webp)

Choose an **Account**, or **Unallocated** for older entries saved without an account, and a date range. It defaults to the active financial year.

- **Credit** is money in. **Debit** is money out.
- **Available balance** = opening balance + credits − debits.

### Entries with no party

Use **Add Entry** for things that do not involve a ledger, such as an ATM withdrawal or a cash deposit. Choose **Debit (withdrawal / outflow)** or **Credit (deposit / inflow)**, enter the amount and date, and add a **Description**.

### Edit or delete an entry

**Edit** keeps any allocations and reference. An entry cannot move to a different financial year. To do that, delete it and record a new one.

**Delete** cancels the entry and removes its effect on invoice balances.

Receipts and payments share one number series, `PAY-…`.
