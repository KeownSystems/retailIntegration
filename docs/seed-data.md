# Sunny Hut | Seed data

Keown Systems · Retail integration demo · 14 December 2026

Sunny Hut, its locations and all trading activity are fictional. This file supplies the opening balances for a repeatable demo. Use these identifiers in place of the illustrative SKUs in the earlier business requirements draft.

## Locations and stock policy

Each kiosk cell gives **target / reorder point** in units per SKU. The warehouse uses the same convention. Keep all location and SKU identifiers as strings.

| Location | Name | Destination | Sunglasses | Hats | Necklaces |
|---|---|---|---:|---:|---:|
| 001 | Riverbend Galleria | DEST-1001 | 12 / 4 | 8 / 3 | 6 / 2 |
| 002 | Pinnacle Hollow Plaza | DEST-1002 | 8 / 3 | 12 / 4 | 6 / 2 |
| 003 | Natural State Mall | DEST-1003 | 8 / 3 | 6 / 2 | 12 / 4 |
| 000 | Sunny Hut Central Warehouse | — | 100 / 25 | 100 / 25 | 150 / 40 |

Create three retail locations and three warehouse destinations. Location 000 identifies the warehouse only. Use America/Chicago for kiosk business days. For required address fields use the fictional fixture address “1 Demo Way”, “2 Demo Way” or “3 Demo Way” respectively, with city “Example”, state “AR” and ZIP “00000”. These are placeholders for display only.

## Catalogue and opening balances

The final four columns are undamaged units on hand. Cost is the warehouse unit cost in cents. Store retail prices as two-decimal USD values in StorefrontInc and integer cents in InventoryPro8. For example, SKU 101 has a retail price of 24.99 and a warehouse retail price of 2499 cents.

Use Sunny Hut as the brand and the family label as the retail name. Store the variant in `color`. Use the family and variant together for the warehouse description. Each row defines an explicit identifier pair. **Withhold the mapping for 333** while loading that product into both catalogues. Never infer mappings from code patterns.

| Category | Retail SKU | Warehouse code | Family | Variant | Cost ¢ | Retail USD | 001 | 002 | 003 | 000 |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|
| Sunglasses | 101 | SUN-AV-BLK | Aviator | Black | 1250 | 24.99 | 5 | 7 | 7 | 64 |
| Sunglasses | 102 | SUN-AV-SLV | Aviator | Silver | 1250 | 24.99 | 8 | 6 | 6 | 65 |
| Sunglasses | 103 | SUN-AV-GLD | Aviator | Gold | 1400 | 27.99 | 10 | 5 | 0 | 67 |
| Sunglasses | 111 | SUN-WF-BLK | Wayfarer | Black | 975 | 22.99 | 8 | 5 | 8 | 71 |
| Sunglasses | 112 | SUN-WF-TOR | Wayfarer | Tortoise | 975 | 22.99 | 8 | 6 | 5 | 71 |
| Sunglasses | 113 | SUN-WF-BLU | Wayfarer | Blue | 975 | 22.99 | 8 | 5 | 6 | 72 |
| Sunglasses | 121 | SUN-SP-BLK | Sport | Black | 1525 | 34.95 | 12 | 5 | 7 | 88 |
| Sunglasses | 122 | SUN-SP-RED | Sport | Red | 1525 | 34.95 | 12 | 6 | 6 | 78 |
| Sunglasses | 123 | SUN-SP-WHT | Sport | White | 1525 | 34.95 | 8 | 7 | 8 | 73 |
| Sunglasses | 131 | SUN-RD-GLD | Round | Gold | 1140 | 27.50 | 12 | 7 | 6 | 71 |
| Sunglasses | 132 | SUN-RD-SLV | Round | Silver | 1140 | 27.50 | 9 | 8 | 5 | 94 |
| Sunglasses | 133 | SUN-RD-BLK | Round | Black | 1140 | 27.50 | 10 | 6 | 7 | 82 |
| Hats | 201 | HAT-BC-BLK | Baseball Cap | Black | 525 | 14.99 | 5 | 9 | 6 | 94 |
| Hats | 202 | HAT-BC-WHT | Baseball Cap | White | 525 | 14.99 | 7 | 9 | 5 | 65 |
| Hats | 203 | HAT-BC-RED | Baseball Cap | Red | 525 | 14.99 | 6 | 0 | 6 | 80 |
| Hats | 211 | HAT-TC-NVY | Trucker Cap | Navy | 680 | 17.99 | 7 | 10 | 6 | 100 |
| Hats | 212 | HAT-TC-GRY | Trucker Cap | Grey | 680 | 17.99 | 7 | 11 | 4 | 79 |
| Hats | 213 | HAT-TC-GRN | Trucker Cap | Green | 680 | 17.99 | 6 | 8 | 5 | 98 |
| Hats | 221 | HAT-BH-KHK | Bucket Hat | Khaki | 735 | 19.95 | 7 | 10 | 6 | 76 |
| Hats | 222 | HAT-BH-BLK | Bucket Hat | Black | 735 | 19.95 | 8 | 12 | 5 | 71 |
| Hats | 223 | HAT-BH-WHT | Bucket Hat | White | 735 | 19.95 | 8 | 8 | 5 | 87 |
| Hats | 231 | HAT-SF-NAT | Straw Fedora | Natural | 1050 | 29.99 | 6 | 8 | 5 | 79 |
| Hats | 232 | HAT-SF-BRN | Straw Fedora | Brown | 1050 | 29.99 | 8 | 9 | 4 | 77 |
| Hats | 233 | HAT-SF-BLK | Straw Fedora | Black | 1050 | 29.99 | 8 | 11 | 5 | 98 |
| Necklaces | 301 | NCK-PS-WHT | Puka Shell | White | 215 | 9.99 | 6 | 6 | 2 | 4 |
| Necklaces | 302 | NCK-PS-NAT | Puka Shell | Natural | 215 | 9.99 | 6 | 5 | 10 | 113 |
| Necklaces | 303 | NCK-PS-BLK | Puka Shell | Black | 215 | 9.99 | 6 | 5 | 11 | 148 |
| Necklaces | 311 | NCK-WB-MAH | Wooden Bead | Mahogany | 340 | 12.50 | 4 | 5 | 10 | 106 |
| Necklaces | 312 | NCK-WB-EBN | Wooden Bead | Ebony | 340 | 12.50 | 5 | 4 | 12 | 100 |
| Necklaces | 313 | NCK-WB-NAT | Wooden Bead | Natural | 340 | 12.50 | 4 | 4 | 12 | 91 |
| Necklaces | 321 | NCK-HM-NAT | Hemp | Natural | 185 | 7.95 | 6 | 4 | 9 | 105 |
| Necklaces | 322 | NCK-HM-BRN | Hemp | Brown | 185 | 7.95 | 6 | 6 | 12 | 103 |
| Necklaces | 323 | NCK-HM-BLK | Hemp | Black | 185 | 7.95 | 5 | 4 | 9 | 139 |
| Necklaces | 331 | NCK-ST-WHT | Shark Tooth | White | 475 | 16.99 | 4 | 4 | 11 | 120 |
| Necklaces | 332 | NCK-ST-BLK | Shark Tooth | Black | 475 | 16.99 | 5 | 5 | 12 | 124 |
| Necklaces | 333 | NCK-ST-FOS | Shark Tooth | Fossil | 475 | 16.99 | 6 | 6 | 10 | 102 |

## Reset and verification

1. Load 36 products per vendor, 108 kiosk inventory records and 36 warehouse inventory records. Load 35 product mappings and three destination mappings when the integration database is available.
2. Start all products active and all kiosk items sellable. Enable kiosk replenishment except for gold aviators at 003. Keep that record at zero with reason “Insufficient sales”. A returned pair can still be sold.
3. Start reserved, damaged, quarantined and outstanding quantities at zero. Begin with no sales, open orders or shipments. Record one opening movement for each positive balance. Keep automated processing paused until the opening counts are verified. Leave supplier purchasing manual for this demo.
4. Reset only the disposable demo dataset. Repeating a reset must restore the exact table above without duplicating balances or movements. The table is authoritative. The ordinary balances were drawn between 60% and 100% of target using seed 20261214, then scenario overrides were applied.

Opening totals in location order (001, 002, 003, 000) are **256, 236, 253, 3155** units.

## Demo checks

| Action | Expected result |
|---|---|
| Sell one black aviator (101) at 001. | Stock drops from 5 to 4. Request 8 to reach 12. A repeat check adds no second order. |
| Run a refill check at 002. | Red baseball caps (203) start at zero. Request 12. |
| Run a refill check at 003. | Gold aviators (103) stay at zero without a refill. White puka shells (301) start at 2 and trigger a request for 10. |
| Allocate the puka shell request. | Ship 4 and backorder 6. On receipt, 003 has 6. Receive 6 more at the warehouse against a supplier order and fulfil the balance. Final kiosk stock is 12. |
| Reconcile the two catalogues. | Flag fossil shark tooth (333) as unmapped. After review, pair it with NCK-ST-FOS and retry. All 36 pairs now resolve. |

For a separate discrepancy test, reset and repeat the first puka shipment. Confirm only 3 of 4 arrived. The kiosk has 5 units. Flag one missing unit separately from the six still backordered.
