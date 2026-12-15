"""Test paise rounding when a bill discount is apportioned across lines."""

from decimal import Decimal

import pytest

from src.services.invoice_discounts import split_by_weight


@pytest.mark.parametrize(
    ("amount", "weights", "expected"),
    [
        ("100", ("1", "1", "1"), ("33.34", "33.33", "33.33")),
        ("0.05", ("1", "2", "3"), ("0.01", "0.02", "0.02")),
        ("100", ("1", "3", "3"), ("14.29", "42.85", "42.86")),
        ("-100", ("1", "1", "1"), ("-33.34", "-33.33", "-33.33")),
    ],
    ids=("equal-thirds", "largest-last", "first-of-two-largest", "negative"),
)
def test_split_by_weight_conserves_amount(amount, weights, expected):
    parts = split_by_weight(Decimal(amount), list(map(Decimal, weights)))

    assert parts == list(map(Decimal, expected))
    assert sum(parts, Decimal("0.00")) == Decimal(amount)


@pytest.mark.parametrize(
    ("amount", "weights"),
    [
        ("0", ("1", "2")),
        ("100", ("0", "0")),
        ("100", ("1", "-2")),
    ],
    ids=("zero-amount", "zero-total-weight", "negative-total-weight"),
)
def test_split_by_weight_preserves_line_count_and_zero_precision(amount, weights):
    parts = split_by_weight(Decimal(amount), list(map(Decimal, weights)))

    assert [str(part) for part in parts] == ["0.00"] * len(weights)
