-- BusinessOS Manufacturing Module Migration
-- BOM, Production, Quality Control, Job Work

-- ============================================
-- MANUFACTURING TABLES
-- ============================================

-- Bill of Materials (BOM)
CREATE TABLE IF NOT EXISTS bills_of_materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    bom_code VARCHAR(30) NOT NULL,
    bom_name VARCHAR(255) NOT NULL,
    finished_item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    finished_item_qty DECIMAL(15,4) DEFAULT 1,
    unit VARCHAR(20),
    version VARCHAR(20) DEFAULT '1.0',
    revision INT DEFAULT 0,
    status VARCHAR(30) DEFAULT 'draft', -- draft, active, inactive, obsolete
    bom_type VARCHAR(30) DEFAULT 'manufacturing', -- manufacturing, assembly, subcontract, phantom
    effective_from DATE DEFAULT CURRENT_DATE,
    effective_to DATE,
    yield_percent DECIMAL(5,2) DEFAULT 100,
    scrap_percent DECIMAL(5,2) DEFAULT 0,
    routing_id UUID REFERENCES routings(id) ON DELETE SET NULL,
    cost_estimate DECIMAL(15,2) DEFAULT 0,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, bom_code, version)
);

CREATE INDEX IF NOT EXISTS idx_bom_finished_item ON bills_of_materials(org_id, finished_item_id, status);
CREATE INDEX IF NOT EXISTS idx_bom_status ON bills_of_materials(org_id, status);

-- BOM Lines (Components)
CREATE TABLE IF NOT EXISTS bom_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bom_id UUID NOT NULL REFERENCES bills_of_materials(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    quantity DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    scrap_percent DECIMAL(5,2) DEFAULT 0,
    effective_qty DECIMAL(15,4) GENERATED ALWAYS AS (quantity * (1 + scrap_percent/100)) STORED,
    is_phantom BOOLEAN DEFAULT false, -- Phantom BOM (explode in production)
    is_critical BOOLEAN DEFAULT false,
    substitute_group INT DEFAULT 0, -- For substitute items
    operation_no INT DEFAULT 0, -- Which operation this component is used in
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bom_lines_bom ON bom_lines(bom_id, line_no);
CREATE INDEX IF NOT EXISTS idx_bom_lines_item ON bom_lines(org_id, item_id);

-- Routings (Operations/Work Centers)
CREATE TABLE IF NOT EXISTS routings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    routing_code VARCHAR(30) NOT NULL,
    routing_name VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(30) DEFAULT 'active',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, routing_code)
);

-- Routing Operations
CREATE TABLE IF NOT EXISTS routing_operations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    routing_id UUID NOT NULL REFERENCES routings(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    operation_no INT NOT NULL,
    operation_name VARCHAR(255) NOT NULL,
    work_center_id UUID REFERENCES work_centers(id) ON DELETE SET NULL,
    description TEXT,
    setup_time_minutes DECIMAL(10,2) DEFAULT 0, -- Per batch
    run_time_minutes DECIMAL(10,2) DEFAULT 0, -- Per unit
    wait_time_minutes DECIMAL(10,2) DEFAULT 0,
    move_time_minutes DECIMAL(10,2) DEFAULT 0,
    queue_time_minutes DECIMAL(10,2) DEFAULT 0,
    labor_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    machine_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    overhead_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    is_subcontracted BOOLEAN DEFAULT false,
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    subcontract_rate DECIMAL(15,2) DEFAULT 0,
    quality_check_required BOOLEAN DEFAULT false,
    quality_check_type VARCHAR(30), -- inline, final, both
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(routing_id, operation_no)
);

-- Work Centers
CREATE TABLE IF NOT EXISTS work_centers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    wc_code VARCHAR(20) NOT NULL,
    wc_name VARCHAR(100) NOT NULL,
    wc_type VARCHAR(30) DEFAULT 'machine', -- machine, labor, assembly, inspection, subcontract
    description TEXT,
    capacity_per_day DECIMAL(10,2) DEFAULT 8, -- Hours
    efficiency_percent DECIMAL(5,2) DEFAULT 100,
    utilization_percent DECIMAL(5,2) DEFAULT 0,
    labor_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    machine_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    overhead_rate_per_hour DECIMAL(10,2) DEFAULT 0,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    supervisor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    location VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, wc_code)
);

-- Work Center Calendar
CREATE TABLE IF NOT EXISTS work_center_calendar (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    work_center_id UUID NOT NULL REFERENCES work_centers(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    calendar_date DATE NOT NULL,
    shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL,
    available_hours DECIMAL(5,2) DEFAULT 8,
    is_holiday BOOLEAN DEFAULT false,
    holiday_name VARCHAR(100),
    maintenance_hours DECIMAL(5,2) DEFAULT 0,
    UNIQUE(work_center_id, calendar_date)
);

-- Shifts
CREATE TABLE IF NOT EXISTS shifts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    shift_code VARCHAR(20) NOT NULL,
    shift_name VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    break_minutes INT DEFAULT 60,
    working_hours DECIMAL(5,2) GENERATED ALWAYS AS (
        EXTRACT(EPOCH FROM (end_time - start_time))/3600 - break_minutes/60.0
    ) STORED,
    is_active BOOLEAN DEFAULT true,
    UNIQUE(org_id, shift_code)
);

-- Production Orders
CREATE TABLE IF NOT EXISTS production_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    po_no VARCHAR(50) NOT NULL,
    po_date DATE NOT NULL DEFAULT CURRENT_DATE,
    bom_id UUID NOT NULL REFERENCES bills_of_materials(id) ON DELETE RESTRICT,
    finished_item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    planned_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    priority VARCHAR(20) DEFAULT 'normal', -- low, normal, high, urgent
    status VARCHAR(30) DEFAULT 'planned', -- planned, released, in_progress, on_hold, completed, cancelled, closed
    start_date DATE,
    end_date DATE,
    actual_start_date DATE,
    actual_end_date DATE,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL, -- Output warehouse
    sales_order_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    sales_order_line_id UUID REFERENCES sales_order_lines(id) ON DELETE SET NULL,
    reference_type VARCHAR(30), -- so, forecast, stock_replenishment, job_work
    reference_id UUID,
    notes TEXT,
    released_by UUID REFERENCES users(id) ON DELETE SET NULL,
    released_at TIMESTAMP WITH TIME ZONE,
    completed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancellation_reason TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, po_no)
);

CREATE INDEX IF NOT EXISTS idx_prod_orders_status ON production_orders(org_id, status);
CREATE INDEX IF NOT EXISTS idx_prod_orders_dates ON production_orders(org_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_prod_orders_so ON production_orders(org_id, sales_order_id);

-- Production Order Components (Material Requirements)
CREATE TABLE IF NOT EXISTS production_order_components (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    po_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    bom_line_id UUID REFERENCES bom_lines(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    required_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    issued_qty DECIMAL(15,4) DEFAULT 0,
    consumed_qty DECIMAL(15,4) DEFAULT 0,
    returned_qty DECIMAL(15,4) DEFAULT 0,
    scrap_qty DECIMAL(15,4) DEFAULT 0,
    pending_qty DECIMAL(15,4) GENERATED ALWAYS AS (required_qty - issued_qty) STORED,
    unit VARCHAR(20),
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    operation_no INT DEFAULT 0,
    is_backflush BOOLEAN DEFAULT false,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poc_po ON production_order_components(po_id, line_no);
CREATE INDEX IF NOT EXISTS idx_poc_item ON production_order_components(org_id, item_id);

-- Production Order Operations (Work Order Operations)
CREATE TABLE IF NOT EXISTS production_order_operations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    po_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    routing_operation_id UUID NOT NULL REFERENCES routing_operations(id) ON DELETE RESTRICT,
    operation_no INT NOT NULL,
    work_center_id UUID REFERENCES work_centers(id) ON DELETE SET NULL,
    planned_start TIMESTAMP WITH TIME ZONE,
    planned_end TIMESTAMP WITH TIME ZONE,
    actual_start TIMESTAMP WITH TIME ZONE,
    actual_end TIMESTAMP WITH TIME ZONE,
    setup_time_actual DECIMAL(10,2) DEFAULT 0,
    run_time_actual DECIMAL(10,2) DEFAULT 0,
    wait_time_actual DECIMAL(10,2) DEFAULT 0,
    move_time_actual DECIMAL(10,2) DEFAULT 0,
    qty_completed DECIMAL(15,4) DEFAULT 0,
    qty_scrapped DECIMAL(15,4) DEFAULT 0,
    qty_reworked DECIMAL(15,4) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'pending', -- pending, in_progress, completed, skipped
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poo_po ON production_order_operations(po_id, operation_no);
CREATE INDEX IF NOT EXISTS idx_poo_wc ON production_order_operations(work_center_id, status);

-- Production Order Output (Finished Goods)
CREATE TABLE IF NOT EXISTS production_order_output (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    po_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    planned_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    produced_qty DECIMAL(15,4) DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    rework_qty DECIMAL(15,4) DEFAULT 0,
    unit VARCHAR(20),
    quality_status VARCHAR(30) DEFAULT 'pending', -- pending, passed, failed, rework
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Material Issue for Production
CREATE TABLE IF NOT EXISTS production_material_issues (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    mi_no VARCHAR(50) NOT NULL,
    mi_date DATE NOT NULL DEFAULT CURRENT_DATE,
    po_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'draft', -- draft, issued, partial, completed, cancelled
    total_items INT DEFAULT 0,
    total_qty DECIMAL(15,4) DEFAULT 0,
    issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
    issued_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, mi_no)
);

-- Production Material Issue Lines
CREATE TABLE IF NOT EXISTS production_material_issue_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mi_id UUID NOT NULL REFERENCES production_material_issues(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    poc_id UUID REFERENCES production_order_components(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    required_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    issued_qty DECIMAL(15,4) DEFAULT 0,
    unit VARCHAR(20),
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Production Receipt (Finished Goods Receipt)
CREATE TABLE IF NOT EXISTS production_receipts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    pr_no VARCHAR(50) NOT NULL,
    pr_date DATE NOT NULL DEFAULT CURRENT_DATE,
    po_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'draft', -- draft, quality_check, accepted, rejected, completed
    total_qty DECIMAL(15,4) DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    received_by UUID REFERENCES users(id) ON DELETE SET NULL,
    received_at TIMESTAMP WITH TIME ZONE,
    quality_checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    quality_checked_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, pr_no)
);

-- Production Receipt Lines
CREATE TABLE IF NOT EXISTS production_receipt_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pr_id UUID NOT NULL REFERENCES production_receipts(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    po_output_id UUID REFERENCES production_order_output(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    produced_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    rework_qty DECIMAL(15,4) DEFAULT 0,
    unit VARCHAR(20),
    quality_status VARCHAR(30) DEFAULT 'pending',
    quality_remarks TEXT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Scrap / Waste Recording
CREATE TABLE IF NOT EXISTS production_scrap (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    scrap_no VARCHAR(50) NOT NULL,
    scrap_date DATE NOT NULL DEFAULT CURRENT_DATE,
    po_id UUID REFERENCES production_orders(id) ON DELETE SET NULL,
    po_operation_id UUID REFERENCES production_order_operations(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    scrap_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    scrap_type VARCHAR(30) DEFAULT 'process', -- process, setup, material, rework
    scrap_reason VARCHAR(100),
    scrap_category VARCHAR(50), -- reworkable, recyclable, disposable
    estimated_value DECIMAL(15,2) DEFAULT 0,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, scrap_no)
);

-- ============================================
-- QUALITY CONTROL
-- ============================================

-- Quality Inspection Plans
CREATE TABLE IF NOT EXISTS quality_inspection_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    plan_code VARCHAR(30) NOT NULL,
    plan_name VARCHAR(255) NOT NULL,
    inspection_type VARCHAR(30) NOT NULL, -- incoming, in_process, final, outgoing, supplier
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    item_category_id UUID REFERENCES item_categories(id) ON DELETE SET NULL,
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    frequency VARCHAR(30) DEFAULT 'every_batch', -- every_batch, random, periodic, first_article
    sample_size_type VARCHAR(30) DEFAULT 'fixed', -- fixed, percentage, aql
    sample_size_value DECIMAL(10,2) DEFAULT 1,
    aql_level VARCHAR(10), -- 0.65, 1.0, 1.5, 2.5, 4.0, 6.5
    status VARCHAR(30) DEFAULT 'active',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, plan_code)
);

-- Quality Inspection Parameters
CREATE TABLE IF NOT EXISTS quality_inspection_parameters (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_id UUID NOT NULL REFERENCES quality_inspection_plans(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    param_no INT NOT NULL,
    parameter_name VARCHAR(255) NOT NULL,
    parameter_type VARCHAR(30) NOT NULL, -- numeric, attribute, visual, measurement
    uom VARCHAR(20),
    target_value DECIMAL(15,6),
    min_value DECIMAL(15,6),
    max_value DECIMAL(15,6),
    tolerance_plus DECIMAL(15,6),
    tolerance_minus DECIMAL(15,6),
    is_critical BOOLEAN DEFAULT false,
    inspection_method TEXT,
    equipment_required VARCHAR(255),
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Quality Inspections
CREATE TABLE IF NOT EXISTS quality_inspections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    inspection_no VARCHAR(50) NOT NULL,
    inspection_date DATE NOT NULL DEFAULT CURRENT_DATE,
    inspection_type VARCHAR(30) NOT NULL, -- incoming, in_process, final, outgoing
    plan_id UUID REFERENCES quality_inspection_plans(id) ON DELETE SET NULL,
    reference_type VARCHAR(30), -- po, grn, mrn, production_order, dn, sales_return
    reference_id UUID,
    reference_no VARCHAR(50),
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    lot_size INT,
    sample_size INT,
    inspected_qty DECIMAL(15,4),
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    rework_qty DECIMAL(15,4) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'pending', -- pending, in_progress, passed, failed, conditional_pass
    overall_result VARCHAR(20), -- pass, fail, conditional
    inspected_by UUID REFERENCES users(id) ON DELETE SET NULL,
    inspected_at TIMESTAMP WITH TIME ZONE,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, inspection_no)
);

CREATE INDEX IF NOT EXISTS idx_qi_reference ON quality_inspections(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_qi_status ON quality_inspections(org_id, status);
CREATE INDEX IF NOT EXISTS idx_qi_date ON quality_inspections(org_id, inspection_date DESC);

-- Quality Inspection Results
CREATE TABLE IF NOT EXISTS quality_inspection_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    inspection_id UUID NOT NULL REFERENCES quality_inspections(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    parameter_id UUID NOT NULL REFERENCES quality_inspection_parameters(id) ON DELETE RESTRICT,
    param_no INT NOT NULL,
    result_type VARCHAR(30) NOT NULL, -- numeric, attribute, visual
    numeric_value DECIMAL(15,6),
    attribute_result VARCHAR(20), -- pass, fail
    visual_result VARCHAR(50), -- ok, defect_type1, defect_type2
    defect_code VARCHAR(50),
    defect_description TEXT,
    is_within_spec BOOLEAN,
    measured_by UUID REFERENCES users(id) ON DELETE SET NULL,
    measured_at TIMESTAMP WITH TIME ZONE,
    equipment_used VARCHAR(255),
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Non-Conformance Reports (NCR)
CREATE TABLE IF NOT EXISTS non_conformance_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    ncr_no VARCHAR(50) NOT NULL,
    ncr_date DATE NOT NULL DEFAULT CURRENT_DATE,
    source_type VARCHAR(30), -- inspection, customer_complaint, internal_audit, supplier, production
    source_id UUID,
    source_no VARCHAR(50),
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    ncr_type VARCHAR(30) DEFAULT 'product', -- product, process, system, documentation
    severity VARCHAR(20) DEFAULT 'minor', -- critical, major, minor, observation
    description TEXT,
    root_cause TEXT,
    immediate_action TEXT,
    corrective_action TEXT,
    preventive_action TEXT,
    status VARCHAR(30) DEFAULT 'open', -- open, under_investigation, corrective_action, verification, closed, cancelled
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    target_date DATE,
    closed_at TIMESTAMP WITH TIME ZONE,
    closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    effectiveness_check_date DATE,
    effectiveness_result VARCHAR(30), -- effective, not_effective, partial
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, ncr_no)
);

CREATE INDEX IF NOT EXISTS idx_ncr_status ON non_conformance_reports(org_id, status);
CREATE INDEX IF NOT EXISTS idx_ncr_assigned ON non_conformance_reports(org_id, assigned_to, status);

-- ============================================
-- JOB WORK (Subcontracting)
-- ============================================

-- Job Work Orders (Outgoing to vendor)
CREATE TABLE IF NOT EXISTS job_work_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    jwo_no VARCHAR(50) NOT NULL,
    jwo_date DATE NOT NULL DEFAULT CURRENT_DATE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    po_id UUID REFERENCES production_orders(id) ON DELETE SET NULL,
    operation_id UUID REFERENCES routing_operations(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT, -- Input item
    input_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    input_unit VARCHAR(20),
    output_item_id UUID REFERENCES items(id) ON DELETE SET NULL, -- Output item (if different)
    expected_output_qty DECIMAL(15,4) DEFAULT 0,
    output_unit VARCHAR(20),
    job_work_type VARCHAR(30) DEFAULT 'processing', -- processing, heat_treatment, coating, machining, assembly
    rate_type VARCHAR(20) DEFAULT 'per_unit', -- per_unit, per_kg, per_hour, lump_sum
    rate DECIMAL(15,4) DEFAULT 0,
    estimated_amount DECIMAL(15,2) DEFAULT 0,
    tax_type VARCHAR(20) DEFAULT 'intra',
    gst_rate DECIMAL(5,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'draft', -- draft, sent, acknowledged, in_progress, completed, received, closed, cancelled
    expected_completion_date DATE,
    actual_completion_date DATE,
    delivery_address TEXT,
    terms_conditions TEXT,
    notes TEXT,
    sent_at TIMESTAMP WITH TIME ZONE,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, jwo_no)
);

CREATE INDEX IF NOT EXISTS idx_jwo_vendor ON job_work_orders(org_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_jwo_dates ON job_work_orders(org_id, jwo_date DESC);

-- Job Work Order Materials (Issued to vendor)
CREATE TABLE IF NOT EXISTS job_work_materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    jwo_id UUID NOT NULL REFERENCES job_work_orders(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    issued_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    unit VARCHAR(20),
    rate DECIMAL(15,4) DEFAULT 0,
    value DECIMAL(15,2) DEFAULT 0,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    challan_no VARCHAR(50),
    challan_date DATE,
    returned_qty DECIMAL(15,4) DEFAULT 0,
    scrap_qty DECIMAL(15,4) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'issued', -- issued, returned, consumed, scrap
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Job Work Receipt (Received from vendor)
CREATE TABLE IF NOT EXISTS job_work_receipts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    jwr_no VARCHAR(50) NOT NULL,
    jwr_date DATE NOT NULL DEFAULT CURRENT_DATE,
    jwo_id UUID NOT NULL REFERENCES job_work_orders(id) ON DELETE RESTRICT,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'draft', -- draft, quality_check, accepted, partial, rejected
    total_received_qty DECIMAL(15,4) DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    received_by UUID REFERENCES users(id) ON DELETE SET NULL,
    received_at TIMESTAMP WITH TIME ZONE,
    quality_checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    quality_checked_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, jwr_no)
);

-- Job Work Receipt Lines
CREATE TABLE IF NOT EXISTS job_work_receipt_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    jwr_id UUID NOT NULL REFERENCES job_work_receipts(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    line_no INT NOT NULL,
    jwo_material_id UUID REFERENCES job_work_materials(id) ON DELETE SET NULL,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    received_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
    accepted_qty DECIMAL(15,4) DEFAULT 0,
    rejected_qty DECIMAL(15,4) DEFAULT 0,
    unit VARCHAR(20),
    quality_status VARCHAR(30) DEFAULT 'pending',
    warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Job Work Invoices (Vendor bills for job work)
CREATE TABLE IF NOT EXISTS job_work_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    vendor_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    jwo_id UUID REFERENCES job_work_orders(id) ON DELETE SET NULL,
    jwr_id UUID REFERENCES job_work_receipts(id) ON DELETE SET NULL,
    invoice_no VARCHAR(100) NOT NULL,
    invoice_date DATE NOT NULL,
    voucher_id UUID REFERENCES vouchers(id) ON DELETE SET NULL,
    tax_type VARCHAR(20) DEFAULT 'intra',
    status VARCHAR(30) DEFAULT 'pending', -- pending, verified, approved, rejected, paid
    subtotal DECIMAL(15,2) DEFAULT 0,
    cgst_amount DECIMAL(15,2) DEFAULT 0,
    sgst_amount DECIMAL(15,2) DEFAULT 0,
    igst_amount DECIMAL(15,2) DEFAULT 0,
    tds_amount DECIMAL(15,2) DEFAULT 0,
    total_amount DECIMAL(15,2) DEFAULT 0,
    due_date DATE,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, vendor_id, invoice_no)
);

-- ============================================
-- MANUFACTURING RLS POLICIES
-- ============================================

ALTER TABLE bills_of_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE bom_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE routings ENABLE ROW LEVEL SECURITY;
ALTER TABLE routing_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_center_calendar ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_order_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_order_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_order_output ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_material_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_material_issue_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_receipt_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_scrap ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_inspection_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_inspection_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_inspection_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE non_conformance_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_work_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_work_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_work_receipt_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_work_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY bom_org_isolation ON bills_of_materials USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY bom_lines_org_isolation ON bom_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY routings_org_isolation ON routings USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY routing_ops_org_isolation ON routing_operations USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY work_centers_org_isolation ON work_centers USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wc_calendar_org_isolation ON work_center_calendar USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY shifts_org_isolation ON shifts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY prod_orders_org_isolation ON production_orders USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY poc_org_isolation ON production_order_components USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY poo_org_isolation ON production_order_operations USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY po_output_org_isolation ON production_order_output USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pmi_org_isolation ON production_material_issues USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pmi_lines_org_isolation ON production_material_issue_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pr_org_isolation ON production_receipts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY pr_lines_org_isolation ON production_receipt_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY scrap_org_isolation ON production_scrap USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY qip_org_isolation ON quality_inspection_plans USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY qip_params_org_isolation ON quality_inspection_parameters USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY qi_org_isolation ON quality_inspections USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY qi_results_org_isolation ON quality_inspection_results USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY ncr_org_isolation ON non_conformance_reports USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY jwo_org_isolation ON job_work_orders USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY jwm_org_isolation ON job_work_materials USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY jwr_org_isolation ON job_work_receipts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY jwr_lines_org_isolation ON job_work_receipt_lines USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY jwi_org_isolation ON job_work_invoices USING (org_id = current_setting('app.current_org_id')::UUID);

-- ============================================
-- MANUFACTURING FUNCTIONS
-- ============================================

-- Explode BOM for production order
CREATE OR REPLACE FUNCTION explode_bom_for_production(
    p_bom_id UUID,
    p_planned_qty DECIMAL(15,4)
)
RETURNS TABLE(
    line_no INT,
    item_id UUID,
    item_code VARCHAR(50),
    item_name VARCHAR(255),
    unit VARCHAR(20),
    required_qty DECIMAL(15,4),
    scrap_percent DECIMAL(5,2),
    effective_qty DECIMAL(15,4),
    operation_no INT,
    warehouse_id UUID,
    is_phantom BOOLEAN
) AS $$
DECLARE
    v_bom bills_of_materials%ROWTYPE;
    v_factor DECIMAL(15,6);
BEGIN
    SELECT * INTO v_bom FROM bills_of_materials WHERE id = p_bom_id;
    
    IF NOT FOUND THEN
        RETURN;
    END IF;
    
    v_factor := p_planned_qty / v_bom.finished_item_qty;
    
    RETURN QUERY
    SELECT 
        bl.line_no,
        bl.item_id,
        i.item_code,
        i.item_name,
        bl.unit,
        (bl.quantity * v_factor) AS required_qty,
        bl.scrap_percent,
        (bl.effective_qty * v_factor) AS effective_qty,
        bl.operation_no,
        bl.warehouse_id,
        bl.is_phantom
    FROM bom_lines bl
    JOIN items i ON i.id = bl.item_id
    WHERE bl.bom_id = p_bom_id
    ORDER BY bl.line_no;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Release production order (create components and operations)
CREATE OR REPLACE FUNCTION release_production_order(
    p_po_id UUID,
    p_user_id UUID
)
RETURNS TABLE(
    success BOOLEAN,
    message TEXT
) AS $$
DECLARE
    v_po production_orders%ROWTYPE;
    v_component RECORD;
    v_operation RECORD;
BEGIN
    SELECT * INTO v_po FROM production_orders WHERE id = p_po_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'Production Order not found';
    END IF;
    
    IF v_po.status != 'planned' THEN
        RETURN QUERY SELECT false, 'Production Order is not in planned status';
    END IF;
    
    -- Explode BOM and create components
    FOR v_component IN SELECT * FROM explode_bom_for_production(v_po.bom_id, v_po.planned_qty)
    LOOP
        INSERT INTO production_order_components (
            po_id, org_id, line_no, bom_line_id, item_id,
            required_qty, unit, warehouse_id, operation_no
        )
        SELECT 
            p_po_id, v_po.org_id, v_component.line_no,
            bl.id, v_component.item_id,
            v_component.effective_qty, v_component.unit,
            COALESCE(v_component.warehouse_id, v_po.warehouse_id),
            v_component.operation_no
        FROM bom_lines bl
        WHERE bl.bom_id = v_po.bom_id AND bl.line_no = v_component.line_no;
    END LOOP;
    
    -- Create operations from routing
    IF v_po.bom_id IS NOT NULL THEN
        FOR v_operation IN 
            SELECT ro.* FROM routing_operations ro
            JOIN bills_of_materials bm ON bm.routing_id = ro.routing_id
            WHERE bm.id = v_po.bom_id
            ORDER BY ro.operation_no
        LOOP
            INSERT INTO production_order_operations (
                po_id, org_id, routing_operation_id, operation_no,
                work_center_id, planned_start, planned_end, status
            ) VALUES (
                p_po_id, v_po.org_id, v_operation.id, v_operation.operation_no,
                v_operation.work_center_id,
                v_po.start_date + (v_operation.setup_time_minutes + v_operation.run_time_minutes * v_po.planned_qty) * INTERVAL '1 minute',
                v_po.start_date + (v_operation.setup_time_minutes + v_operation.run_time_minutes * v_po.planned_qty + v_operation.wait_time_minutes + v_operation.move_time_minutes) * INTERVAL '1 minute',
                'pending'
            );
        END LOOP;
    END IF;
    
    -- Update PO status
    UPDATE production_orders
    SET status = 'released',
        released_by = p_user_id,
        released_at = CURRENT_TIMESTAMP,
        actual_start_date = CURRENT_DATE,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_po_id;
    
    RETURN QUERY SELECT true, 'Production Order released successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Complete production order operation
CREATE OR REPLACE FUNCTION complete_production_operation(
    p_po_operation_id UUID,
    p_user_id UUID,
    p_qty_completed DECIMAL(15,4),
    p_qty_scrapped DECIMAL(15,4) DEFAULT 0,
    p_setup_time_actual DECIMAL(10,2) DEFAULT 0,
    p_run_time_actual DECIMAL(10,2) DEFAULT 0
)
RETURNS TABLE(
    success BOOLEAN,
    message TEXT
) AS $$
DECLARE
    v_poo production_order_operations%ROWTYPE;
    v_po production_orders%ROWTYPE;
BEGIN
    SELECT * INTO v_poo FROM production_order_operations WHERE id = p_po_operation_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'Production Order Operation not found';
    END IF;
    
    IF v_poo.status = 'completed' THEN
        RETURN QUERY SELECT false, 'Operation already completed';
    END IF;
    
    SELECT * INTO v_po FROM production_orders WHERE id = v_poo.po_id;
    
    -- Update operation
    UPDATE production_order_operations
    SET actual_start = COALESCE(actual_start, CURRENT_TIMESTAMP),
        actual_end = CURRENT_TIMESTAMP,
        setup_time_actual = p_setup_time_actual,
        run_time_actual = p_run_time_actual,
        qty_completed = qty_completed + p_qty_completed,
        qty_scrapped = qty_scrapped + p_qty_scrapped,
        status = CASE 
            WHEN qty_completed + p_qty_completed >= v_po.planned_qty THEN 'completed'
            ELSE 'in_progress'
        END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_po_operation_id;
    
    -- If last operation, update PO output
    IF (SELECT COUNT(*) FROM production_order_operations WHERE po_id = v_poo.po_id AND status != 'completed') = 1 THEN
        UPDATE production_order_output
        SET produced_qty = produced_qty + p_qty_completed,
            accepted_qty = accepted_qty + p_qty_completed - p_qty_scrapped,
            rejected_qty = rejected_qty + p_qty_scrapped,
            updated_at = CURRENT_TIMESTAMP
        WHERE po_id = v_poo.po_id;
    END IF;
    
    RETURN QUERY SELECT true, 'Operation completed successfully';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get production order cost
CREATE OR REPLACE FUNCTION get_production_order_cost(p_po_id UUID)
RETURNS TABLE(
    material_cost DECIMAL(15,2),
    labor_cost DECIMAL(15,2),
    machine_cost DECIMAL(15,2),
    overhead_cost DECIMAL(15,2),
    subcontract_cost DECIMAL(15,2),
    total_cost DECIMAL(15,2),
    cost_per_unit DECIMAL(15,2)
) AS $$
DECLARE
    v_po production_orders%ROWTYPE;
    v_mat_cost DECIMAL(15,2) := 0;
    v_lab_cost DECIMAL(15,2) := 0;
    v_mach_cost DECIMAL(15,2) := 0;
    v_oh_cost DECIMAL(15,2) := 0;
    v_sub_cost DECIMAL(15,2) := 0;
BEGIN
    SELECT * INTO v_po FROM production_orders WHERE id = p_po_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 0;
    END IF;
    
    -- Material cost from issued components
    SELECT COALESCE(SUM(
        pmi_line.issued_qty * i.standard_rate
    ), 0) INTO v_mat_cost
    FROM production_material_issue_lines pmi_line
    JOIN production_material_issues pmi ON pmi.id = pmi_line.mi_id
    JOIN items i ON i.id = pmi_line.item_id
    WHERE pmi.po_id = p_po_id;
    
    -- Labor, machine, overhead from operations
    SELECT 
        COALESCE(SUM(poo.setup_time_actual + poo.run_time_actual) * ro.labor_rate_per_hour / 60, 0),
        COALESCE(SUM(poo.run_time_actual) * ro.machine_rate_per_hour / 60, 0),
        COALESCE(SUM(poo.setup_time_actual + poo.run_time_actual) * ro.overhead_rate_per_hour / 60, 0),
        COALESCE(SUM(CASE WHEN ro.is_subcontracted THEN poo.qty_completed * ro.subcontract_rate ELSE 0 END), 0)
    INTO v_lab_cost, v_mach_cost, v_oh_cost, v_sub_cost
    FROM production_order_operations poo
    JOIN routing_operations ro ON ro.id = poo.routing_operation_id
    WHERE poo.po_id = p_po_id;
    
    RETURN QUERY SELECT 
        v_mat_cost, v_lab_cost, v_mach_cost, v_oh_cost, v_sub_cost,
        v_mat_cost + v_lab_cost + v_mach_cost + v_oh_cost + v_sub_cost,
        CASE WHEN v_po.planned_qty > 0 
            THEN (v_mat_cost + v_lab_cost + v_mach_cost + v_oh_cost + v_sub_cost) / v_po.planned_qty
            ELSE 0 END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get work center load
CREATE OR REPLACE FUNCTION get_work_center_load(
    p_org_id UUID,
    p_from_date DATE,
    p_to_date DATE
)
RETURNS TABLE(
    work_center_id UUID,
    wc_code VARCHAR(20),
    wc_name VARCHAR(100),
    total_planned_hours DECIMAL(10,2),
    total_actual_hours DECIMAL(10,2),
    utilization_percent DECIMAL(5,2),
    available_hours DECIMAL(10,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        wc.id AS work_center_id,
        wc.wc_code,
        wc.wc_name,
        COALESCE(SUM(
            (poo.planned_end - poo.planned_start) * 24
        ), 0) AS total_planned_hours,
        COALESCE(SUM(
            (poo.actual_end - poo.actual_start) * 24
        ), 0) AS total_actual_hours,
        CASE 
            WHEN SUM(wcc.available_hours) > 0 
            THEN ROUND(COALESCE(SUM((poo.actual_end - poo.actual_start) * 24), 0) / SUM(wcc.available_hours) * 100, 2)
            ELSE 0
        END AS utilization_percent,
        COALESCE(SUM(wcc.available_hours), 0) AS available_hours
    FROM work_centers wc
    LEFT JOIN work_center_calendar wcc ON wcc.work_center_id = wc.id
        AND wcc.calendar_date BETWEEN p_from_date AND p_to_date
        AND wcc.is_holiday = false
    LEFT JOIN production_order_operations poo ON poo.work_center_id = wc.id
        AND poo.planned_start::DATE BETWEEN p_from_date AND p_to_date
    WHERE wc.org_id = p_org_id
      AND wc.is_active = true
    GROUP BY wc.id, wc.wc_code, wc.wc_name
    ORDER BY utilization_percent DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;