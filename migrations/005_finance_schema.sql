-- BusinessOS Finance Module Migration
-- Purchase Billing, Sales Billing, Expenses, Payments, Receivables, Payables, Vendor Ledger

-- ============================================
-- FINANCE TABLES
-- ============================================

-- Chart of Accounts
CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    account_code VARCHAR(20) NOT NULL,
    account_name VARCHAR(255) NOT NULL,
    account_type VARCHAR(30) NOT NULL, -- asset, liability, equity, revenue, expense
    account_subtype VARCHAR(50), -- current_asset, fixed_asset, current_liability, long_term_liability, etc.
    parent_id UUID REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
    is_group BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    gst_applicable BOOLEAN DEFAULT false,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    tds_applicable BOOLEAN DEFAULT false,
    tds_section VARCHAR(20),
    opening_balance DECIMAL(15,2) DEFAULT 0,
    balance_type VARCHAR(10) DEFAULT 'debit', -- debit, credit
    description TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, account_code)
);

CREATE INDEX IF NOT EXISTS idx_coa_org_type ON chart_of_accounts(org_id, account_type, is_active);

-- Voucher Types
CREATE TABLE IF NOT EXISTS voucher_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL, -- Purchase Invoice, Sales Invoice, Payment, Receipt, Journal, Contra, Debit Note, Credit Note
    code VARCHAR(10) NOT NULL, -- PI, SI, PY, RC, JV, CN, DN, CR
    prefix VARCHAR(10) DEFAULT '',
    suffix VARCHAR(10) DEFAULT '',
    numbering_method VARCHAR(20) DEFAULT 'auto', -- auto, manual
    is_active BOOLEAN DEFAULT true,
    affects_stock BOOLEAN DEFAULT false,
    affects_accounts BOOLEAN DEFAULT true,
    default_narration TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code)
);

-- Voucher Sequences (per financial year)
CREATE TABLE IF NOT EXISTS voucher_sequences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    voucher_type_id UUID NOT NULL REFERENCES voucher_types(id) ON DELETE CASCADE,
    financial_year_id UUID NOT NULL REFERENCES financial_years(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    prefix VARCHAR(20) DEFAULT '',
    suffix VARCHAR(20) DEFAULT '',
    current_number INT DEFAULT 0,
    padding_length INT DEFAULT 6,
    reset_yearly BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, voucher_type_id, financial_year_id, branch_id)
);

-- Financial Years
CREATE TABLE IF NOT EXISTS financial_years (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL, -- FY 2024-25
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_closed BOOLEAN DEFAULT false,
    closed_at TIMESTAMP WITH TIME ZONE,
    closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, name)
);

-- Vouchers (Main finance transactions)
CREATE TABLE IF NOT EXISTS vouchers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    voucher_type_id UUID NOT NULL REFERENCES voucher_types(id) ON DELETE RESTRICT,
    financial_year_id UUID NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    voucher_no VARCHAR(50) NOT NULL,
    voucher_date DATE NOT NULL,
    reference_no VARCHAR(100),
    reference_date DATE,
    reference_type VARCHAR(50), -- po, so, grn, mrn, expense, etc.
    reference_id UUID,
    party_id UUID REFERENCES accounts(id) ON DELETE SET NULL, -- vendor/customer
    party_type VARCHAR(20), -- vendor, customer, employee, other
    narration TEXT,
    subtotal DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    tds_amount DECIMAL(15,2) DEFAULT 0,
    tcs_amount DECIMAL(15,2) DEFAULT 0,
    round_off DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    paid_amount DECIMAL(15,2) DEFAULT 0,
    balance_amount DECIMAL(15,2) GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
    status VARCHAR(30) DEFAULT 'draft', -- draft, posted, cancelled, reversed
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    is_inter_state BOOLEAN DEFAULT false,
    place_of_supply VARCHAR(2), -- State code for GST
    reverse_charge BOOLEAN DEFAULT false,
    e_invoice_enabled BOOLEAN DEFAULT false,
    irn VARCHAR(100), -- Invoice Reference Number
    irn_date TIMESTAMP WITH TIME ZONE,
    ack_no VARCHAR(50),
    ack_date TIMESTAMP WITH TIME ZONE,
    posted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    posted_at TIMESTAMP WITH TIME ZONE,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancellation_reason TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, voucher_type_id, financial_year_id, voucher_no)
);

CREATE INDEX IF NOT EXISTS idx_vouchers_org_date ON vouchers(org_id, voucher_date DESC);
CREATE INDEX IF NOT EXISTS idx_vouchers_party ON vouchers(org_id, party_id, party_type);
CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(org_id, status);
CREATE INDEX IF NOT EXISTS idx_vouchers_reference ON vouchers(reference_type, reference_id);

-- Voucher Lines (Accounting entries)
CREATE TABLE IF NOT EXISTS voucher_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    account_id UUID NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
    debit_amount DECIMAL(15,2) DEFAULT 0,
    credit_amount DECIMAL(15,2) DEFAULT 0,
    narration TEXT,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    dimension1_id UUID, -- Custom dimension
    dimension2_id UUID, -- Custom dimension
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CHECK (debit_amount > 0 OR credit_amount > 0),
    CHECK (NOT (debit_amount > 0 AND credit_amount > 0))
);

CREATE INDEX IF NOT EXISTS idx_voucher_lines_voucher ON voucher_lines(voucher_id, line_no);
CREATE INDEX IF NOT EXISTS idx_voucher_lines_account ON voucher_lines(org_id, account_id);

-- Voucher Lines - Inventory (for stock-affecting vouchers)
CREATE TABLE IF NOT EXISTS voucher_inventory_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    rate DECIMAL(15,4) NOT NULL DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    taxable_amount DECIMAL(15,2) DEFAULT 0,
    gst_rate DECIMAL(5,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    stock_tracking BOOLEAN DEFAULT true,
    narration TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_voucher_inv_lines_voucher ON voucher_inventory_lines(voucher_id, line_no);
CREATE INDEX IF NOT EXISTS idx_voucher_inv_lines_item ON voucher_inventory_lines(org_id, item_id);

-- Purchase Invoices (Vendor Bills)
CREATE TABLE IF NOT EXISTS purchase_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    vendor_invoice_no VARCHAR(100) NOT NULL,
    vendor_invoice_date DATE NOT NULL,
    voucher_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    grn_id UUID REFERENCES mrns(id) ON DELETE SET NULL,
    tax_type VARCHAR(20) DEFAULT 'intra', -- intra, inter
    status VARCHAR(30) DEFAULT 'pending', -- pending, verified, approved, rejected, paid, cancelled
    due_date DATE,
    payment_terms TEXT,
    tds_deducted DECIMAL(15,2) DEFAULT 0,
    tds_section VARCHAR(20),
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, vendor_id, vendor_invoice_no)
);

CREATE INDEX IF NOT EXISTS idx_purchase_invoices_vendor ON purchase_invoices(org_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_purchase_invoices_due ON purchase_invoices(org_id, due_date, status);

-- Sales Invoices
CREATE TABLE IF NOT EXISTS sales_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    customer_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    voucher_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    so_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    dn_id UUID REFERENCES delivery_notes(id) ON DELETE SET NULL,
    tax_type VARCHAR(20) DEFAULT 'intra',
    status VARCHAR(30) DEFAULT 'draft', -- draft, posted, cancelled, returned
    due_date DATE,
    payment_terms TEXT,
    tcs_collected DECIMAL(15,2) DEFAULT 0,
    tcs_section VARCHAR(20),
    e_invoice_enabled BOOLEAN DEFAULT false,
    irn VARCHAR(100),
    irn_date TIMESTAMP WITH TIME ZONE,
    ack_no VARCHAR(50),
    ack_date TIMESTAMP WITH TIME ZONE,
    posted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    posted_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sales_invoices_customer ON sales_invoices(org_id, customer_id, status);

-- Expenses
CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    expense_date DATE NOT NULL,
    expense_type VARCHAR(50) NOT NULL, -- travel, office, utility, rent, salary, marketing, etc.
    category_id UUID REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    employee_id UUID REFERENCES users(id) ON DELETE SET NULL,
    amount DECIMAL(15,2) NOT NULL,
    tax_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) GENERATED ALWAYS AS (amount + tax_amount) STORED,
    payment_mode VARCHAR(30), -- cash, card, upi, bank_transfer, cheque
    reference_no VARCHAR(100),
    description TEXT,
    receipt_file_path VARCHAR(500),
    status VARCHAR(30) DEFAULT 'submitted', -- submitted, approved, rejected, paid, reimbursed
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    paid_by UUID REFERENCES users(id) ON DELETE SET NULL,
    paid_at TIMESTAMP WITH TIME ZONE,
    reimbursement_voucher_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_expenses_org_date ON expenses(org_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_employee ON expenses(org_id, employee_id, status);
CREATE INDEX IF NOT EXISTS idx_expenses_status ON expenses(org_id, status);

-- Payments (Outgoing)
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    payment_no VARCHAR(50) NOT NULL,
    payment_date DATE NOT NULL,
    payment_mode VARCHAR(30) NOT NULL, -- NEFT, RTGS, IMPS, UPI, Cheque, Cash, Card, Bank Transfer
    payment_type VARCHAR(30) NOT NULL, -- vendor_payment, expense_reimbursement, salary, tax, other
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    employee_id UUID REFERENCES users(id) ON DELETE SET NULL,
    bank_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
    amount DECIMAL(15,2) NOT NULL,
    tds_amount DECIMAL(15,2) DEFAULT 0,
    net_amount DECIMAL(15,2) GENERATED ALWAYS AS (amount - tds_amount) STORED,
    reference_no VARCHAR(100), -- UTR, Cheque no, Transaction ID
    bank_name VARCHAR(100),
    bank_branch VARCHAR(100),
    cheque_date DATE,
    cheque_clearance_date DATE,
    status VARCHAR(30) DEFAULT 'pending', -- pending, cleared, bounced, cancelled
    cleared_date DATE,
    narration TEXT,
    allocated_invoices JSONB DEFAULT '[]', -- [{invoice_id, amount, type: purchase_invoice/sales_invoice/expense}]
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, payment_no)
);

CREATE INDEX IF NOT EXISTS idx_payments_org_date ON payments(org_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_vendor ON payments(org_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(org_id, status);

-- Receipts (Incoming)
CREATE TABLE IF NOT EXISTS receipts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    receipt_no VARCHAR(50) NOT NULL,
    receipt_date DATE NOT NULL,
    receipt_mode VARCHAR(30) NOT NULL, -- NEFT, RTGS, IMPS, UPI, Cheque, Cash, Card, Bank Transfer
    receipt_type VARCHAR(30) NOT NULL, -- customer_receipt, advance, other
    customer_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    bank_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
    amount DECIMAL(15,2) NOT NULL,
    tds_amount DECIMAL(15,2) DEFAULT 0,
    net_amount DECIMAL(15,2) GENERATED ALWAYS AS (amount - tds_amount) STORED,
    reference_no VARCHAR(100),
    bank_name VARCHAR(100),
    bank_branch VARCHAR(100),
    cheque_date DATE,
    cheque_clearance_date DATE,
    status VARCHAR(30) DEFAULT 'pending', -- pending, cleared, bounced, cancelled
    cleared_date DATE,
    narration TEXT,
    allocated_invoices JSONB DEFAULT '[]', -- [{invoice_id, amount, type: sales_invoice/purchase_invoice}]
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, receipt_no)
);

CREATE INDEX IF NOT EXISTS idx_receipts_org_date ON receipts(org_id, receipt_date DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_customer ON receipts(org_id, customer_id, status);

-- Bank Accounts
CREATE TABLE IF NOT EXISTS bank_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    account_name VARCHAR(100) NOT NULL,
    bank_name VARCHAR(100) NOT NULL,
    branch_name VARCHAR(100),
    account_number VARCHAR(50) NOT NULL,
    ifsc_code VARCHAR(11),
    account_type VARCHAR(20) DEFAULT 'current', -- current, savings, cc, od
    is_default BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    opening_balance DECIMAL(15,2) DEFAULT 0,
    opening_balance_date DATE,
    current_balance DECIMAL(15,2) DEFAULT 0,
    last_reconciled_date DATE,
    upi_id VARCHAR(100),
    gst_number VARCHAR(15),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, account_number)
);

-- Bank Reconciliation
CREATE TABLE IF NOT EXISTS bank_reconciliation (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    bank_account_id UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
    statement_date DATE NOT NULL,
    statement_balance DECIMAL(15,2) NOT NULL,
    book_balance DECIMAL(15,2) NOT NULL,
    difference DECIMAL(15,2) GENERATED ALWAYS AS (statement_balance - book_balance) STORED,
    status VARCHAR(30) DEFAULT 'in_progress', -- in_progress, completed
    reconciled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reconciled_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, bank_account_id, statement_date)
);

-- Bank Reconciliation Lines
CREATE TABLE IF NOT EXISTS bank_reconciliation_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reconciliation_id UUID NOT NULL REFERENCES bank_reconciliation(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    transaction_type VARCHAR(20) NOT NULL, -- payment, receipt, journal
    transaction_id UUID NOT NULL,
    transaction_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    description TEXT,
    is_matched BOOLEAN DEFAULT false,
    matched_at TIMESTAMP WITH TIME ZONE,
    bank_reference VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Cost Centers
CREATE TABLE IF NOT EXISTS cost_centers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    parent_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true,
    budget_amount DECIMAL(15,2) DEFAULT 0,
    financial_year_id UUID REFERENCES financial_years(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, code)
);

-- Projects (for project-based accounting)
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_code VARCHAR(30) NOT NULL,
    project_name VARCHAR(255) NOT NULL,
    customer_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    project_type VARCHAR(30), -- fixed_price, time_material, cost_plus
    start_date DATE,
    end_date DATE,
    estimated_cost DECIMAL(15,2) DEFAULT 0,
    estimated_revenue DECIMAL(15,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'active', -- active, on_hold, completed, cancelled
    project_manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
    billing_address TEXT,
    shipping_address TEXT,
    gst_number VARCHAR(15),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, project_code)
);

-- TDS/TCS Sections Master
CREATE TABLE IF NOT EXISTS tds_tcs_sections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    section_code VARCHAR(20) NOT NULL UNIQUE,
    section_name VARCHAR(255) NOT NULL,
    type VARCHAR(10) NOT NULL, -- tds, tcs
    rate DECIMAL(5,2) NOT NULL,
    threshold_amount DECIMAL(15,2) DEFAULT 0,
    applicable_on VARCHAR(50), -- payment, credit, both
    description TEXT,
    effective_from DATE,
    effective_to DATE,
    is_active BOOLEAN DEFAULT true
);

-- GST Rates Master
CREATE TABLE IF NOT EXISTS gst_rates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hsn_code VARCHAR(20) NOT NULL,
    description TEXT NOT NULL,
    cgst_rate DECIMAL(5,2) DEFAULT 0,
    sgst_rate DECIMAL(5,2) DEFAULT 0,
    igst_rate DECIMAL(5,2) DEFAULT 0,
    cess_rate DECIMAL(5,2) DEFAULT 0,
    effective_from DATE,
    effective_to DATE,
    is_active BOOLEAN DEFAULT true,
    UNIQUE(hsn_code, effective_from)
);

-- ============================================
-- FINANCE RLS POLICIES
-- ============================================

ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_inventory_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_reconciliation ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_reconciliation_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE tds_tcs_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE gst_rates ENABLE ROW LEVEL SECURITY;

-- Org isolation policies
CREATE POLICY coa_org_isolation ON chart_of_accounts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY voucher_types_org_isolation ON voucher_types USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY voucher_sequences_org_isolation ON voucher_sequences USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY financial_years_org_isolation ON financial_years USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY vouchers_org_isolation ON vouchers USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY voucher_lines_org_isolation ON voucher_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY voucher_inv_lines_org_isolation ON voucher_inventory_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY purchase_invoices_org_isolation ON purchase_invoices USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sales_invoices_org_isolation ON sales_invoices USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY expenses_org_isolation ON expenses USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY payments_org_isolation ON payments USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY receipts_org_isolation ON receipts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY bank_accounts_org_isolation ON bank_accounts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY bank_recon_org_isolation ON bank_reconciliation USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY bank_recon_lines_org_isolation ON bank_reconciliation_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY cost_centers_org_isolation ON cost_centers USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY projects_org_isolation ON projects USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY tds_tcs_org_isolation ON tds_tcs_sections USING (true); -- Global master data
CREATE POLICY gst_rates_org_isolation ON gst_rates USING (true); -- Global master data

-- ============================================
-- FINANCE FUNCTIONS
-- ============================================

-- Get next voucher number
CREATE OR REPLACE FUNCTION get_next_voucher_number(
    p_org_id UUID,
    p_voucher_type_id UUID,
    p_financial_year_id UUID,
    p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE(
    voucher_no VARCHAR(50),
    sequence_id UUID
) AS $$
DECLARE
    v_seq voucher_sequences%ROWTYPE;
    v_type voucher_types%ROWTYPE;
    v_fy financial_years%ROWTYPE;
    v_next_num INT;
    v_voucher_no VARCHAR(50);
BEGIN
    SELECT * INTO v_seq
    FROM voucher_sequences
    WHERE org_id = p_org_id
      AND voucher_type_id = p_voucher_type_id
      AND financial_year_id = p_financial_year_id
      AND (branch_id = p_branch_id OR (branch_id IS NULL AND p_branch_id IS NULL))
    FOR UPDATE;
    
    IF NOT FOUND THEN
        -- Create sequence if not exists
        SELECT * INTO v_type FROM voucher_types WHERE id = p_voucher_type_id;
        SELECT * INTO v_fy FROM financial_years WHERE id = p_financial_year_id;
        
        INSERT INTO voucher_sequences (org_id, voucher_type_id, financial_year_id, branch_id, current_number)
        VALUES (p_org_id, p_voucher_type_id, p_financial_year_id, p_branch_id, 0)
        RETURNING * INTO v_seq;
    END IF;
    
    v_next_num := v_seq.current_number + 1;
    
    UPDATE voucher_sequences
    SET current_number = v_next_num, updated_at = CURRENT_TIMESTAMP
    WHERE id = v_seq.id;
    
    v_voucher_no := v_seq.prefix || LPAD(v_next_num::TEXT, v_seq.padding_length, '0') || v_seq.suffix;
    
    RETURN QUERY SELECT v_voucher_no, v_seq.id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Post voucher (create accounting entries)
CREATE OR REPLACE FUNCTION post_voucher(
    p_voucher_id UUID,
    p_user_id UUID
)
RETURNS TABLE(
    success BOOLEAN,
    message TEXT
) AS $$
DECLARE
    v_voucher vouchers%ROWTYPE;
    v_total_debit DECIMAL(15,2) := 0;
    v_total_credit DECIMAL(15,2) := 0;
BEGIN
    SELECT * INTO v_voucher FROM vouchers WHERE id = p_voucher_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'Voucher not found';
    END IF;
    
    IF v_voucher.status != 'draft' THEN
        RETURN QUERY SELECT false, 'Voucher is not in draft status';
    END IF;
    
    -- Validate double entry
    SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0)
    INTO v_total_debit, v_total_credit
    FROM voucher_lines WHERE voucher_id = p_voucher_id;
    
    IF v_total_debit != v_total_credit THEN
        RETURN QUERY SELECT false, 'Debit and credit amounts do not match';
    END IF;
    
    IF v_total_debit = 0 THEN
        RETURN QUERY SELECT false, 'Voucher has no accounting entries';
    END IF;
    
    -- Update voucher status
    UPDATE vouchers
    SET status = 'posted',
        posted_by = p_user_id,
        posted_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_voucher_id;
    
    -- Update stock ledger if inventory lines exist
    -- This would be handled by application layer or trigger
    
    RETURN QUERY SELECT true, 'Voucher posted successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get party ledger (vendor/customer)
CREATE OR REPLACE FUNCTION get_party_ledger(
    p_org_id UUID,
    p_party_id UUID,
    p_party_type VARCHAR(20), -- vendor, customer
    p_from_date DATE DEFAULT NULL,
    p_to_date DATE DEFAULT NULL,
    p_limit INT DEFAULT 100,
    p_offset INT DEFAULT 0
)
RETURNS TABLE(
    id UUID,
    doc_type VARCHAR(50),
    doc_no VARCHAR(50),
    doc_date DATE,
    description TEXT,
    debit_amount DECIMAL(15,2),
    credit_amount DECIMAL(15,2),
    balance_amount DECIMAL(15,2),
    running_balance DECIMAL(15,2)
) AS $$
DECLARE
    v_opening_balance DECIMAL(15,2) := 0;
BEGIN
    -- Get opening balance from vouchers before from_date
    IF p_party_type = 'vendor' THEN
        SELECT COALESCE(SUM(
            CASE 
                WHEN vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'liability') THEN vl.credit_amount - vl.debit_amount
                ELSE vl.debit_amount - vl.credit_amount
            END
        ), 0) INTO v_opening_balance
        FROM voucher_lines vl
        JOIN vouchers v ON v.id = vl.voucher_id
        WHERE v.org_id = p_org_id
          AND v.party_id = p_party_id
          AND v.party_type = 'vendor'
          AND v.status = 'posted'
          AND (p_from_date IS NULL OR v.voucher_date < p_from_date);
    ELSE
        SELECT COALESCE(SUM(
            CASE 
                WHEN vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'asset') THEN vl.debit_amount - vl.credit_amount
                ELSE vl.credit_amount - vl.debit_amount
            END
        ), 0) INTO v_opening_balance
        FROM voucher_lines vl
        JOIN vouchers v ON v.id = vl.voucher_id
        WHERE v.org_id = p_org_id
          AND v.party_id = p_party_id
          AND v.party_type = 'customer'
          AND v.status = 'posted'
          AND (p_from_date IS NULL OR v.voucher_date < p_from_date);
    END IF;
    
    RETURN QUERY
    SELECT 
        v.id,
        vt.name AS doc_type,
        v.voucher_no AS doc_no,
        v.voucher_date AS doc_date,
        v.narration AS description,
        CASE 
            WHEN p_party_type = 'vendor' AND vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'liability') THEN vl.credit_amount
            WHEN p_party_type = 'customer' AND vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'asset') THEN vl.debit_amount
            ELSE vl.debit_amount
        END AS debit_amount,
        CASE 
            WHEN p_party_type = 'vendor' AND vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'liability') THEN vl.debit_amount
            WHEN p_party_type = 'customer' AND vl.account_id IN (SELECT id FROM chart_of_accounts WHERE account_type = 'asset') THEN vl.credit_amount
            ELSE vl.credit_amount
        END AS credit_amount,
        vl.debit_amount - vl.credit_amount AS balance_amount,
        v_opening_balance + SUM(vl.debit_amount - vl.credit_amount) OVER (ORDER BY v.voucher_date, v.created_at ROWS UNBOUNDED PRECEDING) AS running_balance
    FROM vouchers v
    JOIN voucher_lines vl ON vl.voucher_id = v.id
    JOIN voucher_types vt ON vt.id = v.voucher_type_id
    WHERE v.org_id = p_org_id
      AND v.party_id = p_party_id
      AND v.party_type = p_party_type
      AND v.status = 'posted'
      AND (p_from_date IS NULL OR v.voucher_date >= p_from_date)
      AND (p_to_date IS NULL OR v.voucher_date <= p_to_date)
    ORDER BY v.voucher_date, v.created_at
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get trial balance
CREATE OR REPLACE FUNCTION get_trial_balance(
    p_org_id UUID,
    p_financial_year_id UUID,
    p_as_on_date DATE DEFAULT NULL,
    p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE(
    account_id UUID,
    account_code VARCHAR(20),
    account_name VARCHAR(255),
    account_type VARCHAR(30),
    opening_debit DECIMAL(15,2),
    opening_credit DECIMAL(15,2),
    period_debit DECIMAL(15,2),
    period_credit DECIMAL(15,2),
    closing_debit DECIMAL(15,2),
    closing_credit DECIMAL(15,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        coa.id AS account_id,
        coa.account_code,
        coa.account_name,
        coa.account_type,
        COALESCE(ob.opening_debit, 0) AS opening_debit,
        COALESCE(ob.opening_credit, 0) AS opening_credit,
        COALESCE(pb.period_debit, 0) AS period_debit,
        COALESCE(pb.period_credit, 0) AS period_credit,
        COALESCE(ob.opening_debit, 0) + COALESCE(pb.period_debit, 0) AS closing_debit,
        COALESCE(ob.opening_credit, 0) + COALESCE(pb.period_credit, 0) AS closing_credit
    FROM chart_of_accounts coa
    LEFT JOIN LATERAL (
        SELECT 
            COALESCE(SUM(CASE WHEN coa.balance_type = 'debit' THEN coa.opening_balance ELSE 0 END), 0) AS opening_debit,
            COALESCE(SUM(CASE WHEN coa.balance_type = 'credit' THEN coa.opening_balance ELSE 0 END), 0) AS opening_credit
        FROM chart_of_accounts coa2
        WHERE coa2.id = coa.id
    ) ob ON true
    LEFT JOIN LATERAL (
        SELECT 
            COALESCE(SUM(vl.debit_amount), 0) AS period_debit,
            COALESCE(SUM(vl.credit_amount), 0) AS period_credit
        FROM voucher_lines vl
        JOIN vouchers v ON v.id = vl.voucher_id
        WHERE vl.account_id = coa.id
          AND v.org_id = p_org_id
          AND v.financial_year_id = p_financial_year_id
          AND v.status = 'posted'
          AND (p_as_on_date IS NULL OR v.voucher_date <= p_as_on_date)
          AND (p_branch_id IS NULL OR v.branch_id = p_branch_id)
    ) pb ON true
    WHERE coa.org_id = p_org_id
      AND coa.is_active = true
      AND coa.is_group = false
    ORDER BY coa.account_code;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get profit & loss
CREATE OR REPLACE FUNCTION get_profit_loss(
    p_org_id UUID,
    p_financial_year_id UUID,
    p_from_date DATE DEFAULT NULL,
    p_to_date DATE DEFAULT NULL,
    p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE(
    account_id UUID,
    account_code VARCHAR(20),
    account_name VARCHAR(255),
    account_type VARCHAR(30),
    amount DECIMAL(15,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        coa.id AS account_id,
        coa.account_code,
        coa.account_name,
        coa.account_type,
        COALESCE(SUM(vl.credit_amount - vl.debit_amount), 0) AS amount
    FROM chart_of_accounts coa
    JOIN voucher_lines vl ON vl.account_id = coa.id
    JOIN vouchers v ON v.id = vl.voucher_id
    WHERE coa.org_id = p_org_id
      AND coa.is_active = true
      AND coa.is_group = false
      AND coa.account_type IN ('revenue', 'expense')
      AND v.org_id = p_org_id
      AND v.financial_year_id = p_financial_year_id
      AND v.status = 'posted'
      AND (p_from_date IS NULL OR v.voucher_date >= p_from_date)
      AND (p_to_date IS NULL OR v.voucher_date <= p_to_date)
      AND (p_branch_id IS NULL OR v.branch_id = p_branch_id)
    GROUP BY coa.id, coa.account_code, coa.account_name, coa.account_type
    HAVING COALESCE(SUM(vl.credit_amount - vl.debit_amount), 0) != 0
    ORDER BY coa.account_type, coa.account_code;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get balance sheet
CREATE OR REPLACE FUNCTION get_balance_sheet(
    p_org_id UUID,
    p_financial_year_id UUID,
    p_as_on_date DATE DEFAULT NULL,
    p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE(
    account_id UUID,
    account_code VARCHAR(20),
    account_name VARCHAR(255),
    account_type VARCHAR(30),
    amount DECIMAL(15,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        coa.id AS account_id,
        coa.account_code,
        coa.account_name,
        coa.account_type,
        COALESCE(SUM(vl.debit_amount - vl.credit_amount), 0) + COALESCE(coa.opening_balance, 0) AS amount
    FROM chart_of_accounts coa
    LEFT JOIN voucher_lines vl ON vl.account_id = coa.id
    LEFT JOIN vouchers v ON v.id = vl.voucher_id
        AND v.org_id = p_org_id
        AND v.financial_year_id = p_financial_year_id
        AND v.status = 'posted'
        AND (p_as_on_date IS NULL OR v.voucher_date <= p_as_on_date)
        AND (p_branch_id IS NULL OR v.branch_id = p_branch_id)
    WHERE coa.org_id = p_org_id
      AND coa.is_active = true
      AND coa.is_group = false
      AND coa.account_type IN ('asset', 'liability', 'equity')
    GROUP BY coa.id, coa.account_code, coa.account_name, coa.account_type, coa.opening_balance
    HAVING COALESCE(SUM(vl.debit_amount - vl.credit_amount), 0) + COALESCE(coa.opening_balance, 0) != 0
    ORDER BY 
        CASE coa.account_type WHEN 'asset' THEN 1 WHEN 'liability' THEN 2 WHEN 'equity' THEN 3 END,
        coa.account_code;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- DEFAULT DATA
-- ============================================

-- Insert default voucher types
INSERT INTO voucher_types (org_id, name, code, prefix, suffix, numbering_method, affects_stock, affects_accounts, default_narration)
SELECT o.id, vt.name, vt.code, vt.prefix, vt.suffix, vt.numbering_method, vt.affects_stock, vt.affects_accounts, vt.default_narration
FROM organizations o
CROSS JOIN (VALUES
    ('Purchase Invoice', 'PI', 'PI-', '', 'auto', true, true, 'Purchase Invoice'),
    ('Sales Invoice', 'SI', 'SI-', '', 'auto', true, true, 'Sales Invoice'),
    ('Payment', 'PY', 'PY-', '', 'auto', false, true, 'Payment'),
    ('Receipt', 'RC', 'RC-', '', 'auto', false, true, 'Receipt'),
    ('Journal', 'JV', 'JV-', '', 'auto', false, true, 'Journal Entry'),
    ('Contra', 'CN', 'CN-', '', 'auto', false, true, 'Contra Entry'),
    ('Debit Note', 'DN', 'DN-', '', 'auto', true, true, 'Debit Note'),
    ('Credit Note', 'CR', 'CR-', '', 'auto', true, true, 'Credit Note'),
    ('Purchase Order', 'PO', 'PO-', '', 'auto', false, false, 'Purchase Order'),
    ('Sales Order', 'SO', 'SO-', '', 'auto', false, false, 'Sales Order'),
    ('Goods Receipt Note', 'GRN', 'GRN-', '', 'auto', true, false, 'Goods Receipt'),
    ('Material Receipt Note', 'MRN', 'MRN-', '', 'auto', true, true, 'Material Receipt'),
    ('Material Issue', 'MI', 'MI-', '', 'auto', true, true, 'Material Issue'),
    ('Stock Transfer', 'ST', 'ST-', '', 'auto', true, false, 'Stock Transfer'),
    ('Delivery Note', 'DN', 'DN-', '', 'auto', true, false, 'Delivery Note')
) AS vt(name, code, prefix, suffix, numbering_method, affects_stock, affects_accounts, default_narration)
WHERE NOT EXISTS (
    SELECT 1 FROM voucher_types WHERE org_id = o.id AND code = vt.code
);

-- Insert default TDS/TCS sections
INSERT INTO tds_tcs_sections (section_code, section_name, type, rate, threshold_amount, applicable_on, description, effective_from, is_active) VALUES
('192', 'TDS on Salary', 'tds', 0, 250000, 'payment', 'TDS on salary income', '2024-04-01', true),
('194A', 'TDS on Interest', 'tds', 10, 40000, 'credit', 'TDS on interest other than securities', '2024-04-01', true),
('194C', 'TDS on Contractor', 'tds', 1, 30000, 'credit', 'TDS on payment to contractor', '2024-04-01', true),
('194H', 'TDS on Commission', 'tds', 5, 15000, 'credit', 'TDS on commission/brokerage', '2024-04-01', true),
('194I', 'TDS on Rent', 'tds', 10, 240000, 'credit', 'TDS on rent', '2024-04-01', true),
('194J', 'TDS on Professional Fees', 'tds', 10, 30000, 'credit', 'TDS on professional/technical fees', '2024-04-01', true),
('194Q', 'TDS on Purchase of Goods', 'tds', 0.1, 5000000, 'credit', 'TDS on purchase of goods', '2024-04-01', true),
('206C(1H)', 'TCS on Sale of Goods', 'tcs', 0.1, 5000000, 'credit', 'TCS on sale of goods', '2024-04-01', true)
ON CONFLICT (section_code) DO NOTHING;

-- Insert common GST rates
INSERT INTO gst_rates (hsn_code, description, cgst_rate, sgst_rate, igst_rate, cess_rate, effective_from, is_active) VALUES
('7208', 'Flat-rolled products of iron or non-alloy steel', 9, 9, 18, 0, '2024-04-01', true),
('7209', 'Flat-rolled products of iron or non-alloy steel, cold-rolled', 9, 9, 18, 0, '2024-04-01', true),
('7306', 'Tubes, pipes and hollow profiles of iron or steel', 9, 9, 18, 0, '2024-04-01', true),
('7318', 'Screws, bolts, nuts, washers of iron or steel', 9, 9, 18, 0, '2024-04-01', true),
('8409', 'Parts for engines', 9, 9, 18, 0, '2024-04-01', true),
('8481', 'Taps, cocks, valves for pipes', 9, 9, 18, 0, '2024-04-01', true),
('8504', 'Electrical transformers, static converters', 9, 9, 18, 0, '2024-04-01', true),
('8536', 'Electrical apparatus for switching', 9, 9, 18, 0, '2024-04-01', true),
('3926', 'Articles of plastics', 9, 9, 18, 0, '2024-04-01', true),
('4819', 'Cartons, boxes, cases of paper', 9, 9, 18, 0, '2024-04-01', true),
('9954', 'Construction services', 9, 9, 18, 0, '2024-04-01', true),
('9983', 'Professional, technical services', 9, 9, 18, 0, '2024-04-01', true)
ON CONFLICT (hsn_code, effective_from) DO NOTHING;