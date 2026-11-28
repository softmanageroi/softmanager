/**
 * User Management Routes for BusinessOS
 * Manage users, roles, permissions, and employee profiles
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../../database');
const { authenticate } = require('../middleware/auth');
const { setOrgContext, validateOrgAccess, requireSuperAdmin, superAdminOrgScope } = require('../middleware/orgScope');
const { requirePermission, ResourcePermissions } = require('../middleware/rbac');

const router = express.Router();

// All routes require authentication and org context
router.use(authenticate);
router.use(setOrgContext);
router.use(validateOrgAccess);
router.use(superAdminOrgScope);

// ============================================
// USER ROUTES
// ============================================

/**
 * GET /api/v1/users
 * List users with pagination, filtering, sorting
 */
router.get('/', requirePermission('user', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { 
            page = 1, limit = 50, search, status, branchId, department, roleId,
            sortBy = 'created_at', sortOrder = 'DESC'
        } = req.query;
        const offset = (page - 1) * limit;
        
        let whereClause = 'WHERE u.org_id = $1';
        const params = [orgId];
        let paramIndex = 2;
        
        if (search) {
            whereClause += ` AND (u.full_name ILIKE $${paramIndex} OR u.username ILIKE $${paramIndex} OR u.email ILIKE $${paramIndex} OR u.employee_id ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
            paramIndex++;
        }
        
        if (status) {
            whereClause += ` AND u.status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }
        
        if (branchId) {
            whereClause += ` AND u.branch_id = $${paramIndex}`;
            params.push(branchId);
            paramIndex++;
        }
        
        if (department) {
            whereClause += ` AND u.department = $${paramIndex}`;
            params.push(department);
            paramIndex++;
        }
        
        if (roleId) {
            whereClause += ` AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_id = $${paramIndex})`;
            params.push(roleId);
            paramIndex++;
        }
        
        // Apply permission scope filter
        const scopeFilter = getUserScopeFilter(req, 'users');
        if (scopeFilter) {
            whereClause += ` AND ${scopeFilter}`;
        }
        
        // Validate sort column
        const allowedSortColumns = ['created_at', 'full_name', 'username', 'email', 'employee_id', 'last_login_at', 'status'];
        const sortColumn = allowedSortColumns.includes(sortBy) ? sortBy : 'created_at';
        const sortDir = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
        
        const { rows: users } = await db.query(
            `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.employee_id, u.designation, 
                u.department, u.branch_id, u.warehouse_id, u.status, u.avatar_url, u.last_login_at, 
                u.last_seen_at, u.created_at, u.is_super_admin,
                b.name as branch_name, w.name as warehouse_name,
                (SELECT json_agg(json_build_object('id', r.id, 'name', r.name, 'priority', r.priority))
                 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) as roles
             FROM users u
             LEFT JOIN branches b ON b.id = u.branch_id
             LEFT JOIN warehouses w ON w.id = u.warehouse_id
             ${whereClause}
             ORDER BY u.${sortColumn} ${sortDir}
             LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
            [...params, parseInt(limit), offset]
        );
        
        const { rows: countResult } = await db.query(
            `SELECT COUNT(*) FROM users u ${whereClause}`,
            params
        );
        
        res.json({
            success: true,
            users,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: parseInt(countResult[0].count),
                totalPages: Math.ceil(countResult[0].count / limit)
            }
        });
    } catch (err) {
        console.error('List users error:', err);
        res.status(500).json({ error: 'USERS_FETCH_FAILED', message: 'Failed to fetch users' });
    }
});

/**
 * Helper: Get scope filter for user queries
 */
function getUserScopeFilter(req, resource) {
    if (!req.auth || !req.auth.permissions) {return null;}
    
    const userPerms = req.auth.permissions.filter(p => p.resource === resource);
    if (userPerms.length === 0) {return null;}
    
    // Check for 'all' scope
    if (userPerms.some(p => p.scope === 'all')) {return null;}
    
    const scopes = [...new Set(userPerms.map(p => p.scope))];
    
    if (scopes.includes('own')) {
        return `u.id = '${req.auth.user.id}'`;
    }
    
    if (scopes.includes('branch') && req.auth.branch) {
        return `u.branch_id = '${req.auth.branch.id}'`;
    }
    
    if (scopes.includes('department') && req.auth.user.department) {
        return `u.department = '${req.auth.user.department}'`;
    }
    
    return null;
}

/**
 * GET /api/v1/users/:id
 * Get user by ID with roles and permissions
 */
router.get('/:id', requirePermission('user', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT u.*, b.name as branch_name, w.name as warehouse_name
             FROM users u
             LEFT JOIN branches b ON b.id = u.branch_id
             LEFT JOIN warehouses w ON w.id = u.warehouse_id
             WHERE u.id = $1 AND u.org_id = $2`,
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        const user = rows[0];
        
        // Get roles
        const { rows: roles } = await db.query(
            `SELECT r.*, ur.assigned_at, ur.expires_at, au.full_name as assigned_by_name
             FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             LEFT JOIN users au ON au.id = ur.assigned_by
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
             ORDER BY r.priority DESC`,
            [user.id]
        );
        
        // Get effective permissions
        const { rows: permissions } = await db.query(
            `SELECT DISTINCT p.resource, p.action, p.scope, p.conditions, r.name as role_name
             FROM user_roles ur
             JOIN permissions p ON p.role_id = ur.role_id
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
             ORDER BY p.resource, p.action`,
            [user.id]
        );
        
        // Get employee profile if exists
        const { rows: employee } = await db.query(
            'SELECT * FROM employee_profiles WHERE user_id = $1',
            [user.id]
        );
        
        res.json({ 
            success: true, 
            user: { ...user, roles, permissions, employeeProfile: employee[0] || null } 
        });
    } catch (err) {
        console.error('Get user error:', err);
        res.status(500).json({ error: 'USER_FETCH_FAILED', message: 'Failed to fetch user' });
    }
});

/**
 * POST /api/v1/users
 * Create new user
 */
router.post('/', requirePermission('user', 'create'), async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        
        const { orgId, user: currentUser } = req.auth;
        const { 
            username, email, password, fullName, phone, employeeId, designation, department,
            branchId, warehouseId, roleIds, sendInvite
        } = req.body;
        
        // Validate required fields
        if (!username || !email || !password || !fullName) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Username, email, password, and full name are required' });
        }
        
        // Check uniqueness
        const existing = await client.query(
            'SELECT 1 FROM users WHERE org_id = $1 AND (username = $2 OR email = $3 OR (employee_id = $4 AND $4 != \'\'))',
            [orgId, username.toLowerCase(), email.toLowerCase(), employeeId || '']
        );
        if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'USER_EXISTS', message: 'Username, email, or employee ID already exists' });
        }
        
        // Validate branch/warehouse
        if (branchId) {
            const { rows } = await client.query('SELECT 1 FROM branches WHERE id = $1 AND org_id = $2 AND is_active = true', [branchId, orgId]);
            if (rows.length === 0) {return res.status(400).json({ error: 'INVALID_BRANCH', message: 'Branch not found' });}
        }
        
        if (warehouseId) {
            const { rows } = await client.query('SELECT 1 FROM warehouses WHERE id = $1 AND org_id = $2 AND is_active = true', [warehouseId, orgId]);
            if (rows.length === 0) {return res.status(400).json({ error: 'INVALID_WAREHOUSE', message: 'Warehouse not found' });}
        }
        
        // Hash password
        const passwordHash = await bcrypt.hash(password, 12);
        
        // Create user
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const { rows } = await client.query(
            `INSERT INTO users (
                org_id, branch_id, warehouse_id, username, email, password_hash,
                full_name, phone, employee_id, designation, department,
                status, session_token
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active', $12)
            RETURNING id, username, email, full_name, phone, employee_id, designation, department, branch_id, warehouse_id, status, created_at`,
            [orgId, branchId, warehouseId, username.toLowerCase(), email.toLowerCase(), passwordHash,
                fullName, phone, employeeId, designation, department, sessionToken]
        );
        
        const newUser = rows[0];
        
        // Assign roles
        if (roleIds && roleIds.length > 0) {
            for (const roleId of roleIds) {
                await client.query(
                    `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)
                     ON CONFLICT (user_id, role_id) DO NOTHING`,
                    [newUser.id, roleId, currentUser.id]
                );
            }
        }
        
        // Create employee profile
        await client.query(
            `INSERT INTO employee_profiles (org_id, user_id, employee_id, joining_date, employment_type)
             VALUES ($1, $2, $3, CURRENT_DATE, 'full_time')`,
            [orgId, newUser.id, employeeId || `EMP${String(newUser.id).slice(-6)}`]
        );
        
        // Create notification preferences
        await client.query(
            `INSERT INTO notification_preferences (org_id, user_id, email_enabled, push_enabled, in_app_enabled)
             VALUES ($1, $2, true, true, true)`,
            [orgId, newUser.id]
        );
        
        await client.query('COMMIT');
        
        // TODO: Send invitation email if sendInvite is true
        
        res.status(201).json({ success: true, user: newUser });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Create user error:', err);
        res.status(500).json({ error: 'USER_CREATE_FAILED', message: 'Failed to create user' });
    } finally {
        client.release();
    }
});

/**
 * PUT /api/v1/users/:id
 * Update user
 */
router.put('/:id', requirePermission('user', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { 
            fullName, phone, employeeId, designation, department, branchId, warehouseId, 
            status, avatarUrl, isSuperAdmin
        } = req.body;
        
        // Prevent non-super-admin from changing super admin status
        if (isSuperAdmin !== undefined && !req.auth.user.isSuperAdmin) {
            return res.status(403).json({ error: 'FORBIDDEN', message: 'Only super admins can change super admin status' });
        }
        
        // Validate branch/warehouse
        if (branchId) {
            const { rows } = await db.query('SELECT 1 FROM branches WHERE id = $1 AND org_id = $2 AND is_active = true', [branchId, orgId]);
            if (rows.length === 0) {return res.status(400).json({ error: 'INVALID_BRANCH', message: 'Branch not found' });}
        }
        
        if (warehouseId) {
            const { rows } = await db.query('SELECT 1 FROM warehouses WHERE id = $1 AND org_id = $2 AND is_active = true', [warehouseId, orgId]);
            if (rows.length === 0) {return res.status(400).json({ error: 'INVALID_WAREHOUSE', message: 'Warehouse not found' });}
        }
        
        // Check employee ID uniqueness
        if (employeeId) {
            const { rows } = await db.query(
                'SELECT 1 FROM users WHERE org_id = $1 AND employee_id = $2 AND id != $3',
                [orgId, employeeId, req.params.id]
            );
            if (rows.length > 0) {
                return res.status(409).json({ error: 'EMPLOYEE_ID_EXISTS', message: 'Employee ID already exists' });
            }
        }
        
        const { rows } = await db.query(
            `UPDATE users SET 
                full_name = COALESCE($1, full_name),
                phone = COALESCE($2, phone),
                employee_id = COALESCE($3, employee_id),
                designation = COALESCE($4, designation),
                department = COALESCE($5, department),
                branch_id = COALESCE($6, branch_id),
                warehouse_id = COALESCE($7, warehouse_id),
                status = COALESCE($8, status),
                avatar_url = COALESCE($9, avatar_url),
                is_super_admin = COALESCE($10, is_super_admin),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $11 AND org_id = $12
             RETURNING id, username, email, full_name, phone, employee_id, designation, department, branch_id, warehouse_id, status, is_super_admin`,
            [fullName, phone, employeeId, designation, department, branchId, warehouseId, status, avatarUrl, isSuperAdmin, req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        // Update employee profile if employee_id changed
        if (employeeId) {
            await db.query(
                'UPDATE employee_profiles SET employee_id = $1 WHERE user_id = $2',
                [employeeId, req.params.id]
            );
        }
        
        res.json({ success: true, user: rows[0] });
    } catch (err) {
        console.error('Update user error:', err);
        res.status(500).json({ error: 'USER_UPDATE_FAILED', message: 'Failed to update user' });
    }
});

/**
 * DELETE /api/v1/users/:id
 * Deactivate user (soft delete)
 */
router.delete('/:id', requirePermission('user', 'delete'), async (req, res) => {
    try {
        const { orgId, user: currentUser } = req.auth;
        
        // Prevent self-deletion
        if (req.params.id === currentUser.id) {
            return res.status(400).json({ error: 'SELF_DELETE', message: 'Cannot delete your own account' });
        }
        
        // Prevent deleting super admin unless you're super admin
        const { rows: targetUser } = await db.query('SELECT is_super_admin FROM users WHERE id = $1', [req.params.id]);
        if (targetUser.length > 0 && targetUser[0].is_super_admin && !currentUser.isSuperAdmin) {
            return res.status(403).json({ error: 'FORBIDDEN', message: 'Cannot delete super admin' });
        }
        
        const { rows } = await db.query(
            'UPDATE users SET status = \'inactive\', session_token = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND org_id = $2 RETURNING id',
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        // Invalidate all sessions
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE user_id = $1',
            [req.params.id]
        );
        
        res.json({ success: true, message: 'User deactivated successfully' });
    } catch (err) {
        console.error('Delete user error:', err);
        res.status(500).json({ error: 'USER_DELETE_FAILED', message: 'Failed to delete user' });
    }
});

/**
 * POST /api/v1/users/:id/reset-password
 * Reset user password (admin)
 */
router.post('/:id/reset-password', requirePermission('user', 'resetPassword'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { newPassword, sendEmail } = req.body;
        
        if (!newPassword || newPassword.length < 8) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Password must be at least 8 characters' });
        }
        
        const { rows } = await db.query(
            'SELECT id, email, full_name FROM users WHERE id = $1 AND org_id = $2',
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        const user = rows[0];
        const passwordHash = await bcrypt.hash(newPassword, 12);
        
        await db.query(
            'UPDATE users SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [passwordHash, user.id]
        );
        
        // Invalidate all sessions
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE user_id = $1',
            [user.id]
        );
        
        // TODO: Send email with new password if sendEmail is true
        
        res.json({ success: true, message: 'Password reset successfully' });
    } catch (err) {
        console.error('Reset password error:', err);
        res.status(500).json({ error: 'PASSWORD_RESET_FAILED', message: 'Failed to reset password' });
    }
});

/**
 * POST /api/v1/users/:id/assign-roles
 * Assign roles to user
 */
router.post('/:id/assign-roles', requirePermission('user', 'assignRole'), async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        
        const { orgId, user: currentUser } = req.auth;
        const { roleIds, expiresAt } = req.body;
        
        if (!roleIds || !Array.isArray(roleIds)) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'roleIds array required' });
        }
        
        // Verify user exists
        const { rows: userCheck } = await client.query('SELECT 1 FROM users WHERE id = $1 AND org_id = $2', [req.params.id, orgId]);
        if (userCheck.rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        // Verify roles exist and belong to org
        const { rows: roles } = await client.query(
            'SELECT id FROM roles WHERE id = ANY($1) AND org_id = $2',
            [roleIds, orgId]
        );
        if (roles.length !== roleIds.length) {
            return res.status(400).json({ error: 'INVALID_ROLES', message: 'One or more roles not found' });
        }
        
        // Remove existing roles
        await client.query('DELETE FROM user_roles WHERE user_id = $1', [req.params.id]);
        
        // Assign new roles
        for (const roleId of roleIds) {
            await client.query(
                `INSERT INTO user_roles (user_id, role_id, assigned_by, expires_at) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (user_id, role_id) DO UPDATE SET assigned_by = $3, expires_at = $4, assigned_at = CURRENT_TIMESTAMP`,
                [req.params.id, roleId, currentUser.id, expiresAt || null]
            );
        }
        
        await client.query('COMMIT');
        
        // Get updated roles
        const { rows: updatedRoles } = await db.query(
            'SELECT r.* FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1',
            [req.params.id]
        );
        
        res.json({ success: true, roles: updatedRoles });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Assign roles error:', err);
        res.status(500).json({ error: 'ROLES_ASSIGN_FAILED', message: 'Failed to assign roles' });
    } finally {
        client.release();
    }
});

/**
 * GET /api/v1/users/:id/sessions
 * Get user sessions
 */
router.get('/:id/sessions', requirePermission('user', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT id, session_token, ip_address, user_agent, device_info, status, login_at, last_activity_at, expires_at, logged_out_at
             FROM user_sessions WHERE user_id = $1 AND org_id = $2 ORDER BY login_at DESC`,
            [req.params.id, orgId]
        );
        
        res.json({ success: true, sessions: rows });
    } catch (err) {
        console.error('Get sessions error:', err);
        res.status(500).json({ error: 'SESSIONS_FETCH_FAILED', message: 'Failed to fetch sessions' });
    }
});

/**
 * DELETE /api/v1/users/:id/sessions/:sessionId
 * Revoke specific session
 */
router.delete('/:id/sessions/:sessionId', requirePermission('user', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        await db.query(
            'UPDATE user_sessions SET status = \'revoked\', logged_out_at = CURRENT_TIMESTAMP WHERE id = $1 AND user_id = $2 AND org_id = $3',
            [req.params.sessionId, req.params.id, orgId]
        );
        
        res.json({ success: true, message: 'Session revoked' });
    } catch (err) {
        console.error('Revoke session error:', err);
        res.status(500).json({ error: 'SESSION_REVOKE_FAILED', message: 'Failed to revoke session' });
    }
});

// ============================================
// EMPLOYEE PROFILE ROUTES
// ============================================

/**
 * GET /api/v1/users/:id/employee-profile
 * Get employee profile
 */
router.get('/:id/employee-profile', requirePermission('user', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT ep.*, u.full_name, u.email, u.phone, u.designation, u.department, u.branch_id, u.warehouse_id
             FROM employee_profiles ep
             JOIN users u ON u.id = ep.user_id
             WHERE ep.user_id = $1 AND ep.org_id = $2`,
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'EMPLOYEE_PROFILE_NOT_FOUND', message: 'Employee profile not found' });
        }
        
        res.json({ success: true, profile: rows[0] });
    } catch (err) {
        console.error('Get employee profile error:', err);
        res.status(500).json({ error: 'PROFILE_FETCH_FAILED', message: 'Failed to fetch employee profile' });
    }
});

/**
 * PUT /api/v1/users/:id/employee-profile
 * Update employee profile
 */
router.put('/:id/employee-profile', requirePermission('user', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const {
            employeeId, bloodGroup, emergencyContactName, emergencyContactPhone, emergencyContactRelation,
            panNumber, aadharNumber, uanNumber, esicNumber, bankAccountNumber, bankIfsc, bankName,
            pfNumber, joiningDate, confirmationDate, employmentType, grade, reportingManagerId,
            workLocation, shiftTiming, qualifications, certifications, skills, documents
        } = req.body;
        
        const { rows } = await db.query(
            `UPDATE employee_profiles SET
                employee_id = COALESCE($1, employee_id),
                blood_group = COALESCE($2, blood_group),
                emergency_contact_name = COALESCE($3, emergency_contact_name),
                emergency_contact_phone = COALESCE($4, emergency_contact_phone),
                emergency_contact_relation = COALESCE($5, emergency_contact_relation),
                pan_number = COALESCE($6, pan_number),
                aadhar_number = COALESCE($7, aadhar_number),
                uan_number = COALESCE($8, uan_number),
                esic_number = COALESCE($9, esic_number),
                bank_account_number = COALESCE($10, bank_account_number),
                bank_ifsc = COALESCE($11, bank_ifsc),
                bank_name = COALESCE($12, bank_name),
                pf_number = COALESCE($13, pf_number),
                joining_date = COALESCE($14, joining_date),
                confirmation_date = COALESCE($15, confirmation_date),
                employment_type = COALESCE($16, employment_type),
                grade = COALESCE($17, grade),
                reporting_manager_id = COALESCE($18, reporting_manager_id),
                work_location = COALESCE($19, work_location),
                shift_timing = COALESCE($20, shift_timing),
                qualifications = COALESCE($21, qualifications),
                certifications = COALESCE($22, certifications),
                skills = COALESCE($23, skills),
                documents = COALESCE($24, documents),
                updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $25 AND org_id = $26
             RETURNING *`,
            [employeeId, bloodGroup, emergencyContactName, emergencyContactPhone, emergencyContactRelation,
                panNumber, aadharNumber, uanNumber, esicNumber, bankAccountNumber, bankIfsc, bankName,
                pfNumber, joiningDate, confirmationDate, employmentType, grade, reportingManagerId,
                workLocation, shiftTiming, qualifications, certifications, skills, documents,
                req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'EMPLOYEE_PROFILE_NOT_FOUND', message: 'Employee profile not found' });
        }
        
        res.json({ success: true, profile: rows[0] });
    } catch (err) {
        console.error('Update employee profile error:', err);
        res.status(500).json({ error: 'PROFILE_UPDATE_FAILED', message: 'Failed to update employee profile' });
    }
});

// ============================================
// ROLE ROUTES
// ============================================

/**
 * GET /api/v1/roles
 * List all roles for organization
 */
router.get('/roles', requirePermission('role', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { includeSystem = false } = req.query;
        
        let whereClause = 'WHERE org_id = $1';
        if (includeSystem === 'false') {
            whereClause += ' AND is_system = false';
        }
        
        const { rows } = await db.query(
            `SELECT r.*, 
                (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) as user_count
             FROM roles r
             ${whereClause}
             ORDER BY r.priority DESC, r.name`,
            [orgId]
        );
        
        res.json({ success: true, roles: rows });
    } catch (err) {
        console.error('List roles error:', err);
        res.status(500).json({ error: 'ROLES_FETCH_FAILED', message: 'Failed to fetch roles' });
    }
});

/**
 * GET /api/v1/roles/:id
 * Get role with permissions
 */
router.get('/roles/:id', requirePermission('role', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows: roleRows } = await db.query(
            'SELECT * FROM roles WHERE id = $1 AND org_id = $2',
            [req.params.id, orgId]
        );
        
        if (roleRows.length === 0) {
            return res.status(404).json({ error: 'ROLE_NOT_FOUND', message: 'Role not found' });
        }
        
        const { rows: permRows } = await db.query(
            'SELECT * FROM permissions WHERE role_id = $1 ORDER BY resource, action',
            [req.params.id]
        );
        
        res.json({ success: true, role: { ...roleRows[0], permissions: permRows } });
    } catch (err) {
        console.error('Get role error:', err);
        res.status(500).json({ error: 'ROLE_FETCH_FAILED', message: 'Failed to fetch role' });
    }
});

/**
 * POST /api/v1/roles
 * Create new role
 */
router.post('/roles', requirePermission('role', 'create'), async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        
        const { orgId } = req.orgContext;
        const { name, description, priority, scope, permissions } = req.body;
        
        if (!name) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Role name required' });
        }
        
        const { rows } = await client.query(
            `INSERT INTO roles (org_id, name, description, priority, scope, is_system)
             VALUES ($1, $2, $3, $4, $5, false)
             RETURNING *`,
            [orgId, name, description, priority || 0, scope || 'branch']
        );
        
        const role = rows[0];
        
        // Assign permissions
        if (permissions && Array.isArray(permissions)) {
            for (const perm of permissions) {
                await client.query(
                    `INSERT INTO permissions (role_id, resource, action, scope, conditions)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (role_id, resource, action, scope) DO UPDATE SET conditions = $5`,
                    [role.id, perm.resource, perm.action, perm.scope || 'branch', perm.conditions || {}]
                );
            }
        }
        
        await client.query('COMMIT');
        
        res.status(201).json({ success: true, role });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Create role error:', err);
        if (err.code === '23505') {
            return res.status(409).json({ error: 'ROLE_EXISTS', message: 'Role name already exists' });
        }
        res.status(500).json({ error: 'ROLE_CREATE_FAILED', message: 'Failed to create role' });
    } finally {
        client.release();
    }
});

/**
 * PUT /api/v1/roles/:id
 * Update role
 */
router.put('/roles/:id', requirePermission('role', 'update'), async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        
        const { orgId } = req.orgContext;
        const { name, description, priority, scope, permissions } = req.body;
        
        // Check if system role
        const { rows: roleCheck } = await client.query('SELECT is_system FROM roles WHERE id = $1 AND org_id = $2', [req.params.id, orgId]);
        if (roleCheck.rows.length === 0) {
            return res.status(404).json({ error: 'ROLE_NOT_FOUND', message: 'Role not found' });
        }
        if (roleCheck.rows[0].is_system) {
            return res.status(403).json({ error: 'SYSTEM_ROLE', message: 'Cannot modify system roles' });
        }
        
        const { rows } = await client.query(
            `UPDATE roles SET 
                name = COALESCE($1, name),
                description = COALESCE($2, description),
                priority = COALESCE($3, priority),
                scope = COALESCE($4, scope),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $5 AND org_id = $6
             RETURNING *`,
            [name, description, priority, scope, req.params.id, orgId]
        );
        
        // Update permissions if provided
        if (permissions && Array.isArray(permissions)) {
            // Delete existing permissions
            await client.query('DELETE FROM permissions WHERE role_id = $1', [req.params.id]);
            
            // Insert new permissions
            for (const perm of permissions) {
                await client.query(
                    `INSERT INTO permissions (role_id, resource, action, scope, conditions)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [req.params.id, perm.resource, perm.action, perm.scope || 'branch', perm.conditions || {}]
                );
            }
        }
        
        await client.query('COMMIT');
        
        res.json({ success: true, role: rows[0] });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Update role error:', err);
        res.status(500).json({ error: 'ROLE_UPDATE_FAILED', message: 'Failed to update role' });
    } finally {
        client.release();
    }
});

/**
 * DELETE /api/v1/roles/:id
 * Delete role
 */
router.delete('/roles/:id', requirePermission('role', 'delete'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        // Check if system role
        const { rows: roleCheck } = await db.query('SELECT is_system FROM roles WHERE id = $1 AND org_id = $2', [req.params.id, orgId]);
        if (roleCheck.rows.length === 0) {
            return res.status(404).json({ error: 'ROLE_NOT_FOUND', message: 'Role not found' });
        }
        if (roleCheck.rows[0].is_system) {
            return res.status(403).json({ error: 'SYSTEM_ROLE', message: 'Cannot delete system roles' });
        }
        
        // Check if role is assigned to users
        const { rows: userCount } = await db.query('SELECT COUNT(*) FROM user_roles WHERE role_id = $1', [req.params.id]);
        if (parseInt(userCount[0].count) > 0) {
            return res.status(400).json({ error: 'ROLE_IN_USE', message: 'Role is assigned to users. Unassign first.' });
        }
        
        await db.query('DELETE FROM roles WHERE id = $1 AND org_id = $2', [req.params.id, orgId]);
        
        res.json({ success: true, message: 'Role deleted successfully' });
    } catch (err) {
        console.error('Delete role error:', err);
        res.status(500).json({ error: 'ROLE_DELETE_FAILED', message: 'Failed to delete role' });
    }
});

/**
 * GET /api/v1/permissions
 * List all available permissions (for role creation UI)
 */
router.get('/permissions', requirePermission('role', 'read'), async (req, res) => {
    try {
        // Return the permission registry from rbac middleware
        const { ResourcePermissions } = require('../middleware/rbac');
        res.json({ success: true, permissions: ResourcePermissions });
    } catch (err) {
        console.error('Get permissions error:', err);
        res.status(500).json({ error: 'PERMISSIONS_FETCH_FAILED', message: 'Failed to fetch permissions' });
    }
});

module.exports = router;