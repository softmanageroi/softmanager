-- BusinessOS Audit Logs & Compliance Migration
-- Comprehensive audit trail for all critical operations

-- ============================================
-- AUDIT LOG PARTITIONING (Monthly partitions for performance)
-- ============================================

-- Create partitioned audit_logs table (if not exists from 001)
-- This migration adds partitioning and additional compliance features

-- Drop and recreate as partitioned table
DROP TABLE IF EXISTS audit_logs CASCADE;

CREATE TABLE audit_logs (
    id UUID DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    session_id VARCHAR(100),
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id UUID,
    resource_code VARCHAR(100),
    old_values JSONB,
    new_values JSONB,
    changed_fields TEXT[],
    ip_address INET,
    user_agent TEXT,
    request_id VARCHAR(100),
    severity VARCHAR(20) DEFAULT 'info',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Create monthly partitions for current and next year
DO $$
DECLARE
    start_date DATE := DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month';
    end_date DATE;
    partition_name TEXT;
BEGIN
    FOR i IN 0..24 LOOP
        end_date := start_date + INTERVAL '1 month';
        partition_name := 'audit_logs_' || TO_CHAR(start_date, 'YYYY_MM');
        
        EXECUTE format(
            'CREATE TABLE IF NOT EXISTS %I PARTITION OF audit_logs FOR VALUES FROM (%L) TO (%L)',
            partition_name, start_date, end_date
        );
        
        -- Index on each partition
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_org_user ON %I (org_id, user_id, created_at DESC)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_resource ON %I (resource_type, resource_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_action ON %I (action, created_at DESC)', partition_name, partition_name);
        
        start_date := end_date;
    END LOOP;
END $$;

-- Function to create future partitions automatically
CREATE OR REPLACE FUNCTION create_audit_log_partitions()
RETURNS VOID AS $$
DECLARE
    start_date DATE := DATE_TRUNC('month', CURRENT_DATE);
    end_date DATE;
    partition_name TEXT;
BEGIN
    FOR i IN 0..12 LOOP
        end_date := start_date + INTERVAL '1 month';
        partition_name := 'audit_logs_' || TO_CHAR(start_date, 'YYYY_MM');
        
        IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = partition_name) THEN
            EXECUTE format(
                'CREATE TABLE %I PARTITION OF audit_logs FOR VALUES FROM (%L) TO (%L)',
                partition_name, start_date, end_date
            );
            
            EXECUTE format('CREATE INDEX idx_%s_org_user ON %I (org_id, user_id, created_at DESC)', partition_name, partition_name);
            EXECUTE format('CREATE INDEX idx_%s_resource ON %I (resource_type, resource_id)', partition_name, partition_name);
            EXECUTE format('CREATE INDEX idx_%s_action ON %I (action, created_at DESC)', partition_name, partition_name);
        END IF;
        
        start_date := end_date;
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Schedule partition creation (run via pg_cron or application startup)
-- SELECT create_audit_log_partitions();

-- ============================================
-- AUDIT LOG HELPER FUNCTIONS
-- ============================================

-- Log an audit event (called from application middleware)
CREATE OR REPLACE FUNCTION log_audit_event(
    p_org_id UUID,
    p_user_id UUID DEFAULT NULL,
    p_action VARCHAR(100),
    p_resource_type VARCHAR(100),
    p_resource_id UUID DEFAULT NULL,
    p_resource_code VARCHAR(100) DEFAULT NULL,
    p_old_values JSONB DEFAULT NULL,
    p_new_values JSONB DEFAULT NULL,
    p_changed_fields TEXT[] DEFAULT NULL,
    p_ip_address INET DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL,
    p_request_id VARCHAR(100) DEFAULT NULL,
    p_severity VARCHAR(20) DEFAULT 'info',
    p_metadata JSONB DEFAULT '{}'
)
RETURNS UUID AS $$
DECLARE
    v_audit_id UUID;
    v_session_id VARCHAR(100);
BEGIN
    -- Get session ID from current setting if available
    BEGIN
        v_session_id := current_setting('app.current_session_id');
    EXCEPTION WHEN OTHERS THEN
        v_session_id := NULL;
    END;
    
    INSERT INTO audit_logs (
        org_id, user_id, session_id, action, resource_type, resource_id,
        resource_code, old_values, new_values, changed_fields,
        ip_address, user_agent, request_id, severity, metadata
    ) VALUES (
        p_org_id, p_user_id, v_session_id, p_action, p_resource_type, p_resource_id,
        p_resource_code, p_old_values, p_new_values, p_changed_fields,
        p_ip_address, p_user_agent, p_request_id, p_severity, p_metadata
    ) RETURNING id INTO v_audit_id;
    
    RETURN v_audit_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get audit trail for a resource
CREATE OR REPLACE FUNCTION get_audit_trail(
    p_org_id UUID,
    p_resource_type VARCHAR(100),
    p_resource_id UUID,
    p_limit INT DEFAULT 100,
    p_offset INT DEFAULT 0
)
RETURNS TABLE(
    id UUID,
    user_id UUID,
    user_name VARCHAR(255),
    action VARCHAR(100),
    resource_code VARCHAR(100),
    old_values JSONB,
    new_values JSONB,
    changed_fields TEXT[],
    ip_address INET,
    severity VARCHAR(20),
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        al.id,
        al.user_id,
        u.full_name AS user_name,
        al.action,
        al.resource_code,
        al.old_values,
        al.new_values,
        al.changed_fields,
        al.ip_address,
        al.severity,
        al.created_at
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.org_id = p_org_id
      AND al.resource_type = p_resource_type
      AND al.resource_id = p_resource_id
    ORDER BY al.created_at DESC
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get user activity log
CREATE OR REPLACE FUNCTION get_user_activity(
    p_org_id UUID,
    p_user_id UUID,
    p_from_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_to_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_limit INT DEFAULT 100,
    p_offset INT DEFAULT 0
)
RETURNS TABLE(
    id UUID,
    action VARCHAR(100),
    resource_type VARCHAR(100),
    resource_code VARCHAR(100),
    severity VARCHAR(20),
    ip_address INET,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        al.id,
        al.action,
        al.resource_type,
        al.resource_code,
        al.severity,
        al.ip_address,
        al.created_at
    FROM audit_logs al
    WHERE al.org_id = p_org_id
      AND al.user_id = p_user_id
      AND (p_from_date IS NULL OR al.created_at >= p_from_date)
      AND (p_to_date IS NULL OR al.created_at <= p_to_date)
    ORDER BY al.created_at DESC
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get security events (failed logins, permission denied, etc.)
CREATE OR REPLACE FUNCTION get_security_events(
    p_org_id UUID,
    p_from_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_to_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_severity VARCHAR(20) DEFAULT 'warning',
    p_limit INT DEFAULT 100
)
RETURNS TABLE(
    id UUID,
    user_id UUID,
    user_name VARCHAR(255),
    action VARCHAR(100),
    resource_type VARCHAR(100),
    resource_code VARCHAR(100),
    ip_address INET,
    user_agent TEXT,
    severity VARCHAR(20),
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        al.id,
        al.user_id,
        u.full_name AS user_name,
        al.action,
        al.resource_type,
        al.resource_code,
        al.ip_address,
        al.user_agent,
        al.severity,
        al.metadata,
        al.created_at
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.org_id = p_org_id
      AND al.severity IN ('warning', 'critical')
      AND (p_from_date IS NULL OR al.created_at >= p_from_date)
      AND (p_to_date IS NULL OR al.created_at <= p_to_date)
    ORDER BY al.created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- COMPLIANCE REPORTING
-- ============================================

-- Data access log (for GDPR/privacy compliance)
CREATE TABLE IF NOT EXISTS data_access_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id UUID,
    access_type VARCHAR(50) NOT NULL, -- view, export, print, api_read
    fields_accessed TEXT[],
    ip_address INET,
    user_agent TEXT,
    request_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_data_access_org_user ON data_access_logs(org_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_access_resource ON data_access_logs(resource_type, resource_id);

-- Function to log data access
CREATE OR REPLACE FUNCTION log_data_access(
    p_org_id UUID,
    p_user_id UUID,
    p_resource_type VARCHAR(100),
    p_resource_id UUID,
    p_access_type VARCHAR(50),
    p_fields_accessed TEXT[] DEFAULT NULL,
    p_ip_address INET DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL,
    p_request_id VARCHAR(100) DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    INSERT INTO data_access_logs (
        org_id, user_id, resource_type, resource_id, access_type,
        fields_accessed, ip_address, user_agent, request_id
    ) VALUES (
        p_org_id, p_user_id, p_resource_type, p_resource_id, p_access_type,
        p_fields_accessed, p_ip_address, p_user_agent, p_request_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- SESSION TRACKING (for employee monitoring)
-- ============================================

CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_token VARCHAR(500) NOT NULL,
    ip_address INET,
    user_agent TEXT,
    device_info JSONB DEFAULT '{}',
    location_info JSONB DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'active', -- active, expired, revoked
    login_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    logout_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(session_token)
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, login_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions(org_id, status) WHERE status = 'active';

-- Heartbeat tracking (for live presence)
CREATE TABLE IF NOT EXISTS user_heartbeats (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id UUID REFERENCES user_sessions(id) ON DELETE CASCADE,
    current_module VARCHAR(100),
    current_page VARCHAR(200),
    activity_type VARCHAR(50), -- view, create, edit, delete, print, export, idle
    metadata JSONB DEFAULT '{}',
    received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_heartbeats_user_time ON user_heartbeats(user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_heartbeats_session ON user_sessions(session_id, received_at DESC);

-- Function to record heartbeat
CREATE OR REPLACE FUNCTION record_heartbeat(
    p_org_id UUID,
    p_user_id UUID,
    p_session_token VARCHAR(500),
    p_current_module VARCHAR(100) DEFAULT NULL,
    p_current_page VARCHAR(200) DEFAULT NULL,
    p_activity_type VARCHAR(50) DEFAULT 'view',
    p_metadata JSONB DEFAULT '{}'
)
RETURNS VOID AS $$
DECLARE
    v_session_id UUID;
BEGIN
    -- Find or create session
    SELECT id INTO v_session_id
    FROM user_sessions
    WHERE session_token = p_session_token AND user_id = p_user_id AND status = 'active';
    
    IF v_session_id IS NULL THEN
        INSERT INTO user_sessions (org_id, user_id, session_token, status, login_at, last_activity_at, expires_at)
        VALUES (p_org_id, p_user_id, p_session_token, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '24 hours')
        RETURNING id INTO v_session_id;
    ELSE
        UPDATE user_sessions
        SET last_activity_at = CURRENT_TIMESTAMP
        WHERE id = v_session_id;
    END IF;
    
    -- Update user's last_seen
    UPDATE users SET last_seen_at = CURRENT_TIMESTAMP WHERE id = p_user_id;
    
    -- Record heartbeat
    INSERT INTO user_heartbeats (org_id, user_id, session_id, current_module, current_page, activity_type, metadata)
    VALUES (p_org_id, p_user_id, v_session_id, p_current_module, p_current_page, p_activity_type, p_metadata);
    
    -- Clean old heartbeats (keep last 30 days)
    DELETE FROM user_heartbeats WHERE received_at < CURRENT_TIMESTAMP - INTERVAL '30 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get live employee status
CREATE OR REPLACE FUNCTION get_employee_live_status(p_org_id UUID)
RETURNS TABLE(
    user_id UUID,
    employee_code VARCHAR(50),
    full_name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(20),
    department VARCHAR(100),
    designation VARCHAR(100),
    branch_name VARCHAR(255),
    warehouse_name VARCHAR(255),
    status VARCHAR(20), -- Active, Away, Offline
    last_seen_at TIMESTAMP WITH TIME ZONE,
    login_at TIMESTAMP WITH TIME ZONE,
    current_module VARCHAR(100),
    current_page VARCHAR(200),
    session_token VARCHAR(500)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        u.id AS user_id,
        ep.employee_code,
        u.full_name,
        u.email,
        u.phone,
        u.department,
        u.designation,
        b.name AS branch_name,
        w.name AS warehouse_name,
        CASE 
            WHEN u.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '5 minutes' THEN 'Active'
            WHEN u.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes' THEN 'Away'
            ELSE 'Offline'
        END AS status,
        u.last_seen_at,
        us.login_at,
        uh.current_module,
        uh.current_page,
        us.session_token
    FROM users u
    LEFT JOIN employee_profiles ep ON ep.user_id = u.id
    LEFT JOIN branches b ON b.id = u.branch_id
    LEFT JOIN warehouses w ON w.id = ep.warehouse_id
    LEFT JOIN user_sessions us ON us.user_id = u.id AND us.status = 'active'
    LEFT JOIN LATERAL (
        SELECT current_module, current_page
        FROM user_heartbeats
        WHERE user_id = u.id
        ORDER BY received_at DESC
        LIMIT 1
    ) uh ON true
    WHERE u.org_id = p_org_id
      AND u.status = 'active'
    ORDER BY 
        CASE 
            WHEN u.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '5 minutes' THEN 1
            WHEN u.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes' THEN 2
            ELSE 3
        END,
        u.full_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get employee login/logout history
CREATE OR REPLACE FUNCTION get_employee_session_history(
    p_org_id UUID,
    p_user_id UUID DEFAULT NULL,
    p_from_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_to_date TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    p_limit INT DEFAULT 100
)
RETURNS TABLE(
    id UUID,
    user_id UUID,
    full_name VARCHAR(255),
    employee_code VARCHAR(50),
    login_at TIMESTAMP WITH TIME ZONE,
    logout_at TIMESTAMP WITH TIME ZONE,
    duration_minutes INT,
    ip_address INET,
    device_info JSONB,
    status VARCHAR(20)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        us.id,
        us.user_id,
        u.full_name,
        ep.employee_code,
        us.login_at,
        us.logout_at,
        EXTRACT(EPOCH FROM (COALESCE(us.logout_at, CURRENT_TIMESTAMP) - us.login_at))/60 AS duration_minutes,
        us.ip_address,
        us.device_info,
        us.status
    FROM user_sessions us
    JOIN users u ON u.id = us.user_id
    LEFT JOIN employee_profiles ep ON ep.user_id = u.id
    WHERE us.org_id = p_org_id
      AND (p_user_id IS NULL OR us.user_id = p_user_id)
      AND (p_from_date IS NULL OR us.login_at >= p_from_date)
      AND (p_to_date IS NULL OR us.login_at <= p_to_date)
    ORDER BY us.login_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- RETENTION POLICIES
-- ============================================

-- Function to clean old audit logs (run periodically)
CREATE OR REPLACE FUNCTION cleanup_old_audit_logs(p_retention_months INT DEFAULT 24)
RETURNS INT AS $$
DECLARE
    v_deleted_count INT;
    v_cutoff_date TIMESTAMP WITH TIME ZONE := CURRENT_TIMESTAMP - (p_retention_months || ' months')::INTERVAL;
BEGIN
    -- Note: With partitioning, we'd drop entire partitions instead
    -- This is for non-partitioned tables or manual cleanup
    DELETE FROM audit_logs 
    WHERE created_at < v_cutoff_date 
      AND severity = 'info';
    
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    
    DELETE FROM data_access_logs 
    WHERE created_at < v_cutoff_date;
    
    DELETE FROM user_heartbeats 
    WHERE received_at < CURRENT_TIMESTAMP - INTERVAL '30 days';
    
    RETURN v_deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- COMPLIANCE VIEWS
-- ============================================

-- View for audit summary dashboard
CREATE OR REPLACE VIEW audit_summary AS
SELECT 
    org_id,
    DATE_TRUNC('day', created_at) AS date,
    action,
    resource_type,
    severity,
    COUNT(*) AS event_count
FROM audit_logs
WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '30 days'
GROUP BY org_id, DATE_TRUNC('day', created_at), action, resource_type, severity;

-- View for user activity summary
CREATE OR REPLACE VIEW user_activity_summary AS
SELECT 
    org_id,
    user_id,
    DATE_TRUNC('day', created_at) AS date,
    COUNT(*) AS total_actions,
    COUNT(DISTINCT resource_type) AS modules_accessed,
    MAX(created_at) AS last_activity
FROM audit_logs
WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '30 days'
GROUP BY org_id, user_id, DATE_TRUNC('day', created_at);

-- View for security dashboard
CREATE OR REPLACE VIEW security_dashboard AS
SELECT 
    org_id,
    DATE_TRUNC('hour', created_at) AS hour,
    severity,
    action,
    COUNT(*) AS event_count,
    COUNT(DISTINCT user_id) AS affected_users,
    COUNT(DISTINCT ip_address) AS unique_ips
FROM audit_logs
WHERE severity IN ('warning', 'critical')
  AND created_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'
GROUP BY org_id, DATE_TRUNC('hour', created_at), severity, action
ORDER BY hour DESC;