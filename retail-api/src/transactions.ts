import { randomUUID } from 'node:crypto';
import { Router, type Request, type ErrorRequestHandler } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import {
  Product,
  Location,
  Inventory,
  InventoryMovement,
  Sale,
  Return,
  DamageRecord,
  ReplenishmentOrder as Order,
  Receipt,
  receiptBreakdown,
  RejectedOperation,
} from './models.js';

export const retail = Router();
class Failure extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message);
  }
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(value))
    throw new Failure('Invalid identifier');
  return value;
}
function qty(value: unknown, min = 1): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > 1000000
  )
    throw new Failure('Invalid quantity');
  return value;
}
function lines(body: unknown): Record<string, unknown>[] {
  if (
    !Array.isArray(body) ||
    !body.length ||
    body.length > 36 ||
    body.some((i) => !i || typeof i !== 'object') ||
    new Set(body.map((i) => id(i.sku))).size !== body.length
  )
    throw new Failure('Expected unique SKU lines');
  return body;
}
type Stock = InstanceType<typeof Inventory>;
async function stock(
  session: ClientSession,
  locationNumber: string,
  sku: string,
) {
  // Serialize refill decisions too, even when the count does not change.
  const item = await Inventory.findOneAndUpdate(
    { locationNumber, sku },
    { $inc: { __v: 1 } },
    { session, returnDocument: 'after' },
  );
  if (!item) throw new Failure('Unknown kiosk or SKU', 404);
  return item;
}
async function outstanding(i: Stock, session?: ClientSession) {
  const orders = await Order.find(
    {
      locationNumber: i.locationNumber,
      'items.sku': i.sku,
      status: { $nin: ['received', 'cancelled'] },
    },
    null,
    { session },
  );
  return orders.reduce((n, o) => {
    const l = o.items.find((l) => l.sku === i.sku)!;
    return n + l.quantityOrdered - l.quantityShipped;
  }, 0);
}
async function move(
  session: ClientSession,
  i: Stock,
  quantityChange: number,
  movementType: string,
  referenceNumber: string,
  damaged = false,
) {
  if (!quantityChange) return;
  if (damaged) i.quantityDamaged += quantityChange;
  else i.quantityOnHand += quantityChange;
  await i.save({ session });
  await new InventoryMovement({
    locationNumber: i.locationNumber,
    sku: i.sku,
    quantityChange,
    movementType,
    referenceNumber,
    movementNumber: randomUUID(),
    bucket: damaged ? 'damaged' : 'onHand',
  }).save({ session });
}
async function refill(session: ClientSession, i: Stock) {
  if (!i.replenishmentEnabled || i.quantityOnHand > i.reorderPoint) return null;
  const quantityOrdered =
    i.targetStock - i.quantityOnHand - (await outstanding(i, session));
  if (quantityOrdered <= 0) return null;
  return new Order({
    locationNumber: i.locationNumber,
    orderNumber:
      i.locationNumber + '-' + randomUUID().replaceAll('-', '').slice(0, 28),
    orderType: 'automatic',
    items: [{ sku: i.sku, quantityOrdered }],
  }).save({ session });
}
retail.get('/products', async (_, res) => {
  res.json(await Product.find());
});
retail.get('/locations', async (_, res) => {
  res.json(await Location.find());
});
retail.get('/orders', async (_, res) => {
  res.json(await Order.find());
});
retail.get('/sales', async (_, res) => {
  res.json(await Sale.find());
});
retail.get('/receipts', async (_, res) => {
  res.json(await Receipt.find());
});
retail.get('/inventory/:locationNumber', async (req, res) => {
  const items = await Inventory.find({
    locationNumber: id(req.params.locationNumber),
  }).sort({ sku: 1 });
  if (!items.length) throw new Failure('Unknown kiosk', 404);
  res.json(
    await Promise.all(
      items.map(async (i) => ({
        ...i.toJSON(),
        outstanding: await outstanding(i),
      })),
    ),
  );
});
function write(
  path: string,
  work: (req: Request, s: ClientSession) => Promise<unknown>,
) {
  retail.post(path, async (req, res) => {
    if (!req.body || typeof req.body !== 'object')
      throw new Failure('Expected JSON');
    const result = await mongoose.connection
      .getClient()
      .withSession((s) => s.withTransaction(() => work(req, s)));
    res.status(200).json(result);
  });
}
write('/refill-checks', async ({ body: b }, s) => ({
  order: await refill(s, await stock(s, id(b.locationNumber), id(b.sku))),
}));
write('/orders', async ({ body: b }, s) => {
  const locationNumber = id(b.locationNumber);
  const items = [];
  for (const line of lines(b.items)) {
    const i = await stock(s, locationNumber, id(line.sku));
    if (!i.replenishmentEnabled) throw new Failure('Refills disabled', 409);
    items.push({ sku: i.sku, quantityOrdered: qty(line.quantity) });
  }
  return new Order({
    orderNumber: id(b.orderNumber),
    locationNumber,
    orderType: 'manual',
    items,
  }).save({ session: s });
});
function totals(price: string, quantity: number) {
  const cents = Number(price.replace('.', '')) * quantity;
  if (!Number.isSafeInteger(cents)) throw new Failure('Invalid total');
  const total =
    Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
  return { subtotal: total, tax: '0.00', total };
}
write('/sales', async ({ body: b }, s) => {
  const saleNumber = id(b.saleNumber),
    locationNumber = id(b.locationNumber),
    sku = id(b.sku),
    quantity = qty(b.quantity);
  const i = await stock(s, locationNumber, sku);
  const p = await Product.findOne({ sku, active: true }).session(s);
  if (!p || !i.sellable || i.quantityOnHand < quantity)
    throw new Failure('Insufficient sellable stock', 409);
  const price = String(p.retailPrice);
  const sale = await new Sale({
    saleNumber,
    locationNumber,
    ...totals(price, quantity),
    items: [
      {
        lineNumber: 1,
        sku,
        quantity,
        listPrice: price,
        soldPrice: price,
        lineTax: '0.00',
      },
    ],
  }).save({ session: s });
  await move(s, i, -quantity, 'SALE', saleNumber);
  return { sale, order: await refill(s, i) };
});
write('/returns', async ({ body: b }, s) => {
  const originalSaleNumber = id(b.originalSaleNumber),
    returnNumber = id(b.returnNumber),
    quantity = qty(b.quantity);
  const sale = await Sale.findOne({ saleNumber: originalSaleNumber }).session(
    s,
  );
  if (!sale) throw new Failure('Unknown sale', 404);
  const locationNumber = id(b.locationNumber),
    line = sale.items[0],
    sku = line.sku;
  const i = await stock(s, locationNumber, sku);
  // Lock the original sale even for a cross-kiosk return.
  await Sale.updateOne({ _id: sale._id }, { $inc: { __v: 1 } }, { session: s });
  const prior = await Return.find({ originalSaleNumber }).session(s);
  if (prior.reduce((n, r) => n + r.items[0].quantity, quantity) > line.quantity)
    throw new Failure('Exceeds original sale', 409);
  const condition = b.condition,
    reason = b.reason;
  if (
    !['resalable', 'damaged'].includes(condition) ||
    typeof reason !== 'string' ||
    !reason.trim()
  )
    throw new Failure('Invalid return details');
  const price = String(line.soldPrice);
  const record = await new Return({
    returnNumber,
    originalSaleNumber,
    locationNumber,
    ...totals(price, quantity),
    items: [
      {
        originalLineNumber: 1,
        sku,
        quantity,
        refundPrice: price,
        refundTax: '0.00',
        condition,
        reason,
      },
    ],
  }).save({ session: s });
  await move(s, i, quantity, 'RETURN', returnNumber, condition === 'damaged');
  if (condition === 'damaged')
    await new DamageRecord({
      damageNumber: randomUUID(),
      locationNumber,
      sku,
      quantity,
      source: 'customerReturn',
      referenceNumber: returnNumber,
      damageCode: reason,
      reportedBy: 'demo',
    }).save({ session: s });
  return record;
});
write('/receipts', async ({ body: b }, s) => {
  const orderNumber = id(b.orderNumber),
    receiptNumber = id(b.receiptNumber);
  const shipmentNumber = id(b.shipmentNumber);
  if (
    await Receipt.exists({
      $or: [{ receiptNumber }, { shipmentNumber }],
    }).session(s)
  )
    throw new Failure('Duplicate receipt or shipment', 409);
  const order = await Order.findOne({
    orderNumber,
    status: { $nin: ['received', 'cancelled'] },
  }).session(s);
  if (!order) throw new Failure('Order is not open', 409);
  const locationNumber = order.locationNumber;
  const items = [];
  for (const l of lines(b.items)) {
    const sku = id(l.sku),
      quantityExpected = qty(l.quantityExpected),
      quantityReceived = qty(l.quantityReceived, 0),
      quantityDamaged = qty(l.quantityDamaged ?? 0, 0);
    const line = order.items.find((t) => t.sku === sku);
    if (
      !line ||
      quantityExpected > line.quantityOrdered - line.quantityShipped ||
      quantityDamaged > quantityReceived
    )
      throw new Failure('Invalid shipment quantities', 409);
    line.quantityShipped += quantityExpected;
    line.quantityReceived += quantityReceived;
    line.quantityBackordered = qty(l.quantityBackordered ?? 0, 0);
    const item = { sku, quantityExpected, quantityReceived, quantityDamaged };
    const i = await stock(s, locationNumber, sku);
    await move(
      s,
      i,
      quantityReceived - quantityDamaged,
      'RECEIPT',
      receiptNumber,
    );
    await move(s, i, quantityDamaged, 'RECEIPT', receiptNumber, true);
    items.push(item);
  }
  order.status = order.items.every(
    (l) => l.quantityShipped === l.quantityOrdered,
  )
    ? 'received'
    : 'partiallyFulfilled';
  await order.save({ session: s });
  const receipt = await new Receipt({
    receiptNumber,
    shipmentNumber,
    orderNumber,
    locationNumber,
    items,
  }).save({ session: s });
  return {
    receipt,
    breakdown: items.map((i) => ({ sku: i.sku, ...receiptBreakdown(i) })),
  };
});
const errors: ErrorRequestHandler = async (err, req, res, next) => {
  const status =
    err instanceof Failure
      ? err.status
      : err.code === 11000
        ? 409
        : err instanceof mongoose.Error.ValidationError
          ? 422
          : 0;
  if (!status) return next(err);
  const error =
    err instanceof Failure
      ? err.message
      : status === 409
        ? 'Duplicate identifier'
        : 'Invalid record';
  await RejectedOperation.create({
    operationType: req.method,
    entityType: req.path,
    attemptedBy: 'demo',
    rejectionReason: error,
  });
  res.status(status).json({ error });
};
retail.use(errors);
