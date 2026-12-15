import { Schema, model, type Types } from 'mongoose';

// Shared field definitions
const requiredText = {
  type: String,
  trim: true,
  required: true,
} as const;

const uniqueIdentifier = {
  ...requiredText,
  unique: true,
};

// Reserve 000 for the warehouse.
const kioskNumber = {
  ...requiredText,
  match: /^(?!000)\d{3}$/,
};

const timestampWithDefault = {
  type: Date,
  required: true,
  default: Date.now,
};

const nonNegativeInteger = {
  type: Number,
  required: true,
  min: 0,
  validate: Number.isSafeInteger,
};

const positiveInteger = {
  ...nonNegativeInteger,
  min: 1,
};

const quantityDefaultingToZero = {
  ...nonNegativeInteger,
  default: 0,
};

const enabledByDefault = {
  type: Boolean,
  required: true,
  default: true,
};

const monetaryAmount = {
  type: Schema.Types.Decimal128,
  required: true,
  get: (value: Types.Decimal128 | null) => value?.toString(),
  validate: (amount: Types.Decimal128): boolean =>
    /^\d+\.\d{2}$/.test(amount.toString()),
};

// Expose decimal strings in JSON without converting through floating point.
const schemaOptions = {
  strict: 'throw',
  toJSON: {
    getters: true,
    virtuals: false,
  },
} as const;

const lineItemOptions = {
  ...schemaOptions,
  _id: false,
} as const;

const uniqueLines = (key: string) =>
  (items: Record<string, unknown>[]): boolean => {
    if (!items.length) return false;

    const values = items.map((item) => item[key]);
    const uniqueValues = new Set(values);

    return uniqueValues.size === items.length;
  };

// Locations
const locationSchema = new Schema(
  {
    locationNumber: {
      ...kioskNumber,
      unique: true,
    },
    locationName: requiredText,
    address: {
      street: requiredText,
      city: requiredText,
      state: requiredText,
      zip: requiredText,
    },
    timeZone: {
      ...requiredText,
      default: 'America/Chicago',
    },
    active: enabledByDefault,
  },
  schemaOptions,
);

export const Location = model('Location', locationSchema, 'locations');

// Product catalogue
const productSchema = new Schema(
  {
    sku: uniqueIdentifier,
    productFamily: requiredText,
    name: requiredText,
    category: requiredText,
    brand: requiredText,
    color: requiredText,
    retailPrice: monetaryAmount,
    active: enabledByDefault,
  },
  schemaOptions,
);

export const Product = model('Product', productSchema, 'products');

// Kiosk inventory
const inventorySchema = new Schema(
  {
    locationNumber: kioskNumber,
    sku: requiredText,
    quantityOnHand: quantityDefaultingToZero,
    quantityDamaged: quantityDefaultingToZero,
    reorderPoint: nonNegativeInteger,
    targetStock: nonNegativeInteger,
    sellable: enabledByDefault,
    replenishmentEnabled: enabledByDefault,
    deactivatedAt: Date,
    deactivationReason: String,
  },
  schemaOptions,
);

inventorySchema.index(
  {
    locationNumber: 1,
    sku: 1,
  },
  {
    unique: true,
  },
);

inventorySchema.pre('validate', function () {
  if (!this.replenishmentEnabled) return;

  if (this.targetStock <= this.reorderPoint) {
    this.invalidate('targetStock', 'Target must exceed the reorder point');
  }
});

export const Inventory = model('Inventory', inventorySchema, 'inventory');

// Sales and returns share a cash-only payment policy.
const transactionTotals = {
  subtotal: monetaryAmount,
  tax: monetaryAmount,
  total: monetaryAmount,
};

const cashPaymentMethod = {
  ...requiredText,
  enum: ['cash'],
  default: 'cash',
};

// Sales
// Promotions can put the same SKU on separate lines at different prices.
const saleLineSchema = new Schema(
  {
    lineNumber: positiveInteger,
    sku: requiredText,
    quantity: positiveInteger,
    listPrice: monetaryAmount,
    soldPrice: monetaryAmount,
    lineTax: monetaryAmount,
  },
  lineItemOptions,
);

const saleSchema = new Schema(
  {
    saleNumber: uniqueIdentifier,
    locationNumber: kioskNumber,
    soldAt: timestampWithDefault,
    paymentMethod: cashPaymentMethod,
    items: {
      type: [saleLineSchema],
      required: true,
      validate: uniqueLines('lineNumber'),
    },
    ...transactionTotals,
  },
  schemaOptions,
);

saleSchema.index({
  locationNumber: 1,
  soldAt: 1,
});

export const Sale = model('Sale', saleSchema, 'sales');

// Returns
const returnLineSchema = new Schema(
  {
    originalLineNumber: positiveInteger,
    sku: requiredText,
    quantity: positiveInteger,
    refundPrice: monetaryAmount,
    refundTax: monetaryAmount,
    reason: requiredText,
    condition: {
      ...requiredText,
      enum: ['resalable', 'damaged'],
    },
  },
  lineItemOptions,
);

const returnSchema = new Schema(
  {
    returnNumber: uniqueIdentifier,
    originalSaleNumber: {
      ...requiredText,
      index: true,
    },
    locationNumber: kioskNumber,
    returnedAt: timestampWithDefault,
    refundMethod: cashPaymentMethod,
    items: {
      type: [returnLineSchema],
      required: true,
      validate: uniqueLines('originalLineNumber'),
    },
    ...transactionTotals,
  },
  schemaOptions,
);

returnSchema.index({
  locationNumber: 1,
  returnedAt: 1,
});

export const Return = model('Return', returnSchema, 'returns');

// Damage records
const damageRecordSchema = new Schema(
  {
    damageNumber: uniqueIdentifier,
    locationNumber: kioskNumber,
    sku: requiredText,
    quantity: positiveInteger,
    reportedAt: timestampWithDefault,
    source: {
      ...requiredText,
      enum: ['customerReturn', 'shipping', 'handling', 'inspection'],
    },
    referenceNumber: requiredText,
    damageCode: requiredText,
    notes: String,
    reportedBy: requiredText,
    disposition: {
      ...requiredText,
      default: 'pending',
      enum: ['pending', 'warehouse', 'supplier', 'writtenOff'],
    },
  },
  schemaOptions,
);

export const DamageRecord = model(
  'DamageRecord',
  damageRecordSchema,
  'damageRecords',
);

// Replenishment orders
const replenishmentLineSchema = new Schema(
  {
    sku: requiredText,
    quantityOrdered: positiveInteger,
    quantityShipped: quantityDefaultingToZero,
    quantityReceived: quantityDefaultingToZero,
    quantityBackordered: quantityDefaultingToZero,
  },
  lineItemOptions,
);

replenishmentLineSchema.pre('validate', function () {
  const accountedQuantity = this.quantityShipped + this.quantityBackordered;

  if (accountedQuantity > this.quantityOrdered) {
    this.invalidate(
      'quantityShipped',
      'Shipped and backordered units exceed request',
    );
  }
});

const replenishmentOrderSchema = new Schema(
  {
    orderNumber: uniqueIdentifier,
    locationNumber: kioskNumber,
    createdAt: timestampWithDefault,
    orderType: {
      ...requiredText,
      enum: ['manual', 'automatic'],
    },
    status: {
      ...requiredText,
      default: 'pending',
      enum: [
        'pending',
        'partiallyFulfilled',
        'shipped',
        'received',
        'cancelled',
      ],
    },
    items: {
      type: [replenishmentLineSchema],
      required: true,
      validate: uniqueLines('sku'),
    },
  },
  schemaOptions,
);

replenishmentOrderSchema.index({
  locationNumber: 1,
  createdAt: 1,
});

export const ReplenishmentOrder = model(
  'ReplenishmentOrder',
  replenishmentOrderSchema,
  'replenishmentOrders',
);

// Shipment receipts
// Received units include damaged merchandise.
const receiptLineSchema = new Schema(
  {
    sku: requiredText,
    quantityExpected: nonNegativeInteger,
    quantityReceived: nonNegativeInteger,
    quantityDamaged: quantityDefaultingToZero,
  },
  lineItemOptions,
);

receiptLineSchema.pre('validate', function () {
  if (this.quantityDamaged > this.quantityReceived) {
    this.invalidate(
      'quantityDamaged',
      'Damage cannot exceed physical receipts',
    );
  }
});

// Keep shortages and overages visible for reconciliation.
export function receiptBreakdown(item: {
  quantityExpected: number;
  quantityReceived: number;
  quantityDamaged: number;
}) {
  return {
    undamaged: item.quantityReceived - item.quantityDamaged,
    damaged: item.quantityDamaged,
    variance: item.quantityReceived - item.quantityExpected,
  };
}

const receiptSchema = new Schema(
  {
    receiptNumber: uniqueIdentifier,
    orderNumber: requiredText,
    shipmentNumber: uniqueIdentifier,
    locationNumber: kioskNumber,
    receivedAt: timestampWithDefault,
    items: {
      type: [receiptLineSchema],
      required: true,
      validate: uniqueLines('sku'),
    },
  },
  schemaOptions,
);

export const Receipt = model('Receipt', receiptSchema, 'receipts');

// Inventory movements
const inventoryMovementSchema = new Schema(
  {
    movementNumber: uniqueIdentifier,
    locationNumber: kioskNumber,
    sku: requiredText,
    timestamp: timestampWithDefault,
    referenceNumber: requiredText,
    movementType: {
      ...requiredText,
      enum: [
        'OPENING',
        'SALE',
        'RETURN',
        'RECEIPT',
        'DAMAGE',
        'DISPOSITION',
        'ADJUSTMENT',
      ],
    },
    bucket: {
      ...requiredText,
      enum: ['onHand', 'damaged'],
    },
    quantityChange: {
      type: Number,
      required: true,
      validate: (quantityChange: number): boolean =>
        Number.isSafeInteger(quantityChange) && quantityChange !== 0,
    },
  },
  schemaOptions,
);

inventoryMovementSchema.index({
  locationNumber: 1,
  sku: 1,
  timestamp: 1,
});

export const InventoryMovement = model(
  'InventoryMovement',
  inventoryMovementSchema,
  'inventoryMovements',
);

// Rejected operations
const rejectedOperationSchema = new Schema(
  {
    operationType: requiredText,
    attemptedBy: requiredText,
    attemptedAt: timestampWithDefault,
    entityType: requiredText,

    entityId: {
      type: String,
      trim: true,
    },

    rejectionReason: requiredText,

    errorCode: {
      type: String,
      trim: true,
    },

    requestId: {
      type: Schema.Types.UUID,
    },

    requestDetails: {
      type: Schema.Types.Mixed,
    },
  },
  schemaOptions,
);

rejectedOperationSchema.index({
  attemptedBy: 1,
  attemptedAt: -1,
});

rejectedOperationSchema.index({
  operationType: 1,
  attemptedAt: -1,
});

rejectedOperationSchema.index({
  requestId: 1,
});

export const RejectedOperation = model(
  'RejectedOperation',
  rejectedOperationSchema,
  'rejectedOperations',
);