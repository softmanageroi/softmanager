-- BusinessOS Sales & CRM Module Migration
-- Customer Management, Sales Orders, CRM, Quotations, Delivery Notes

-- ============================================
-- SALES & CRM TABLES
-- ============================================

-- Customers (extends accounts with customer-specific fields)
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    customer_code VARCHAR(30) NOT NULL,
    customer_type VARCHAR(30) DEFAULT 'regular', -- regular, wholesale, retail, export, government
    credit_limit DECIMAL(15,2) DEFAULT 0,
    credit_period_days INT DEFAULT 30,
    pricing_tier VARCHAR(20) DEFAULT 'standard', -- standard, premium, wholesale, custom
    tax_exempt BOOLEAN DEFAULT false,
    tax_exemption_cert VARCHAR(100),
    gst_number VARCHAR(15),
    pan_number VARCHAR(10),
    msme_number VARCHAR(50),
    msme_category VARCHAR(20), -- micro, small, medium
    shipping_address TEXT,
    billing_address TEXT,
    place_of_supply VARCHAR(2), -- State code
    sales_person_id UUID REFERENCES users(id) ON DELETE SET NULL,
    territory_id UUID REFERENCES territories(id) ON DELETE SET NULL,
    payment_terms TEXT,
    incoterms VARCHAR(20), -- EXW, FOB, CIF, etc.
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    blocked_reason TEXT,
    last_order_date DATE,
    total_orders INT DEFAULT 0,
    total_sales DECIMAL(15,2) DEFAULT 0,
    outstanding_amount DECIMAL(15,2) DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, customer_code),
    UNIQUE(org_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_customers_org_active ON customers(org_id, is_active);
CREATE INDEX IF NOT EXISTS idx_customers_sales_person ON customers(org_id, sales_person_id);

-- Customer Contacts
CREATE TABLE IF NOT EXISTS customer_contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    contact_name VARCHAR(255) NOT NULL,
    designation VARCHAR(100),
    department VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(20),
    mobile VARCHAR(20),
    is_primary BOOLEAN DEFAULT false,
    is_decision_maker BOOLEAN DEFAULT false,
    receives_quotes BOOLEAN DEFAULT true,
    receives_orders BOOLEAN DEFAULT true,
    receives_invoices BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_customer_contacts_customer ON customer_contacts(customer_id, is_primary DESC);

-- Territories
CREATE TABLE IF NOT EXISTS territories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    territory_code VARCHAR(20) NOT NULL,
    territory_name VARCHAR(100) NOT NULL,
    parent_id UUID REFERENCES territories(id) ON DELETE SET NULL,
    region VARCHAR(50),
    state VARCHAR(50),
    country VARCHAR(50) DEFAULT 'India',
    manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_amount DECIMAL(15,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, territory_code)
);

-- Sales Quotations
CREATE TABLE IF NOT EXISTS sales_quotations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    quotation_no VARCHAR(50) NOT NULL,
    quotation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    valid_until DATE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    contact_id UUID REFERENCES customer_contacts(id) ON DELETE SET NULL,
    reference_type VARCHAR(30), -- inquiry, tender, repeat
    reference_no VARCHAR(100),
    tax_type VARCHAR(20) DEFAULT 'intra', -- intra, inter
    status VARCHAR(30) DEFAULT 'draft', -- draft, sent, accepted, rejected, expired, converted
    subtotal DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    terms_conditions TEXT,
    notes TEXT,
    prepared_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    sent_at TIMESTAMP WITH TIME ZONE,
    accepted_at TIMESTAMP WITH TIME ZONE,
    rejected_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    converted_to_so_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, quotation_no)
);

CREATE INDEX IF NOT EXISTS idx_sales_quotations_customer ON sales_quotations(org_id, customer_id, status);
CREATE INDEX IF NOT EXISTS idx_sales_quotations_date ON sales_quotations(org_id, quotation_date DESC);

-- Sales Quotation Lines
CREATE TABLE IF NOT EXISTS sales_quotation_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    quotation_id UUID NOT NULL REFERENCES sales_quotations(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_code VARCHAR(50),
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    delivery_date DATE,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Sales Orders
CREATE TABLE IF NOT EXISTS sales_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    so_no VARCHAR(50) NOT NULL,
    so_date DATE NOT NULL DEFAULT CURRENT_DATE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    contact_id UUID REFERENCES customer_contacts(id) ON DELETE SET NULL,
    quotation_id UUID REFERENCES sales_quotations(id) ON DELETE SET NULL,
    reference_type VARCHAR(30), -- quotation, direct, repeat, tender
    reference_no VARCHAR(100),
    tax_type VARCHAR(20) DEFAULT 'intra',
    status VARCHAR(30) DEFAULT 'draft', -- draft, confirmed, in_production, ready_to_ship, partially_shipped, shipped, completed, cancelled
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high, urgent
    subtotal DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    advance_received DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    delivery_date DATE,
    delivery_address TEXT,
    billing_address TEXT,
    place_of_supply VARCHAR(2),
    payment_terms TEXT,
    incoterms VARCHAR(20),
    shipping_mode VARCHAR(50),
    shipping_charges DECIMAL(15,2) DEFAULT 0,
    packing_charges DECIMAL(15,2) DEFAULT 0,
    terms_conditions TEXT,
    notes TEXT,
    confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMP WITH TIME ZONE,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancellation_reason TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, so_no)
);

CREATE INDEX IF NOT EXISTS idx_sales_orders_customer ON sales_orders(org_id, customer_id, status);
CREATE INDEX IF NOT EXISTS idx_sales_orders_date ON sales_orders(org_id, so_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_delivery ON sales_orders(org_id, delivery_date, status);

-- Sales Order Lines
CREATE TABLE IF NOT EXISTS sales_order_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    so_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_code VARCHAR(50),
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    delivered_qty DECIMAL(15,4) DEFAULT 0,
    pending_qty DECIMAL(15,4) GENERATED ALWAYS AS (quantity - delivered_qty) STORED,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    delivery_date DATE,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_so_lines_so ON sales_order_lines(so_id, line_no);
CREATE INDEX IF NOT EXISTS idx_so_lines_item ON sales_order_lines(org_id, item_id);

-- Delivery Notes (Dispatch)
CREATE TABLE IF NOT EXISTS delivery_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    dn_no VARCHAR(50) NOT NULL,
    dn_date DATE NOT NULL DEFAULT CURRENT_DATE,
    so_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE RESTRICT,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    transporter_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    vehicle_no VARCHAR(20),
    driver_name VARCHAR(100),
    driver_phone VARCHAR(20),
    lr_no VARCHAR(50), -- Lorry Receipt Number
    lr_date DATE,
    e_way_bill_no VARCHAR(50),
    e_way_bill_date DATE,
    e_way_bill_valid_until TIMESTAMP WITH TIME ZONE,
    tax_type VARCHAR(20) DEFAULT 'intra',
    status VARCHAR(30) DEFAULT 'draft', -- draft, dispatched, delivered, returned, cancelled
    subtotal DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    delivery_address TEXT,
    place_of_supply VARCHAR(2),
    shipping_charges DECIMAL(15,2) DEFAULT 0,
    packing_charges DECIMAL(15,2) DEFAULT 0,
    notes TEXT,
    dispatched_by UUID REFERENCES users(id) ON DELETE SET NULL,
    dispatched_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    received_by VARCHAR(255),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, dn_no)
);

CREATE INDEX IF NOT EXISTS idx_delivery_notes_so ON delivery_notes(org_id, so_id, status);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_date ON delivery_notes(org_id, dn_date DESC);

-- Delivery Note Lines
CREATE TABLE IF NOT EXISTS delivery_note_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dn_id UUID NOT NULL REFERENCES delivery_notes(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    so_line_id UUID REFERENCES sales_order_lines(id) ON DELETE SET NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_code VARCHAR(50),
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Sales Returns
CREATE TABLE IF NOT EXISTS sales_returns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    sr_no VARCHAR(50) NOT NULL,
    sr_date DATE NOT NULL DEFAULT CURRENT_DATE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    dn_id UUID REFERENCES delivery_notes(id) ON DELETE SET NULL,
    si_id UUID REFERENCES sales_invoices(id) ON DELETE SET NULL,
    return_type VARCHAR(30) DEFAULT 'customer_return', -- customer_return, warranty, damaged, wrong_delivery
    reason TEXT,
    tax_type VARCHAR(20) DEFAULT 'intra',
    status VARCHAR(30) DEFAULT 'pending', -- pending, quality_check, approved, rejected, credit_note_issued
    subtotal DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    credit_note_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, sr_no)
);

-- Sales Return Lines
CREATE TABLE IF NOT EXISTS sales_return_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sr_id UUID NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    dn_line_id UUID REFERENCES delivery_note_lines(id) ON DELETE SET NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_code VARCHAR(50),
    item_name VARCHAR(255) NOT NULL,
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    condition VARCHAR(30) DEFAULT 'good', -- good, damaged, expired
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- CRM: Leads
CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    lead_no VARCHAR(30) NOT NULL,
    source VARCHAR(50), -- website, referral, cold_call, exhibition, social_media, email, other
    source_details TEXT,
    company_name VARCHAR(255),
    contact_name VARCHAR(255) NOT NULL,
    designation VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(20),
    mobile VARCHAR(20),
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(50),
    country VARCHAR(50) DEFAULT 'India',
    pincode VARCHAR(10),
    industry VARCHAR(100),
    company_size VARCHAR(30), -- startup, sme, enterprise
    annual_revenue DECIMAL(15,2),
    territory_id UUID REFERENCES territories(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'new', -- new, contacted, qualified, proposal, negotiation, won, lost, disqualified
    lead_score INT DEFAULT 0,
    expected_value DECIMAL(15,2),
    expected_close_date DATE,
    products_interested JSONB DEFAULT '[]',
    notes TEXT,
    last_contacted_at TIMESTAMP WITH TIME ZONE,
    next_followup_at TIMESTAMP WITH TIME ZONE,
    lost_reason TEXT,
    competitor VARCHAR(255),
    converted_to_customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    converted_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, lead_no)
);

CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(org_id, assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(org_id, status);
CREATE INDEX IF NOT EXISTS idx_leads_followup ON leads(org_id, next_followup_at) WHERE next_followup_at IS NOT NULL;

-- CRM: Activities (Tasks, Calls, Meetings, Emails)
CREATE TABLE IF NOT EXISTS crm_activities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    activity_type VARCHAR(30) NOT NULL, -- call, meeting, email, task, note, demo, site_visit
    subject VARCHAR(255) NOT NULL,
    description TEXT,
    related_type VARCHAR(30), -- lead, customer, opportunity, quotation, order
    related_id UUID,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    due_date TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    duration_minutes INT,
    outcome VARCHAR(50), -- completed, no_answer, busy, rescheduled, cancelled
    outcome_notes TEXT,
    location VARCHAR(255),
    meeting_link VARCHAR(500),
    attendees JSONB DEFAULT '[]', -- [{user_id, email, name, status}]
    remind_at TIMESTAMP WITH TIME ZONE,
    is_completed BOOLEAN DEFAULT false,
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crm_activities_assigned ON crm_activities(org_id, assigned_to, is_completed, due_date);
CREATE INDEX IF NOT EXISTS idx_crm_activities_related ON crm_activities(related_type, related_id);
CREATE INDEX IF NOT EXISTS idx_crm_activities_due ON crm_activities(org_id, due_date) WHERE is_completed = false;

-- CRM: Opportunities (Deals)
CREATE TABLE IF NOT EXISTS opportunities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    opportunity_no VARCHAR(30) NOT NULL,
    name VARCHAR(255) NOT NULL,
    lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    stage VARCHAR(30) DEFAULT 'prospecting', -- prospecting, qualification, proposal, negotiation, closing, won, lost
    probability INT DEFAULT 10, -- 0-100
    expected_value DECIMAL(15,2),
    weighted_value DECIMAL(15,2) GENERATED ALWAYS AS (expected_value * probability / 100) STORED,
    expected_close_date DATE,
    actual_close_date DATE,
    products JSONB DEFAULT '[]',
    competitor VARCHAR(255),
    loss_reason TEXT,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, opportunity_no)
);

CREATE INDEX IF NOT EXISTS idx_opportunities_assigned ON opportunities(org_id, assigned_to, stage);
CREATE INDEX IF NOT EXISTS idx_opportunities_stage ON opportunities(org_id, stage);
CREATE INDEX IF NOT EXISTS idx_opportunities_close_date ON opportunities(org_id, expected_close_date);

-- Price Lists
CREATE TABLE IF NOT EXISTS price_lists (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    price_list_code VARCHAR(30) NOT NULL,
    price_list_name VARCHAR(100) NOT NULL,
    description TEXT,
    currency VARCHAR(3) DEFAULT 'INR',
    is_default BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    valid_from DATE,
    valid_to DATE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, price_list_code)
);

-- Price List Items
CREATE TABLE IF NOT EXISTS price_list_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    price_list_id UUID NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    unit VARCHAR(20),
    min_qty DECIMAL(15,4) DEFAULT 0,
    max_qty DECIMAL(15,4),
    rate DECIMAL(15,4) NOT NULL,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    effective_from DATE,
    effective_to DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(price_list_id, item_id, unit, effective_from)
);

-- Customer Price Agreements
CREATE TABLE IF NOT EXISTS customer_price_agreements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    unit VARCHAR(20),
    agreed_rate DECIMAL(15,4) NOT NULL,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    min_qty DECIMAL(15,4) DEFAULT 0,
    valid_from DATE NOT NULL,
    valid_to DATE,
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, customer_id, item_id, unit, valid_from)
);

-- ============================================
-- SALES & CRM RLS POLICIES
-- ============================================

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_quotation_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_note_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_return_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_price_agreements ENABLE ROW LEVEL SECURITY;

CREATE POLICY customers_org_isolation ON customers USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY customer_contacts_org_isolation ON customer_contacts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY territories_org_isolation ON territories USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_quotations_org_isolation ON sales_quotations USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_quotation_lines_org_isolation ON sales_quotation_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_orders_org_isolation ON sales_orders USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_order_lines_org_isolation ON sales_order_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY delivery_notes_org_isolation ON delivery_notes USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY delivery_note_lines_org_isolation ON delivery_note_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_returns_org_isolation ON sales_returns USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_return_lines_org_isolation ON sales_return_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY leads_org_isolation ON leads USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY crm_activities_org_isolation ON crm_activities USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY opportunities_org_isolation ON opportunities USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY price_lists_org_isolation ON price_lists USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY price_list_items_org_isolation ON price_list_items USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY customer_price_agreements_org_isolation ON customer_price_agreements USING (org_id = current_setting('app.current_org_id')::UUID);

-- ============================================
-- SALES & CRM FUNCTIONS
-- ============================================

-- Convert quotation to sales order
CREATE OR REPLACE FUNCTION convert_quotation_to_order(
    p_quotation_id UUID,
    p_user_id UUID
)
RETURNS TABLE(
    success BOOLEAN,
    so_id UUID,
    so_no VARCHAR(50),
    message TEXT
) AS $$
DECLARE
    v_quotation sales_quotations%ROWTYPE;
    v_so_id UUID;
    v_so_no VARCHAR(50);
    v_seq_id UUID;
    v_line sales_quotation_lines%ROWTYPE;
BEGIN
    SELECT * INTO v_quotation FROM sales_quotations WHERE id = p_quotation_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, NULL, 'Quotation not found';
    END IF;
    
    IF v_quotation.status NOT IN ('accepted', 'sent') THEN
        RETURN QUERY SELECT false, NULL, NULL, 'Quotation cannot be converted in current status';
    END IF;
    
    -- Get next SO number
    SELECT * INTO v_so_no, v_seq_id FROM get_next_voucher_number(
        v_quotation.org_id,
        (SELECT id FROM voucher_types WHERE org_id = v_quotation.org_id AND code = 'SO'),
        (SELECT id FROM financial_years WHERE org_id = v_quotation.org_id AND is_default = true),
        v_quotation.branch_id
    );
    
    -- Create sales order
    INSERT INTO sales_orders (
        org_id, branch_id, warehouse_id, so_no, so_date,
        customer_id, contact_id, quotation_id,
        tax_type, status, subtotal, discount_amount,
        taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
        currency, exchange_rate, delivery_date, delivery_address, billing_address,
        place_of_supply, payment_terms, incoterms, terms_conditions, notes,
        confirmed_by, confirmed_at, created_by
    ) VALUES (
        v_quotation.org_id, v_quotation.branch_id, 
        (SELECT warehouse_id FROM sales_quotation_lines WHERE quotation_id = v_quotation.id LIMIT 1),
        v_so_no, CURRENT_DATE,
        v_quotation.customer_id, v_quotation.contact_id, v_quotation.id,
        v_quotation.tax_type, 'confirmed',
        v_quotation.subtotal, v_quotation.discount_amount,
        v_quotation.taxable_amount, v_quotation.cgst_amount, v_quotation.sgst_amount, v_quotation.igst_amount, v_quotation.total_amount,
        v_quotation.currency, v_quotation.exchange_rate,
        (SELECT MIN(delivery_date) FROM sales_quotation_lines WHERE quotation_id = v_quotation.id),
        (SELECT shipping_address FROM customers WHERE id = v_quotation.customer_id),
        (SELECT billing_address FROM customers WHERE id = v_quotation.customer_id),
        (SELECT place_of_supply FROM customers WHERE id = v_quotation.customer_id),
        (SELECT payment_terms FROM customers WHERE id = v_quotation.customer_id),
        (SELECT incoterms FROM customers WHERE id = v_quotation.customer_id),
        v_quotation.terms_conditions, v_quotation.notes,
        p_user_id, CURRENT_TIMESTAMP, p_user_id
    ) RETURNING id INTO v_so_id;
    
    -- Copy quotation lines to sales order lines
    FOR v_line IN SELECT * FROM sales_quotation_lines WHERE quotation_id = p_quotation_id ORDER BY line_no
    LOOP
        INSERT INTO sales_order_lines (
            so_id, org_id, line_no, item_id, item_code, item_name, description,
            unit, quantity, rate, discount_percent, discount_amount,
            taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
            delivery_date, warehouse_id, remarks
        ) VALUES (
            v_so_id, v_quotation.org_id, v_line.line_no, v_line.item_id, v_line.item_code,
            v_line.item_name, v_line.description, v_line.unit, v_line.quantity, v_line.rate,
            v_line.discount_percent, v_line.discount_amount, v_line.taxable_amount,
            v_line.gst_rate, v_line.cgst_amount, v_line.sgst_amount, v_line.igst_amount, v_line.total_amount,
            v_line.delivery_date, v_line.warehouse_id, v_line.remarks
        );
    END LOOP;
    
    -- Update quotation status
    UPDATE sales_quotations
    SET status = 'converted', converted_to_so_id = v_so_id, updated_at = CURRENT_TIMESTAMP
    WHERE id = p_quotation_id;
    
    RETURN QUERY SELECT true, v_so_id, v_so_no, 'Sales Order created successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create delivery note from sales order
CREATE OR REPLACE FUNCTION create_delivery_note_from_so(
    p_so_id UUID,
    p_user_id UUID,
    p_lines JSONB, -- [{so_line_id, quantity, batch_id, warehouse_id}]
    p_transporter_id UUID DEFAULT NULL,
    p_vehicle_no VARCHAR(20) DEFAULT NULL,
    p_driver_name VARCHAR(100) DEFAULT NULL,
    p_driver_phone VARCHAR(20) DEFAULT NULL,
    p_lr_no VARCHAR(50) DEFAULT NULL,
    p_lr_date DATE DEFAULT NULL
)
RETURNS TABLE(
    success BOOLEAN,
    dn_id UUID,
    dn_no VARCHAR(50),
    message TEXT
) AS $$
DECLARE
    v_so sales_orders%ROWTYPE;
    v_dn_id UUID;
    v_dn_no VARCHAR(50);
    v_seq_id UUID;
    v_line JSONB;
    v_so_line sales_order_lines%ROWTYPE;
    v_subtotal DECIMAL(15,2) := 0;
    v_discount DECIMAL(15,2) := 0;
    v_taxable DECIMAL(15,2) := 0;
    v_cgst DECIMAL(15,2) := 0;
    v_sgst DECIMAL(15,2) := 0;
    v_igst DECIMAL(15,2) := 0;
    v_total DECIMAL(15,2) := 0;
    v_line_no INT := 0;
BEGIN
    SELECT * INTO v_so FROM sales_orders WHERE id = p_so_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, NULL, 'Sales Order not found';
    END IF;
    
    IF v_so.status NOT IN ('confirmed', 'in_production', 'ready_to_ship', 'partially_shipped') THEN
        RETURN QUERY SELECT false, NULL, NULL, 'Sales Order cannot be shipped in current status';
    END IF;
    
    -- Get next DN number
    SELECT * INTO v_dn_no, v_seq_id FROM get_next_voucher_number(
        v_so.org_id,
        (SELECT id FROM voucher_types WHERE org_id = v_so.org_id AND code = 'DN'),
        (SELECT id FROM financial_years WHERE org_id = v_so.org_id AND is_default = true),
        v_so.branch_id
    );
    
    -- Calculate totals from lines
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_line_no := v_line_no + 1;
        SELECT * INTO v_so_line FROM sales_order_lines WHERE id = (v_line->>'so_line_id')::UUID;
        
        IF NOT FOUND THEN
            CONTINUE;
        END IF;
        
        v_subtotal := v_subtotal + (v_so_line.rate * (v_line->>'quantity')::DECIMAL);
        v_discount := v_discount + (v_so_line.discount_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
        v_taxable := v_taxable + (v_so_line.taxable_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
        v_cgst := v_cgst + (v_so_line.cgst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
        v_sgst := v_sgst + (v_so_line.sgst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
        v_igst := v_igst + (v_so_line.igst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
        v_total := v_total + (v_so_line.total_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity);
    END LOOP;
    
    -- Create delivery note
    INSERT INTO delivery_notes (
        org_id, branch_id, warehouse_id, dn_no, dn_date,
        so_id, customer_id, transporter_id, vehicle_no, driver_name, driver_phone,
        lr_no, lr_date, tax_type, status,
        subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
        delivery_address, place_of_supply, shipping_charges, packing_charges, notes,
        dispatched_by, dispatched_at, created_by
    ) VALUES (
        v_so.org_id, v_so.branch_id, v_so.warehouse_id, v_dn_no, CURRENT_DATE,
        v_so.id, v_so.customer_id, p_transporter_id, p_vehicle_no, p_driver_name, p_driver_phone,
        p_lr_no, p_lr_date, v_so.tax_type, 'dispatched',
        v_subtotal, v_discount, v_taxable, v_cgst, v_sgst, v_igst, v_total,
        v_so.delivery_address, v_so.place_of_supply, v_so.shipping_charges, v_so.packing_charges, v_so.notes,
        p_user_id, CURRENT_TIMESTAMP, p_user_id
    ) RETURNING id INTO v_dn_id;
    
    -- Create delivery note lines
    v_line_no := 0;
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_line_no := v_line_no + 1;
        SELECT * INTO v_so_line FROM sales_order_lines WHERE id = (v_line->>'so_line_id')::UUID;
        
        IF NOT FOUND THEN
            CONTINUE;
        END IF;
        
        INSERT INTO delivery_note_lines (
            dn_id, org_id, line_no, so_line_id, item_id, item_code, item_name, description,
            unit, quantity, rate, discount_percent, discount_amount,
            taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
            batch_id, warehouse_id, remarks
        ) VALUES (
            v_dn_id, v_so.org_id, v_line_no, v_so_line.id, v_so_line.item_id, v_so_line.item_code,
            v_so_line.item_name, v_so_line.description, v_so_line.unit, (v_line->>'quantity')::DECIMAL,
            v_so_line.rate, v_so_line.discount_percent, v_so_line.discount_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            v_so_line.taxable_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            v_so_line.gst_rate, v_so_line.cgst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            v_so_line.sgst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            v_so_line.igst_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            v_so_line.total_amount * (v_line->>'quantity')::DECIMAL / v_so_line.quantity,
            (v_line->>'batch_id')::UUID, (v_line->>'warehouse_id')::UUID, v_so_line.remarks
        );
        
        -- Update delivered qty in sales order line
        UPDATE sales_order_lines
        SET delivered_qty = delivered_qty + (v_line->>'quantity')::DECIMAL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = v_so_line.id;
    END LOOP;
    
    -- Update SO status
    UPDATE sales_orders
    SET status = CASE 
        WHEN (SELECT SUM(pending_qty) FROM sales_order_lines WHERE so_id = p_so_id) = 0 THEN 'shipped'
        ELSE 'partially_shipped'
    END,
    updated_at = CURRENT_TIMESTAMP
    WHERE id = p_so_id;
    
    RETURN QUERY SELECT true, v_dn_id, v_dn_no, 'Delivery Note created successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get customer outstanding
CREATE OR REPLACE FUNCTION get_customer_outstanding(
    p_org_id UUID,
    p_customer_id UUID,
    p_as_on_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE(
    total_outstanding DECIMAL(15,2),
    overdue_amount DECIMAL(15,2),
    not_due_amount DECIMAL(15,2),
    credit_limit DECIMAL(15,2),
    available_limit DECIMAL(15,2)
) AS $$
DECLARE
    v_customer customers%ROWTYPE;
    v_outstanding DECIMAL(15,2) := 0;
    v_overdue DECIMAL(15,2) := 0;
    v_not_due DECIMAL(15,2) := 0;
BEGIN
    SELECT * INTO v_customer FROM customers WHERE id = p_customer_id AND org_id = p_org_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0;
    END IF;
    
    -- Calculate from posted sales invoices - receipts
    SELECT COALESCE(SUM(
        CASE 
            WHEN v.voucher_type_id = (SELECT id FROM voucher_types WHERE code = 'SI' AND org_id = p_org_id) THEN v.balance_amount
            WHEN v.voucher_type_id = (SELECT id FROM voucher_types WHERE code = 'RC' AND org_id = p_org_id) THEN -v.balance_amount
            WHEN v.voucher_type_id = (SELECT id FROM voucher_types WHERE code = 'CR' AND org_id = p_org_id) THEN -v.total_amount
            WHEN v.voucher_type_id = (SELECT id FROM voucher_types WHERE code = 'DN' AND org_id = p_org_id) THEN v.total_amount
            ELSE 0
        END
    ), 0) INTO v_outstanding
    FROM vouchers v
    WHERE v.org_id = p_org_id
      AND v.party_id = p_customer_id
      AND v.party_type = 'customer'
      AND v.status = 'posted'
      AND v.voucher_date <= p_as_on_date;
    
    SELECT COALESCE(SUM(v.balance_amount), 0) INTO v_overdue
    FROM vouchers v
    WHERE v.org_id = p_org_id
      AND v.party_id = p_customer_id
      AND v.party_type = 'customer'
      AND v.status = 'posted'
      AND v.voucher_type_id = (SELECT id FROM voucher_types WHERE code = 'SI' AND org_id = p_org_id)
      AND v.voucher_date <= p_as_on_date
      AND (v.reference_date + v.credit_period_days) < p_as_on_date; -- Simplified due date check
    
    v_not_due := v_outstanding - v_overdue;
    
    RETURN QUERY SELECT 
        v_outstanding,
        v_overdue,
        v_not_due,
        v_customer.credit_limit,
        v_customer.credit_limit - v_outstanding;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get sales pipeline
CREATE OR REPLACE FUNCTION get_sales_pipeline(
    p_org_id UUID,
    p_assigned_to UUID DEFAULT NULL,
    p_from_date DATE DEFAULT NULL,
    p_to_date DATE DEFAULT NULL
)
RETURNS TABLE(
    stage VARCHAR(30),
    count INT,
    total_value DECIMAL(15,2),
    weighted_value DECIMAL(15,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        o.stage,
        COUNT(*)::INT,
        COALESCE(SUM(o.expected_value), 0),
        COALESCE(SUM(o.weighted_value), 0)
    FROM opportunities o
    WHERE o.org_id = p_org_id
      AND (p_assigned_to IS NULL OR o.assigned_to = p_assigned_to)
      AND (p_from_date IS NULL OR o.created_at >= p_from_date)
      AND (p_to_date IS NULL OR o.created_at <= p_to_date)
    GROUP BY o.stage
    ORDER BY 
        CASE o.stage 
            WHEN 'prospecting' THEN 1
            WHEN 'qualification' THEN 2
            WHEN 'proposal' THEN 3
            WHEN 'negotiation' THEN 4
            WHEN 'closing' THEN 5
            WHEN 'won' THEN 6
            WHEN 'lost' THEN 7
        END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get lead conversion funnel
CREATE OR REPLACE FUNCTION get_lead_funnel(
    p_org_id UUID,
    p_from_date DATE DEFAULT NULL,
    p_to_date DATE DEFAULT NULL
)
RETURNS TABLE(
    status VARCHAR(30),
    count INT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        l.status,
        COUNT(*)::INT
    FROM leads l
    WHERE l.org_id = p_org_id
      AND (p_from_date IS NULL OR l.created_at >= p_from_date)
      AND (p_to_date IS NULL OR l.created_at <= p_to_date)
    GROUP BY l.status
    ORDER BY 
        CASE l.status 
            WHEN 'new' THEN 1
            WHEN 'contacted' THEN 2
            WHEN 'qualified' THEN 3
            WHEN 'proposal' THEN 4
            WHEN 'negotiation' THEN 5
            WHEN 'won' THEN 6
            WHEN 'lost' THEN 7
            WHEN 'disqualified' THEN 8
        END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;