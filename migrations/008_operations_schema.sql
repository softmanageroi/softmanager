-- BusinessOS Operations Module Migration
-- Projects, Service Management, AMC (Annual Maintenance Contracts)

-- ============================================
-- PROJECTS
-- ============================================

-- Projects (extends the basic projects table from finance)
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    project_code VARCHAR(30) NOT NULL,
    project_name VARCHAR(255) NOT NULL,
    project_type VARCHAR(30) DEFAULT 'internal', -- internal, customer, capital, maintenance, rnd
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    project_manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
    sales_order_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    quotation_id UUID REFERENCES sales_quotations(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'planning', -- planning, active, on_hold, completed, cancelled, archived
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high, critical
    start_date DATE,
    planned_end_date DATE,
    actual_start_date DATE,
    actual_end_date DATE,
    estimated_hours DECIMAL(10,2) DEFAULT 0,
    actual_hours DECIMAL(10,2) DEFAULT 0,
    estimated_cost DECIMAL(15,2) DEFAULT 0,
    actual_cost DECIMAL(15,2) DEFAULT 0,
    estimated_revenue DECIMAL(15,2) DEFAULT 0,
    actual_revenue DECIMAL(15,2) DEFAULT 0,
    billing_type VARCHAR(30) DEFAULT 'fixed_price', -- fixed_price, time_material, cost_plus, milestone
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    description TEXT,
    scope TEXT,
    deliverables TEXT,
    risk_assessment TEXT,
    methodology VARCHAR(50), -- waterfall, agile, hybrid
    progress_percent DECIMAL(5,2) DEFAULT 0,
    health_status VARCHAR(20) DEFAULT 'green', -- green, yellow, red
    tags JSONB DEFAULT '[]',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, project_code)
);

CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(org_id, status);
CREATE INDEX IF NOT EXISTS idx_projects_manager ON projects(org_id, project_manager_id);
CREATE INDEX IF NOT EXISTS idx_projects_customer ON projects(org_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_projects_dates ON projects(org_id, start_date, planned_end_date);

-- Project Phases
CREATE TABLE IF NOT EXISTS project_phases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    phase_code VARCHAR(20) NOT NULL,
    phase_name VARCHAR(255) NOT NULL,
    description TEXT,
    sequence_no INT NOT NULL,
    start_date DATE,
    end_date DATE,
    actual_start_date DATE,
    actual_end_date DATE,
    estimated_hours DECIMAL(10,2) DEFAULT 0,
    actual_hours DECIMAL(10,2) DEFAULT 0,
    estimated_cost DECIMAL(15,2) DEFAULT 0,
    actual_cost DECIMAL(15,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'not_started', -- not_started, in_progress, completed, on_hold, cancelled
    progress_percent DECIMAL(5,2) DEFAULT 0,
    deliverables TEXT,
    dependencies JSONB DEFAULT '[]', -- [{phase_id, type: finish_to_start/start_to_start}]
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, phase_code)
);

-- Project Tasks
CREATE TABLE IF NOT EXISTS project_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    phase_id UUID REFERENCES project_phases(id) ON DELETE SET NULL,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    task_code VARCHAR(30) NOT NULL,
    task_name VARCHAR(255) NOT NULL,
    description TEXT,
    task_type VARCHAR(30) DEFAULT 'task', -- task, milestone, deliverable, meeting, review
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high, critical
    status VARCHAR(30) DEFAULT 'todo', -- todo, in_progress, in_review, blocked, done, cancelled
    start_date DATE,
    due_date DATE,
    actual_start_date DATE,
    actual_end_date DATE,
    estimated_hours DECIMAL(10,2) DEFAULT 0,
    actual_hours DECIMAL(10,2) DEFAULT 0,
    remaining_hours DECIMAL(10,2) DEFAULT 0,
    progress_percent DECIMAL(5,2) DEFAULT 0,
    dependencies JSONB DEFAULT '[]', -- [{task_id, type}]
    tags JSONB DEFAULT '[]',
    parent_task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    is_milestone BOOLEAN DEFAULT false,
    milestone_date DATE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, task_code)
);

CREATE INDEX IF NOT EXISTS idx_project_tasks_assigned ON project_tasks(org_id, assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_project_tasks_dates ON project_tasks(org_id, start_date, due_date);
CREATE INDEX IF NOT EXISTS idx_project_tasks_parent ON project_tasks(parent_task_id);

-- Project Task Time Entries
CREATE TABLE IF NOT EXISTS project_time_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    entry_date DATE NOT NULL,
    hours_spent DECIMAL(5,2) NOT NULL,
    description TEXT,
    work_type VARCHAR(30) DEFAULT 'development', -- development, design, testing, documentation, meeting, support, research
    billable BOOLEAN DEFAULT true,
    billing_rate DECIMAL(10,2),
    amount DECIMAL(15,2) GENERATED ALWAYS AS (hours_spent * COALESCE(billing_rate, 0)) STORED,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(30) DEFAULT 'draft', -- draft, submitted, approved, rejected, invoiced
    invoice_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pte_user_date ON project_time_entries(org_id, user_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_pte_task ON project_time_entries(task_id);
CREATE INDEX IF NOT EXISTS idx_pte_status ON project_time_entries(org_id, status);

-- Project Expenses
CREATE TABLE IF NOT EXISTS project_expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    expense_date DATE NOT NULL,
    expense_type VARCHAR(50), -- material, travel, equipment, software, subcontractor, other
    category_id UUID REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    amount DECIMAL(15,2) NOT NULL,
    tax_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) GENERATED ALWAYS AS (amount + tax_amount) STORED,
    currency VARCHAR(3) DEFAULT 'INR',
    exchange_rate DECIMAL(10,4) DEFAULT 1,
    billable BOOLEAN DEFAULT true,
    description TEXT,
    receipt_file_path VARCHAR(500),
    status VARCHAR(30) DEFAULT 'submitted', -- submitted, approved, rejected, reimbursed, billed
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    billed_at TIMESTAMP WITH TIME ZONE,
    invoice_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Project Milestones
CREATE TABLE IF NOT EXISTS project_milestones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    milestone_name VARCHAR(255) NOT NULL,
    description TEXT,
    planned_date DATE NOT NULL,
    actual_date DATE,
    status VARCHAR(30) DEFAULT 'pending', -- pending, achieved, delayed, cancelled
    deliverable_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    payment_milestone BOOLEAN DEFAULT false,
    payment_amount DECIMAL(15,2) DEFAULT 0,
    payment_received BOOLEAN DEFAULT false,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Project Documents
CREATE TABLE IF NOT EXISTS project_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    document_type VARCHAR(50), -- contract, specification, design, test_plan, manual, report, other
    document_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT,
    mime_type VARCHAR(100),
    version VARCHAR(20) DEFAULT '1.0',
    description TEXT,
    is_confidential BOOLEAN DEFAULT false,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Project Issues/Risks
CREATE TABLE IF NOT EXISTS project_issues (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    issue_type VARCHAR(30) DEFAULT 'issue', -- issue, risk, change_request, bug
    issue_no VARCHAR(30) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    severity VARCHAR(20) DEFAULT 'medium', -- low, medium, high, critical
    priority VARCHAR(20) DEFAULT 'normal',
    status VARCHAR(30) DEFAULT 'open', -- open, in_progress, resolved, closed, rejected
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    reported_date DATE DEFAULT CURRENT_DATE,
    target_resolution_date DATE,
    actual_resolution_date DATE,
    impact_description TEXT,
    resolution_description TEXT,
    root_cause TEXT,
    related_tasks JSONB DEFAULT '[]',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, issue_no)
);

-- ============================================
-- SERVICE MANAGEMENT
-- ============================================

-- Service Contracts (AMC/Warranty)
CREATE TABLE IF NOT EXISTS service_contracts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    contract_no VARCHAR(50) NOT NULL,
    contract_name VARCHAR(255) NOT NULL,
    contract_type VARCHAR(30) DEFAULT 'amc', -- amc, warranty, extended_warranty, service_agreement
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    contact_id UUID REFERENCES customer_contacts(id) ON DELETE SET NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    auto_renew BOOLEAN DEFAULT false,
    renewal_notice_days INT DEFAULT 30,
    billing_frequency VARCHAR(20) DEFAULT 'yearly', -- monthly, quarterly, half_yearly, yearly
    billing_cycle_day INT DEFAULT 1, -- Day of month for billing
    contract_value DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'INR',
    tax_type VARCHAR(20) DEFAULT 'intra',
    gst_rate DECIMAL(5,2) DEFAULT 18,
    payment_terms TEXT,
    sla_id UUID REFERENCES service_slas(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'active', -- draft, active, expired, cancelled, suspended
    coverage_details TEXT,
    exclusions TEXT,
    terms_conditions TEXT,
    signed_by_customer_at TIMESTAMP WITH TIME ZONE,
    signed_by_company_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, contract_no)
);

CREATE INDEX IF NOT EXISTS idx_sc_customer ON service_contracts(org_id, customer_id, status);
CREATE INDEX IF NOT EXISTS idx_sc_dates ON service_contracts(org_id, start_date, end_date);

-- Service Contract Items (Equipment covered)
CREATE TABLE IF NOT EXISTS service_contract_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id UUID NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    equipment_serial_no VARCHAR(100),
    equipment_model VARCHAR(100),
    equipment_brand VARCHAR(100),
    installation_date DATE,
    warranty_expiry_date DATE,
    location VARCHAR(255),
    coverage_type VARCHAR(30) DEFAULT 'comprehensive', -- comprehensive, parts_only, labor_only, preventive_only
    annual_value DECIMAL(15,2) DEFAULT 0,
    preventive_visits_per_year INT DEFAULT 0,
    breakdown_response_hours INT DEFAULT 24,
    resolution_time_hours INT DEFAULT 48,
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Service SLAs
CREATE TABLE IF NOT EXISTS service_slas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    sla_code VARCHAR(20) NOT NULL,
    sla_name VARCHAR(100) NOT NULL,
    description TEXT,
    response_time_hours INT DEFAULT 4,
    resolution_time_hours INT DEFAULT 24,
    availability_percent DECIMAL(5,2) DEFAULT 99.0,
    business_hours_only BOOLEAN DEFAULT true,
    escalation_matrix JSONB DEFAULT '[]', -- [{level, time_hours, notify_user_ids}]
    penalties JSONB DEFAULT '[]', -- [{metric, threshold, penalty_amount}]
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, sla_code)
);

-- Service Requests / Tickets
CREATE TABLE IF NOT EXISTS service_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    sr_no VARCHAR(30) NOT NULL,
    sr_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    contact_id UUID REFERENCES customer_contacts(id) ON DELETE SET NULL,
    contract_id UUID REFERENCES service_contracts(id) ON DELETE SET NULL,
    contract_item_id UUID REFERENCES service_contract_items(id) ON DELETE SET NULL,
    equipment_serial_no VARCHAR(100),
    request_type VARCHAR(30) DEFAULT 'breakdown', -- breakdown, preventive, installation, calibration, upgrade, query
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high, critical, emergency
    status VARCHAR(30) DEFAULT 'open', -- open, assigned, in_progress, on_hold, waiting_parts, waiting_customer, resolved, closed, cancelled
    category VARCHAR(50), -- hardware, software, network, electrical, mechanical
    sub_category VARCHAR(50),
    subject VARCHAR(255) NOT NULL,
    description TEXT,
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL, -- Internal user who logged it
    reported_via VARCHAR(30) DEFAULT 'portal', -- portal, phone, email, whatsapp, walkin
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP WITH TIME ZONE,
    assigned_group VARCHAR(100),
    sla_response_due TIMESTAMP WITH TIME ZONE,
    sla_resolution_due TIMESTAMP WITH TIME ZONE,
    first_response_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    closed_at TIMESTAMP WITH TIME ZONE,
    resolution_description TEXT,
    root_cause TEXT,
    preventive_action TEXT,
    customer_satisfaction INT, -- 1-5
    customer_feedback TEXT,
    is_billable BOOLEAN DEFAULT false,
    billable_hours DECIMAL(5,2) DEFAULT 0,
    labor_charges DECIMAL(15,2) DEFAULT 0,
    parts_charges DECIMAL(15,2) DEFAULT 0,
    travel_charges DECIMAL(15,2) DEFAULT 0,
    total_charges DECIMAL(15,2) DEFAULT 0,
    invoice_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, sr_no)
);

CREATE INDEX IF NOT EXISTS idx_sr_customer ON service_requests(org_id, customer_id, status);
CREATE INDEX IF NOT EXISTS idx_sr_assigned ON service_requests(org_id, assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_sr_dates ON service_requests(org_id, sr_date DESC);
CREATE INDEX IF NOT EXISTS idx_sr_sla ON service_requests(org_id, sla_response_due, sla_resolution_due) WHERE status IN ('open', 'assigned', 'in_progress', 'on_hold', 'waiting_parts', 'waiting_customer');

-- Service Request Activities / Updates
CREATE TABLE IF NOT EXISTS service_request_activities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sr_id UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    activity_type VARCHAR(30) NOT NULL, -- created, assigned, status_change, comment, work_log, part_used, attachment, escalation, resolution, closure, reopen
    description TEXT,
    old_value TEXT,
    new_value TEXT,
    performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    performed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_customer_visible BOOLEAN DEFAULT true,
    time_spent_minutes INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sra_sr ON service_request_activities(sr_id, performed_at);

-- Service Request Parts Used
CREATE TABLE IF NOT EXISTS service_request_parts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sr_id UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    unit_rate DECIMAL(15,4) DEFAULT 0,
    total_amount DECIMAL(15,2) GENERATED ALWAYS AS (quantity * unit_rate) STORED,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    is_warranty BOOLEAN DEFAULT false,
    is_billable BOOLEAN DEFAULT true,
    issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
    issued_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Service Engineer Schedule
CREATE TABLE IF NOT EXISTS service_engineer_schedule (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    engineer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_date DATE NOT NULL,
    shift_start TIME,
    shift_end TIME,
    status VARCHAR(30) DEFAULT 'available', -- available, assigned, on_leave, training, meeting
    assigned_sr_id UUID REFERENCES service_requests(id) ON DELETE SET NULL,
    location VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, engineer_id, schedule_date)
);

-- Preventive Maintenance Schedules
CREATE TABLE IF NOT EXISTS preventive_maintenance_schedules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    contract_item_id UUID NOT NULL REFERENCES service_contract_items(id) ON DELETE CASCADE,
    schedule_name VARCHAR(255) NOT NULL,
    frequency_type VARCHAR(30) DEFAULT 'monthly', -- daily, weekly, monthly, quarterly, half_yearly, yearly, custom
    frequency_value INT DEFAULT 1, -- Every N periods
    custom_cron VARCHAR(100), -- For custom schedules
    preferred_day_of_week INT, -- 0=Sunday, 1=Monday, etc.
    preferred_day_of_month INT, -- 1-31
    preferred_month INT, -- 1-12
    start_date DATE NOT NULL,
    end_date DATE,
    estimated_duration_hours DECIMAL(5,2) DEFAULT 1,
    checklist_id UUID REFERENCES pm_checklists(id) ON DELETE SET NULL,
    assigned_engineer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'active', -- active, paused, completed, cancelled
    last_generated_date DATE,
    next_due_date DATE,
    auto_create_sr BOOLEAN DEFAULT true,
    sr_priority VARCHAR(20) DEFAULT 'normal',
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- PM Checklists
CREATE TABLE IF NOT EXISTS pm_checklists (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    checklist_code VARCHAR(30) NOT NULL,
    checklist_name VARCHAR(255) NOT NULL,
    item_category_id UUID REFERENCES item_categories(id) ON DELETE SET NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, checklist_code)
);

-- PM Checklist Items
CREATE TABLE IF NOT EXISTS pm_checklist_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    checklist_id UUID NOT NULL REFERENCES pm_checklists(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    item_no INT NOT NULL,
    check_point VARCHAR(255) NOT NULL,
    check_type VARCHAR(30) DEFAULT 'visual', -- visual, measurement, functional, safety, documentation
    expected_result TEXT,
    uom VARCHAR(20),
    min_value DECIMAL(15,6),
    max_value DECIMAL(15,6),
    is_mandatory BOOLEAN DEFAULT true,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- PM Checklist Results (Filled during PM visit)
CREATE TABLE IF NOT EXISTS pm_checklist_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sr_id UUID NOT NULL REFERENCES service_requests(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    checklist_id UUID NOT NULL REFERENCES pm_checklists(id) ON DELETE RESTRICT,
    checklist_item_id UUID NOT NULL REFERENCES pm_checklist_items(id) ON DELETE RESTRICT,
    result_type VARCHAR(30), -- pass, fail, na, measurement
    measurement_value DECIMAL(15,6),
    text_result TEXT,
    is_ok BOOLEAN,
    remarks TEXT,
    checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    checked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    photos JSONB DEFAULT '[]', -- [{url, caption}]
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- AMC (Annual Maintenance Contracts) - Extended
-- ============================================

-- AMC Renewals
CREATE TABLE IF NOT EXISTS amc_renewals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    contract_id UUID NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
    renewal_no VARCHAR(50) NOT NULL,
    renewal_date DATE NOT NULL,
    previous_end_date DATE NOT NULL,
    new_start_date DATE NOT NULL,
    new_end_date DATE NOT NULL,
    renewal_value DECIMAL(15,2) DEFAULT 0,
    discount_percent DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(15,2) DEFAULT 0,
    tax_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    payment_terms TEXT,
    status VARCHAR(30) DEFAULT 'pending', -- pending, quoted, negotiated, confirmed, invoiced, paid, cancelled
    quoted_at TIMESTAMP WITH TIME ZONE,
    confirmed_at TIMESTAMP WITH TIME ZONE,
    invoiced_at TIMESTAMP WITH TIME ZONE,
    paid_at TIMESTAMP WITH TIME ZONE,
    quotation_id UUID REFERENCES sales_quotations(id) ON DELETE SET NULL,
    invoice_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, renewal_no)
);

-- AMC Invoices (Recurring billing)
CREATE TABLE IF NOT EXISTS amc_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    contract_id UUID NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
    invoice_no VARCHAR(50) NOT NULL,
    invoice_date DATE NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    voucher_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    amount DECIMAL(15,2) DEFAULT 0,
    tax_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'draft', -- draft, sent, paid, overdue, cancelled
    due_date DATE,
    sent_at TIMESTAMP WITH TIME ZONE,
    paid_at TIMESTAMP WITH TIME ZONE,
    payment_id UUID REFERENCES payments(id) ON DELETE SET NULL,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, invoice_no)
);

-- ============================================
-- OPERATIONS RLS POLICIES
-- ============================================

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_contract_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_slas ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_request_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_request_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_engineer_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE preventive_maintenance_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE pm_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE pm_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE pm_checklist_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE amc_renewals ENABLE ROW LEVEL SECURITY;
ALTER TABLE amc_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY projects_org_isolation ON projects USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_phases_org_isolation ON project_phases USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_tasks_org_isolation ON project_tasks USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_time_entries_org_isolation ON project_time_entries USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_expenses_org_isolation ON project_expenses USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_milestones_org_isolation ON project_milestones USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_documents_org_isolation ON project_documents USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY project_issues_org_isolation ON project_issues USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_contracts_org_isolation ON service_contracts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_contract_items_org_isolation ON service_contract_items USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_slas_org_isolation ON service_slas USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_requests_org_isolation ON service_requests USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_request_activities_org_isolation ON service_request_activities USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_request_parts_org_isolation ON service_request_parts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY service_engineer_schedule_org_isolation ON service_engineer_schedule USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pms_org_isolation ON preventive_maintenance_schedules USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pm_checklists_org_isolation ON pm_checklists USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pm_checklist_items_org_isolation ON pm_checklist_items USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pm_checklist_results_org_isolation ON pm_checklist_results USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY amc_renewals_org_isolation ON amc_renewals USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY amc_invoices_org_isolation ON amc_invoices USING (org_id = current_setting('app.current_org_id')::UUID);

-- ============================================
-- OPERATIONS FUNCTIONS
-- ============================================

-- Get project dashboard data
CREATE OR REPLACE FUNCTION get_project_dashboard(p_org_id UUID, p_project_id UUID DEFAULT NULL)
RETURNS TABLE(
    metric VARCHAR(100),
    value TEXT,
    label VARCHAR(255)
) AS $$
BEGIN
    RETURN QUERY
    SELECT * FROM (
        SELECT 'total_projects'::VARCHAR, COUNT(*)::TEXT, 'Total Projects'::VARCHAR
        FROM projects WHERE org_id = p_org_id AND (p_project_id IS NULL OR id = p_project_id)
        
        UNION ALL
        
        SELECT 'active_projects'::VARCHAR, COUNT(*)::TEXT, 'Active Projects'::VARCHAR
        FROM projects WHERE org_id = p_org_id AND status = 'active' AND (p_project_id IS NULL OR id = p_project_id)
        
        UNION ALL
        
        SELECT 'overdue_tasks'::VARCHAR, COUNT(*)::TEXT, 'Overdue Tasks'::VARCHAR
        FROM project_tasks pt
        JOIN projects p ON p.id = pt.project_id
        WHERE p.org_id = p_org_id
          AND pt.status IN ('todo', 'in_progress', 'in_review')
          AND pt.due_date < CURRENT_DATE
          AND (p_project_id IS NULL OR p.id = p_project_id)
        
        UNION ALL
        
        SELECT 'total_budget'::VARCHAR, COALESCE(SUM(estimated_cost), 0)::TEXT, 'Total Budget'::VARCHAR
        FROM projects WHERE org_id = p_org_id AND (p_project_id IS NULL OR id = p_project_id)
        
        UNION ALL
        
        SELECT 'total_actual_cost'::VARCHAR, COALESCE(SUM(actual_cost), 0)::TEXT, 'Actual Cost'::VARCHAR
        FROM projects WHERE org_id = p_org_id AND (p_project_id IS NULL OR id = p_project_id)
        
        UNION ALL
        
        SELECT 'avg_progress'::VARCHAR, ROUND(COALESCE(AVG(progress_percent), 0), 1)::TEXT, 'Avg Progress %'::VARCHAR
        FROM projects WHERE org_id = p_org_id AND status = 'active' AND (p_project_id IS NULL OR id = p_project_id)
    ) t;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get service contract dashboard
CREATE OR REPLACE FUNCTION get_service_contract_dashboard(p_org_id UUID)
RETURNS TABLE(
    metric VARCHAR(100),
    value TEXT,
    label VARCHAR(255)
) AS $$
BEGIN
    RETURN QUERY
    SELECT * FROM (
        SELECT 'active_contracts'::VARCHAR, COUNT(*)::TEXT, 'Active Contracts'::VARCHAR
        FROM service_contracts WHERE org_id = p_org_id AND status = 'active'
        
        UNION ALL
        
        SELECT 'expiring_30_days'::VARCHAR, COUNT(*)::TEXT, 'Expiring in 30 Days'::VARCHAR
        FROM service_contracts WHERE org_id = p_org_id AND status = 'active' AND end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '30 days'
        
        UNION ALL
        
        SELECT 'open_tickets'::VARCHAR, COUNT(*)::TEXT, 'Open Service Requests'::VARCHAR
        FROM service_requests WHERE org_id = p_org_id AND status IN ('open', 'assigned', 'in_progress', 'on_hold', 'waiting_parts', 'waiting_customer')
        
        UNION ALL
        
        SELECT 'overdue_tickets'::VARCHAR, COUNT(*)::TEXT, 'Overdue Tickets'::VARCHAR
        FROM service_requests WHERE org_id = p_org_id AND status IN ('open', 'assigned', 'in_progress', 'on_hold', 'waiting_parts', 'waiting_customer') AND sla_resolution_due < CURRENT_TIMESTAMP
        
        UNION ALL
        
        SELECT 'pm_due_this_week'::VARCHAR, COUNT(*)::TEXT, 'PM Due This Week'::VARCHAR
        FROM preventive_maintenance_schedules WHERE org_id = p_org_id AND status = 'active' AND next_due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days'
        
        UNION ALL
        
        SELECT 'contract_value'::VARCHAR, COALESCE(SUM(contract_value), 0)::TEXT, 'Total Contract Value'::VARCHAR
        FROM service_contracts WHERE org_id = p_org_id AND status = 'active'
    ) t;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Auto-generate PM service requests
CREATE OR REPLACE FUNCTION generate_pm_service_requests(p_org_id UUID, p_as_of_date DATE DEFAULT CURRENT_DATE)
RETURNS TABLE(
    created_count INT,
    skipped_count INT
) AS $$
DECLARE
    v_pms preventive_maintenance_schedules%ROWTYPE;
    v_sr_id UUID;
    v_sr_no VARCHAR(30);
    v_created INT := 0;
    v_skipped INT := 0;
BEGIN
    FOR v_pms IN 
        SELECT * FROM preventive_maintenance_schedules
        WHERE org_id = p_org_id
          AND status = 'active'
          AND auto_create_sr = true
          AND next_due_date <= p_as_of_date
          AND (end_date IS NULL OR end_date >= p_as_of_date)
    LOOP
        -- Check if SR already exists for this period
        IF EXISTS (
            SELECT 1 FROM service_requests sr
            WHERE sr.org_id = p_org_id
              AND sr.contract_item_id = v_pms.contract_item_id
              AND sr.request_type = 'preventive'
              AND sr.sr_date::DATE = v_pms.next_due_date
        ) THEN
            v_skipped := v_skipped + 1;
        ELSE
            -- Generate SR number
            SELECT 'SR-PM-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('sr_sequence')::TEXT, 4, '0') INTO v_sr_no;
            
            -- Create service request
            INSERT INTO service_requests (
                org_id, sr_no, sr_date, customer_id, contract_id, contract_item_id,
                equipment_serial_no, request_type, priority, status, subject, description,
                assigned_to, sla_response_due, sla_resolution_due, created_by
            )
            SELECT 
                p_org_id, v_sr_no, v_pms.next_due_date,
                sci.customer_id, sci.contract_id, v_pms.contract_item_id,
                sci.equipment_serial_no, 'preventive', v_pms.sr_priority, 'open',
                'Preventive Maintenance: ' || v_pms.schedule_name,
                'Scheduled preventive maintenance for ' || v_pms.schedule_name,
                v_pms.assigned_engineer_id,
                v_pms.next_due_date + INTERVAL '4 hours',
                v_pms.next_due_date + INTERVAL '24 hours',
                (SELECT id FROM users WHERE org_id = p_org_id AND is_super_admin LIMIT 1)
            FROM service_contract_items sci
            WHERE sci.id = v_pms.contract_item_id
            RETURNING id INTO v_sr_id;
            
            -- Create activity log
            INSERT INTO service_request_activities (sr_id, org_id, activity_type, description, performed_by)
            VALUES (v_sr_id, p_org_id, 'created', 'Auto-generated from PM schedule: ' || v_pms.schedule_name, 
                (SELECT id FROM users WHERE org_id = p_org_id AND is_super_admin LIMIT 1));
            
            v_created := v_created + 1;
        END IF;
        
        -- Update next due date
        UPDATE preventive_maintenance_schedules
        SET last_generated_date = v_pms.next_due_date,
            next_due_date = CASE v_pms.frequency_type
                WHEN 'daily' THEN v_pms.next_due_date + (v_pms.frequency_value || ' days')::INTERVAL
                WHEN 'weekly' THEN v_pms.next_due_date + (v_pms.frequency_value || ' weeks')::INTERVAL
                WHEN 'monthly' THEN v_pms.next_due_date + (v_pms.frequency_value || ' months')::INTERVAL
                WHEN 'quarterly' THEN v_pms.next_due_date + (v_pms.frequency_value * 3 || ' months')::INTERVAL
                WHEN 'half_yearly' THEN v_pms.next_due_date + (v_pms.frequency_value * 6 || ' months')::INTERVAL
                WHEN 'yearly' THEN v_pms.next_due_date + (v_pms.frequency_value || ' years')::INTERVAL
                ELSE v_pms.next_due_date + (v_pms.frequency_value || ' months')::INTERVAL
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = v_pms.id;
    END LOOP;
    
    RETURN QUERY SELECT v_created, v_skipped;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create sequence for SR numbers
CREATE SEQUENCE IF NOT EXISTS sr_sequence START 1;

-- Get engineer workload
CREATE OR REPLACE FUNCTION get_engineer_workload(p_org_id UUID, p_from_date DATE, p_to_date DATE)
RETURNS TABLE(
    engineer_id UUID,
    engineer_name VARCHAR(255),
    total_assigned INT,
    open_count INT,
    in_progress_count INT,
    resolved_count INT,
    overdue_count INT,
    avg_resolution_hours DECIMAL(10,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        u.id AS engineer_id,
        u.full_name AS engineer_name,
        COUNT(sr.id) AS total_assigned,
        COUNT(*) FILTER (WHERE sr.status IN ('open', 'assigned')) AS open_count,
        COUNT(*) FILTER (WHERE sr.status = 'in_progress') AS in_progress_count,
        COUNT(*) FILTER (WHERE sr.status = 'resolved') AS resolved_count,
        COUNT(*) FILTER (WHERE sr.status IN ('open', 'assigned', 'in_progress', 'on_hold', 'waiting_parts', 'waiting_customer') AND sr.sla_resolution_due < CURRENT_TIMESTAMP) AS overdue_count,
        ROUND(AVG(EXTRACT(EPOCH FROM (sr.resolved_at - sr.sr_date))/3600)::NUMERIC, 2) AS avg_resolution_hours
    FROM users u
    LEFT JOIN service_requests sr ON sr.assigned_to = u.id
        AND sr.org_id = p_org_id
        AND sr.sr_date::DATE BETWEEN p_from_date AND p_to_date
    WHERE u.org_id = p_org_id
      AND u.status = 'active'
      AND EXISTS (
          SELECT 1 FROM user_roles ur
          JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.name ILIKE '%service%' OR r.name ILIKE '%engineer%' OR r.name ILIKE '%technician%'
      )
    GROUP BY u.id, u.full_name
    ORDER BY total_assigned DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;