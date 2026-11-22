-- ==========================================================================
-- WRMS PRO — FULL-SCHEMA ROW-LEVEL SECURITY & LEAST-PRIVILEGE ARCHITECTURE
-- ==========================================================================
--
-- Covers all 74 multi-tenant tables:
--   - 44 Standard Root Tenant Tables ("organizationId" = app.current_organization)
--   - 1 Dual-Arm Platform / Tenant Audit Table (audit_logs)
--   - 3 Credential-Scoped Excluded Tables (organization_members, team_invitations, customer_sessions)
--   - 26 Cascade Child Tables (parent-derived EXISTS RLS policies)
--
-- Non-Tenant & Platform Tables Exempt from RLS (13 tables):
--   - Better Auth Roots (6): users, sessions, accounts, verifications, two_factor, passkeys
--   - Platform Tables (6): organizations, permissions, system_settings, subscription_plans, job_leases, rate_limit_counters
--   - Migration Tracking (1): _prisma_migrations
-- Total Database Schema Tables: 74 + 13 = 87 tables
--
-- ==========================================================================
-- STAGE 1: ROLE CREATION & OBJECT OWNERSHIP TRANSFER
-- (Execute once as rds_superuser / postgres)
-- ==========================================================================

-- 1. Create dedicated migration runner (DDL owner)
CREATE ROLE wrms_migrator WITH LOGIN PASSWORD 'PLACEHOLDER_MIGRATOR_SECRET'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- 2. Create dedicated runtime application role (DML only, strictly NOBYPASSRLS)
CREATE ROLE wrms_app WITH LOGIN PASSWORD 'PLACEHOLDER_APP_SECRET'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT CONNECT ON DATABASE wrms TO wrms_migrator;
GRANT CONNECT ON DATABASE wrms TO wrms_app;
GRANT ALL PRIVILEGES ON SCHEMA public TO wrms_migrator;
ALTER SCHEMA public OWNER TO wrms_migrator;
GRANT USAGE ON SCHEMA public TO wrms_app;

-- 3. Explicit object ownership transfer to wrms_migrator
-- (ALTER SCHEMA OWNER does not transfer existing objects)
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
    EXECUTE 'ALTER TABLE public.' || quote_ident(r.tablename) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public') LOOP
    EXECUTE 'ALTER SEQUENCE public.' || quote_ident(r.sequence_name) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT table_name FROM information_schema.views WHERE table_schema = 'public') LOOP
    EXECUTE 'ALTER VIEW public.' || quote_ident(r.table_name) || ' OWNER TO wrms_migrator;';
  END LOOP;
  FOR r IN (SELECT typname FROM pg_type t JOIN pg_namespace n ON t.typnamespace = n.oid 
            WHERE n.nspname = 'public' AND t.typtype = 'e') LOOP
    EXECUTE 'ALTER TYPE public.' || quote_ident(r.typname) || ' OWNER TO wrms_migrator;';
  END LOOP;
END $$;

-- 4. Default privileges for future migrations
ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wrms_app;
ALTER DEFAULT PRIVILEGES FOR ROLE wrms_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO wrms_app;

-- 5. Existing object grants to wrms_app
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wrms_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO wrms_app;

-- ==========================================================================
-- STAGE 2: ROW LEVEL SECURITY POLICIES (71 TABLES)
-- ==========================================================================

-- ── A. Standard Root Tenant Tables (41 Tables) ──────────────────────
-- Table: ai_chats
ALTER TABLE "ai_chats" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_chats" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_chats_tenant_isolation" ON "ai_chats";
CREATE POLICY "ai_chats_tenant_isolation" ON "ai_chats"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: app_settings
ALTER TABLE "app_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "app_settings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "app_settings_tenant_isolation" ON "app_settings";
CREATE POLICY "app_settings_tenant_isolation" ON "app_settings"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: custom_field_definitions
ALTER TABLE "custom_field_definitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_field_definitions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "custom_field_definitions_tenant_isolation" ON "custom_field_definitions";
CREATE POLICY "custom_field_definitions_tenant_isolation" ON "custom_field_definitions"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: customer_magic_links
ALTER TABLE "customer_magic_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_magic_links" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customer_magic_links_tenant_isolation" ON "customer_magic_links";
CREATE POLICY "customer_magic_links_tenant_isolation" ON "customer_magic_links"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: customer_sms_codes
ALTER TABLE "customer_sms_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_sms_codes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customer_sms_codes_tenant_isolation" ON "customer_sms_codes";
CREATE POLICY "customer_sms_codes_tenant_isolation" ON "customer_sms_codes"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: customers
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customers_tenant_isolation" ON "customers";
CREATE POLICY "customers_tenant_isolation" ON "customers"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: dashboard_widgets
ALTER TABLE "dashboard_widgets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dashboard_widgets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dashboard_widgets_tenant_isolation" ON "dashboard_widgets";
CREATE POLICY "dashboard_widgets_tenant_isolation" ON "dashboard_widgets"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: inspection_quote_requests
ALTER TABLE "inspection_quote_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_quote_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_quote_requests_tenant_isolation" ON "inspection_quote_requests";
CREATE POLICY "inspection_quote_requests_tenant_isolation" ON "inspection_quote_requests"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: inspection_templates
ALTER TABLE "inspection_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_templates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_templates_tenant_isolation" ON "inspection_templates";
CREATE POLICY "inspection_templates_tenant_isolation" ON "inspection_templates"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: inspections
ALTER TABLE "inspections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspections_tenant_isolation" ON "inspections";
CREATE POLICY "inspections_tenant_isolation" ON "inspections"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: inventory_parts
ALTER TABLE "inventory_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_parts_tenant_isolation" ON "inventory_parts";
CREATE POLICY "inventory_parts_tenant_isolation" ON "inventory_parts"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: invoices
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoices" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "invoices_tenant_isolation" ON "invoices";
CREATE POLICY "invoices_tenant_isolation" ON "invoices"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: labor_presets
ALTER TABLE "labor_presets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "labor_presets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "labor_presets_tenant_isolation" ON "labor_presets";
CREATE POLICY "labor_presets_tenant_isolation" ON "labor_presets"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: notifications
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_tenant_isolation" ON "notifications";
CREATE POLICY "notifications_tenant_isolation" ON "notifications"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: price_lists
ALTER TABLE "price_lists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "price_lists" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "price_lists_tenant_isolation" ON "price_lists";
CREATE POLICY "price_lists_tenant_isolation" ON "price_lists"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: purchase_orders
ALTER TABLE "purchase_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_orders" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "purchase_orders_tenant_isolation" ON "purchase_orders";
CREATE POLICY "purchase_orders_tenant_isolation" ON "purchase_orders"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: quotes
ALTER TABLE "quotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quotes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "quotes_tenant_isolation" ON "quotes";
CREATE POLICY "quotes_tenant_isolation" ON "quotes"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: reminders
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminders" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reminders_tenant_isolation" ON "reminders";
CREATE POLICY "reminders_tenant_isolation" ON "reminders"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: report_schedules
ALTER TABLE "report_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "report_schedules_tenant_isolation" ON "report_schedules";
CREATE POLICY "report_schedules_tenant_isolation" ON "report_schedules"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: roles
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "roles_tenant_isolation" ON "roles";
CREATE POLICY "roles_tenant_isolation" ON "roles"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: scheduled_messages
ALTER TABLE "scheduled_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scheduled_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "scheduled_messages_tenant_isolation" ON "scheduled_messages";
CREATE POLICY "scheduled_messages_tenant_isolation" ON "scheduled_messages"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: service_records
ALTER TABLE "service_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_records_tenant_isolation" ON "service_records";
CREATE POLICY "service_records_tenant_isolation" ON "service_records"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: service_requests
ALTER TABLE "service_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_requests_tenant_isolation" ON "service_requests";
CREATE POLICY "service_requests_tenant_isolation" ON "service_requests"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: sms_messages
ALTER TABLE "sms_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sms_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sms_messages_tenant_isolation" ON "sms_messages";
CREATE POLICY "sms_messages_tenant_isolation" ON "sms_messages"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: status_reports
ALTER TABLE "status_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "status_reports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "status_reports_tenant_isolation" ON "status_reports";
CREATE POLICY "status_reports_tenant_isolation" ON "status_reports"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: stock_movements
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_movements_tenant_isolation" ON "stock_movements";
CREATE POLICY "stock_movements_tenant_isolation" ON "stock_movements"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: subscriptions
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "subscriptions_tenant_isolation" ON "subscriptions";
CREATE POLICY "subscriptions_tenant_isolation" ON "subscriptions"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: suppliers
ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "suppliers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "suppliers_tenant_isolation" ON "suppliers";
CREATE POLICY "suppliers_tenant_isolation" ON "suppliers"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: technicians
ALTER TABLE "technicians" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "technicians" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "technicians_tenant_isolation" ON "technicians";
CREATE POLICY "technicians_tenant_isolation" ON "technicians"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: telegram_messages
ALTER TABLE "telegram_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "telegram_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "telegram_messages_tenant_isolation" ON "telegram_messages";
CREATE POLICY "telegram_messages_tenant_isolation" ON "telegram_messages"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: time_entries
ALTER TABLE "time_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "time_entries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "time_entries_tenant_isolation" ON "time_entries";
CREATE POLICY "time_entries_tenant_isolation" ON "time_entries"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_locations
ALTER TABLE "tire_locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_locations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_locations_tenant_isolation" ON "tire_locations";
CREATE POLICY "tire_locations_tenant_isolation" ON "tire_locations"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_movements
ALTER TABLE "tire_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_movements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_movements_tenant_isolation" ON "tire_movements";
CREATE POLICY "tire_movements_tenant_isolation" ON "tire_movements"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_set_attachments
ALTER TABLE "tire_set_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_set_attachments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_set_attachments_tenant_isolation" ON "tire_set_attachments";
CREATE POLICY "tire_set_attachments_tenant_isolation" ON "tire_set_attachments"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_sets
ALTER TABLE "tire_sets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_sets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_sets_tenant_isolation" ON "tire_sets";
CREATE POLICY "tire_sets_tenant_isolation" ON "tire_sets"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_treatments
ALTER TABLE "tire_treatments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_treatments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_treatments_tenant_isolation" ON "tire_treatments";
CREATE POLICY "tire_treatments_tenant_isolation" ON "tire_treatments"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: tire_warehouses
ALTER TABLE "tire_warehouses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_warehouses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_warehouses_tenant_isolation" ON "tire_warehouses";
CREATE POLICY "tire_warehouses_tenant_isolation" ON "tire_warehouses"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: vehicles
ALTER TABLE "vehicles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "vehicles_tenant_isolation" ON "vehicles";
CREATE POLICY "vehicles_tenant_isolation" ON "vehicles"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: webhooks
ALTER TABLE "webhooks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhooks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhooks_tenant_isolation" ON "webhooks";
CREATE POLICY "webhooks_tenant_isolation" ON "webhooks"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: whatsapp_messages
ALTER TABLE "whatsapp_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "whatsapp_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "whatsapp_messages_tenant_isolation" ON "whatsapp_messages";
CREATE POLICY "whatsapp_messages_tenant_isolation" ON "whatsapp_messages"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- Table: work_bays
ALTER TABLE "work_bays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_bays" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "work_bays_tenant_isolation" ON "work_bays";
CREATE POLICY "work_bays_tenant_isolation" ON "work_bays"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));

-- ── B. Dual-Arm Platform / Tenant Table (1 Table: audit_logs) ────────
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "audit_logs_tenant_isolation" ON "audit_logs";
CREATE POLICY "audit_logs_tenant_isolation" ON "audit_logs"
  USING ("organizationId" = current_setting('app.current_organization', true)
    OR ("organizationId" IS NULL AND current_setting('app.platform_scope', true) = 'on'))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
    OR ("organizationId" IS NULL AND current_setting('app.platform_scope', true) = 'on'));

-- ── C. Credential-Scoped Excluded Tables (3 Tables) ──────────────────
-- 1. organization_members
ALTER TABLE "organization_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_members" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organization_members_tenant_isolation" ON "organization_members";
CREATE POLICY "organization_members_tenant_isolation" ON "organization_members"
  USING ("organizationId" = current_setting('app.current_organization', true)
    OR "userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
    OR "userId" = current_setting('app.current_user_id', true));

-- 2. team_invitations
ALTER TABLE "team_invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "team_invitations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "team_invitations_tenant_isolation" ON "team_invitations";
CREATE POLICY "team_invitations_tenant_isolation" ON "team_invitations"
  USING ("organizationId" = current_setting('app.current_organization', true)
    OR token = current_setting('app.invitation_token', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
    OR token = current_setting('app.invitation_token', true));

-- 3. customer_sessions
ALTER TABLE "customer_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_sessions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customer_sessions_tenant_isolation" ON "customer_sessions";
CREATE POLICY "customer_sessions_tenant_isolation" ON "customer_sessions"
  USING ("organizationId" = current_setting('app.current_organization', true)
    OR token = current_setting('app.customer_session_token', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true)
    OR token = current_setting('app.customer_session_token', true));

-- ── D. Cascade Child Tables Parent-Derived RLS (26 Tables) ───────────
-- Child Table: service_parts
ALTER TABLE "service_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_parts_tenant_isolation" ON "service_parts";
CREATE POLICY "service_parts_tenant_isolation" ON "service_parts"
  USING (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_parts."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_parts."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: service_labor
ALTER TABLE "service_labor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_labor" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_labor_tenant_isolation" ON "service_labor";
CREATE POLICY "service_labor_tenant_isolation" ON "service_labor"
  USING (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_labor."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_labor."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: service_attachments
ALTER TABLE "service_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "service_attachments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_attachments_tenant_isolation" ON "service_attachments";
CREATE POLICY "service_attachments_tenant_isolation" ON "service_attachments"
  USING (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_attachments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM service_records p WHERE p.id = service_attachments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: quote_parts
ALTER TABLE "quote_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "quote_parts_tenant_isolation" ON "quote_parts";
CREATE POLICY "quote_parts_tenant_isolation" ON "quote_parts"
  USING (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_parts."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_parts."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: quote_labor
ALTER TABLE "quote_labor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote_labor" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "quote_labor_tenant_isolation" ON "quote_labor";
CREATE POLICY "quote_labor_tenant_isolation" ON "quote_labor"
  USING (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_labor."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_labor."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: quote_attachments
ALTER TABLE "quote_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quote_attachments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "quote_attachments_tenant_isolation" ON "quote_attachments";
CREATE POLICY "quote_attachments_tenant_isolation" ON "quote_attachments"
  USING (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_attachments."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM quotes p WHERE p.id = quote_attachments."quoteId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: vehicle_findings
ALTER TABLE "vehicle_findings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_findings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "vehicle_findings_tenant_isolation" ON "vehicle_findings";
CREATE POLICY "vehicle_findings_tenant_isolation" ON "vehicle_findings"
  USING (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = vehicle_findings."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = vehicle_findings."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: inspection_template_sections
ALTER TABLE "inspection_template_sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_template_sections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_template_sections_tenant_isolation" ON "inspection_template_sections";
CREATE POLICY "inspection_template_sections_tenant_isolation" ON "inspection_template_sections"
  USING (EXISTS (SELECT 1 FROM inspection_templates p WHERE p.id = inspection_template_sections."templateId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM inspection_templates p WHERE p.id = inspection_template_sections."templateId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: inspection_template_items
ALTER TABLE "inspection_template_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_template_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_template_items_tenant_isolation" ON "inspection_template_items";
CREATE POLICY "inspection_template_items_tenant_isolation" ON "inspection_template_items"
  USING (EXISTS (SELECT 1 FROM inspection_template_sections s JOIN inspection_templates t ON s."templateId" = t.id WHERE s.id = inspection_template_items."sectionId" AND t."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM inspection_template_sections s JOIN inspection_templates t ON s."templateId" = t.id WHERE s.id = inspection_template_items."sectionId" AND t."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: inspection_items
ALTER TABLE "inspection_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_items_tenant_isolation" ON "inspection_items";
CREATE POLICY "inspection_items_tenant_isolation" ON "inspection_items"
  USING (EXISTS (SELECT 1 FROM inspections p WHERE p.id = inspection_items."inspectionId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM inspections p WHERE p.id = inspection_items."inspectionId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: recurring_invoices
ALTER TABLE "recurring_invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_invoices" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recurring_invoices_tenant_isolation" ON "recurring_invoices";
CREATE POLICY "recurring_invoices_tenant_isolation" ON "recurring_invoices"
  USING (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = recurring_invoices."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = recurring_invoices."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: recurring_parts
ALTER TABLE "recurring_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recurring_parts_tenant_isolation" ON "recurring_parts";
CREATE POLICY "recurring_parts_tenant_isolation" ON "recurring_parts"
  USING (EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_parts."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_parts."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: recurring_labor
ALTER TABLE "recurring_labor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_labor" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recurring_labor_tenant_isolation" ON "recurring_labor";
CREATE POLICY "recurring_labor_tenant_isolation" ON "recurring_labor"
  USING (EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_labor."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM recurring_invoices ri JOIN vehicles v ON ri."vehicleId" = v.id WHERE ri.id = recurring_labor."recurringInvoiceId" AND v."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: custom_field_values
ALTER TABLE "custom_field_values" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_field_values" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "custom_field_values_tenant_isolation" ON "custom_field_values";
CREATE POLICY "custom_field_values_tenant_isolation" ON "custom_field_values"
  USING (EXISTS (SELECT 1 FROM custom_field_definitions p WHERE p.id = custom_field_values."fieldId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM custom_field_definitions p WHERE p.id = custom_field_values."fieldId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: stored_images
ALTER TABLE "stored_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stored_images" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stored_images_tenant_isolation" ON "stored_images";
CREATE POLICY "stored_images_tenant_isolation" ON "stored_images"
  USING (("inventoryPartId" IS NOT NULL AND EXISTS (SELECT 1 FROM inventory_parts p WHERE p.id = stored_images."inventoryPartId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("tireMeasurementId" IS NOT NULL AND EXISTS (SELECT 1 FROM tire_measurements tm JOIN tire_sets ts ON tm."tireSetId" = ts.id WHERE tm.id = stored_images."tireMeasurementId" AND ts."organizationId" = current_setting('app.current_organization', true))))
  WITH CHECK (("inventoryPartId" IS NOT NULL AND EXISTS (SELECT 1 FROM inventory_parts p WHERE p.id = stored_images."inventoryPartId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("tireMeasurementId" IS NOT NULL AND EXISTS (SELECT 1 FROM tire_measurements tm JOIN tire_sets ts ON tm."tireSetId" = ts.id WHERE tm.id = stored_images."tireMeasurementId" AND ts."organizationId" = current_setting('app.current_organization', true))));

-- Child Table: notes
ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notes_tenant_isolation" ON "notes";
CREATE POLICY "notes_tenant_isolation" ON "notes"
  USING (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = notes."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = notes."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: fuel_logs
ALTER TABLE "fuel_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fuel_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "fuel_logs_tenant_isolation" ON "fuel_logs";
CREATE POLICY "fuel_logs_tenant_isolation" ON "fuel_logs"
  USING (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = fuel_logs."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = fuel_logs."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: payments
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payments_tenant_isolation" ON "payments";
CREATE POLICY "payments_tenant_isolation" ON "payments"
  USING (("invoiceId" IS NOT NULL AND EXISTS (SELECT 1 FROM invoices p WHERE p.id = payments."invoiceId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("serviceRecordId" IS NOT NULL AND EXISTS (SELECT 1 FROM service_records p WHERE p.id = payments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true))))
  WITH CHECK (("invoiceId" IS NOT NULL AND EXISTS (SELECT 1 FROM invoices p WHERE p.id = payments."invoiceId" AND p."organizationId" = current_setting('app.current_organization', true))) OR ("serviceRecordId" IS NOT NULL AND EXISTS (SELECT 1 FROM service_records p WHERE p.id = payments."serviceRecordId" AND p."organizationId" = current_setting('app.current_organization', true))));

-- Child Table: tire_measurements
ALTER TABLE "tire_measurements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tire_measurements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tire_measurements_tenant_isolation" ON "tire_measurements";
CREATE POLICY "tire_measurements_tenant_isolation" ON "tire_measurements"
  USING (EXISTS (SELECT 1 FROM tire_sets p WHERE p.id = tire_measurements."tireSetId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM tire_sets p WHERE p.id = tire_measurements."tireSetId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: purchase_order_lines
ALTER TABLE "purchase_order_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "purchase_order_lines" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "purchase_order_lines_tenant_isolation" ON "purchase_order_lines";
CREATE POLICY "purchase_order_lines_tenant_isolation" ON "purchase_order_lines"
  USING (EXISTS (SELECT 1 FROM purchase_orders p WHERE p.id = purchase_order_lines."purchaseOrderId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM purchase_orders p WHERE p.id = purchase_order_lines."purchaseOrderId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: price_list_items
ALTER TABLE "price_list_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "price_list_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "price_list_items_tenant_isolation" ON "price_list_items";
CREATE POLICY "price_list_items_tenant_isolation" ON "price_list_items"
  USING (EXISTS (SELECT 1 FROM price_lists p WHERE p.id = price_list_items."priceListId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM price_lists p WHERE p.id = price_list_items."priceListId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: ai_generated_messages
ALTER TABLE "ai_generated_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_generated_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_generated_messages_tenant_isolation" ON "ai_generated_messages";
CREATE POLICY "ai_generated_messages_tenant_isolation" ON "ai_generated_messages"
  USING (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = ai_generated_messages."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM vehicles p WHERE p.id = ai_generated_messages."vehicleId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: ai_chat_messages
ALTER TABLE "ai_chat_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_chat_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_chat_messages_tenant_isolation" ON "ai_chat_messages";
CREATE POLICY "ai_chat_messages_tenant_isolation" ON "ai_chat_messages"
  USING (EXISTS (SELECT 1 FROM ai_chats p WHERE p.id = ai_chat_messages."chatId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM ai_chats p WHERE p.id = ai_chat_messages."chatId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: webhook_deliveries
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_deliveries_tenant_isolation" ON "webhook_deliveries";
CREATE POLICY "webhook_deliveries_tenant_isolation" ON "webhook_deliveries"
  USING (EXISTS (SELECT 1 FROM webhooks p WHERE p.id = webhook_deliveries."webhookId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM webhooks p WHERE p.id = webhook_deliveries."webhookId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: labor_preset_items
ALTER TABLE "labor_preset_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "labor_preset_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "labor_preset_items_tenant_isolation" ON "labor_preset_items";
CREATE POLICY "labor_preset_items_tenant_isolation" ON "labor_preset_items"
  USING (EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_items."presetId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_items."presetId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- Child Table: labor_preset_parts
ALTER TABLE "labor_preset_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "labor_preset_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "labor_preset_parts_tenant_isolation" ON "labor_preset_parts";
CREATE POLICY "labor_preset_parts_tenant_isolation" ON "labor_preset_parts"
  USING (EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_parts."presetId" AND p."organizationId" = current_setting('app.current_organization', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM labor_presets p WHERE p.id = labor_preset_parts."presetId" AND p."organizationId" = current_setting('app.current_organization', true)));

-- ─── Wave 1 Additive Tenant Tables ──────────────────────────────────────────

-- Table: work_order_statuses
ALTER TABLE "work_order_statuses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_order_statuses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "work_order_statuses_tenant_isolation" ON "work_order_statuses";
CREATE POLICY "work_order_statuses_tenant_isolation" ON "work_order_statuses"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "work_order_statuses" TO wrms_app;

-- Table: workshop_closures
ALTER TABLE "workshop_closures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workshop_closures" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workshop_closures_tenant_isolation" ON "workshop_closures";
CREATE POLICY "workshop_closures_tenant_isolation" ON "workshop_closures"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "workshop_closures" TO wrms_app;

-- Table: technician_absences
ALTER TABLE "technician_absences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "technician_absences" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "technician_absences_tenant_isolation" ON "technician_absences";
CREATE POLICY "technician_absences_tenant_isolation" ON "technician_absences"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "technician_absences" TO wrms_app;

-- ─── Wave 2 Additive Tenant Tables ──────────────────────────────────────────

-- Table: condition_marks
ALTER TABLE "condition_marks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "condition_marks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "condition_marks_tenant_isolation" ON "condition_marks";
CREATE POLICY "condition_marks_tenant_isolation" ON "condition_marks"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "condition_marks" TO wrms_app;

-- Table: condition_mark_types
ALTER TABLE "condition_mark_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "condition_mark_types" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "condition_mark_types_tenant_isolation" ON "condition_mark_types";
CREATE POLICY "condition_mark_types_tenant_isolation" ON "condition_mark_types"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "condition_mark_types" TO wrms_app;

-- Table: equipment
ALTER TABLE "equipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "equipment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "equipment_tenant_isolation" ON "equipment";
CREATE POLICY "equipment_tenant_isolation" ON "equipment"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "equipment" TO wrms_app;

-- ─── Wave 3 Additive Tenant Tables ──────────────────────────────────────────

-- Table: import_batches
ALTER TABLE "import_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_batches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "import_batches_tenant_isolation" ON "import_batches";
CREATE POLICY "import_batches_tenant_isolation" ON "import_batches"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_batches" TO wrms_app;

-- Table: import_row_errors
ALTER TABLE "import_row_errors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_row_errors" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "import_row_errors_tenant_isolation" ON "import_row_errors";
CREATE POLICY "import_row_errors_tenant_isolation" ON "import_row_errors"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_row_errors" TO wrms_app;

-- Table: inspection_reminder_campaigns
ALTER TABLE "inspection_reminder_campaigns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_reminder_campaigns" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_reminder_campaigns_tenant_isolation" ON "inspection_reminder_campaigns";
CREATE POLICY "inspection_reminder_campaigns_tenant_isolation" ON "inspection_reminder_campaigns"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "inspection_reminder_campaigns" TO wrms_app;

-- Table: inspection_reminder_sends
ALTER TABLE "inspection_reminder_sends" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_reminder_sends" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inspection_reminder_sends_tenant_isolation" ON "inspection_reminder_sends";
CREATE POLICY "inspection_reminder_sends_tenant_isolation" ON "inspection_reminder_sends"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "inspection_reminder_sends" TO wrms_app;

-- Table: document_designs
ALTER TABLE "document_designs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_designs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "document_designs_tenant_isolation" ON "document_designs";
CREATE POLICY "document_designs_tenant_isolation" ON "document_designs"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_designs" TO wrms_app;

-- Table: document_design_snapshots
ALTER TABLE "document_design_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_design_snapshots" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "document_design_snapshots_tenant_isolation" ON "document_design_snapshots";
CREATE POLICY "document_design_snapshots_tenant_isolation" ON "document_design_snapshots"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_design_snapshots" TO wrms_app;

-- Table: realtime_activities
ALTER TABLE "realtime_activities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "realtime_activities" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "realtime_activities_tenant_isolation" ON "realtime_activities";
CREATE POLICY "realtime_activities_tenant_isolation" ON "realtime_activities"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "realtime_activities" TO wrms_app;

-- Table: backup_destinations
ALTER TABLE "backup_destinations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backup_destinations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "backup_destinations_tenant_isolation" ON "backup_destinations";
CREATE POLICY "backup_destinations_tenant_isolation" ON "backup_destinations"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "backup_destinations" TO wrms_app;

-- Table: backup_runs
ALTER TABLE "backup_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backup_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "backup_runs_tenant_isolation" ON "backup_runs";
CREATE POLICY "backup_runs_tenant_isolation" ON "backup_runs"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "backup_runs" TO wrms_app;

-- Table: member_signatures
ALTER TABLE "member_signatures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_signatures" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "member_signatures_tenant_isolation" ON "member_signatures";
CREATE POLICY "member_signatures_tenant_isolation" ON "member_signatures"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "member_signatures" TO wrms_app;

-- Table: technician_login_codes
ALTER TABLE "technician_login_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "technician_login_codes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "technician_login_codes_tenant_isolation" ON "technician_login_codes";
CREATE POLICY "technician_login_codes_tenant_isolation" ON "technician_login_codes"
  USING ("organizationId" = current_setting('app.current_organization', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "technician_login_codes" TO wrms_app;

