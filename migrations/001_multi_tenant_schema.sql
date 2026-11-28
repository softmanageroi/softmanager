-- BusinessOS Multi-Tenant Schema Migration
-- Run this on PostgreSQL to create the core multi-tenant tables

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- CORE MULTI-TENANCY TABLES
-- ============================================

-- Organizations (Tenants)
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    legal_name VARCHAR(255),
    gstin VARCHAR(15),
    pan VARCHAR(10),
    cin VARCHAR(21),
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    country VARCHAR(100) DEFAULT 'India',
    phone VARCHAR(20),
    email VARCHAR(255),
    website VARCHAR(255),
    logo_url VARCHAR(500),
    settings JSONB DEFAULT '{}',
    financial_year_start_month INT DEFAULT 4, -- April for India
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Branches (Company locations)
CREATE TABLE IF NOT EXISTS branches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(20) NOT NULL,
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    phone VARCHAR(20),
    email VARCHAR(255),
    is_head_office BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code)
);

-- Warehouses
CREATE TABLE IF NOT EXISTS warehouses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(20) NOT NULL,
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    manager_id UUID, -- Will reference users later
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code)
);

-- ============================================
-- USERS & AUTHENTICATION
-- ============================================

-- Users (extends existing users table)
-- We'll add org_id, branch_id to existing users table via ALTER
-- For now, create new structure

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    avatar_url VARCHAR(500),
    designation VARCHAR(100),
    department VARCHAR(100),
    employee_id VARCHAR(50),
    status VARCHAR(20) DEFAULT 'active', -- active, inactive, suspended
    last_login_at TIMESTAMP WITH TIME ZONE,
    last_seen_at TIMESTAMP WITH TIME ZONE,
    session_token VARCHAR(500), -- For heartbeat-based presence
    is_super_admin BOOLEAN DEFAULT false, -- Platform super admin
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, username),
    UNIQUE(org_id, email) WHERE email IS NOT NULL
);

-- Employee profiles (for monitoring)
CREATE TABLE IF NOT EXISTS employee_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    employee_code VARCHAR(50) NOT NULL,
    date_of_joining DATE,
    date_of_birth DATE,
    gender VARCHAR(20),
    blood_group VARCHAR(10),
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(20),
    emergency_contact_relation VARCHAR(50),
    bank_account_number VARCHAR(50),
    bank_ifsc VARCHAR(20),
    bank_name VARCHAR(100),
    pan VARCHAR(10),
    aadhaar VARCHAR(14),
    uan VARCHAR(20),
    esic_number VARCHAR(20),
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    documents JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, employee_code)
);

-- ============================================
-- RBAC SYSTEM
-- ============================================

-- Roles
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_system BOOLEAN DEFAULT false, -- System roles cannot be deleted
    priority INT DEFAULT 0, -- Higher = more permissions
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, name)
);

-- Permissions (resource:action format)
CREATE TABLE IF NOT EXISTS permissions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    resource VARCHAR(100) NOT NULL, -- e.g., 'purchase_order', 'item', 'vendor'
    action VARCHAR(50) NOT NULL,    -- e.g., 'create', 'read', 'update', 'delete', 'approve', 'print'
    scope VARCHAR(20) DEFAULT 'own', -- 'own', 'branch', 'org', 'all'
    conditions JSONB DEFAULT '{}',   -- Additional conditions
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(role_id, resource, action, scope)
);

-- User-Role assignments
CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE, -- For temporary roles
    UNIQUE(user_id, role_id)
);

-- ============================================
-- AUDIT LOGS
-- ============================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    session_id VARCHAR(100),
    action VARCHAR(100) NOT NULL, -- create, update, delete, approve, reject, print, export, import, login, logout
    resource_type VARCHAR(100) NOT NULL, -- e.g., 'purchase_order', 'item', 'vendor'
    resource_id UUID,
    resource_code VARCHAR(100), -- Human-readable code like PO/24-25/00001
    old_values JSONB,
    new_values JSONB,
    changed_fields TEXT[],
    ip_address INET,
    user_agent TEXT,
    request_id VARCHAR(100),
    severity VARCHAR(20) DEFAULT 'info', -- info, warning, critical
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index for audit log queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON audit_logs(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id, created_at DESC);

-- ============================================
-- MASTER DATA (Extended with org_id)
-- ============================================

-- Items (Products/Services)
CREATE TABLE IF NOT EXISTS items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(50) DEFAULT 'Finished goods', -- Raw material, Finished goods, Service, Consumable
    category VARCHAR(100),
    brand VARCHAR(100),
    unit VARCHAR(20) DEFAULT 'Nos',
    hsn_code VARCHAR(20),
    sac_code VARCHAR(20),
    gst_rate DECIMAL(5,2) DEFAULT 18.00,
    standard_rate DECIMAL(15,4) DEFAULT 0,
    purchase_rate DECIMAL(15,4) DEFAULT 0,
    sales_rate DECIMAL(15,4) DEFAULT 0,
    reorder_level DECIMAL(15,4) DEFAULT 0,
    reorder_qty DECIMAL(15,4) DEFAULT 0,
    max_stock_level DECIMAL(15,4) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    is_stockable BOOLEAN DEFAULT true,
    track_batch BOOLEAN DEFAULT false,
    track_serial BOOLEAN DEFAULT false,
    attributes JSONB DEFAULT '{}',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code)
);

-- Accounts (Customers, Vendors, Others)
CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    code VARCHAR(50),
    name VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL, -- Customer, Vendor, Employee, Transporter, Other
    gstin VARCHAR(15),
    pan VARCHAR(10),
    contact_person VARCHAR(255),
    phone VARCHAR(20),
    mobile VARCHAR(20),
    email VARCHAR(255),
    website VARCHAR(255),
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    country VARCHAR(100) DEFAULT 'India',
    credit_limit DECIMAL(15,2) DEFAULT 0,
    credit_days INT DEFAULT 0,
    payment_terms TEXT,
    bank_name VARCHAR(100),
    bank_account VARCHAR(50),
    bank_ifsc VARCHAR(20),
    tds_applicable BOOLEAN DEFAULT false,
    tds_section VARCHAR(50),
    tds_rate DECIMAL(5,2),
    is_active BOOLEAN DEFAULT true,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    opening_balance_type VARCHAR(10) DEFAULT 'Dr', -- Dr, Cr
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code) WHERE code IS NOT NULL
);

-- Departments
CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20),
    description TEXT,
    head_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, name)
);

-- ============================================
-- PROCUREMENT MODULE TABLES
-- ============================================

-- Purchase Indents
CREATE TABLE IF NOT EXISTS purchase_indents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    location VARCHAR(100),
    request_type VARCHAR(50), -- Regular, Urgent, Capital, Service
    narration TEXT,
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Submitted, Approved, Rejected, Closed, Cancelled
    authorization_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Approved, Rejected
    authorized_by UUID REFERENCES users(id) ON DELETE SET NULL,
    authorized_at TIMESTAMP WITH TIME ZONE,
    authorization_remarks TEXT,
    total_items INT DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- Purchase Indent Lines
CREATE TABLE IF NOT EXISTS purchase_indent_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    indent_id UUID NOT NULL REFERENCES purchase_indents(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    consumed_qty DECIMAL(15,4) DEFAULT 0,
    rate DECIMAL(15,4) DEFAULT 0,
    amount DECIMAL(15,2) DEFAULT 0,
    required_date DATE,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- RFQs (Request for Quotation)
CREATE TABLE IF NOT EXISTS rfqs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    indent_id UUID REFERENCES purchase_indents(id) ON DELETE SET NULL,
    indent_no VARCHAR(50),
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Sent, Received, Closed, Cancelled
    link_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Partial, Closed
    valid_till DATE,
    terms_conditions TEXT,
    narration TEXT,
    total_items INT DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- RFQ Lines
CREATE TABLE IF NOT EXISTS rfq_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rfq_id UUID NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    consumed_qty DECIMAL(15,4) DEFAULT 0,
    required_date DATE,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- RFQ Vendors (Many-to-Many)
CREATE TABLE IF NOT EXISTS rfq_vendors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rfq_id UUID NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    sent_at TIMESTAMP WITH TIME ZONE,
    sent_by UUID REFERENCES users(id) ON DELETE SET NULL,
    response_received_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(30) DEFAULT 'Sent', -- Sent, Received, Rejected, Expired
    UNIQUE(rfq_id, vendor_id)
);

-- Quotation Receives
CREATE TABLE IF NOT EXISTS quotation_receives (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    rfq_id UUID REFERENCES rfqs(id) ON DELETE SET NULL,
    rfq_no VARCHAR(50),
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    vendor_name VARCHAR(255) NOT NULL,
    tax_type VARCHAR(20) DEFAULT 'intra', -- intra, inter
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Submitted, Approved, Rejected, Converted
    link_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Partial, Closed
    terms_conditions TEXT,
    narration TEXT,
    subtotal DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- Quotation Receive Lines
CREATE TABLE IF NOT EXISTS quotation_receive_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    qr_id UUID NOT NULL REFERENCES quotation_receives(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    rfq_id UUID REFERENCES rfqs(id) ON DELETE SET NULL,
    rfq_line_id UUID REFERENCES rfq_lines(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    consumed_qty DECIMAL(15,4) DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Purchase Orders
CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    vendor_name VARCHAR(255) NOT NULL,
    quotation_id UUID REFERENCES quotation_receives(id) ON DELETE SET NULL,
    quotation_no VARCHAR(50),
    tax_type VARCHAR(20) DEFAULT 'intra', -- intra, inter
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Sent, Acknowledged, Partial, Completed, Closed, Cancelled
    authorization_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Approved, Rejected
    authorized_by UUID REFERENCES users(id) ON DELETE SET NULL,
    authorized_at TIMESTAMP WITH TIME ZONE,
    authorization_remarks TEXT,
    delivery_date DATE,
    delivery_address TEXT,
    payment_terms TEXT,
    terms_conditions TEXT,
    narration TEXT,
    subtotal DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    round_off DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- Purchase Order Lines
CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    qr_id UUID REFERENCES quotation_receives(id) ON DELETE SET NULL,
    qr_line_id UUID REFERENCES quotation_receive_lines(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    received_qty DECIMAL(15,4) DEFAULT 0,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Material Receipt Notes (MRN)
CREATE TABLE IF NOT EXISTS mrns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    po_no VARCHAR(50),
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    vendor_name VARCHAR(255) NOT NULL,
    challan_no VARCHAR(100),
    challan_date DATE,
    vehicle_no VARCHAR(50),
    transporter_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    transporter_name VARCHAR(255),
    lr_no VARCHAR(100),
    lr_date DATE,
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Quality Check, Authorized, Rejected, Completed
    authorization_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Approved, Rejected
    authorized_by UUID REFERENCES users(id) ON DELETE SET NULL,
    authorized_at TIMESTAMP WITH TIME ZONE,
    authorization_remarks TEXT,
    quality_check_by UUID REFERENCES users(id) ON DELETE SET NULL,
    quality_check_at TIMESTAMP WITH TIME ZONE,
    quality_check_remarks TEXT,
    narration TEXT,
    total_items INT DEFAULT 0,
    total_qty DECIMAL(15,4) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- MRN Lines
CREATE TABLE IF NOT EXISTS mrn_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mrn_id UUID NOT NULL REFERENCES mrns(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    po_line_id UUID REFERENCES purchase_order_lines(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    po_qty DECIMAL(15,4) DEFAULT 0,
    received_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    rate DECIMAL(15,4) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    batch_no VARCHAR(100),
    expiry_date DATE,
    serial_numbers JSONB DEFAULT '[]',
    quality_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Passed, Failed, Partial
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- INVENTORY MODULE TABLES
-- ============================================

-- Stock Ledger (All stock movements)
CREATE TABLE IF NOT EXISTS stock_ledger (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    doc_type VARCHAR(50) NOT NULL, -- MRN, MRI, STN, ADJ, OPENING, SALES_RETURN, PURCHASE_RETURN
    doc_id UUID NOT NULL,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    movement_type VARCHAR(20) NOT NULL, -- IN, OUT
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    rate DECIMAL(15,4) DEFAULT 0,
    amount DECIMAL(15,2) DEFAULT 0,
    balance_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    balance_value DECIMAL(15,2) DEFAULT 0,
    batch_no VARCHAR(100),
    serial_no VARCHAR(100),
    reference_type VARCHAR(50), -- PO, SO, WO, etc.
    reference_id UUID,
    reference_no VARCHAR(50),
    party_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    party_name VARCHAR(255),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index for stock ledger queries
CREATE INDEX IF NOT EXISTS idx_stock_ledger_item_warehouse_date ON stock_ledger(org_id, item_id, warehouse_id, doc_date, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_doc ON stock_ledger(doc_type, doc_id);

-- Stock Balance (Current stock per item per warehouse)
CREATE TABLE IF NOT EXISTS stock_balances (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    reserved_qty DECIMAL(15,4) DEFAULT 0,
    available_qty DECIMAL(15,4) GENERATED ALWAYS AS (quantity - reserved_qty) STORED,
    last_movement_at TIMESTAMP WITH TIME ZONE,
    last_movement_doc_type VARCHAR(50),
    last_movement_doc_id UUID,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, warehouse_id, item_id)
);

-- Material Issue (MRI)
CREATE TABLE IF NOT EXISTS material_issues (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    authorized_by UUID REFERENCES users(id) ON DELETE SET NULL,
    authorized_at TIMESTAMP WITH TIME ZONE,
    authorization_status VARCHAR(30) DEFAULT 'Pending', -- Pending, Approved, Rejected, Partial
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, Authorized, Issued, Partial, Completed, Cancelled
    issue_type VARCHAR(50), -- Regular, Urgent, Return, Job Work
    narration TEXT,
    total_items INT DEFAULT 0,
    total_qty DECIMAL(15,4) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- Material Issue Lines
CREATE TABLE IF NOT EXISTS material_issue_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issue_id UUID NOT NULL REFERENCES material_issues(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    requested_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    authorized_qty DECIMAL(15,4) DEFAULT 0,
    issued_qty DECIMAL(15,4) DEFAULT 0,
    rate DECIMAL(15,4) DEFAULT 0,
    amount DECIMAL(15,2) DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Stock Transfers (STN)
CREATE TABLE IF NOT EXISTS stock_transfers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    from_branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    from_warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    to_branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    to_warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    status VARCHAR(30) DEFAULT 'Draft', -- Draft, In Transit, Received, Partial, Cancelled
    dispatched_by UUID REFERENCES users(id) ON DELETE SET NULL,
    dispatched_at TIMESTAMP WITH TIME ZONE,
    received_by UUID REFERENCES users(id) ON DELETE SET NULL,
    received_at TIMESTAMP WITH TIME ZONE,
    vehicle_no VARCHAR(50),
    transporter_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    lr_no VARCHAR(100),
    narration TEXT,
    total_items INT DEFAULT 0,
    total_qty DECIMAL(15,4) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, doc_no)
);

-- Stock Transfer Lines
CREATE TABLE IF NOT EXISTS stock_transfer_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    transfer_id UUID NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_code VARCHAR(50) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    dispatched_qty DECIMAL(15,4) DEFAULT 0,
    received_qty DECIMAL(15,4) DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- VOUCHER NUMBERING SEQUENCES
-- ============================================

CREATE TABLE IF NOT EXISTS voucher_sequences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    prefix VARCHAR(20) NOT NULL, -- PIU, RFQU, QRU, PO, MRN, MRI, STN
    financial_year VARCHAR(7) NOT NULL, -- 24-25, 25-26
    last_number INT DEFAULT 0,
    format VARCHAR(50) DEFAULT '{prefix}/{fy}/{number:05d}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, branch_id, prefix, financial_year)
);

-- ============================================
-- NOTIFICATIONS
-- ============================================

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL, -- info, success, warning, error, approval_required
    title VARCHAR(255) NOT NULL,
    message TEXT,
    resource_type VARCHAR(100),
    resource_id UUID,
    resource_code VARCHAR(100),
    action_url VARCHAR(500),
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMP WITH TIME ZONE,
    priority INT DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);

-- ============================================
-- DEFAULT DATA & SYSTEM ROLES
-- ============================================

-- Insert default system roles (will be created per org via trigger/function)
-- This is a template - actual roles created per organization

-- Function to generate financial year
CREATE OR REPLACE FUNCTION get_financial_year(date_val DATE DEFAULT CURRENT_DATE)
RETURNS VARCHAR(7) AS $$
DECLARE
    fy_start_month INT := 4; -- April
    year INT;
    fy VARCHAR(7);
BEGIN
    year := EXTRACT(YEAR FROM date_val)::INT;
    IF EXTRACT(MONTH FROM date_val)::INT >= fy_start_month THEN
        fy := (year % 100)::TEXT || '-' || ((year + 1) % 100)::TEXT;
    ELSE
        fy := ((year - 1) % 100)::TEXT || '-' || (year % 100)::TEXT;
    END IF;
    RETURN LPAD(fy, 7, '0'); -- Ensures format like 24-25
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to get next voucher number
CREATE OR REPLACE FUNCTION get_next_voucher_number(
    p_org_id UUID,
    p_prefix VARCHAR(20),
    p_branch_id UUID DEFAULT NULL,
    p_date DATE DEFAULT CURRENT_DATE
)
RETURNS VARCHAR(100) AS $$
DECLARE
    v_fy VARCHAR(7);
    v_last_number INT;
    v_next_number INT;
    v_doc_no VARCHAR(100);
BEGIN
    v_fy := get_financial_year(p_date);
    
    -- Lock the sequence row for update
    SELECT last_number INTO v_last_number
    FROM voucher_sequences
    WHERE org_id = p_org_id 
      AND (branch_id = p_branch_id OR (branch_id IS NULL AND p_branch_id IS NULL))
      AND prefix = p_prefix
      AND financial_year = v_fy
    FOR UPDATE;
    
    IF v_last_number IS NULL THEN
        -- Create new sequence
        INSERT INTO voucher_sequences (org_id, branch_id, prefix, financial_year, last_number)
        VALUES (p_org_id, p_branch_id, p_prefix, v_fy, 1)
        ON CONFLICT (org_id, branch_id, prefix, financial_year) DO NOTHING
        RETURNING last_number INTO v_last_number;
        
        IF v_last_number IS NULL THEN
            SELECT last_number INTO v_last_number
            FROM voucher_sequences
            WHERE org_id = p_org_id 
              AND (branch_id = p_branch_id OR (branch_id IS NULL AND p_branch_id IS NULL))
              AND prefix = p_prefix
              AND financial_year = v_fy;
        END IF;
        
        v_next_number := 1;
    ELSE
        v_next_number := v_last_number + 1;
        UPDATE voucher_sequences
        SET last_number = v_next_number, updated_at = CURRENT_TIMESTAMP
        WHERE org_id = p_org_id 
          AND (branch_id = p_branch_id OR (branch_id IS NULL AND p_branch_id IS NULL))
          AND prefix = p_prefix
          AND financial_year = v_fy;
    END IF;
    
    v_doc_no := p_prefix || '/' || v_fy || '/' || LPAD(v_next_number::TEXT, 5, '0');
    RETURN v_doc_no;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all tables with updated_at column
DO $$
DECLARE
    tbl RECORD;
BEGIN
    FOR tbl IN 
        SELECT table_name 
        FROM information_schema.columns 
        WHERE column_name = 'updated_at' 
        AND table_schema = 'public'
        AND table_name NOT IN ('voucher_sequences')
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON %s', tbl.table_name, tbl.table_name);
        EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()', tbl.table_name, tbl.table_name);
    END LOOP;
END $$;