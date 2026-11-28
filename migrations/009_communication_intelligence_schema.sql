-- BusinessOS Communication & Intelligence Module Migration
-- WhatsApp Integration, Notifications, AI Assistant, Reports, Business Analytics

-- ============================================
-- COMMUNICATION TABLES
-- ============================================

-- WhatsApp Business Account Configuration
CREATE TABLE IF NOT EXISTS whatsapp_business_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    account_name VARCHAR(100) NOT NULL,
    phone_number_id VARCHAR(100) NOT NULL,
    business_account_id VARCHAR(100) NOT NULL,
    access_token TEXT NOT NULL, -- Encrypted
    app_id VARCHAR(100),
    app_secret TEXT, -- Encrypted
    webhook_verify_token VARCHAR(255),
    webhook_url VARCHAR(500),
    is_active BOOLEAN DEFAULT true,
    is_default BOOLEAN DEFAULT false,
    template_namespace VARCHAR(100),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, phone_number_id)
);

-- WhatsApp Templates
CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    waba_id UUID NOT NULL REFERENCES whatsapp_business_accounts(id) ON DELETE CASCADE,
    template_name VARCHAR(100) NOT NULL,
    template_namespace VARCHAR(100),
    language VARCHAR(10) DEFAULT 'en',
    category VARCHAR(30) DEFAULT 'utility', -- utility, marketing, authentication
    status VARCHAR(30) DEFAULT 'pending', -- pending, approved, rejected, disabled
    components JSONB NOT NULL, -- Header, Body, Footer, Buttons
    template_id VARCHAR(100), -- Meta template ID
    rejected_reason TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, template_name, language)
);

-- WhatsApp Messages (Outbound/Inbound)
CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    waba_id UUID NOT NULL REFERENCES whatsapp_business_accounts(id) ON DELETE CASCADE,
    message_id VARCHAR(100) NOT NULL, -- Meta message ID
    contact_wa_id VARCHAR(50) NOT NULL, -- WhatsApp user phone number
    contact_name VARCHAR(255),
    direction VARCHAR(10) NOT NULL, -- inbound, outbound
    message_type VARCHAR(30) NOT NULL, -- text, image, document, audio, video, location, contacts, template, interactive
    template_id UUID REFERENCES whatsapp_templates(id) ON DELETE SET NULL,
    template_params JSONB, -- For template messages
    text_body TEXT,
    media_url VARCHAR(500),
    media_mime_type VARCHAR(100),
    media_size BIGINT,
    media_caption TEXT,
    interactive_data JSONB, -- For interactive messages (buttons, lists)
    status VARCHAR(30) DEFAULT 'sent', -- sent, delivered, read, failed, deleted
    status_timestamp TIMESTAMP WITH TIME ZONE,
    error_code VARCHAR(50),
    error_message TEXT,
    conversation_id UUID, -- Group related messages
    reference_type VARCHAR(30), -- linked entity: sr, po, invoice, payment, lead
    reference_id UUID,
    sent_by UUID REFERENCES users(id) ON DELETE SET NULL,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    delivered_at TIMESTAMP WITH TIME ZONE,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_wm_contact ON whatsapp_messages(org_id, contact_wa_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_wm_reference ON whatsapp_messages(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_wm_status ON whatsapp_messages(org_id, status);
CREATE INDEX IF NOT EXISTS idx_wm_conversation ON whatsapp_messages(conversation_id);

-- WhatsApp Contacts
CREATE TABLE IF NOT EXISTS whatsapp_contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    wa_id VARCHAR(50) NOT NULL, -- Phone number in international format
    display_name VARCHAR(255),
    profile_picture_url VARCHAR(500),
    is_business BOOLEAN DEFAULT false,
    business_name VARCHAR(255),
    business_description TEXT,
    business_category VARCHAR(100),
    business_email VARCHAR(255),
    business_website VARCHAR(500),
    business_address TEXT,
    linked_customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    linked_vendor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    linked_lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
    linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    opt_in_status VARCHAR(20) DEFAULT 'unknown', -- opted_in, opted_out, unknown
    opt_in_timestamp TIMESTAMP WITH TIME ZONE,
    tags JSONB DEFAULT '[]',
    last_message_at TIMESTAMP WITH TIME ZONE,
    message_count INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, wa_id)
);

-- WhatsApp Campaigns
CREATE TABLE IF NOT EXISTS whatsapp_campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    waba_id UUID NOT NULL REFERENCES whatsapp_business_accounts(id) ON DELETE CASCADE,
    campaign_name VARCHAR(255) NOT NULL,
    template_id UUID NOT NULL REFERENCES whatsapp_templates(id) ON DELETE RESTRICT,
    audience_type VARCHAR(30) DEFAULT 'contact_list', -- contact_list, segment, all_customers, all_vendors, all_leads
    audience_filter JSONB DEFAULT '{}', -- Filter criteria
    contact_list JSONB DEFAULT '[]', -- Explicit list of wa_ids
    scheduled_at TIMESTAMP WITH TIME ZONE,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(30) DEFAULT 'draft', -- draft, scheduled, sending, sent, paused, cancelled, failed
    total_recipients INT DEFAULT 0,
    sent_count INT DEFAULT 0,
    delivered_count INT DEFAULT 0,
    read_count INT DEFAULT 0,
    failed_count INT DEFAULT 0,
    opt_out_count INT DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- WhatsApp Campaign Recipients
CREATE TABLE IF NOT EXISTS whatsapp_campaign_recipients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL REFERENCES whatsapp_campaigns(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    contact_wa_id VARCHAR(50) NOT NULL,
    template_params JSONB,
    status VARCHAR(30) DEFAULT 'pending', -- pending, sent, delivered, read, failed, opted_out
    message_id VARCHAR(100),
    sent_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    read_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Notifications (In-app, Email, SMS, Push, WhatsApp)
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = broadcast to all/org
    vendor_user_id UUID REFERENCES vendor_portal_users(id) ON DELETE CASCADE, -- For vendor portal
    type VARCHAR(50) NOT NULL, -- info, success, warning, error, approval_required, reminder, alert, system
    title VARCHAR(255) NOT NULL,
    message TEXT,
    resource_type VARCHAR(100), -- purchase_order, invoice, service_request, lead, etc.
    resource_id UUID,
    resource_code VARCHAR(100),
    action_url VARCHAR(500),
    action_label VARCHAR(50),
    priority INT DEFAULT 0, -- -1 low, 0 normal, 1 high, 2 critical
    channels JSONB DEFAULT '["in_app"]', -- in_app, email, sms, push, whatsapp
    email_sent BOOLEAN DEFAULT false,
    sms_sent BOOLEAN DEFAULT false,
    push_sent BOOLEAN DEFAULT false,
    whatsapp_sent BOOLEAN DEFAULT false,
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMP WITH TIME ZONE,
    is_archived BOOLEAN DEFAULT false,
    expires_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(org_id, user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_vendor ON notifications(org_id, vendor_user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_resource ON notifications(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_notifications_expires ON notifications(expires_at) WHERE expires_at IS NOT NULL;

-- Notification Preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_type VARCHAR(50) NOT NULL, -- matches notifications.type
    in_app_enabled BOOLEAN DEFAULT true,
    email_enabled BOOLEAN DEFAULT true,
    sms_enabled BOOLEAN DEFAULT false,
    push_enabled BOOLEAN DEFAULT true,
    whatsapp_enabled BOOLEAN DEFAULT false,
    digest_frequency VARCHAR(20) DEFAULT 'immediate', -- immediate, hourly, daily, weekly, never
    quiet_hours_start TIME, -- e.g., '22:00'
    quiet_hours_end TIME, -- e.g., '08:00'
    timezone VARCHAR(50) DEFAULT 'Asia/Kolkata',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, user_id, notification_type)
);

-- Email Templates
CREATE TABLE IF NOT EXISTS email_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    template_code VARCHAR(50) NOT NULL,
    template_name VARCHAR(255) NOT NULL,
    subject VARCHAR(500) NOT NULL,
    html_body TEXT NOT NULL,
    text_body TEXT,
    variables JSONB DEFAULT '[]', -- [{name, description, example, required}]
    category VARCHAR(50), -- transactional, marketing, notification, system
    is_active BOOLEAN DEFAULT true,
    is_system BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, template_code)
);

-- Email Queue
CREATE TABLE IF NOT EXISTS email_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    template_id UUID REFERENCES email_templates(id) ON DELETE SET NULL,
    to_email VARCHAR(255) NOT NULL,
    to_name VARCHAR(255),
    cc_emails JSONB DEFAULT '[]',
    bcc_emails JSONB DEFAULT '[]',
    subject VARCHAR(500) NOT NULL,
    html_body TEXT,
    text_body TEXT,
    attachments JSONB DEFAULT '[]', -- [{file_name, file_path, mime_type}]
    priority INT DEFAULT 0,
    status VARCHAR(30) DEFAULT 'pending', -- pending, sending, sent, failed, cancelled
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 3,
    last_error TEXT,
    scheduled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_queue_status ON email_queue(org_id, status, scheduled_at);

-- SMS Queue
CREATE TABLE IF NOT EXISTS sms_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    to_phone VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    template_id UUID, -- Reference to SMS template if any
    priority INT DEFAULT 0,
    status VARCHAR(30) DEFAULT 'pending', -- pending, sending, sent, failed, cancelled
    attempts INT DEFAULT 0,
    max_attempts INT DEFAULT 3,
    provider VARCHAR(50), -- twilio, msg91, gupshup, etc.
    provider_message_id VARCHAR(100),
    last_error TEXT,
    scheduled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sms_queue_status ON sms_queue(org_id, status, scheduled_at);

-- ============================================
-- INTELLIGENCE TABLES
-- ============================================

-- AI Assistant Conversations
CREATE TABLE IF NOT EXISTS ai_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id VARCHAR(100) NOT NULL,
    title VARCHAR(255),
    model VARCHAR(50) DEFAULT 'gpt-4', -- gpt-4, gpt-3.5-turbo, claude, etc.
    system_prompt TEXT,
    context JSONB DEFAULT '{}', -- Current context: module, entity, filters
    total_tokens INT DEFAULT 0,
    total_cost DECIMAL(10,6) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'active', -- active, archived, deleted
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_conv_user ON ai_conversations(org_id, user_id, updated_at DESC);

-- AI Assistant Messages
CREATE TABLE IF NOT EXISTS ai_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL, -- user, assistant, system, function
    content TEXT NOT NULL,
    function_call JSONB, -- For function calling
    function_result JSONB,
    tokens_used INT DEFAULT 0,
    cost DECIMAL(10,6) DEFAULT 0,
    model VARCHAR(50),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id, created_at);

-- AI Assistant Tools/Functions
CREATE TABLE IF NOT EXISTS ai_tools (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    tool_name VARCHAR(100) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    function_schema JSONB NOT NULL, -- OpenAI function schema
    handler_type VARCHAR(30) DEFAULT 'api', -- api, sql, python, workflow
    handler_config JSONB DEFAULT '{}', -- API endpoint, SQL query, etc.
    required_permissions JSONB DEFAULT '[]', -- Permissions needed to use this tool
    is_active BOOLEAN DEFAULT true,
    is_system BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, tool_name)
);

-- Reports
CREATE TABLE IF NOT EXISTS reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    report_code VARCHAR(50) NOT NULL,
    report_name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50), -- financial, inventory, sales, procurement, manufacturing, service, hr, custom
    report_type VARCHAR(30) DEFAULT 'tabular', -- tabular, pivot, chart, dashboard, document
    data_source VARCHAR(100) NOT NULL, -- SQL query, function name, API endpoint
    parameters JSONB DEFAULT '[]', -- [{name, type, label, required, default, options}]
    columns JSONB DEFAULT '[]', -- Column definitions for tabular
    chart_config JSONB, -- For chart reports
    filters JSONB DEFAULT '[]', -- Default filters
    sorting JSONB DEFAULT '[]', -- Default sorting
    grouping JSONB DEFAULT '[]', -- Group by fields
    formatting JSONB DEFAULT '{}', -- Number formats, date formats, conditional formatting
    permissions JSONB DEFAULT '[]', -- Required permissions
    is_scheduled BOOLEAN DEFAULT false,
    schedule_cron VARCHAR(100), -- Cron expression
    schedule_recipients JSONB DEFAULT '[]', -- [{email, format: pdf/excel/csv}]
    is_active BOOLEAN DEFAULT true,
    is_system BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, report_code)
);

-- Report Executions
CREATE TABLE IF NOT EXISTS report_executions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    executed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    parameters JSONB DEFAULT '{}',
    status VARCHAR(30) DEFAULT 'running', -- running, completed, failed, cancelled
    row_count INT DEFAULT 0,
    execution_time_ms INT,
    file_path VARCHAR(500), -- Generated file (PDF, Excel, CSV)
    file_size BIGINT,
    file_format VARCHAR(20), -- pdf, xlsx, csv, json
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_re_exec_report ON report_executions(org_id, report_id, started_at DESC);

-- Dashboards
CREATE TABLE IF NOT EXISTS dashboards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    dashboard_code VARCHAR(50) NOT NULL,
    dashboard_name VARCHAR(255) NOT NULL,
    description TEXT,
    layout JSONB NOT NULL, -- Grid layout with widgets
    is_default BOOLEAN DEFAULT false,
    is_public BOOLEAN DEFAULT false, -- Visible to all users in org
    allowed_roles JSONB DEFAULT '[]', -- Role IDs that can view
    allowed_users JSONB DEFAULT '[]', -- User IDs that can view
    refresh_interval INT DEFAULT 300, -- Seconds
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, dashboard_code)
);

-- Dashboard Widgets
CREATE TABLE IF NOT EXISTS dashboard_widgets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dashboard_id UUID NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    widget_type VARCHAR(50) NOT NULL, -- kpi, chart, table, gauge, progress, text, iframe, custom
    title VARCHAR(255),
    data_source VARCHAR(100), -- SQL, function, API, static
    query_config JSONB DEFAULT '{}', -- Parameters for data source
    chart_config JSONB, -- Chart.js / ECharts config
    display_config JSONB DEFAULT '{}', -- Colors, formatting, thresholds
    position JSONB NOT NULL, -- {x, y, w, h} for grid layout
    refresh_interval INT, -- Override dashboard default
    cache_ttl INT DEFAULT 60, -- Cache time in seconds
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Business Analytics - KPI Definitions
CREATE TABLE IF NOT EXISTS kpi_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kpi_code VARCHAR(50) NOT NULL,
    kpi_name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50), -- financial, operational, sales, procurement, inventory, manufacturing, service, hr
    formula TEXT NOT NULL, -- SQL expression or function call
    unit VARCHAR(50), -- currency, percentage, count, days, hours
    target_value DECIMAL(15,4),
    target_direction VARCHAR(20) DEFAULT 'higher', -- higher, lower, target
    warning_threshold DECIMAL(15,4),
    critical_threshold DECIMAL(15,4),
    frequency VARCHAR(20) DEFAULT 'daily', -- realtime, hourly, daily, weekly, monthly
    calculation_function VARCHAR(100), -- PostgreSQL function name
    parameters JSONB DEFAULT '{}',
    chart_type VARCHAR(30) DEFAULT 'line', -- line, bar, area, gauge, number
    color_scheme VARCHAR(30) DEFAULT 'blue',
    is_active BOOLEAN DEFAULT true,
    is_system BOOLEAN DEFAULT false,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, kpi_code)
);

-- KPI Values (Historical)
CREATE TABLE IF NOT EXISTS kpi_values (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kpi_id UUID NOT NULL REFERENCES kpi_definitions(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    value DECIMAL(15,4) NOT NULL,
    target_value DECIMAL(15,4),
    status VARCHAR(20) DEFAULT 'on_track', -- on_track, warning, critical, no_target
    metadata JSONB DEFAULT '{}',
    calculated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(kpi_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_kpi_values_kpi_period ON kpi_values(kpi_id, period_start DESC);

-- Analytics Events (For funnel analysis, user behavior)
CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    session_id VARCHAR(100),
    event_name VARCHAR(100) NOT NULL,
    event_category VARCHAR(50), -- navigation, action, transaction, error, engagement
    properties JSONB DEFAULT '{}',
    page_url VARCHAR(500),
    referrer_url VARCHAR(500),
    device_type VARCHAR(30), -- desktop, mobile, tablet
    browser VARCHAR(50),
    os VARCHAR(50),
    country VARCHAR(2),
    region VARCHAR(100),
    city VARCHAR(100),
    ip_address INET,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ae_org_event_time ON analytics_events(org_id, event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ae_user_session ON analytics_events(user_id, session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ae_category ON analytics_events(org_id, event_category, created_at DESC);

-- Data Export Jobs
CREATE TABLE IF NOT EXISTS data_export_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    export_type VARCHAR(50) NOT NULL, -- report, table, custom_query, backup
    resource_type VARCHAR(100), -- Table name or report ID
    resource_id UUID,
    filters JSONB DEFAULT '{}',
    columns JSONB DEFAULT '[]',
    format VARCHAR(20) DEFAULT 'xlsx', -- xlsx, csv, pdf, json
    status VARCHAR(30) DEFAULT 'pending', -- pending, processing, completed, failed
    file_path VARCHAR(500),
    file_size BIGINT,
    row_count INT DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- COMMUNICATION & INTELLIGENCE RLS POLICIES
-- ============================================

ALTER TABLE whatsapp_business_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_tools ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE dashboard_widgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_export_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY waba_org_isolation ON whatsapp_business_accounts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wa_templates_org_isolation ON whatsapp_templates USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wa_messages_org_isolation ON whatsapp_messages USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wa_contacts_org_isolation ON whatsapp_contacts USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wa_campaigns_org_isolation ON whatsapp_campaigns USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY wa_campaign_recipients_org_isolation ON whatsapp_campaign_recipients USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY notifications_org_isolation ON notifications USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY notif_prefs_org_isolation ON notification_preferences USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY email_templates_org_isolation ON email_templates USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY email_queue_org_isolation ON email_queue USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY sms_queue_org_isolation ON sms_queue USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY ai_conv_org_isolation ON ai_conversations USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY ai_msg_org_isolation ON ai_messages USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY ai_tools_org_isolation ON ai_tools USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY reports_org_isolation ON reports USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY report_exec_org_isolation ON report_executions USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY dashboards_org_isolation ON dashboards USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY dash_widgets_org_isolation ON dashboard_widgets USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY kpi_def_org_isolation ON kpi_definitions USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY kpi_values_org_isolation ON kpi_values USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY analytics_events_org_isolation ON analytics_events USING (org_id = current_setting('app.current_org_id')::UUID);
CREATE POLICY data_export_org_isolation ON data_export_jobs USING (org_id = current_setting('app.current_org_id')::UUID);

-- ============================================
-- COMMUNICATION & INTELLIGENCE FUNCTIONS
-- ============================================

-- Send WhatsApp message
CREATE OR REPLACE FUNCTION send_whatsapp_message(
    p_org_id UUID,
    p_waba_id UUID,
    p_contact_wa_id VARCHAR(50),
    p_message_type VARCHAR(30),
    p_text_body TEXT DEFAULT NULL,
    p_template_id UUID DEFAULT NULL,
    p_template_params JSONB DEFAULT NULL,
    p_media_url VARCHAR(500) DEFAULT NULL,
    p_media_caption TEXT DEFAULT NULL,
    p_interactive_data JSONB DEFAULT NULL,
    p_reference_type VARCHAR(30) DEFAULT NULL,
    p_reference_id UUID DEFAULT NULL,
    p_sent_by UUID DEFAULT NULL
)
RETURNS TABLE(
    success BOOLEAN,
    message_id VARCHAR(100),
    error TEXT
) AS $$
DECLARE
    v_waba whatsapp_business_accounts%ROWTYPE;
    v_message_id VARCHAR(100);
BEGIN
    SELECT * INTO v_waba FROM whatsapp_business_accounts WHERE id = p_waba_id AND org_id = p_org_id AND is_active = true;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL, 'WhatsApp Business Account not found or inactive';
    END IF;
    
    -- This would call the WhatsApp Business API
    -- For now, we create a record and return a mock message ID
    v_message_id := 'wamid.' || encode(gen_random_bytes(16), 'hex');
    
    INSERT INTO whatsapp_messages (
        org_id, waba_id, message_id, contact_wa_id, direction, message_type,
        template_id, template_params, text_body, media_url, media_caption,
        interactive_data, status, reference_type, reference_id, sent_by
    ) VALUES (
        p_org_id, p_waba_id, v_message_id, p_contact_wa_id, 'outbound', p_message_type,
        p_template_id, p_template_params, p_text_body, p_media_url, p_media_caption,
        p_interactive_data, 'sent', p_reference_type, p_reference_id, p_sent_by
    );
    
    -- Update contact last message time
    UPDATE whatsapp_contacts
    SET last_message_at = CURRENT_TIMESTAMP, message_count = message_count + 1
    WHERE org_id = p_org_id AND wa_id = p_contact_wa_id;
    
    RETURN QUERY SELECT true, v_message_id, NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create notification
CREATE OR REPLACE FUNCTION create_notification(
    p_org_id UUID,
    p_user_id UUID DEFAULT NULL,
    p_vendor_user_id UUID DEFAULT NULL,
    p_type VARCHAR(50),
    p_title VARCHAR(255),
    p_message TEXT,
    p_resource_type VARCHAR(100) DEFAULT NULL,
    p_resource_id UUID DEFAULT NULL,
    p_resource_code VARCHAR(100) DEFAULT NULL,
    p_action_url VARCHAR(500) DEFAULT NULL,
    p_action_label VARCHAR(50) DEFAULT NULL,
    p_priority INT DEFAULT 0,
    p_channels JSONB DEFAULT '["in_app"]',
    p_expires_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_metadata JSONB DEFAULT '{}'
)
RETURNS TABLE(
    notification_id UUID
) AS $$
BEGIN
    INSERT INTO notifications (
        org_id, user_id, vendor_user_id, type, title, message,
        resource_type, resource_id, resource_code,
        action_url, action_label, priority, channels, expires_at, metadata
    ) VALUES (
        p_org_id, p_user_id, p_vendor_user_id, p_type, p_title, p_message,
        p_resource_type, p_resource_id, p_resource_code,
        p_action_url, p_action_label, p_priority, p_channels, p_expires_at, p_metadata
    ) RETURNING id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Broadcast notification to users with permission
CREATE OR REPLACE FUNCTION broadcast_notification(
    p_org_id UUID,
    p_permission_resource VARCHAR(100),
    p_permission_action VARCHAR(50),
    p_type VARCHAR(50),
    p_title VARCHAR(255),
    p_message TEXT,
    p_resource_type VARCHAR(100) DEFAULT NULL,
    p_resource_id UUID DEFAULT NULL,
    p_resource_code VARCHAR(100) DEFAULT NULL,
    p_action_url VARCHAR(500) DEFAULT NULL,
    p_action_label VARCHAR(50) DEFAULT NULL,
    p_priority INT DEFAULT 0,
    p_channels JSONB DEFAULT '["in_app"]'
)
RETURNS TABLE(
    created_count INT
) AS $$
DECLARE
    v_count INT := 0;
    v_user_id UUID;
BEGIN
    FOR v_user_id IN
        SELECT DISTINCT u.id FROM users u
        JOIN user_roles ur ON ur.user_id = u.id
        JOIN permissions p ON p.role_id = ur.role_id
        WHERE u.org_id = p_org_id
          AND u.status = 'active'
          AND p.resource = p_permission_resource
          AND p.action = p_permission_action
    LOOP
        INSERT INTO notifications (org_id, user_id, type, title, message, resource_type, resource_id, resource_code, action_url, action_label, priority, channels)
        VALUES (p_org_id, v_user_id, p_type, p_title, p_message, p_resource_type, p_resource_id, p_resource_code, p_action_url, p_action_label, p_priority, p_channels);
        v_count := v_count + 1;
    END LOOP;
    
    RETURN QUERY SELECT v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get unread notification count
CREATE OR REPLACE FUNCTION get_unread_notification_count(p_org_id UUID, p_user_id UUID)
RETURNS TABLE(
    total INT,
    by_type JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(*)::INT AS total,
        jsonb_object_agg(type, cnt) AS by_type
    FROM (
        SELECT type, COUNT(*) AS cnt
        FROM notifications
        WHERE org_id = p_org_id
          AND user_id = p_user_id
          AND is_read = false
          AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        GROUP BY type
    ) t;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Mark notifications as read
CREATE OR REPLACE FUNCTION mark_notifications_read(p_org_id UUID, p_user_id UUID, p_notification_ids UUID[] DEFAULT NULL)
RETURNS TABLE(
    updated_count INT
) AS $$
BEGIN
    IF p_notification_ids IS NOT NULL THEN
        UPDATE notifications
        SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE org_id = p_org_id AND user_id = p_user_id AND id = ANY(p_notification_ids) AND is_read = false;
    ELSE
        UPDATE notifications
        SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE org_id = p_org_id AND user_id = p_user_id AND is_read = false;
    END IF;
    
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN QUERY SELECT v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Calculate KPI value
CREATE OR REPLACE FUNCTION calculate_kpi(p_kpi_id UUID, p_period_start DATE, p_period_end DATE)
RETURNS TABLE(
    value DECIMAL(15,4),
    status VARCHAR(20)
) AS $$
DECLARE
    v_kpi kpi_definitions%ROWTYPE;
    v_value DECIMAL(15,4);
    v_status VARCHAR(20);
BEGIN
    SELECT * INTO v_kpi FROM kpi_definitions WHERE id = p_kpi_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 'error';
    END IF;
    
    -- Execute the calculation function
    IF v_kpi.calculation_function IS NOT NULL THEN
        EXECUTE format('SELECT %s($1, $2, $3)', v_kpi.calculation_function)
        INTO v_value
        USING v_kpi.org_id, p_period_start, p_period_end;
    ELSE
        -- Execute formula as SQL
        EXECUTE v_kpi.formula INTO v_value;
    END IF;
    
    -- Determine status
    IF v_kpi.target_value IS NOT NULL THEN
        IF v_kpi.target_direction = 'higher' THEN
            IF v_value >= v_kpi.target_value THEN v_status := 'on_track';
            ELSIF v_kpi.warning_threshold IS NOT NULL AND v_value < v_kpi.warning_threshold THEN v_status := 'warning';
            ELSIF v_kpi.critical_threshold IS NOT NULL AND v_value < v_kpi.critical_threshold THEN v_status := 'critical';
            ELSE v_status := 'at_risk';
            END IF;
        ELSE
            IF v_value <= v_kpi.target_value THEN v_status := 'on_track';
            ELSIF v_kpi.warning_threshold IS NOT NULL AND v_value > v_kpi.warning_threshold THEN v_status := 'warning';
            ELSIF v_kpi.critical_threshold IS NOT NULL AND v_value > v_kpi.critical_threshold THEN v_status := 'critical';
            ELSE v_status := 'at_risk';
            END IF;
        END IF;
    ELSE
        v_status := 'no_target';
    END IF;
    
    -- Store the value
    INSERT INTO kpi_values (org_id, kpi_id, period_start, period_end, value, target_value, status)
    VALUES (v_kpi.org_id, p_kpi_id, p_period_start, p_period_end, v_value, v_kpi.target_value, v_status)
    ON CONFLICT (kpi_id, period_start, period_end) DO UPDATE SET
        value = EXCLUDED.value,
        target_value = EXCLUDED.target_value,
        status = EXCLUDED.status,
        calculated_at = CURRENT_TIMESTAMP;
    
    RETURN QUERY SELECT v_value, v_status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Refresh all KPIs for a period
CREATE OR REPLACE FUNCTION refresh_kpis(p_org_id UUID, p_period_start DATE, p_period_end DATE)
RETURNS TABLE(
    kpi_id UUID,
    kpi_name VARCHAR(255),
    value DECIMAL(15,4),
    status VARCHAR(20)
) AS $$
DECLARE
    v_kpi kpi_definitions%ROWTYPE;
BEGIN
    FOR v_kpi IN SELECT * FROM kpi_definitions WHERE org_id = p_org_id AND is_active = true
    LOOP
        RETURN QUERY
        SELECT v_kpi.id, v_kpi.kpi_name, cv.value, cv.status
        FROM calculate_kpi(v_kpi.id, p_period_start, p_period_end) cv;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Execute report
CREATE OR REPLACE FUNCTION execute_report(
    p_report_id UUID,
    p_user_id UUID,
    p_parameters JSONB DEFAULT '{}',
    p_format VARCHAR(20) DEFAULT 'json' -- json, csv, xlsx, pdf
)
RETURNS TABLE(
    execution_id UUID,
    status VARCHAR(30),
    row_count INT,
    data JSONB,
    file_path VARCHAR(500),
    error_message TEXT
) AS $$
DECLARE
    v_report reports%ROWTYPE;
    v_execution_id UUID;
    v_start_time TIMESTAMP WITH TIME ZONE := CURRENT_TIMESTAMP;
    v_row_count INT := 0;
    v_data JSONB;
    v_file_path VARCHAR(500);
    v_error TEXT;
BEGIN
    SELECT * INTO v_report FROM reports WHERE id = p_report_id;
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL, 'failed', 0, NULL, NULL, 'Report not found';
    END IF;
    
    -- Create execution record
    INSERT INTO report_executions (org_id, report_id, executed_by, parameters, status, started_at)
    VALUES (v_report.org_id, p_report_id, p_user_id, p_parameters, 'running', v_start_time)
    RETURNING id INTO v_execution_id;
    
    BEGIN
        -- Execute the data source (SQL query or function)
        IF v_report.data_source LIKE 'SELECT%' OR v_report.data_source LIKE 'WITH%' THEN
            -- Direct SQL query with parameters
            EXECUTE v_report.data_source INTO v_data USING p_parameters;
        ELSE
            -- Assume it's a function name
            EXECUTE format('SELECT * FROM %s($1)', v_report.data_source) INTO v_data USING p_parameters;
        END IF;
        
        v_row_count := jsonb_array_length(v_data);
        
        -- Generate file if needed
        IF p_format IN ('csv', 'xlsx', 'pdf') THEN
            -- This would be handled by application layer
            v_file_path := '/exports/' || v_execution_id || '.' || p_format;
        END IF;
        
        UPDATE report_executions
        SET status = 'completed', row_count = v_row_count, file_path = v_file_path,
            execution_time_ms = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - v_start_time)) * 1000,
            completed_at = CURRENT_TIMESTAMP
        WHERE id = v_execution_id;
        
        RETURN QUERY SELECT v_execution_id, 'completed', v_row_count, v_data, v_file_path, NULL;
        
    EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
        UPDATE report_executions
        SET status = 'failed', error_message = v_error,
            execution_time_ms = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - v_start_time)) * 1000,
            completed_at = CURRENT_TIMESTAMP
        WHERE id = v_execution_id;
        
        RETURN QUERY SELECT v_execution_id, 'failed', 0, NULL, NULL, v_error;
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Track analytics event
CREATE OR REPLACE FUNCTION track_analytics_event(
    p_org_id UUID,
    p_event_name VARCHAR(100),
    p_event_category VARCHAR(50) DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_session_id VARCHAR(100) DEFAULT NULL,
    p_properties JSONB DEFAULT '{}',
    p_page_url VARCHAR(500) DEFAULT NULL,
    p_referrer_url VARCHAR(500) DEFAULT NULL,
    p_device_type VARCHAR(30) DEFAULT NULL,
    p_browser VARCHAR(50) DEFAULT NULL,
    p_os VARCHAR(50) DEFAULT NULL,
    p_ip_address INET DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    INSERT INTO analytics_events (
        org_id, user_id, session_id, event_name, event_category,
        properties, page_url, referrer_url, device_type, browser, os, ip_address
    ) VALUES (
        p_org_id, p_user_id, p_session_id, p_event_name, p_event_category,
        p_properties, p_page_url, p_referrer_url, p_device_type, p_browser, p_os, p_ip_address
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;