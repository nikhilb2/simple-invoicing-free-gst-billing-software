import json

import pytest
from pydantic import ValidationError

from src.schemas.credit_note import CreditNoteCreate


def discount_note(amount) -> str:
    return json.dumps(
        {
            "ledger_id": 1,
            "invoice_ids": [1],
            "credit_note_type": "discount",
            "items": [
                {"invoice_id": 1, "invoice_item_id": 1, "discount_amount_inclusive": amount}
            ],
        }
    )


# JSON clients send the amount either as a number or as a string.
@pytest.mark.parametrize("as_sent", [float, str])
@pytest.mark.parametrize("amount", ["0", "0.001", "0.004", "0.009", "-1", "0.015", "10.005"])
def test_discount_amount_smaller_than_a_paisa_is_refused(amount, as_sent):
    with pytest.raises(ValidationError) as refused:
        CreditNoteCreate.model_validate_json(discount_note(as_sent(amount)))

    (error,) = refused.value.errors()
    assert error["loc"] == ("items", 0, "discount_amount_inclusive")


@pytest.mark.parametrize("as_sent", [float, str])
@pytest.mark.parametrize("amount", ["0.01", "1", "1180.50", "1180.55"])
def test_discount_amount_of_whole_paise_is_accepted(amount, as_sent):
    note = CreditNoteCreate.model_validate_json(discount_note(as_sent(amount)))

    assert float(note.items[0].discount_amount_inclusive) == float(amount)
