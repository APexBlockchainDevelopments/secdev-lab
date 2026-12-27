# Test cases for money-as-float.yml.
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path


@dataclass
class Line:
    # ruleid: money-name-bound-to-float-python
    unit_price: float
    # ruleid: money-name-bound-to-float-python
    PAYOUT: float = 0
    # ok: money-name-bound-to-float-python
    fee: Decimal = Decimal("0.30")


def broken(
    cents: int,
    # ruleid: money-name-bound-to-float-python
    amount: float,
    # ruleid: money-name-bound-to-float-python
    fee: float = 1,
):
    # ruleid: money-name-bound-to-float-python
    price = 19.99
    # ruleid: money-name-bound-to-float-python
    prices["shirt"].total = cents * 1.0825
    # ruleid: money-name-bound-to-float-python
    subtotal += .5
    # ruleid: money-name-bound-to-float-python
    subtotal -= 0.3
    # ruleid: money-name-bound-to-float-python
    subtotal *= 1.0825
    # ruleid: money-name-bound-to-float-python
    refund = 1_999.99
    # ruleid: money-name-bound-to-float-python
    row["refund"] = float(cents)
    # ruleid: money-name-bound-to-float-python
    balances = cents / 100
    # ruleid: money-name-bound-to-float-python
    fee_cents = cents * 3 / 100
    # ruleid: money-name-bound-to-float-python
    amount_usd = round(cents / 100, 2)
    # ruleid: money-name-bound-to-float-python
    fee_eur = cents / 100
    # ruleid: money-name-bound-to-float-python
    fee_wei = cents / 3


def correct(dollars: str, quantity: int, seconds: float):
    # ok: money-name-bound-to-float-python
    amount_cents = round(Decimal(dollars) * 100)
    # ok: money-name-bound-to-float-python
    fee_cents = amount_cents * quantity * 30 // 10_000
    # ok: money-name-bound-to-float-python
    amount = Decimal(amount_cents) / 100
    # ok: money-name-bound-to-float-python
    total = round(Decimal(dollars), 2)
    # ok: money-name-bound-to-float-python
    refund = 100
    # Not money.
    # ok: money-name-bound-to-float-python
    price_file = Path("data") / "prices.csv"
    # ok: money-name-bound-to-float-python
    fee_rate = 0.03
    # ok: money-name-bound-to-float-python
    coffee = 0.5
    return amount, fee_cents, total, refund, price_file, fee_rate, coffee


# The rules don't know types, so these look like floats.
def known_false_alarm(price: Decimal, count: int):
    # todook: money-name-bound-to-float-python
    unit_price = price / count
    return unit_price
