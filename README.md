# Sunny Hut | Day 2

StorefrontInc (Express, MongoDB replica set) and InventoryPro8 (FastAPI, PostgreSQL)
operate independently. Neither API calls the other. A person or the test client
currently transfers order and shipment details between them.

## Run on the existing Day 1 installation

From the repository root, use the initialized Day 1 volumes, keyfile, database
roles and local .env. Preserve these volumes. Compose alone does not provision
a new replica set, database users or PostgreSQL tables. Use a disposable demo
installation with the default database names. These unauthenticated APIs are
for localhost only.

```sh
docker compose up -d --build --wait
python3 demo/seed.py --reset-demo
python3 demo/check.py
```

The seed command **replaces all demo transactions**, including rejection logs,
in the two demo databases. It accepts empty tables or a prior demo marked by
SUNNY-HUT-DEMO-V1 opening movements. Stop other writers first. An unmarked
Day 1 test record can block the reset. Inspect that data before proceeding.
Each database commits separately. If the second fails, correct the problem
and run `python3 demo/seed.py --reset-retail` to replace just the kiosk data.
Use this recovery option only when the warehouse is already at opening balances.
The one-off retail-seed container uses MongoDB admin credentials on the private
retail network and exits after the transaction. The running APIs retain their
restricted roles. The warehouse reset runs as the PostgreSQL administrator.
It loads [the approved inventory](docs/seed-data.md) with no cross-system mappings.

The default check is read-only. To run the transaction suite against opening
balances and then restore them, run the following commands in order.

```sh
python3 demo/check.py --run-demo
python3 demo/seed.py --reset-demo
python3 demo/check.py
```

## Try the first sale

With fresh balances, run this instead of the transaction suite.

```sh
curl -fsS http://127.0.0.1:3000/sales -H 'Content-Type: application/json' \
  -d '{"saleNumber":"S1","locationNumber":"001","sku":"101","quantity":1}'
```

Expect a $24.99 sale and an automatic eight-unit order. Riverbend now has four
pairs. The warehouse still has 64. Use the returned orderNumber verbatim for
the warehouse order, with destination DEST-1001 and item code SUN-AV-BLK.

## API reference

Send JSON. Identifiers are strings of 1 to 32 letters, digits, underscores or
hyphens. Use a distinct transaction number per operation. Duplicate writes
are rejected. A 409 alone does not confirm that a replay matches the original.
The [HTTP tests](demo/check.py) include working requests for both vendors.

### StorefrontInc on port 3000

GET /health, /products, /locations, /inventory/{locationNumber}, /sales,
/orders and /receipts. Inventory shows outstanding units before a manual order.

| POST path | Input |
|---|---|
| /sales | saleNumber, locationNumber, sku, quantity |
| /returns | returnNumber, originalSaleNumber, locationNumber, quantity, condition (resalable or damaged), reason |
| /refill-checks | locationNumber, sku. Returns a new order or null |
| /orders | orderNumber, locationNumber, items with sku and quantity |
| /receipts | orderNumber, shipmentNumber, receiptNumber, items with sku, quantityExpected, quantityReceived, optional quantityDamaged and quantityBackordered |

Sales use one SKU, list price, cash and zero simulated tax. Returns may go to
another kiosk. At or below the reorder point, a sale requests the target less
on-hand and outstanding units. A refill check is explicit for opening stock.
Day 2 records shipment quantities at kiosk receipt. Enter the quantities
on that shipment only. Missing units appear in the receipt variance, separate
from the unshipped balance. Damaged receipts count toward physical receipts.

### InventoryPro8 on port 8000

GET /health, /inventory, /destinations, /orders/{number}, /shipments and
/purchase-orders/{number}. Interactive schemas are available at /docs.
Each items array uses item_code and quantity.

| POST path | Input |
|---|---|
| /orders | order_number, destination_code, order_type (manual or automatic), items |
| /orders/{number}/shipments | shipment_number. Ships all currently reserved units |
| /purchase-orders | purchase_order_number, items. Uses the fixture supplier |
| /purchase-orders/{number}/receipts | receipt_number, items. Accepts undamaged units and reallocates available stock |

Allocation is oldest order first by insertion ID. Reservations reduce availability.
Shipment reduces on-hand stock. A supplier receipt reserves stock for open orders,
and the operator initiates the next shipment separately.

## Day 3

Build the integration through HTTP only. Load 35 product pairs and three
destination pairs, hold SKU 333 for review, and persist pending transfers.
Add safe replay, retries, reconciliation and shipment notifications before
kiosk receipt. Keep the dashboard and automated simulation for Day 4.
