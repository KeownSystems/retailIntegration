\getenv app_password WAREHOUSE_APP_PASSWORD

CREATE ROLE inventorypro_app
    WITH LOGIN
    PASSWORD :'app_password';

GRANT CONNECT ON DATABASE inventorypro
    TO inventorypro_app;

GRANT USAGE ON SCHEMA public
    TO inventorypro_app;

GRANT SELECT, INSERT, UPDATE
    ON ALL TABLES IN SCHEMA public
    TO inventorypro_app;

GRANT USAGE, SELECT
    ON ALL SEQUENCES IN SCHEMA public
    TO inventorypro_app;

REVOKE UPDATE ON inventory_movements, audit_events
    FROM inventorypro_app;

REVOKE UPDATE ON rejected_operations
    FROM inventorypro_app;