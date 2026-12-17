"""Creating an invoice row, shared by the invoice route and quotation conversion.

Flushes but never commits. Conversion has to land the invoice, its number, its stock
movement and the quotation's new status in one transaction, so a failure anywhere
rolls back all of it.
"""

from sqlalchemy.orm import Session

from src.models.company import CompanyProfile
from src.models.financial_year import FinancialYear
from src.models.invoice import Invoice
from src.schemas.invoice import InvoiceCreate
from src.services.document_totals import resolve_discount_mode
from src.services.financial_year import get_fy_for_date
from src.services.gst_tax_service import india_today
from src.services.invoice_processor import InvoiceProcessor
from src.services.sales_persons import remember_sales_person, sales_person_for_new_bill


def create_invoice_record(
    db: Session,
    payload: InvoiceCreate,
    *,
    created_by: int,
    company: CompanyProfile,
    active_fy: FinancialYear | None,
    keep_customer_sales_person: bool = False,
) -> tuple[Invoice, list[str]]:
    """Add the invoice to the session and return it with its warnings.

    ``keep_customer_sales_person``: the bill's sales person was copied by the server,
    not chosen, so it does not become the one the customer's next bill starts with.
    """
    if payload.invoice_date is None:
        # No date means today in India. Fixing it here, before the year and the
        # number are chosen, keeps the date, the year and the number in
        # agreement and sends it through the same refusal as a dated invoice
        # (#1156). The model's own default is UTC and would not.
        payload = payload.model_copy(update={"invoice_date": india_today()})
    # Determine which FY this invoice belongs to based on its date.
    # If the invoice date falls within a different FY, use that FY.
    fy_for_invoice = active_fy
    if payload.invoice_date:
        date_fy = get_fy_for_date(db, payload.invoice_date, company_id=company.id)
        if date_fy is not None:
            fy_for_invoice = date_fy
    fy_id = fy_for_invoice.id if fy_for_invoice else None
    # Checked before anything is written, so a refused sales person leaves no row.
    sales_person_id = sales_person_for_new_bill(db, company.id, payload)

    # Every new invoice, a duplicate or a conversion included, takes the bill
    # discount before GST (#1154); asking for after GST is refused here.
    discount_mode = resolve_discount_mode(None, payload.discount_mode, creating=True)
    invoice = Invoice(
        total_amount=0,
        created_by=created_by,
        company_id=company.id,
        discount_mode=discount_mode,
        sales_person_id=sales_person_id,
    )
    db.add(invoice)
    db.flush()
    InvoiceProcessor(db).apply_payload(
        invoice,
        payload,
        company,
        created_by=created_by,
        financial_year_id=fy_id,
        active_financial_year_id=active_fy.id if active_fy else None,
    )

    # The app's sessions run with autoflush=False (src/db/session.py), so the
    # lines apply_payload just added are still pending when the warnings below
    # read invoice.items: the lazy SELECT would run before the INSERTs and a
    # purchase at an unsupported rate would carry no warning on create (#1385).
    # Flushing also gives each line its id, which the warning names.
    db.flush()
    if not keep_customer_sales_person:
        remember_sales_person(invoice, payload, company)

    warnings = InvoiceProcessor.purchase_gst_warnings(db, invoice, company)
    if active_fy and payload.invoice_date:
        if not (active_fy.start_date <= payload.invoice_date <= active_fy.end_date):
            warnings.append("invoice_date_outside_fy")
    return invoice, warnings
