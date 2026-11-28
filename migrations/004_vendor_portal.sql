-- BusinessOS Vendor Portal Migration
-- Vendor self-service portal with secure isolated access

-- ============================================
-- VENDOR PORTAL TABLES
-- ============================================

-- Vendor Portal Users (separate from internal users)
CREATE TABLE IF NOT EXISTS vendor_portal_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    designation VARCHAR(100),
    is_primary_contact BOOLEAN DEFAULT false,
    status VARCHAR(20) DEFAULT 'active', -- active, inactive, blocked
    last_login_at TIMESTAMP WITH TIME ZONE,
    last_seen_at TIMESTAMP WITH TIME ZONE,
    session_token VARCHAR(500),
    password_reset_token VARCHAR(500),
    password_reset_expires TIMESTAMP WITH TIME ZONE,
    email_verified BOOLEAN DEFAULT false,
    email_verified_at TIMESTAMP WITH TIME ZONE,
    mfa_enabled BOOLEAN DEFAULT false,
    mfa_secret VARCHAR(100),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, vendor_id, email)
);

-- Vendor Portal Sessions
CREATE TABLE IF NOT EXISTS vendor_portal_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_user_id UUID NOT NULL REFERENCES vendor_portal_users(id) ON DELETE CASCADE,
    session_token VARCHAR(500) NOT NULL,
    ip_address INET,
    user_agent TEXT,
    device_info JSONB DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'active',
    login_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(session_token)
);

CREATE INDEX IF NOT EXISTS idx_vendor_sessions_user ON vendor_portal_sessions(vendor_user_id, login_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_sessions_token ON vendor_portal_sessions(session_token);

-- Vendor Notifications
CREATE TABLE IF NOT EXISTS vendor_notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    vendor_user_id UUID REFERENCES vendor_portal_users(id) ON DELETE SET NULL,
    type VARCHAR(50) NOT NULL, -- po_created, po_updated, payment_made, invoice_approved, grn_posted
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

CREATE INDEX IF NOT EXISTS idx_vendor_notifications_vendor ON vendor_notifications(vendor_id, is_read, created_at DESC);

-- Vendor Documents (uploaded by vendor)
CREATE TABLE IF NOT EXISTS vendor_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    vendor_user_id UUID REFERENCES vendor_portal_users(id) ON DELETE SET NULL,
    document_type VARCHAR(50) NOT NULL, -- invoice, delivery_challan, test_certificate, msme_cert, gst_cert, pan_card, other
    document_no VARCHAR(100),
    document_date DATE,
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT,
    mime_type VARCHAR(100),
    reference_type VARCHAR(50), -- po, grn, invoice, payment
    reference_id UUID,
    reference_code VARCHAR(100),
    status VARCHAR(30) DEFAULT 'uploaded', -- uploaded, verified, rejected
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP WITH TIME ZONE,
    verification_remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vendor_docs_vendor ON vendor_documents(vendor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_docs_reference ON vendor_documents(reference_type, reference_id);

-- Vendor Invoices (submitted by vendor)
CREATE TABLE IF NOT EXISTS vendor_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    vendor_user_id UUID REFERENCES vendor_portal_users(id) ON DELETE SET NULL,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    po_no VARCHAR(50),
    invoice_no VARCHAR(100) NOT NULL,
    invoice_date DATE NOT NULL,
    invoice_type VARCHAR(30) DEFAULT 'regular', -- regular, debit_note, credit_note
    tax_type VARCHAR(20) DEFAULT 'intra', -- intra, inter
    status VARCHAR(30) DEFAULT 'draft', -- draft, submitted, verified, approved, rejected, paid, cancelled
    subtotal DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    round_off DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    payment_terms TEXT,
    due_date DATE,
    narration TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, vendor_id, invoice_no)
);

-- Vendor Invoice Lines
CREATE TABLE IF NOT EXISTS vendor_invoice_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
    po_line_id UUID REFERENCES purchase_order_lines(id) ON DELETE SET NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_code VARCHAR(50),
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
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor Payments (tracked by vendor)
CREATE TABLE IF NOT EXISTS vendor_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    payment_no VARCHAR(50) NOT NULL,
    payment_date DATE NOT NULL,
    payment_mode VARCHAR(50), -- NEFT, RTGS, IMPS, UPI, Cheque, Cash, Card
    reference_no VARCHAR(100), -- Bank reference, UTR, Cheque no
    bank_name VARCHAR(100),
    bank_account VARCHAR(50),
    amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    tds_amount DECIMAL(15,2) DEFAULT 0,
    net_amount DECIMAL(15,2) GENERATED ALWAYS AS (amount - tds_amount) STORED,
    status VARCHAR(30) DEFAULT 'pending', -- pending, cleared, bounced, cancelled
    cleared_date DATE,
    narration TEXT,
    allocated_invoices JSONB DEFAULT '[]', -- [{invoice_id, amount}]
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, payment_no)
);

-- Vendor Ledger (from vendor perspective)
CREATE TABLE IF NOT EXISTS vendor_ledger (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    doc_type VARCHAR(50) NOT NULL, -- PO, GRN, INVOICE, PAYMENT, DEBIT_NOTE, CREDIT_NOTE, TDS, ADJUSTMENT
    doc_id UUID,
    doc_no VARCHAR(50) NOT NULL,
    doc_date DATE NOT NULL,
    description TEXT,
    debit_amount DECIMAL(15,2) DEFAULT 0, -- Amount vendor owes (our liability)
    credit_amount DECIMAL(15,2) DEFAULT 0, -- Amount we owe vendor (our asset)
    balance_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    running_balance DECIMAL(15,2) GENERATED ALWAYS AS (balance_amount) STORED,
    reference_id UUID,
    reference_no VARCHAR(50),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vendor_ledger_vendor_date ON vendor_ledger(vendor_id, doc_date, created_at);

-- ============================================
-- VENDOR PORTAL RLS POLICIES
-- ============================================

ALTER TABLE vendor_portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_ledger ENABLE ROW LEVEL SECURITY;

-- Vendor users can only see their own vendor's data
CREATE POLICY vendor_user_isolation ON vendor_portal_users
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

CREATE POLICY vendor_session_isolation ON vendor_portal_sessions
    USING (vendor_user_id IN (SELECT id FROM vendor_portal_users WHERE vendor_id = current_setting('app.current_vendor_id')::UUID));

CREATE POLICY vendor_notification_isolation ON vendor_notifications
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

CREATE POLICY vendor_document_isolation ON vendor_documents
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

CREATE POLICY vendor_invoice_isolation ON vendor_invoices
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

CREATE POLICY vendor_invoice_line_isolation ON vendor_invoice_lines
    USING (invoice_id IN (SELECT id FROM vendor_invoices WHERE vendor_id = current_setting('app.current_vendor_id')::UUID));

CREATE POLICY vendor_payment_isolation ON vendor_payments
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

CREATE POLICY vendor_ledger_isolation ON vendor_ledger
    USING (vendor_id = current_setting('app.current_vendor_id')::UUID);

-- Internal users can see all vendor portal data for their org
-- (handled by org_id isolation in 002_rbac_schema.sql)

-- ============================================
-- VENDOR PORTAL FUNCTIONS
-- ============================================

-- Authenticate vendor portal user
CREATE OR REPLACE FUNCTION authenticate_vendor_user(
    p_org_id UUID,
    p_email VARCHAR(255),
    p_password VARCHAR(255)
)
RETURNS TABLE(
    success BOOLEAN,
    user_id UUID,
    vendor_id UUID,
    full_name VARCHAR(255),
    email VARCHAR(255),
    session_token VARCHAR(500),
    expires_at TIMESTAMP WITH TIME ZONE,
    error TEXT
) AS $$
DECLARE
    v_user vendor_portal_users%ROWTYPE;
    v_valid BOOLEAN;
    v_session_token VARCHAR(500);
    v_expires_at TIMESTAMP WITH TIME ZONE;
BEGIN
    -- Find user
    SELECT * INTO v_user
    FROM vendor_portal_users
    WHERE org_id = p_org_id AND email = p_email AND status = 'active';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, NULL, NULL, NULL, NULL, NULL, 'Invalid credentials';
    END IF;
    
    -- Verify password (using bcrypt from application)
    -- This is a placeholder - actual verification happens in application layer
    -- We'll return the hash for application to verify
    RETURN QUERY SELECT true, v_user.id, v_user.vendor_id, v_user.full_name, v_user.email, NULL, NULL, NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create vendor portal session
CREATE OR REPLACE FUNCTION create_vendor_session(
    p_org_id UUID,
    p_vendor_user_id UUID,
    p_ip_address INET DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL,
    p_device_info JSONB DEFAULT '{}'
)
RETURNS TABLE(
    session_token VARCHAR(500),
    expires_at TIMESTAMP WITH TIME ZONE
) AS $$
DECLARE
    v_token VARCHAR(500);
    v_expires TIMESTAMP WITH TIME ZONE;
BEGIN
    v_token := encode(gen_random_bytes(32), 'hex');
    v_expires := CURRENT_TIMESTAMP + INTERVAL '24 hours';
    
    INSERT INTO vendor_portal_sessions (org_id, vendor_user_id, session_token, ip_address, user_agent, device_info, expires_at)
    VALUES (p_org_id, p_vendor_user_id, v_token, p_ip_address, p_user_agent, p_device_info, v_expires);
    
    UPDATE vendor_portal_users
    SET last_login_at = CURRENT_TIMESTAMP, session_token = v_token
    WHERE id = p_vendor_user_id;
    
    RETURN QUERY SELECT v_token, v_expires;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Validate vendor session
CREATE OR REPLACE FUNCTION validate_vendor_session(p_session_token VARCHAR(500))
RETURNS TABLE(
    valid BOOLEAN,
    org_id UUID,
    vendor_user_id UUID,
    vendor_id UUID,
    user_data JSONB
) AS $$
DECLARE
    v_session vendor_portal_sessions%ROWTYPE;
    v_user vendor_portal_users%ROWTYPE;
BEGIN
    SELECT * INTO v_session
    FROM vendor_portal_sessions
    WHERE session_token = p_session_token AND status = 'active' AND expires_at > CURRENT_TIMESTAMP;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, NULL, NULL, NULL;
    END IF;
    
    SELECT * INTO v_user
    FROM vendor_portal_users
    WHERE id = v_session.vendor_user_id AND status = 'active';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, NULL, NULL, NULL;
    END IF;
    
    -- Update last activity
    UPDATE vendor_portal_sessions
    SET last_activity_at = CURRENT_TIMESTAMP
    WHERE id = v_session.id;
    
    UPDATE vendor_portal_users
    SET last_seen_at = CURRENT_TIMESTAMP
    WHERE id = v_user.id;
    
    RETURN QUERY SELECT 
        true, 
        v_session.org_id, 
        v_user.id, 
        v_user.vendor_id,
        jsonb_build_object(
            'id', v_user.id,
            'full_name', v_user.full_name,
            'email', v_user.email,
            'phone', v_user.phone,
            'designation', v_user.designation,
            'vendor_id', v_user.vendor_id
        );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get vendor dashboard data
CREATE OR REPLACE FUNCTION get_vendor_dashboard(p_org_id UUID, p_vendor_id UUID)
RETURNS TABLE(
    metric VARCHAR(100),
    value TEXT,
    label VARCHAR(255)
) AS $$
BEGIN
    RETURN QUERY
    SELECT * FROM (
        SELECT 'pending_pos'::VARCHAR, COUNT(*)::TEXT, 'Pending Purchase Orders'::VARCHAR
        FROM purchase_orders
        WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND status IN ('Sent', 'Acknowledged')
        
        UNION ALL
        
        SELECT 'pending_grns'::VARCHAR, COUNT(*)::TEXT, 'Pending GRNs'::VARCHAR
        FROM mrns
        WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND status IN ('Draft', 'Quality Check')
        
        UNION ALL
        
        SELECT 'outstanding_amount'::VARCHAR, COALESCE(SUM(balance_amount), 0)::TEXT, 'Outstanding Amount'::VARCHAR
        FROM vendor_ledger
        WHERE org_id = p_org_id AND vendor_id = p_vendor_id
        
        UNION ALL
        
        SELECT 'pending_invoices'::VARCHAR, COUNT(*)::TEXT, 'Pending Invoice Approvals'::VARCHAR
        FROM vendor_invoices
        WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND status IN ('submitted', 'verified')
        
        UNION ALL
        
        SELECT 'recent_payments'::VARCHAR, COUNT(*)::TEXT, 'Recent Payments (30 days)'::VARCHAR
        FROM vendor_payments
        WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND payment_date > CURRENT_DATE - INTERVAL '30 days'
    ) t;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get vendor PO list
CREATE OR REPLACE FUNCTION get_vendor_purchase_orders(
    p_org_id UUID,
    p_vendor_id UUID,
    p_status VARCHAR(30) DEFAULT NULL,
    p_from_date DATE DEFAULT NULL,
    p_to_date DATE DEFAULT NULL,
    p_limit INT DEFAULT 50,
    p_offset INT DEFAULT 0
)
RETURNS TABLE(
    id UUID,
    doc_no VARCHAR(50),
    doc_date DATE,
    status VARCHAR(30),
    delivery_date DATE,
    total_amount DECIMAL(15,2),
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    acknowledged_by VARCHAR(255)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        po.id,
        po.doc_no,
        po.doc_date,
        po.status,
        po.delivery_date,
        po.total_amount,
        po.authorized_at AS acknowledged_at,
        u.full_name AS acknowledged_by
    FROM purchase_orders po
    LEFT JOIN users u ON u.id = po.authorized_by
    WHERE po.org_id = p_org_id
      AND po.vendor_id = p_vendor_id
      AND (p_status IS NULL OR po.status = p_status)
      AND (p_from_date IS NULL OR po.doc_date >= p_from_date)
      AND (p_to_date IS NULL OR po.doc_date <= p_to_date)
    ORDER BY po.doc_date DESC, po.created_at DESC
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get vendor PO details with lines
CREATE OR REPLACE FUNCTION get_vendor_po_details(p_org_id UUID, p_vendor_id UUID, p_po_id UUID)
RETURNS TABLE(
    po_id UUID,
    doc_no VARCHAR(50),
    doc_date DATE,
    status VARCHAR(30),
    delivery_date DATE,
    delivery_address TEXT,
    payment_terms TEXT,
    terms_conditions TEXT,
    tax_type VARCHAR(20),
    subtotal DECIMAL(15,2),
    cgst_amount DECIMAL(15,2),
    sgst_amount DECIMAL(15,2),
    igst_amount DECIMAL(15,2),
    discount_amount DECIMAL(15,2),
    round_off DECIMAL(15,2),
    total_amount DECIMAL(15,2),
    line_id UUID,
    line_no INT,
    item_code VARCHAR(50),
    item_name VARCHAR(255),
    description TEXT,
    unit VARCHAR(20),
    quantity DECIMAL(15,4),
    rate DECIMAL(15,4),
    gst_rate DECIMAL(5,2),
    taxable_amount DECIMAL(15,2),
    cgst_amount_line DECIMAL(15,2),
    sgst_amount_line DECIMAL(15,2),
    igst_amount_line DECIMAL(15,2),
    discount_percent DECIMAL(5,2),
    discount_amount_line DECIMAL(15,2),
    total_amount_line DECIMAL(15,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        po.id AS po_id,
        po.doc_no,
        po.doc_date,
        po.status,
        po.delivery_date,
        po.delivery_address,
        po.payment_terms,
        po.terms_conditions,
        po.tax_type,
        po.subtotal,
        po.cgst_amount,
        po.sgst_amount,
        po.igst_amount,
        po.discount_amount,
        po.round_off,
        po.total_amount,
        pol.id AS line_id,
        pol.line_no,
        pol.item_code,
        pol.item_name,
        pol.description,
        pol.unit,
        pol.quantity,
        pol.rate,
        pol.gst_rate,
        pol.taxable_amount,
        pol.cgst_amount AS cgst_amount_line,
        pol.sgst_amount AS sgst_amount_line,
        pol.igst_amount AS igst_amount_line,
        pol.discount_percent,
        pol.discount_amount AS discount_amount_line,
        pol.total_amount AS total_amount_line
    FROM purchase_orders po
    LEFT JOIN purchase_order_lines pol ON pol.po_id = po.id
    WHERE po.org_id = p_org_id
      AND po.vendor_id = p_vendor_id
      AND po.id = p_po_id
    ORDER BY pol.line_no;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Acknowledge PO by vendor
CREATE OR REPLACE FUNCTION acknowledge_purchase_order(
    p_org_id UUID,
    p_vendor_id UUID,
    p_po_id UUID,
    p_vendor_user_id UUID
)
RETURNS TABLE(
    success BOOLEAN,
    message TEXT
) AS $$
DECLARE
    v_po purchase_orders%ROWTYPE;
BEGIN
    SELECT * INTO v_po
    FROM purchase_orders
    WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND id = p_po_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'Purchase Order not found';
    END IF;
    
    IF v_po.status NOT IN ('Sent', 'Draft') THEN
        RETURN QUERY SELECT false, 'PO cannot be acknowledged in current status: ' || v_po.status;
    END IF;
    
    UPDATE purchase_orders
    SET status = 'Acknowledged',
        authorized_by = (SELECT id FROM users WHERE org_id = p_org_id AND is_super_admin LIMIT 1), -- System user
        authorized_at = CURRENT_TIMESTAMP,
        authorization_remarks = 'Acknowledged by vendor via portal',
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_po_id;
    
    -- Create notification for internal team
    INSERT INTO notifications (org_id, user_id, type, title, message, resource_type, resource_id, resource_code, action_url)
    SELECT p_org_id, u.id, 'info', 'PO Acknowledged', 
           'Vendor acknowledged PO ' || v_po.doc_no,
           'purchase_order', p_po_id, v_po.doc_no,
           '/html/purchase-order-creation.html?view=all'
    FROM users u
    WHERE u.org_id = p_org_id AND u.status = 'active'
    AND EXISTS (
        SELECT 1 FROM user_roles ur
        JOIN permissions p ON p.role_id = ur.role_id
        WHERE ur.user_id = u.id
        AND p.resource = 'purchase_order' AND p.action = 'read'
    );
    
    RETURN QUERY SELECT true, 'Purchase Order acknowledged successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Submit vendor invoice
CREATE OR REPLACE FUNCTION submit_vendor_invoice(
    p_org_id UUID,
    p_vendor_id UUID,
    p_vendor_user_id UUID,
    p_po_id UUID,
    p_invoice_no VARCHAR(100),
    p_invoice_date DATE,
    p_invoice_type VARCHAR(30),
    p_tax_type VARCHAR(20),
    p_lines JSONB, -- Array of line objects
    p_payment_terms TEXT DEFAULT NULL,
    p_due_date DATE DEFAULT NULL,
    p_narration TEXT DEFAULT NULL
)
RETURNS TABLE(
    success BOOLEAN,
    invoice_id UUID,
    message TEXT
) AS $$
DECLARE
    v_invoice_id UUID;
    v_po purchase_orders%ROWTYPE;
    v_line JSONB;
    v_line_no INT := 0;
    v_subtotal DECIMAL(15,2) := 0;
    v_cgst DECIMAL(15,2) := 0;
    v_sgst DECIMAL(15,2) := 0;
    v_igst DECIMAL(15,2) := 0;
    v_total DECIMAL(15,2) := 0;
BEGIN
    -- Verify PO exists and belongs to vendor
    SELECT * INTO v_po
    FROM purchase_orders
    WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND id = p_po_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, 'Purchase Order not found';
    END IF;
    
    -- Check for duplicate invoice
    IF EXISTS (SELECT 1 FROM vendor_invoices WHERE org_id = p_org_id AND vendor_id = p_vendor_id AND invoice_no = p_invoice_no) THEN
        RETURN QUERY SELECT false, NULL, 'Invoice number already exists';
    END IF;
    
    -- Calculate totals from lines
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_line_no := v_line_no + 1;
        v_subtotal := v_subtotal + (v_line->>'taxable_amount')::DECIMAL;
        v_cgst := v_cgst + (v_line->>'cgst_amount')::DECIMAL;
        v_sgst := v_sgst + (v_line->>'sgst_amount')::DECIMAL;
        v_igst := v_igst + (v_line->>'igst_amount')::DECIMAL;
        v_total := v_total + (v_line->>'total_amount')::DECIMAL;
    END LOOP;
    
    -- Create invoice
    INSERT INTO vendor_invoices (
        org_id, vendor_id, vendor_user_id, po_id, po_no,
        invoice_no, invoice_date, invoice_type, tax_type,
        subtotal, cgst_amount, sgst_amount, igst_amount,
        total_amount, payment_terms, due_date, narration,
        status, submitted_at
    ) VALUES (
        p_org_id, p_vendor_id, p_vendor_user_id, p_po_id, v_po.doc_no,
        p_invoice_no, p_invoice_date, p_invoice_type, p_tax_type,
        v_subtotal, v_cgst, v_sgst, v_igst,
        v_total, p_payment_terms, p_due_date, p_narration,
        'submitted', CURRENT_TIMESTAMP
    ) RETURNING id INTO v_invoice_id;
    
    -- Create invoice lines
    v_line_no := 0;
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_line_no := v_line_no + 1;
        INSERT INTO vendor_invoice_lines (
            invoice_id, org_id, line_no, po_id, po_line_id,
            item_id, item_code, item_name, description, unit,
            quantity, rate, gst_rate, taxable_amount,
            cgst_amount, sgst_amount, igst_amount,
            discount_percent, discount_amount, total_amount, remarks
        ) VALUES (
            v_invoice_id, p_org_id, v_line_no,
            (v_line->>'po_id')::UUID, (v_line->>'po_line_id')::UUID,
            (v_line->>'item_id')::UUID, v_line->>'item_code', v_line->>'item_name',
            v_line->>'description', v_line->>'unit',
            (v_line->>'quantity')::DECIMAL, (v_line->>'rate')::DECIMAL,
            (v_line->>'gst_rate')::DECIMAL, (v_line->>'taxable_amount')::DECIMAL,
            (v_line->>'cgst_amount')::DECIMAL, (v_line->>'sgst_amount')::DECIMAL,
            (v_line->>'igst_amount')::DECIMAL,
            (v_line->>'discount_percent')::DECIMAL, (v_line->>'discount_amount')::DECIMAL,
            (v_line->>'total_amount')::DECIMAL, v_line->>'remarks'
        );
    END LOOP;
    
    -- Notify internal team
    INSERT INTO notifications (org_id, user_id, type, title, message, resource_type, resource_id, resource_code, action_url)
    SELECT p_org_id, u.id, 'approval_required', 'New Vendor Invoice',
           'Vendor submitted invoice ' || p_invoice_no || ' for PO ' || v_po.doc_no,
           'vendor_invoice', v_invoice_id, p_invoice_no,
           '/html/vendor-portal.html#invoices'
    FROM users u
    WHERE u.org_id = p_org_id AND u.status = 'active'
    AND EXISTS (
        SELECT 1 FROM user_roles ur
        JOIN permissions p ON p.role_id = ur.role_id
        WHERE ur.user_id = u.id
        AND p.resource = 'vendor_invoice' AND p.action = 'approve'
    );
    
    RETURN QUERY SELECT true, v_invoice_id, 'Invoice submitted successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get vendor ledger
CREATE OR REPLACE FUNCTION get_vendor_ledger(
    p_org_id UUID,
    p_vendor_id UUID,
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
    -- Get opening balance
    SELECT COALESCE(SUM(credit_amount - debit_amount), 0) INTO v_opening_balance
    FROM vendor_ledger
    WHERE org_id = p_org_id AND vendor_id = p_vendor_id
      AND (p_from_date IS NULL OR doc_date < p_from_date);
    
    RETURN QUERY
    SELECT 
        vl.id,
        vl.doc_type,
        vl.doc_no,
        vl.doc_date,
        vl.description,
        vl.debit_amount,
        vl.credit_amount,
        vl.balance_amount,
        v_opening_balance + SUM(vl.credit_amount - vl.debit_amount) OVER (ORDER BY vl.doc_date, vl.created_at ROWS UNBOUNDED PRECEDING) AS running_balance
    FROM vendor_ledger vl
    WHERE vl.org_id = p_org_id
      AND vl.vendor_id = p_vendor_id
      AND (p_from_date IS NULL OR vl.doc_date >= p_from_date)
      AND (p_to_date IS NULL OR vl.doc_date <= p_to_date)
    ORDER BY vl.doc_date, vl.created_at
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- VENDOR PORTAL TRIGGERS
-- ============================================

-- Auto-create vendor ledger entries
CREATE OR REPLACE FUNCTION create_vendor_ledger_entry()
RETURNS TRIGGER AS $$
BEGIN
    -- This would be called from application layer when:
    -- 1. PO created -> Credit (we owe vendor)
    -- 2. GRN posted -> Debit (vendor delivered, we owe)
    -- 3. Invoice approved -> Credit (formal liability)
    -- 4. Payment made -> Debit (we paid)
    -- 5. Debit/Credit note -> Adjust
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- EXCEL IMPORT/EXPORT TEMPLATES
-- ============================================

-- Template configurations for vendor portal imports
CREATE TABLE IF NOT EXISTS import_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    resource_type VARCHAR(100) NOT NULL, -- item, account, stock, vendor_invoice
    template_type VARCHAR(50) DEFAULT 'import', -- import, export
    columns JSONB NOT NULL, -- [{field, header, required, type, validation, example}]
    sample_data JSONB DEFAULT '[]',
    instructions TEXT,
    is_system BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Import history
CREATE TABLE IF NOT EXISTS import_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    template_id UUID REFERENCES import_templates(id) ON DELETE SET NULL,
    resource_type VARCHAR(100) NOT NULL,
    file_name VARCHAR(255),
    file_size BIGINT,
    total_rows INT DEFAULT 0,
    success_rows INT DEFAULT 0,
    error_rows INT DEFAULT 0,
    duplicate_rows INT DEFAULT 0,
    status VARCHAR(30) DEFAULT 'processing', -- processing, completed, failed, partial
    error_log JSONB DEFAULT '[]',
    preview_data JSONB DEFAULT '[]',
    column_mapping JSONB DEFAULT '{}',
    imported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_import_history_org ON import_history(org_id, started_at DESC);

-- Export history
CREATE TABLE IF NOT EXISTS export_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    resource_type VARCHAR(100) NOT NULL,
    filters JSONB DEFAULT '{}',
    file_name VARCHAR(255),
    file_size BIGINT,
    row_count INT DEFAULT 0,
    format VARCHAR(20) DEFAULT 'xlsx', -- xlsx, csv, pdf
    status VARCHAR(30) DEFAULT 'processing',
    exported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_export_history_org ON export_history(org_id, started_at DESC);