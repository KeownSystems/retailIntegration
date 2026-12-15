from contextlib import contextmanager
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .database import get_database_uri

router = APIRouter()
Identifier = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,32}$")]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Line(Input):
    item_code: Identifier
    quantity: int = Field(gt=0, le=1_000_000)


class Lines(Input):
    items: list[Line] = Field(min_length=1, max_length=36)

    @model_validator(mode="after")
    def unique(self):
        if len({i.item_code for i in self.items}) != len(self.items):
            raise ValueError("Duplicate item code")
        return self


class Order(Lines):
    order_number: Identifier
    destination_code: Identifier
    order_type: Literal["manual", "automatic"] = "manual"


class Shipment(Input):
    shipment_number: Identifier


class Purchase(Lines):
    purchase_order_number: Identifier


class Delivery(Lines):
    receipt_number: Identifier


@contextmanager
def transaction(operation=None):
    try:
        with psycopg.connect(
            get_database_uri(), connect_timeout=3, row_factory=dict_row
        ) as db:
            if operation:
                # One allocator at a time for this single-warehouse demo.
                db.execute("SELECT pg_advisory_xact_lock(20261215)")
            yield db
    except (psycopg.IntegrityError, HTTPException) as exc:
        error = (
            exc
            if isinstance(exc, HTTPException)
            else HTTPException(409, "Duplicate identifier or invalid stock change")
        )
        if operation:
            with psycopg.connect(get_database_uri(), connect_timeout=3) as log:
                log.execute(
                    """INSERT INTO rejected_operations(operation_type,attempted_by,entity_type,rejection_reason)
                VALUES ('POST','demo',%s,%s)""",
                    (operation, error.detail),
                )
        raise error from None
    except psycopg.OperationalError:
        raise HTTPException(503, "Warehouse database unavailable") from None


def one(db, sql, *args):
    row = db.execute(sql, args).fetchone()
    if not row:
        raise HTTPException(404, "Unknown or inactive record")
    return row


def product(db, code):
    return one(
        db,
        "SELECT product_id,unit_cost_cents FROM products WHERE item_code=%s AND is_active",
        code,
    )


@router.get("/inventory")
def inventory():
    with transaction() as db:
        return db.execute("""SELECT p.*,i.*,quantity_on_hand-quantity_reserved AS available
            FROM inventory i JOIN products p USING(product_id) ORDER BY item_code""").fetchall()


@router.get("/destinations")
def destinations():
    with transaction() as db:
        return db.execute(
            "SELECT * FROM destinations ORDER BY destination_code"
        ).fetchall()


def details(db, number):
    order = one(
        db,
        """SELECT o.*,destination_code FROM replenishment_orders o JOIN destinations USING(destination_id)
                 WHERE order_number=%s""",
        number,
    )
    order["items"] = db.execute(
        """SELECT item_code,l.*,quantity_ordered-quantity_shipped-quantity_reserved AS backordered
        FROM replenishment_order_items l JOIN products USING(product_id)
        WHERE replenishment_order_id=%s ORDER BY item_code""",
        (order["replenishment_order_id"],),
    ).fetchall()
    return order


@router.get("/orders/{number}")
def get_order(number: Identifier):
    with transaction() as db:
        return details(db, number)


def refresh(db, oid):
    db.execute(
        """UPDATE replenishment_orders SET updated_at=clock_timestamp(),order_status=(
        SELECT CASE WHEN sum(quantity_shipped)=sum(quantity_ordered) THEN 'fulfilled'
                    WHEN sum(quantity_shipped)>0 THEN 'partially_fulfilled'
                    WHEN sum(quantity_reserved)<sum(quantity_ordered) THEN 'backordered'
                    ELSE 'allocated' END FROM replenishment_order_items WHERE replenishment_order_id=%s)
        WHERE replenishment_order_id=%s""",
        (oid, oid),
    )


def allocate(db, pid):
    free = one(
        db,
        "SELECT quantity_on_hand-quantity_reserved AS free FROM inventory WHERE product_id=%s FOR UPDATE",
        pid,
    )["free"]
    pending = db.execute(
        """SELECT replenishment_order_id,quantity_ordered-quantity_reserved-quantity_shipped AS needed
        FROM replenishment_order_items JOIN replenishment_orders USING(replenishment_order_id)
        WHERE product_id=%s AND order_status NOT IN ('cancelled','fulfilled')
        AND quantity_ordered>quantity_reserved+quantity_shipped ORDER BY replenishment_order_id""",
        (pid,),
    ).fetchall()
    for row in pending:
        take = min(free, row["needed"])
        if not take:
            break
        oid = row["replenishment_order_id"]
        db.execute(
            "UPDATE inventory SET quantity_reserved=quantity_reserved+%s,updated_at=now() WHERE product_id=%s",
            (take, pid),
        )
        db.execute(
            """UPDATE replenishment_order_items SET quantity_reserved=quantity_reserved+%s
             WHERE replenishment_order_id=%s AND product_id=%s""",
            (take, oid, pid),
        )
        free -= take
        refresh(db, oid)


@router.post("/orders")
def order(body: Order):
    with transaction("order") as db:
        dest = one(
            db,
            "SELECT destination_id FROM destinations WHERE destination_code=%s AND is_active",
            body.destination_code,
        )
        oid = one(
            db,
            """INSERT INTO replenishment_orders(order_number,external_order_number,destination_id,order_type)
            VALUES (%s,%s,%s,%s) RETURNING replenishment_order_id""",
            body.order_number,
            body.order_number,
            dest["destination_id"],
            body.order_type,
        )["replenishment_order_id"]
        for line in body.items:
            pid = product(db, line.item_code)["product_id"]
            db.execute(
                """INSERT INTO replenishment_order_items(replenishment_order_id,product_id,quantity_ordered)
                       VALUES (%s,%s,%s)""",
                (oid, pid, line.quantity),
            )
            allocate(db, pid)
        refresh(db, oid)
        return details(db, body.order_number)


def movement(db, pid, kind, change, source, number):
    db.execute(
        """INSERT INTO inventory_movements(product_id,movement_type,inventory_bucket,quantity_change,
        reference_type,reference_number,performed_by) VALUES (%s,%s,'on_hand',%s,%s,%s,'demo')""",
        (pid, kind, change, source, number),
    )


@router.post("/orders/{number}/shipments")
def ship(number: Identifier, body: Shipment):
    with transaction("shipment") as db:
        original = details(db, number)
        oid = original["replenishment_order_id"]
        if original["order_status"] == "cancelled" or not any(
            i["quantity_reserved"] for i in original["items"]
        ):
            raise HTTPException(409, "Nothing allocated")
        sid = one(
            db,
            """INSERT INTO shipments(shipment_number,replenishment_order_id,shipment_status,shipped_at)
                  VALUES (%s,%s,'shipped',now()) RETURNING shipment_id""",
            body.shipment_number,
            oid,
        )["shipment_id"]
        for line in original["items"]:
            pid, n = line["product_id"], line["quantity_reserved"]
            if not n:
                continue
            db.execute(
                """INSERT INTO shipment_items(shipment_id,replenishment_order_id,product_id,quantity_shipped)
                        VALUES (%s,%s,%s,%s)""",
                (sid, oid, pid, n),
            )
            db.execute(
                """UPDATE inventory SET quantity_on_hand=quantity_on_hand-%s,quantity_reserved=quantity_reserved-%s,
                        updated_at=now() WHERE product_id=%s""",
                (n, n, pid),
            )
            db.execute(
                """UPDATE replenishment_order_items SET quantity_reserved=0,quantity_shipped=quantity_shipped+%s
                         WHERE replenishment_order_id=%s AND product_id=%s""",
                (n, oid, pid),
            )
            movement(db, pid, "kiosk_shipment", -n, "shipment", body.shipment_number)
        refresh(db, oid)
        return details(db, number)


@router.get("/shipments")
def shipments():
    with transaction() as db:
        return db.execute("""SELECT shipment_number,order_number,destination_code,shipped_at,shipment_status,item_code,quantity_shipped
        FROM shipments JOIN shipment_items USING(shipment_id,replenishment_order_id)
        JOIN replenishment_orders USING(replenishment_order_id) JOIN destinations USING(destination_id)
        JOIN products USING(product_id) ORDER BY shipment_id,item_code""").fetchall()


def purchase_details(db, number):
    po = one(db, "SELECT * FROM purchase_orders WHERE purchase_order_number=%s", number)
    po["items"] = db.execute(
        """SELECT item_code,i.*,quantity_ordered-quantity_received AS outstanding
         FROM purchase_order_items i JOIN products USING(product_id) WHERE purchase_order_id=%s""",
        (po["purchase_order_id"],),
    ).fetchall()
    return po


@router.get("/purchase-orders/{number}")
def get_purchase(number: Identifier):
    with transaction() as db:
        return purchase_details(db, number)


@router.post("/purchase-orders")
def purchase(body: Purchase):
    with transaction("purchase") as db:
        oid = one(
            db,
            """INSERT INTO purchase_orders(purchase_order_number,supplier_id,order_status)
                  SELECT %s,supplier_id,'submitted' FROM suppliers WHERE supplier_code='DEMO' AND is_active
                  RETURNING purchase_order_id""",
            body.purchase_order_number,
        )["purchase_order_id"]
        for line in body.items:
            p = product(db, line.item_code)
            db.execute(
                """INSERT INTO purchase_order_items(purchase_order_id,product_id,quantity_ordered,unit_cost_cents)
                      VALUES (%s,%s,%s,%s)""",
                (oid, p["product_id"], line.quantity, p["unit_cost_cents"]),
            )
        return purchase_details(db, body.purchase_order_number)


@router.post("/purchase-orders/{number}/receipts")
def receive(number: Identifier, body: Delivery):
    with transaction("supplier_receipt") as db:
        po = purchase_details(db, number)
        if po["order_status"] not in ("submitted", "partially_received"):
            raise HTTPException(409, "Purchase order closed")
        oid = po["purchase_order_id"]
        rid = one(
            db,
            """INSERT INTO receipts(receipt_number,purchase_order_id,received_by)
                VALUES (%s,%s,'demo') RETURNING receipt_id""",
            body.receipt_number,
            oid,
        )["receipt_id"]
        for line in body.items:
            pid, n = product(db, line.item_code)["product_id"], line.quantity
            if not db.execute(
                """UPDATE purchase_order_items SET quantity_received=quantity_received+%s
                WHERE purchase_order_id=%s AND product_id=%s AND quantity_received+%s<=quantity_ordered""",
                (n, oid, pid, n),
            ).rowcount:
                raise HTTPException(409, "Exceeds outstanding purchase")
            db.execute(
                """INSERT INTO receipt_items(receipt_id,purchase_order_id,product_id,quantity_received,quantity_accepted)
                VALUES (%s,%s,%s,%s,%s)""",
                (rid, oid, pid, n, n),
            )
            db.execute(
                "UPDATE inventory SET quantity_on_hand=quantity_on_hand+%s,updated_at=now() WHERE product_id=%s",
                (n, pid),
            )
            movement(db, pid, "supplier_receipt", n, "receipt", body.receipt_number)
            allocate(db, pid)
        db.execute(
            """UPDATE purchase_orders SET updated_at=now(),order_status=CASE WHEN EXISTS(
            SELECT FROM purchase_order_items WHERE purchase_order_id=%s AND quantity_received<quantity_ordered)
            THEN 'partially_received' ELSE 'received' END WHERE purchase_order_id=%s""",
            (oid, oid),
        )
        return purchase_details(db, number)
