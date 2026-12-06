"""An SMTP update cannot blank the saved password; omitting it is fine."""

import pytest
from pydantic import ValidationError

from src.schemas.smtp_config import SmtpConfigUpdate


def test_update_rejects_empty_password():
    with pytest.raises(ValidationError):
        SmtpConfigUpdate(password="")


def test_update_without_password_keeps_it_unset():
    update = SmtpConfigUpdate(host="smtp.example.com")
    assert update.password is None
    assert "password" not in update.model_dump(exclude_unset=True)


def test_update_keeps_password_untouched():
    assert SmtpConfigUpdate(password="  spaced  ").password == "  spaced  "
