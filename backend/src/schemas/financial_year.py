import re
from datetime import date, datetime
from pydantic import BaseModel, model_validator, field_validator
from typing import Optional

# About 12 months, counting both the first and the last day. The start month is
# left open: some companies do not run April to March.
MIN_YEAR_DAYS = 364
MAX_YEAR_DAYS = 366

# The label is printed in invoice numbers, so it takes the characters GSTR-1
# allows there (letters, digits, "-" and "/") plus spaces, as in "FY 2027-28".
LABEL_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9 /-]*")
MAX_LABEL_LENGTH = 30


class FinancialYearOut(BaseModel):
    id: int
    label: str
    start_date: date
    end_date: date
    is_active: bool
    created_at: Optional[datetime] = None
    # Set only by creating a year, for number series its new label pushes over
    # the GSTR-1 number rule. The year is created either way.
    warnings: list[str] = []

    class Config:
        from_attributes = True


class FinancialYearCreate(BaseModel):
    label: str
    start_date: date
    end_date: date

    @field_validator("label", mode="before")
    @classmethod
    def strip_and_validate_label(cls, value):
        if not isinstance(value, str):
            return value
        value = value.strip()
        if not value:
            raise ValueError("label must not be blank")
        if len(value) > MAX_LABEL_LENGTH:
            raise ValueError(f"label must be at most {MAX_LABEL_LENGTH} characters")
        if not LABEL_PATTERN.fullmatch(value):
            raise ValueError("label may only use letters, digits, spaces, '-' and '/', like 2027-28")
        return value

    @model_validator(mode="after")
    def validate_date_range(self):
        if self.end_date <= self.start_date:
            raise ValueError("end_date must be after start_date")
        days = (self.end_date - self.start_date).days + 1
        if not MIN_YEAR_DAYS <= days <= MAX_YEAR_DAYS:
            raise ValueError(
                f"A financial year must be about 12 months ({MIN_YEAR_DAYS} to {MAX_YEAR_DAYS} days), not {days} days"
            )
        return self
