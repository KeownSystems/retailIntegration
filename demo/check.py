"""Run read-only opening checks, or exercise both demo APIs with --run-demo."""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def call(port, path, data=None, status=200):
    request = Request(
        f"http://127.0.0.1:{port}/{path}",
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=10) as response:
            result = json.load(response)
            assert response.status == status, (path, response.status, result)
            return result
    except HTTPError as exc:
        if exc.code != status:
            raise RuntimeError((path, exc.code, exc.read())) from exc


def retail(*args):
    return call(3000, *args)


def warehouse(*args):
    return call(8000, *args)


def kiosk(location, sku):
    return next(i for i in retail("inventory/" + location) if i["sku"] == sku)


def wh(code):
    return next(i for i in warehouse("inventory") if i["item_code"] == code)


def opening():
    for api in (retail, warehouse):
        assert api("health")["status"] == "healthy"
    assert len(retail("products")) == 36 and len(retail("locations")) == 3
    assert len(warehouse("destinations")) == 3
    assert (
        not retail("orders")
        and not retail("sales")
        and not retail("receipts")
        and not warehouse("shipments")
    )
    for n, total in [("001", 256), ("002", 236), ("003", 253)]:
        items = retail("inventory/" + n)
        assert len(items) == 36 and sum(i["quantityOnHand"] for i in items) == total
        assert all(not i["outstanding"] and not i["quantityDamaged"] for i in items)
    items = warehouse("inventory")
    assert len(items) == 36 and sum(i["available"] for i in items) == 3155
    assert all(not i["quantity_reserved"] for i in items)
    print("Opening totals and health OK")


def exercise():
    def check(n, sku):
        return retail("refill-checks", {"locationNumber": n, "sku": sku})["order"]

    sale = {"locationNumber": "001", "sku": "101", "quantity": 1, "saleNumber": "S1"}
    retail("sales", dict(sale, quantity=6), 409)
    retail("sales", dict(sale, quantity=-1), 422)
    result = retail("sales", sale)
    assert (
        result["sale"]["total"] == "24.99"
        and result["order"]["items"][0]["quantityOrdered"] == 8
    )
    retail("sales", sale, 409)
    assert check("001", "101") is None and kiosk("001", "101")["quantityOnHand"] == 4
    assert (
        kiosk("002", "101")["quantityOnHand"] == 7
        and wh("SUN-AV-BLK")["available"] == 64
    )
    ret = {
        "originalSaleNumber": "S1",
        "returnNumber": "R1",
        "quantity": 1,
        "reason": "Fit",
        "locationNumber": "001",
        "condition": "resalable",
    }
    retail("returns", ret)
    retail("returns", dict(ret, returnNumber="R2"), 409)
    assert kiosk("001", "101")["quantityOnHand"] == 5
    with ThreadPoolExecutor(2) as pool:
        orders = list(filter(None, pool.map(lambda _: check("002", "203"), range(2))))
    assert len(orders) == 1 and orders[0]["items"][0]["quantityOrdered"] == 12
    assert check("003", "103") is None
    retail("sales", dict(sale, sku="103", saleNumber="S2"))
    retail(
        "returns",
        dict(ret, originalSaleNumber="S2", locationNumber="003", returnNumber="R3"),
    )
    assert (
        retail("sales", dict(sale, sku="103", locationNumber="003", saleNumber="S3"))[
            "order"
        ]
        is None
    )
    retail(
        "returns",
        dict(
            ret,
            originalSaleNumber="S3",
            locationNumber="003",
            returnNumber="R4",
            condition="damaged",
        ),
    )
    assert kiosk("003", "103")["quantityDamaged"] == 1
    print("Sales, returns, disabled SKU, duplicate and concurrent refill checks OK")
    order = check("003", "301")
    number = order["orderNumber"]
    assert order["items"][0]["quantityOrdered"] == 10
    code = "NCK-PS-WHT"

    def items(n):
        return [{"item_code": code, "quantity": n}]

    body = {
        "order_number": number,
        "destination_code": "DEST-1003",
        "order_type": "automatic",
        "items": items(10),
    }
    warehouse(
        "orders",
        dict(
            body,
            order_number="BAD",
            items=items(1) + [{"item_code": "UNKNOWN", "quantity": 1}],
        ),
        404,
    )
    line = warehouse("orders", body)["items"][0]
    assert line["quantity_reserved"] == 4 and line["backordered"] == 6
    warehouse("orders", body, 409)
    assert wh(code)["available"] == 0 and wh(code)["quantity_on_hand"] == 4
    path = "orders/" + number + "/shipments"

    def receive(ship, n, back):
        data = {
            "orderNumber": number,
            "shipmentNumber": ship,
            "receiptNumber": "RC" + ship,
            "items": [
                {
                    "sku": "301",
                    "quantityExpected": n,
                    "quantityReceived": n,
                    "quantityBackordered": back,
                }
            ],
        }
        assert retail("receipts", data)["breakdown"][0]["variance"] == 0
        retail("receipts", data, 409)

    assert warehouse(path, {"shipment_number": "A"})["items"][0]["backordered"] == 6
    warehouse(path, {"shipment_number": "B"}, 409)
    assert (
        wh(code)["quantity_on_hand"] == 0 and kiosk("003", "301")["quantityOnHand"] == 2
    )
    receive("A", 4, 6)
    assert (
        kiosk("003", "301")["quantityOnHand"] == 6
        and kiosk("003", "301")["outstanding"] == 6
    )
    warehouse("purchase-orders", {"purchase_order_number": "PO", "items": items(6)})
    receipts = "purchase-orders/PO/receipts"
    warehouse(receipts, {"receipt_number": "D", "items": items(7)}, 409)
    assert (
        warehouse(receipts, {"receipt_number": "D", "items": items(6)})["order_status"]
        == "received"
    )
    assert warehouse("orders/" + number)["items"][0]["quantity_reserved"] == 6
    assert warehouse(path, {"shipment_number": "B"})["order_status"] == "fulfilled"
    assert [i["quantity_shipped"] for i in warehouse("shipments")] == [4, 6]
    receive("B", 6, 0)
    assert (
        kiosk("003", "301")["quantityOnHand"] == 12
        and not kiosk("003", "301")["outstanding"]
    )
    print("Split shipment, supplier receipt and backorder OK")
    retail(
        "orders",
        {
            "locationNumber": "003",
            "orderNumber": "M1",
            "items": [{"sku": "301", "quantity": 10}],
        },
    )
    result = retail(
        "receipts",
        {
            "orderNumber": "M1",
            "shipmentNumber": "C",
            "receiptNumber": "RCC",
            "items": [
                {
                    "sku": "301",
                    "quantityExpected": 4,
                    "quantityReceived": 3,
                    "quantityBackordered": 6,
                }
            ],
        },
    )
    assert (
        result["breakdown"][0]["variance"] == -1
        and kiosk("003", "301")["outstanding"] == 6
    )
    assert kiosk("003", "301")["quantityOnHand"] == 15
    print("Manual order and short receipt OK")


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Run without -O")
    opening()
    if sys.argv[1:] == ["--run-demo"]:
        exercise()
