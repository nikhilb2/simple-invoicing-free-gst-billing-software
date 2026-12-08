from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, func, text

from src.db.base import Base


class SalesPerson(Base):
    """Who made a sale (#1456): a name picked on a sales bill, not a login.

    Never deleted, so a bill keeps its sales person for life. Deactivating one
    stops it being put on new bills; the bills that already have it keep it.
    """

    __tablename__ = "sales_persons"
    __table_args__ = (
        # One name once per company, whatever its case: "Ravi" and "ravi" are the
        # same person to the shop. Inactive names count too, so a removed person
        # is brought back rather than added a second time.
        Index("ux_sales_persons_company_lower_name", "company_id", func.lower(text("name")), unique=True),
    )

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("company_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    # Optional contacts (#1551), for sending the person their sales report.
    # NULL is "none"; both are trimmed and checked by the API schema.
    phone = Column(String(20), nullable=True)
    email = Column(String(254), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
