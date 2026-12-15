import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from './database.js';
import * as models from './models.js';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const data = JSON.parse(input);
await connectDatabase();
try {
  if (mongoose.connection.name !== 'storefront')
    throw Error('Expected storefront');
  const collections = Object.values(mongoose.connection.models);
  for (const model of collections) await model.init();
  const referenceNumber = 'SUNNY-HUT-DEMO-V1';
  await mongoose.connection.transaction(async (session) => {
    const marked = await models.InventoryMovement.exists({
      referenceNumber,
      movementType: 'OPENING',
    }).session(session);
    for (const model of collections) {
      if (!marked && (await model.collection.findOne({}, { session })))
        throw Error('Unmarked retail data');
      await model.collection.deleteMany({}, { session });
    }
    await models.Location.insertMany(data.locations, { session });
    await models.Product.insertMany(data.products, { session });
    const items = await models.Inventory.insertMany(data.inventory, {
      session,
    });
    await models.InventoryMovement.insertMany(
      items
        .filter((i) => i.quantityOnHand)
        .map((i) => ({
          movementNumber: 'OPEN-' + i.locationNumber + '-' + i.sku,
          referenceNumber,
          locationNumber: i.locationNumber,
          sku: i.sku,
          movementType: 'OPENING',
          bucket: 'onHand',
          quantityChange: i.quantityOnHand,
        })),
      { session },
    );
  });
} finally {
  await disconnectDatabase();
}
