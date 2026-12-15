BEGIN;
LOCK TABLE products, destinations, suppliers IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF current_database() <> 'inventorypro' OR
    (NOT EXISTS (SELECT FROM inventory_movements WHERE reference_number='SUNNY-HUT-DEMO-V1'
                 AND movement_type='opening_balance') AND
     (EXISTS (SELECT FROM products) OR EXISTS (SELECT FROM destinations) OR EXISTS (SELECT FROM suppliers)
      OR EXISTS (SELECT FROM audit_events) OR EXISTS (SELECT FROM rejected_operations)))
  THEN RAISE EXCEPTION 'Expected empty inventorypro or a marked Sunny Hut demo'; END IF;
END $$;
TRUNCATE products, inventory, destinations, suppliers, replenishment_orders,
  replenishment_order_items, shipments, shipment_items, purchase_orders, purchase_order_items,
  receipts, receipt_items, inventory_movements, audit_events, rejected_operations RESTART IDENTITY;
INSERT INTO suppliers(supplier_code,supplier_name) VALUES ('DEMO','Sunny Hut Demo Supplier');
INSERT INTO destinations(destination_code,destination_name,address_line_1,city,state_code,postal_code)
SELECT code,name,street,'Example','AR','00000'
FROM jsonb_to_recordset('@DESTINATIONS@') AS d(code text,name text,street text);
CREATE TEMP TABLE fixture ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset('@STOCK@') AS s(code text,description text,cost int,price int,qty int,target int,point int);
INSERT INTO products(item_code,description,unit_cost_cents,retail_price_cents)
SELECT code,description,cost,price FROM fixture;
INSERT INTO inventory(product_id,quantity_on_hand,reorder_point,target_stock)
SELECT product_id,qty,point,target FROM fixture JOIN products ON item_code=code;
INSERT INTO inventory_movements(product_id,movement_type,inventory_bucket,quantity_change,
                                reference_type,reference_number,performed_by)
SELECT product_id,'opening_balance','on_hand',quantity_on_hand,'fixture','SUNNY-HUT-DEMO-V1','seed'
FROM inventory WHERE quantity_on_hand>0;
COMMIT;
