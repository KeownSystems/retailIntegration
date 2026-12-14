# Sunny Hut | Retail and warehouse integration

**Prepared by Keown Systems · 14 December 2026 · Draft for review**

## Business problem

Sunny Hut sells sunglasses and hats at three mall kiosks supplied by one central warehouse. Staff export CSV files from StorefrontInc and InventoryPro8 and reconcile them in Excel. The same product has different identifiers in the two systems.

Sunny Hut needs to see what each location has, what each kiosk sold, and where each refill stands without manually comparing exports. Staff must be able to follow an order from request through receipt and spot missing merchandise.

## Locations and responsibilities

| LocationNumber | Location | System of record |
|---|---|---|
| `001` | Mall kiosk 1 | StorefrontInc |
| `002` | Mall kiosk 2 | StorefrontInc |
| `003` | Mall kiosk 3 | StorefrontInc |
| `000` | Central warehouse | InventoryPro8 |

These are proposed demonstration identifiers. Preserve leading zeros.

- **StorefrontInc** records each kiosk's sales, stock on hand, refill requests and receipts.
- **InventoryPro8** records warehouse stock, allocations, shipments, backorders, supplier orders and deliveries.
- **Keown Systems** translates product identifiers, passes transactions between vendor APIs, checks the results and displays them on a shared dashboard. Each vendor retains exclusive access to its database.

## Operating requirements

### 1. Sales and replenishment

Record the kiosk, sale number, time, SKU, quantity and selling price for each sale. Reduce stock only at the selling kiosk. A kiosk sale does not directly reduce warehouse stock.

Each kiosk can set a reorder point and target quantity for each product. At or below the reorder point, automatically request enough to reach the target after accounting for units already on order. Count each outstanding unit once, including units backordered or in transit.

Employees can request stock at any time. Show outstanding quantities before confirmation so an employee can judge whether another request is needed. Include manual requests in subsequent automatic calculations.

### 2. Orders and product identifiers

Each refill has a unique order number, an originating kiosk and one or more lines. Preserve the original order number across both systems, including split shipments. Each line must track requested, shipped, received and backordered quantities separately.

Example order `001-001` from location `001` uses the following illustrative product mapping.

| StorefrontInc SKU | InventoryPro8 SKU | Product | Units requested |
|---|---|---|---:|
| `123` | `SUN-AV-BLK` | Black aviators | 10 |
| `124` | `SUN-AV-SLV` | Silver aviators | 5 |
| `125` | `HAT-BC-BLK` | Black baseball cap | 15 |
| `126` | `HAT-BC-RED` | Red baseball cap | 8 |

Keown Systems maintains the mapping in both directions. Flag an unmapped SKU for review and prevent fulfilment of the affected line until the mapping is verified.

### 3. Warehouse fulfilment and kiosk receipt

Allocate available stock against each line. Ship what is available and keep the balance on backorder under the original order number. Record each shipment separately with its destination and quantities.

Reduce warehouse stock on shipment. Show shipped units as in transit until the kiosk records receipt. Increase kiosk stock only by the quantity actually received. Compare each receipt against its shipment so a planned partial shipment does not trigger a false shortage alert.

### 4. Supplier orders and warehouse receiving

Simulate the warehouse placing purchase orders and receiving supplier deliveries. Track ordered, received and outstanding units by product. On receipt, add delivered units to warehouse stock and automatically recheck open backorders for fulfilment.

The simulation ends at Sunny Hut's supplier orders and receipts. Supplier operations, manufacturing and raw material sourcing are outside scope.

### 5. Dashboard and exceptions

Show sales and inventory by kiosk, warehouse stock, open orders, backorders, shipments in transit and confirmed receipts. Let staff trace each order to its individual lines and shipments.

Display unresolved discrepancies prominently with a visible alert count and a plain-language description. Include location, order, shipment, product, expected quantity, actual quantity and variance. Preserve the original records and log who resolved each exception, when and why.

If a vendor API is unavailable, retain pending work and retry when service returns. Replaying a transaction must never create a duplicate order, shipment or stock adjustment. Surface persistent failures for review.

## Acceptance checks

| Scenario | Expected result |
|---|---|
| Kiosk 001 has 6 hats, expects demand for 8 and has a reorder point of 3. | An employee can request 2 hats immediately. Stock stays at 6 until receipt. |
| A sale leaves kiosk 002 with 3 units. Target stock is 12 and 2 are already on order. | The system requests 7 more. A second check creates no duplicate request. The other kiosks are unchanged. |
| Kiosk 003 requests 15 units and the warehouse has 9 available. | The warehouse ships 9 and backorders 6. Receipt of all 9 creates no discrepancy. |
| The warehouse receives 6 more units from a supplier with only that backorder open. | The remaining 6 become available for fulfilment under the original order. |
| A shipment lists 10 units and the kiosk confirms 9. | The kiosk gains 9. The dashboard flags a shortage of 1 and retains it for review. |
| InventoryPro8 goes offline during a refill request. | The pending request survives the outage and appears exactly once after recovery. |

## Decisions still open

- Should warehouse purchase orders be manual, automatic or both?
- When several kiosks need the same scarce item, which backorder gets priority?
- Who can resolve discrepancies and authorize inventory corrections?
