"""Server-side money limit messages (#1518)."""

from decimal import Decimal

import pytest
from fastapi import HTTPException

from src.services.document_totals import require_money_fits


def test_amounts_below_rounding_cutoff_pass():
    require_money_fits(
        Decimal("99999999.16"),
        Decimal("99999999.99"),
        Decimal("99999999.994"),
        item_name="Widget 18",
        currency_code="INR",
    )


@pytest.mark.parametrize(
    "amount",
    [
        Decimal("99999999.995"),
        Decimal("100000000"),
        Decimal("117999998.82"),
    ],
)
def test_line_too_large_message_inr(amount):
    with pytest.raises(HTTPException) as exc_info:
        require_money_fits(amount, item_name="Widget 18", currency_code="INR")
    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == (
        'The total for "Widget 18" is too large. '
        "A line must stay under ₹10,00,00,000. Lower the quantity or price."
    )


@pytest.mark.parametrize(
    ("document_word", "plural"),
    [
        ("bill", "bills"),
        ("quotation", "quotations"),
        ("delivery challan", "delivery challans"),
    ],
)
def test_document_too_large_message_inr(document_word, plural):
    with pytest.raises(HTTPException) as exc_info:
        require_money_fits(
            Decimal("118000000"),
            document_word=document_word,
            currency_code=None,
        )
    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == (
        f"The total of this {document_word} is too large. "
        f"A {document_word} must stay under ₹10,00,00,000. "
        f"Lower a quantity or price, or split it into two {plural}."
    )


@pytest.mark.parametrize(
    ("currency_code", "expected_limit"),
    [
        ("USD", "$100,000,000"),
        ("EUR", "€100,000,000"),
        ("GBP", "£100,000,000"),
    ],
)
def test_other_currencies_use_their_symbol_and_grouping(currency_code, expected_limit):
    with pytest.raises(HTTPException) as line_exc:
        require_money_fits(Decimal("100000000"), item_name="Widget 18", currency_code=currency_code)
    assert line_exc.value.detail == (
        f'The total for "Widget 18" is too large. '
        f"A line must stay under {expected_limit}. Lower the quantity or price."
    )

    with pytest.raises(HTTPException) as doc_exc:
        require_money_fits(Decimal("100000000"), document_word="bill", currency_code=currency_code)
    assert doc_exc.value.detail == (
        f"The total of this bill is too large. "
        f"A bill must stay under {expected_limit}. "
        "Lower a quantity or price, or split it into two bills."
    )
