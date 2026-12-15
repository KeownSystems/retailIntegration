CREATE TABLE products (
    product_id BIGINT GENERATED ALWAYS AS IDENTITY,
    item_code VARCHAR(32) NOT NULL,
    description VARCHAR(255) NOT NULL,
    unit_cost_cents INTEGER NOT NULL,
    retail_price_cents INTEGER NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT products_primary_key
        PRIMARY KEY (product_id),

    CONSTRAINT products_unique_item_code
        UNIQUE (item_code),

    CONSTRAINT products_nonnegative_unit_cost
        CHECK (unit_cost_cents >= 0),

    CONSTRAINT products_nonnegative_retail_price
        CHECK (retail_price_cents >= 0)
);


CREATE TABLE inventory (
    product_id BIGINT NOT NULL,
    quantity_on_hand INTEGER NOT NULL DEFAULT 0,
    quantity_reserved INTEGER NOT NULL DEFAULT 0,
    quantity_damaged INTEGER NOT NULL DEFAULT 0,
    quantity_quarantined INTEGER NOT NULL DEFAULT 0,
    reorder_point INTEGER NOT NULL DEFAULT 0,
    target_stock INTEGER NOT NULL DEFAULT 0,
    replenishment_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT inventory_primary_key
        PRIMARY KEY (product_id),

    CONSTRAINT inventory_product_reference
        FOREIGN KEY (product_id)
        REFERENCES products(product_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_nonnegative_on_hand
        CHECK (quantity_on_hand >= 0),

    CONSTRAINT inventory_nonnegative_reserved
        CHECK (quantity_reserved >= 0),

    CONSTRAINT inventory_nonnegative_damaged
        CHECK (quantity_damaged >= 0),

    CONSTRAINT inventory_nonnegative_quarantined
        CHECK (quantity_quarantined >= 0),

    CONSTRAINT inventory_nonnegative_reorder_point
        CHECK (reorder_point >= 0),

    CONSTRAINT inventory_nonnegative_target_stock
        CHECK (target_stock >= 0),

    CONSTRAINT inventory_valid_reservation
        CHECK (quantity_reserved <= quantity_on_hand),

    CONSTRAINT inventory_valid_replenishment
        CHECK (
            NOT replenishment_enabled
            OR target_stock > reorder_point
        )
);

CREATE TABLE destinations (
    destination_id BIGINT GENERATED ALWAYS AS IDENTITY,
    destination_code VARCHAR(16) NOT NULL,
    destination_name VARCHAR(100) NOT NULL,
    address_line_1 VARCHAR(150) NOT NULL,
    address_line_2 VARCHAR(150),
    city VARCHAR(100) NOT NULL,
    state_code CHAR(2) NOT NULL,
    postal_code VARCHAR(10) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT destinations_primary_key
        PRIMARY KEY (destination_id),

    CONSTRAINT destinations_unique_code
        UNIQUE (destination_code)
);

CREATE TABLE replenishment_orders (
    replenishment_order_id BIGINT GENERATED ALWAYS AS IDENTITY,
    order_number VARCHAR(32) NOT NULL,
    external_order_number VARCHAR(32) NOT NULL,
    destination_id BIGINT NOT NULL,
    order_type VARCHAR(16) NOT NULL,
    order_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_at TIMESTAMPTZ,
    cancelled_by VARCHAR(64),
    cancellation_reason TEXT,

    CONSTRAINT replenishment_orders_primary_key
        PRIMARY KEY (replenishment_order_id),

    CONSTRAINT replenishment_orders_unique_order_number
        UNIQUE (order_number),

    CONSTRAINT replenishment_orders_unique_external_number
        UNIQUE (external_order_number),

    CONSTRAINT replenishment_orders_destination_reference
        FOREIGN KEY (destination_id)
        REFERENCES destinations(destination_id)
        ON DELETE RESTRICT,

    CONSTRAINT replenishment_orders_valid_type
        CHECK (
            order_type IN (
                'manual',
                'automatic'
            )
        ),

    CONSTRAINT replenishment_orders_valid_status
        CHECK (
            order_status IN (
                'pending',
                'allocated',
                'partially_fulfilled',
                'backordered',
                'fulfilled',
                'cancelled'
            )
        ),

    CONSTRAINT replenishment_orders_valid_cancellation
        CHECK (
            (
                order_status = 'cancelled'
                AND cancelled_at IS NOT NULL
                AND NULLIF(TRIM(cancelled_by), '') IS NOT NULL
                AND NULLIF(TRIM(cancellation_reason), '') IS NOT NULL
            )
            OR
            (
                order_status <> 'cancelled'
                AND cancelled_at IS NULL
                AND cancelled_by IS NULL
                AND cancellation_reason IS NULL
            )
        )
);

CREATE TABLE replenishment_order_items (
    replenishment_order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    quantity_ordered INTEGER NOT NULL,
    quantity_reserved INTEGER NOT NULL DEFAULT 0,
    quantity_shipped INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT replenishment_order_items_primary_key
        PRIMARY KEY (
            replenishment_order_id,
            product_id
        ),

    CONSTRAINT replenishment_order_items_order_reference
        FOREIGN KEY (replenishment_order_id)
        REFERENCES replenishment_orders(replenishment_order_id)
        ON DELETE RESTRICT,

    CONSTRAINT replenishment_order_items_product_reference
        FOREIGN KEY (product_id)
        REFERENCES products(product_id)
        ON DELETE RESTRICT,

    CONSTRAINT replenishment_order_items_positive_quantity
        CHECK (quantity_ordered > 0),

    CONSTRAINT replenishment_order_items_nonnegative_reserved
        CHECK (quantity_reserved >= 0),

    CONSTRAINT replenishment_order_items_nonnegative_shipped
        CHECK (quantity_shipped >= 0),

    CONSTRAINT replenishment_order_items_valid_allocation
        CHECK (
            quantity_reserved + quantity_shipped
            <= quantity_ordered
        )
);

CREATE TABLE shipments (
    shipment_id BIGINT GENERATED ALWAYS AS IDENTITY,
    shipment_number VARCHAR(32) NOT NULL,
    replenishment_order_id BIGINT NOT NULL,
    shipment_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    shipped_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    voided_at TIMESTAMPTZ,
    voided_by VARCHAR(64),
    void_reason TEXT,

    CONSTRAINT shipments_primary_key
        PRIMARY KEY (shipment_id),

    CONSTRAINT shipments_unique_number
        UNIQUE (shipment_number),

    CONSTRAINT shipments_unique_shipment_order
        UNIQUE (shipment_id, replenishment_order_id),

    CONSTRAINT shipments_order_reference
        FOREIGN KEY (replenishment_order_id)
        REFERENCES replenishment_orders(replenishment_order_id)
        ON DELETE RESTRICT,

    CONSTRAINT shipments_valid_status
        CHECK (
            shipment_status IN (
                'pending',
                'shipped',
                'delivered',
                'voided'
            )
        ),

    CONSTRAINT shipments_valid_shipping_dates
        CHECK (
            (shipment_status = 'pending'
                AND shipped_at IS NULL
                AND delivered_at IS NULL)
            OR
            (shipment_status = 'shipped'
                AND shipped_at IS NOT NULL
                AND delivered_at IS NULL)
            OR
            (shipment_status = 'delivered'
                AND shipped_at IS NOT NULL
                AND delivered_at IS NOT NULL
                AND delivered_at >= shipped_at)
            OR
            (shipment_status = 'voided'
                AND delivered_at IS NULL)
        ),

    CONSTRAINT shipments_valid_void
        CHECK (
            (
                shipment_status = 'voided'
                AND voided_at IS NOT NULL
                AND NULLIF(TRIM(voided_by), '') IS NOT NULL
                AND NULLIF(TRIM(void_reason), '') IS NOT NULL
            )
            OR
            (
                shipment_status <> 'voided'
                AND voided_at IS NULL
                AND voided_by IS NULL
                AND void_reason IS NULL
            )
        )
);

CREATE TABLE shipment_items (
    shipment_id BIGINT NOT NULL,
    replenishment_order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    quantity_shipped INTEGER NOT NULL,

    CONSTRAINT shipment_items_primary_key
        PRIMARY KEY (
            shipment_id,
            product_id
        ),

    CONSTRAINT shipment_items_shipment_reference
        FOREIGN KEY (
            shipment_id,
            replenishment_order_id
        )
        REFERENCES shipments (
            shipment_id,
            replenishment_order_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT shipment_items_order_item_reference
        FOREIGN KEY (
            replenishment_order_id,
            product_id
        )
        REFERENCES replenishment_order_items (
            replenishment_order_id,
            product_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT shipment_items_positive_quantity
        CHECK (quantity_shipped > 0)
);

CREATE TABLE suppliers (
    supplier_id BIGINT GENERATED ALWAYS AS IDENTITY,
    supplier_code VARCHAR(32) NOT NULL,
    supplier_name VARCHAR(150) NOT NULL,
    contact_name VARCHAR(100),
    contact_email VARCHAR(255),
    contact_phone VARCHAR(32),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT suppliers_primary_key
        PRIMARY KEY (supplier_id),

    CONSTRAINT suppliers_unique_code
        UNIQUE (supplier_code)
);

CREATE TABLE purchase_orders (
    purchase_order_id BIGINT GENERATED ALWAYS AS IDENTITY,
    purchase_order_number VARCHAR(32) NOT NULL,
    supplier_id BIGINT NOT NULL,
    order_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expected_delivery_date DATE,
    cancelled_at TIMESTAMPTZ,
    cancelled_by VARCHAR(64),
    cancellation_reason TEXT,

    CONSTRAINT purchase_orders_primary_key
        PRIMARY KEY (purchase_order_id),

    CONSTRAINT purchase_orders_unique_number
        UNIQUE (purchase_order_number),

    CONSTRAINT purchase_orders_supplier_reference
        FOREIGN KEY (supplier_id)
        REFERENCES suppliers(supplier_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_orders_valid_status
        CHECK (
            order_status IN (
                'pending',
                'submitted',
                'partially_received',
                'received',
                'cancelled'
            )
        ),

    CONSTRAINT purchase_orders_valid_cancellation
        CHECK (
            (
                order_status = 'cancelled'
                AND cancelled_at IS NOT NULL
                AND NULLIF(TRIM(cancelled_by), '') IS NOT NULL
                AND NULLIF(TRIM(cancellation_reason), '') IS NOT NULL
            )
            OR
            (
                order_status <> 'cancelled'
                AND cancelled_at IS NULL
                AND cancelled_by IS NULL
                AND cancellation_reason IS NULL
            )
        )
);

CREATE TABLE purchase_order_items (
    purchase_order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    quantity_ordered INTEGER NOT NULL,
    quantity_received INTEGER NOT NULL DEFAULT 0,
    unit_cost_cents INTEGER NOT NULL,

    CONSTRAINT purchase_order_items_primary_key
        PRIMARY KEY (
            purchase_order_id,
            product_id
        ),

    CONSTRAINT purchase_order_items_order_reference
        FOREIGN KEY (purchase_order_id)
        REFERENCES purchase_orders(purchase_order_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_order_items_product_reference
        FOREIGN KEY (product_id)
        REFERENCES products(product_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_order_items_positive_quantity
        CHECK (quantity_ordered > 0),

    CONSTRAINT purchase_order_items_nonnegative_received
        CHECK (quantity_received >= 0),

    CONSTRAINT purchase_order_items_nonnegative_cost
        CHECK (unit_cost_cents >= 0)
);

CREATE TABLE receipts (
    receipt_id BIGINT GENERATED ALWAYS AS IDENTITY,
    receipt_number VARCHAR(32) NOT NULL,
    purchase_order_id BIGINT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    received_by VARCHAR(64) NOT NULL,

    CONSTRAINT receipts_primary_key
        PRIMARY KEY (receipt_id),

    CONSTRAINT receipts_unique_number
        UNIQUE (receipt_number),

    CONSTRAINT receipts_unique_receipt_order
        UNIQUE (receipt_id, purchase_order_id),

    CONSTRAINT receipts_purchase_order_reference
        FOREIGN KEY (purchase_order_id)
        REFERENCES purchase_orders(purchase_order_id)
        ON DELETE RESTRICT
);

CREATE TABLE receipt_items (
    receipt_id BIGINT NOT NULL,
    purchase_order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    quantity_received INTEGER NOT NULL,
    quantity_accepted INTEGER NOT NULL DEFAULT 0,
    quantity_damaged INTEGER NOT NULL DEFAULT 0,
    quantity_quarantined INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT receipt_items_primary_key
        PRIMARY KEY (
            receipt_id,
            product_id
        ),

    CONSTRAINT receipt_items_receipt_reference
        FOREIGN KEY (
            receipt_id,
            purchase_order_id
        )
        REFERENCES receipts (
            receipt_id,
            purchase_order_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT receipt_items_order_item_reference
        FOREIGN KEY (
            purchase_order_id,
            product_id
        )
        REFERENCES purchase_order_items (
            purchase_order_id,
            product_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT receipt_items_positive_received
        CHECK (quantity_received > 0),

    CONSTRAINT receipt_items_nonnegative_accepted
        CHECK (quantity_accepted >= 0),

    CONSTRAINT receipt_items_nonnegative_damaged
        CHECK (quantity_damaged >= 0),

    CONSTRAINT receipt_items_nonnegative_quarantined
        CHECK (quantity_quarantined >= 0),

    CONSTRAINT receipt_items_balanced_quantities
        CHECK (
            quantity_received =
                quantity_accepted
                + quantity_damaged
                + quantity_quarantined
        )
);

CREATE TABLE inventory_movements (
    inventory_movement_id BIGINT GENERATED ALWAYS AS IDENTITY,
    product_id BIGINT NOT NULL,
    movement_type VARCHAR(32) NOT NULL,
    inventory_bucket VARCHAR(32) NOT NULL,
    quantity_change INTEGER NOT NULL,
    reference_type VARCHAR(32) NOT NULL,
    reference_number VARCHAR(64) NOT NULL,
    performed_by VARCHAR(64) NOT NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reason TEXT,

    CONSTRAINT inventory_movements_primary_key
        PRIMARY KEY (inventory_movement_id),

    CONSTRAINT inventory_movements_product_reference
        FOREIGN KEY (product_id)
        REFERENCES products(product_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_movements_valid_type
        CHECK (
            movement_type IN (
                'opening_balance',
                'supplier_receipt',
                'kiosk_shipment',
                'damage',
                'quarantine',
                'quarantine_release',
                'supplier_return',
                'adjustment'
            )
        ),

    CONSTRAINT inventory_movements_valid_bucket
        CHECK (
            inventory_bucket IN (
                'on_hand',
                'damaged',
                'quarantined'
            )
        ),

    CONSTRAINT inventory_movements_nonzero_change
        CHECK (quantity_change <> 0)
);

CREATE TABLE audit_events (
    audit_event_id BIGINT GENERATED ALWAYS AS IDENTITY,
    event_type VARCHAR(64) NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(128) NOT NULL,
    performed_by VARCHAR(64) NOT NULL,
    authorized_by VARCHAR(64),
    performed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reason TEXT,
    previous_values JSONB,
    new_values JSONB,

    CONSTRAINT audit_events_primary_key
        PRIMARY KEY (audit_event_id),

    CONSTRAINT audit_events_valid_performer
        CHECK (
            NULLIF(TRIM(performed_by), '') IS NOT NULL
        ),

    CONSTRAINT audit_events_valid_event_type
        CHECK (
            NULLIF(TRIM(event_type), '') IS NOT NULL
        ),

    CONSTRAINT audit_events_valid_entity_type
        CHECK (
            NULLIF(TRIM(entity_type), '') IS NOT NULL
        ),

    CONSTRAINT audit_events_valid_entity_id
        CHECK (
            NULLIF(TRIM(entity_id), '') IS NOT NULL
        )
);

CREATE TABLE rejected_operations (
    rejection_id BIGINT GENERATED ALWAYS AS IDENTITY,
    operation_type VARCHAR(64) NOT NULL,
    attempted_by VARCHAR(64) NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(128),
    rejection_reason TEXT NOT NULL,
    error_code VARCHAR(32),
    request_id UUID,
    request_details JSONB,

    CONSTRAINT rejected_operations_primary_key
        PRIMARY KEY (rejection_id)
);