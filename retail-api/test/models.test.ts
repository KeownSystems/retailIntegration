import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, RejectedOperation, Receipt, receiptBreakdown, Sale, ReplenishmentOrder, InventoryMovement, Return, Product, DamageRecord, Location } from '../src/models.ts';

const locationNumber = '003';
const sku = '125';
test('ten distinct vendor collections', () => {
  const collections = [
    Inventory,
    Receipt,
    Sale,
    ReplenishmentOrder,
    InventoryMovement,
    Return,
    Product,
    DamageRecord,
    Location,
    RejectedOperation,
  ];

  const collectionNames = collections.map(
    collection => collection.collection.name
  );

  const uniqueCollectionNames = new Set(collectionNames);

  assert.equal(uniqueCollectionNames.size, 10);
});
test('returned stock can sell without triggering replenishment', async () => {
  const row = new Inventory({ locationNumber, sku, quantityOnHand: 1, reorderPoint: 3, targetStock: 12, replenishmentEnabled: false });
  await row.validate();
  assert.equal(row.sellable, true);
  assert.equal(row.locationNumber, '003');
  for (const n of [-1, 1.5]) {
    row.quantityOnHand = n;
    await assert.rejects(row.validate());
  }
});
test('short and damaged shipment', async () => {
  const receipt = new Receipt({ locationNumber, orderNumber: '003-001', shipmentNumber: 'WH-1', receiptNumber: '003-RCV-1',
    items: [{ sku, quantityExpected: 8, quantityReceived: 7, quantityDamaged: 1 }] });
  await receipt.validate();
  assert.deepEqual(receiptBreakdown(receipt.items[0]), { undamaged: 6, damaged: 1, variance: -1 });
  receipt.items[0].quantityDamaged = 8;
  await assert.rejects(receipt.validate());
});
test('partial fulfilment and duplicate lines', async () => {
  const item = { sku, quantityOrdered: 15, quantityShipped: 9, quantityBackordered: 6 };
  const order = new ReplenishmentOrder({ orderNumber: '003-001', locationNumber, orderType: 'manual', items: [item] });
  await order.validate();
  order.items[0].quantityShipped = 10;
  await assert.rejects(order.validate());
  order.items[0].quantityShipped = 9;
  order.items.push(item);
  await assert.rejects(order.validate());
});
test('decimal sale prices survive JSON serialization', async () => {
  const sale = new Sale({ locationNumber, saleNumber: '003-S-1', subtotal: '19.99', tax: '2.00', total: '21.99',
    items: [{ lineNumber: 1, sku, quantity: 1, listPrice: '24.99', soldPrice: '19.99', lineTax: '2.00' }] });
  await sale.validate();
  const output = JSON.parse(JSON.stringify(sale));
  assert.equal(output.items[0].soldPrice, '19.99');
  assert.equal(output.tax, '2.00');
  sale.set('total', '21.999');
  await assert.rejects(sale.validate());
});