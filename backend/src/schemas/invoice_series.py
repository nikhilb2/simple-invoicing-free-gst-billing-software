from datetime import datetime
from pydantic import BaseModel, Field
from typing import Literal, Optional


class InvoiceSeriesOut(BaseModel):
    id: int
    voucher_type: str
    financial_year_id: Optional[int] = None
    prefix: str
    suffix: str
    include_year: bool
    year_format: str
    separator: str
    next_sequence: int
    # The counter the next bill really gets: the stored one, moved past numbers
    # already used in this format. Filled in by the route.
    next_free_sequence: Optional[int] = None
    pad_digits: int
    created_at: Optional[datetime] = None
    # Set when this series' numbers are about to break, or already break, the
    # GSTR-1 number rule. Filled in by the route.
    gstr1_warning: Optional[str] = None

    class Config:
        from_attributes = True


class InvoiceSeriesUpdate(BaseModel):
    prefix: str
    suffix: str = ""
    include_year: bool = True
    year_format: Literal["YYYY", "MM-YYYY", "FY"] = "YYYY"
    separator: str = "-"
    pad_digits: Literal[2, 3, 4] = 3
    # Leave room for issuing numbers to increment the PostgreSQL Integer counter.
    next_sequence: Optional[int] = Field(default=None, ge=1, le=999_999_999)
