-- BusinessOS RBAC Schema Migration
-- Role-Based Access Control with resource:action permissions

-- ============================================
-- DEFAULT SYSTEM ROLES (Created per organization)
-- ============================================

-- Function to create default roles for a new organization
CREATE OR REPLACE FUNCTION create_default_roles(p_org_id UUID, p_created_by UUID)
RETURNS VOID AS $$
DECLARE
    v_role_id UUID;
BEGIN
    -- Company Admin - Full access to organization
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Company Admin', 'Full access to all modules and organization settings', true, 100, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, '*', '*', 'org'),
    (v_role_id, 'organization', 'manage', 'org'),
    (v_role_id, 'user', '*', 'org'),
    (v_role_id, 'role', '*', 'org'),
    (v_role_id, 'branch', '*', 'org'),
    (v_role_id, 'warehouse', '*', 'org');

    -- Branch Manager - Access to assigned branch
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Branch Manager', 'Manage all operations for assigned branch', true, 80, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_indent', '*', 'branch'),
    (v_role_id, 'rfq', '*', 'branch'),
    (v_role_id, 'quotation_receive', '*', 'branch'),
    (v_role_id, 'purchase_order', '*', 'branch'),
    (v_role_id, 'mrn', '*', 'branch'),
    (v_role_id, 'material_issue', '*', 'branch'),
    (v_role_id, 'stock_transfer', '*', 'branch'),
    (v_role_id, 'item', 'read', 'org'),
    (v_role_id, 'item', 'create', 'branch'),
    (v_role_id, 'item', 'update', 'branch'),
    (v_role_id, 'account', '*', 'branch'),
    (v_role_id, 'department', '*', 'branch'),
    (v_role_id, 'employee', '*', 'branch'),
    (v_role_id, 'report', 'read', 'branch'),
    (v_role_id, 'dashboard', 'read', 'branch');

    -- Purchase Manager - Procurement module access
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Purchase Manager', 'Full procurement cycle management', true, 70, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_indent', '*', 'org'),
    (v_role_id, 'rfq', '*', 'org'),
    (v_role_id, 'quotation_receive', '*', 'org'),
    (v_role_id, 'purchase_order', '*', 'org'),
    (v_role_id, 'mrn', 'read', 'org'),
    (v_role_id, 'mrn', 'create', 'org'),
    (v_role_id, 'vendor', '*', 'org'),
    (v_role_id, 'item', 'read', 'org'),
    (v_role_id, 'report', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'org');

    -- Inventory Manager - Stock management
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Inventory Manager', 'Stock, warehouse, and material movement management', true, 70, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'item', '*', 'org'),
    (v_role_id, 'warehouse', '*', 'org'),
    (v_role_id, 'mrn', '*', 'org'),
    (v_role_id, 'material_issue', '*', 'org'),
    (v_role_id, 'stock_transfer', '*', 'org'),
    (v_role_id, 'stock_ledger', 'read', 'org'),
    (v_role_id, 'stock_balance', 'read', 'org'),
    (v_role_id, 'report', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'org');

    -- Accountant - Finance module
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Accountant', 'Billing, payments, ledgers, and financial reports', true, 70, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_bill', '*', 'org'),
    (v_role_id, 'sales_bill', '*', 'org'),
    (v_role_id, 'payment', '*', 'org'),
    (v_role_id, 'receipt', '*', 'org'),
    (v_role_id, 'vendor_ledger', '*', 'org'),
    (v_role_id, 'customer_ledger', '*', 'org'),
    (v_role_id, 'expense', '*', 'org'),
    (v_role_id, 'account', 'read', 'org'),
    (v_role_id, 'report', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'org');

    -- Sales Manager - Sales & CRM
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Sales Manager', 'Customer management, sales orders, and CRM', true, 70, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'customer', '*', 'org'),
    (v_role_id, 'sales_order', '*', 'org'),
    (v_role_id, 'quotation', '*', 'org'),
    (v_role_id, 'delivery_challan', '*', 'org'),
    (v_role_id, 'sales_invoice', '*', 'org'),
    (v_role_id, 'sales_return', '*', 'org'),
    (v_role_id, 'item', 'read', 'org'),
    (v_role_id, 'report', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'org');

    -- Store Keeper - Warehouse operations
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Store Keeper', 'Material receipt, issue, and warehouse operations', true, 50, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'mrn', 'create', 'warehouse'),
    (v_role_id, 'mrn', 'read', 'warehouse'),
    (v_role_id, 'mrn', 'update', 'warehouse'),
    (v_role_id, 'material_issue', 'create', 'warehouse'),
    (v_role_id, 'material_issue', 'read', 'warehouse'),
    (v_role_id, 'material_issue', 'update', 'warehouse'),
    (v_role_id, 'stock_transfer', 'create', 'warehouse'),
    (v_role_id, 'stock_transfer', 'read', 'warehouse'),
    (v_role_id, 'stock_transfer', 'update', 'warehouse'),
    (v_role_id, 'item', 'read', 'org'),
    (v_role_id, 'stock_balance', 'read', 'warehouse'),
    (v_role_id, 'dashboard', 'read', 'warehouse');

    -- Purchase Officer - Create indents, RFQs
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Purchase Officer', 'Create and manage purchase indents and RFQs', true, 50, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_indent', '*', 'own'),
    (v_role_id, 'rfq', '*', 'own'),
    (v_role_id, 'quotation_receive', 'read', 'org'),
    (v_role_id, 'purchase_order', 'read', 'org'),
    (v_role_id, 'vendor', 'read', 'org'),
    (v_role_id, 'item', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'own');

    -- Employee (Basic access)
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Employee', 'Basic access - view own requests, profile', true, 10, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_indent', 'create', 'own'),
    (v_role_id, 'purchase_indent', 'read', 'own'),
    (v_role_id, 'material_issue', 'create', 'own'),
    (v_role_id, 'material_issue', 'read', 'own'),
    (v_role_id, 'profile', 'read', 'own'),
    (v_role_id, 'profile', 'update', 'own'),
    (v_role_id, 'dashboard', 'read', 'own');

    -- Vendor Portal User
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Vendor User', 'Vendor portal access - view POs, submit invoices, track payments', true, 30, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, 'purchase_order', 'read', 'vendor'),
    (v_role_id, 'purchase_order', 'acknowledge', 'vendor'),
    (v_role_id, 'quotation', 'create', 'vendor'),
    (v_role_id, 'quotation', 'read', 'vendor'),
    (v_role_id, 'invoice', 'create', 'vendor'),
    (v_role_id, 'invoice', 'read', 'vendor'),
    (v_role_id, 'payment', 'read', 'vendor'),
    (v_role_id, 'vendor_ledger', 'read', 'vendor'),
    (v_role_id, 'profile', 'read', 'own'),
    (v_role_id, 'profile', 'update', 'own');

    -- Auditor - Read-only access to all
    INSERT INTO roles (org_id, name, description, is_system, priority, created_by)
    VALUES (p_org_id, 'Auditor', 'Read-only access to all modules for audit', true, 60, p_created_by)
    RETURNING id INTO v_role_id;
    
    INSERT INTO permissions (role_id, resource, action, scope) VALUES
    (v_role_id, '*', 'read', 'org'),
    (v_role_id, 'report', 'read', 'org'),
    (v_role_id, 'audit_log', 'read', 'org'),
    (v_role_id, 'dashboard', 'read', 'org');

END;
$$ LANGUAGE plpgsql;

-- ============================================
-- PERMISSION CHECKING FUNCTIONS
-- ============================================

-- Check if user has permission
CREATE OR REPLACE FUNCTION user_has_permission(
    p_user_id UUID,
    p_resource VARCHAR(100),
    p_action VARCHAR(50),
    p_scope VARCHAR(20) DEFAULT 'own',
    p_target_org_id UUID DEFAULT NULL,
    p_target_branch_id UUID DEFAULT NULL,
    p_target_warehouse_id UUID DEFAULT NULL,
    p_target_user_id UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    v_user_org_id UUID;
    v_user_branch_id UUID;
    v_user_warehouse_id UUID;
    v_has_perm BOOLEAN := FALSE;
    v_perm_scope VARCHAR(20);
BEGIN
    -- Get user's org, branch, warehouse
    SELECT org_id, branch_id INTO v_user_org_id, v_user_branch_id
    FROM users WHERE id = p_user_id;
    
    IF v_user_org_id IS NULL THEN
        RETURN FALSE;
    END IF;
    
    -- Super admin check
    IF EXISTS (SELECT 1 FROM users WHERE id = p_user_id AND is_super_admin = true) THEN
        RETURN TRUE;
    END IF;
    
    -- If target org specified, must match user's org (unless super admin)
    IF p_target_org_id IS NOT NULL AND p_target_org_id != v_user_org_id THEN
        RETURN FALSE;
    END IF;
    
    -- Check permissions via roles
    SELECT TRUE INTO v_has_perm
    FROM user_roles ur
    JOIN permissions p ON p.role_id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
      AND (
          (p.resource = '*' AND p.action = '*')
          OR (p.resource = p_resource AND p.action = '*')
          OR (p.resource = p_resource AND p.action = p_action)
          OR (p.resource = '*' AND p.action = p_action)
      )
      AND (
          -- Scope matching
          (p.scope = 'all')
          OR (p.scope = 'org' AND p_target_org_id = v_user_org_id)
          OR (p.scope = 'branch' AND p_target_branch_id = v_user_branch_id)
          OR (p.scope = 'warehouse' AND p_target_warehouse_id = (SELECT warehouse_id FROM users WHERE id = p_user_id))
          OR (p.scope = 'own' AND p_target_user_id = p_user_id)
          OR (p.scope = 'vendor' AND p_target_user_id = p_user_id) -- Vendor users
      )
    LIMIT 1;
    
    RETURN COALESCE(v_has_perm, FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get user's effective permissions (for frontend)
CREATE OR REPLACE FUNCTION get_user_permissions(p_user_id UUID)
RETURNS TABLE(resource VARCHAR(100), action VARCHAR(50), scope VARCHAR(20)) AS $$
BEGIN
    RETURN QUERY
    SELECT DISTINCT p.resource, p.action, p.scope
    FROM user_roles ur
    JOIN permissions p ON p.role_id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
    ORDER BY p.resource, p.action, p.scope;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get user's roles
CREATE OR REPLACE FUNCTION get_user_roles(p_user_id UUID)
RETURNS TABLE(role_id UUID, role_name VARCHAR(100), priority INT) AS $$
BEGIN
    RETURN QUERY
    SELECT r.id, r.name, r.priority
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
    ORDER BY r.priority DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================

-- Enable RLS on all tenant tables
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_indents ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_indent_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rfq_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE rfq_vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotation_receives ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotation_receive_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE mrns ENABLE ROW LEVEL SECURITY;
ALTER TABLE mrn_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_issue_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfer_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Users can only see data from their organization
-- Using current_setting('app.current_user_id') set by middleware

-- Organizations: Users see their own org
CREATE POLICY org_isolation ON organizations
    USING (id = current_setting('app.current_org_id')::UUID);

-- Branches: Users see branches in their org
CREATE POLICY branch_isolation ON branches
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Warehouses: Users see warehouses in their org
CREATE POLICY warehouse_isolation ON warehouses
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Users: Users see users in their org
CREATE POLICY user_isolation ON users
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Employee profiles: Same org
CREATE POLICY employee_profile_isolation ON employee_profiles
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Roles: Same org
CREATE POLICY role_isolation ON roles
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Permissions: Through roles
CREATE POLICY permission_isolation ON permissions
    USING (role_id IN (SELECT id FROM roles WHERE org_id = current_setting('app.current_org_id')::UUID));

-- User roles: Through users
CREATE POLICY user_role_isolation ON user_roles
    USING (user_id IN (SELECT id FROM users WHERE org_id = current_setting('app.current_org_id')::UUID));

-- Audit logs: Same org
CREATE POLICY audit_log_isolation ON audit_logs
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Master data: Same org
CREATE POLICY item_isolation ON items
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY account_isolation ON accounts
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY department_isolation ON departments
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Procurement: Same org
CREATE POLICY pi_isolation ON purchase_indents
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY pi_line_isolation ON purchase_indent_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY rfq_isolation ON rfqs
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY rfq_line_isolation ON rfq_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY rfq_vendor_isolation ON rfq_vendors
    USING (rfq_id IN (SELECT id FROM rfqs WHERE org_id = current_setting('app.current_org_id')::UUID));

CREATE POLICY qr_isolation ON quotation_receives
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY qr_line_isolation ON quotation_receive_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY po_isolation ON purchase_orders
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY po_line_isolation ON purchase_order_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY mrn_isolation ON mrns
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY mrn_line_isolation ON mrn_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- Inventory: Same org
CREATE POLICY stock_ledger_isolation ON stock_ledger
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY stock_balance_isolation ON stock_balances
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY mi_isolation ON material_issues
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY mi_line_isolation ON material_issue_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY st_isolation ON stock_transfers
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY st_line_isolation ON stock_transfer_lines
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY voucher_seq_isolation ON voucher_sequences
    USING (org_id = current_setting('app.current_org_id')::UUID);

CREATE POLICY notification_isolation ON notifications
    USING (org_id = current_setting('app.current_org_id')::UUID);

-- ============================================
-- VENDOR PORTAL SPECIFIC POLICIES
-- ============================================

-- Vendors can only see their own POs
CREATE POLICY vendor_po_isolation ON purchase_orders
    USING (
        org_id = current_setting('app.current_org_id')::UUID
        AND (
            current_setting('app.current_user_role') = 'vendor'
            AND vendor_id = current_setting('app.current_vendor_id')::UUID
        )
        OR current_setting('app.current_user_role') != 'vendor'
    );

-- Vendors can only see their own quotations
CREATE POLICY vendor_quotation_isolation ON quotation_receives
    USING (
        org_id = current_setting('app.current_org_id')::UUID
        AND (
            current_setting('app.current_user_role') = 'vendor'
            AND vendor_id = current_setting('app.current_vendor_id')::UUID
        )
        OR current_setting('app.current_user_role') != 'vendor'
    );