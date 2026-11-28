/**
 * Authentication Routes for BusinessOS
 * Login, registration, token refresh, password reset, vendor portal auth
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../../database');
const { 
    authenticate, 
    generateAccessToken, 
    generateRefreshToken, 
    generateVendorToken,
    verifyRefreshToken,
    blacklistToken,
    generatePasswordResetToken,
    generateEmailVerificationToken
} = require('../middleware/auth');
const { isTokenBlacklisted } = require('../utils/jwt');
const { setOrgContext, validateOrgAccess } = require('../middleware/orgScope');
const { requirePermission } = require('../middleware/rbac');

const router = express.Router();

// ============================================
// INTERNAL USER AUTHENTICATION
// ============================================

/**
 * POST /api/v1/auth/login
 * User login with email/username and password
 */
router.post('/login', async (req, res) => {
    try {
        const { identifier, password, rememberMe } = req.body;
        
        if (!identifier || !password) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Email/username and password are required' 
            });
        }
        
        // Find user by email or username
        const { rows } = await db.query(
            `SELECT u.*, o.name as org_name, o.is_active as org_active, o.settings as org_settings
             FROM users u
             JOIN organizations o ON o.id = u.org_id
             WHERE (u.email = $1 OR u.username = $1) AND u.status = 'active' AND o.is_active = true`,
            [identifier.toLowerCase()]
        );
        
        if (rows.length === 0) {
            return res.status(401).json({ 
                error: 'INVALID_CREDENTIALS', 
                message: 'Invalid email/username or password' 
            });
        }
        
        const user = rows[0];
        
        // Verify password
        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            // Log failed attempt
            await db.query(
                `INSERT INTO audit_logs (org_id, user_id, action, resource_type, resource_id, ip_address, user_agent, status, error_message)
                 VALUES ($1, $2, 'LOGIN_FAILED', 'user', $2, $3, $4, 'failure', 'Invalid password')`,
                [user.org_id, user.id, req.ip, req.get('User-Agent')]
            );
            return res.status(401).json({ 
                error: 'INVALID_CREDENTIALS', 
                message: 'Invalid email/username or password' 
            });
        }
        
        // Generate session token
        const sessionToken = crypto.randomBytes(32).toString('hex');
        
        // Update user session
        await db.query(
            `UPDATE users SET 
                session_token = $1, 
                last_login_at = CURRENT_TIMESTAMP,
                last_seen_at = CURRENT_TIMESTAMP,
                failed_login_attempts = 0,
                locked_until = NULL
             WHERE id = $2`,
            [sessionToken, user.id]
        );
        
        // Get user roles and permissions
        const rolesResult = await db.query(
            `SELECT r.id, r.name, r.priority, r.scope
             FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)
             ORDER BY r.priority DESC`,
            [user.id]
        );
        
        const permissionsResult = await db.query(
            `SELECT DISTINCT p.resource, p.action, p.scope, p.conditions
             FROM user_roles ur
             JOIN permissions p ON p.role_id = ur.role_id
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)`,
            [user.id]
        );
        
        // Create token payloads
        const accessPayload = {
            userId: user.id,
            username: user.username,
            email: user.email,
            fullName: user.full_name,
            orgId: user.org_id,
            orgName: user.org_name,
            branchId: user.branch_id,
            warehouseId: user.warehouse_id,
            roles: rolesResult.rows.map(r => r.name),
            permissions: permissionsResult.rows.map(p => `${p.resource}:${p.action}:${p.scope}`),
            sessionId: sessionToken
        };
        
        const refreshPayload = {
            userId: user.id,
            orgId: user.org_id,
            sessionId: sessionToken
        };
        
        const accessToken = generateAccessToken(accessPayload);
        const refreshToken = generateRefreshToken(refreshPayload);
        
        // Log successful login
        await db.query(
            `INSERT INTO audit_logs (org_id, user_id, action, resource_type, resource_id, ip_address, user_agent, status)
             VALUES ($1, $2, 'LOGIN_SUCCESS', 'user', $2, $3, $4, 'success')`,
            [user.org_id, user.id, req.ip, req.get('User-Agent')]
        );
        
        // Record session
        await db.query(
            `INSERT INTO user_sessions (org_id, user_id, session_token, ip_address, user_agent, device_info, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP + INTERVAL '7 days')`,
            [user.org_id, user.id, sessionToken, req.ip, req.get('User-Agent'), 
                JSON.stringify({ rememberMe: !!rememberMe })]
        );
        
        // Return user info and tokens
        res.json({
            success: true,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                fullName: user.full_name,
                phone: user.phone,
                designation: user.designation,
                department: user.department,
                employeeId: user.employee_id,
                avatarUrl: user.avatar_url,
                branchId: user.branch_id,
                warehouseId: user.warehouse_id,
                isSuperAdmin: user.is_super_admin,
                lastLoginAt: user.last_login_at
            },
            org: {
                id: user.org_id,
                name: user.org_name,
                settings: user.org_settings
            },
            roles: rolesResult.rows,
            permissions: permissionsResult.rows,
            tokens: {
                accessToken,
                refreshToken,
                expiresIn: 15 * 60, // 15 minutes
                refreshExpiresIn: rememberMe ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60 // 30 days or 7 days
            }
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ 
            error: 'LOGIN_FAILED', 
            message: 'Login failed. Please try again.' 
        });
    }
});

/**
 * POST /api/v1/auth/register
 * Register new organization with first admin user
 */
router.post('/register', async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        
        const { 
            orgName, orgCode, orgEmail, orgPhone, orgAddress, orgGstin, orgPan,
            adminUsername, adminEmail, adminPassword, adminFullName, adminPhone
        } = req.body;
        
        // Validate required fields
        if (!orgName || !orgCode || !adminUsername || !adminEmail || !adminPassword || !adminFullName) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'All required fields must be provided' 
            });
        }
        
        // Check org code uniqueness
        const orgCodeCheck = await client.query(
            'SELECT 1 FROM organizations WHERE code = $1', [orgCode.toUpperCase()]
        );
        if (orgCodeCheck.rows.length > 0) {
            return res.status(409).json({ 
                error: 'ORG_CODE_EXISTS', 
                message: 'Organization code already exists' 
            });
        }
        
        // Check admin username/email uniqueness
        const userCheck = await client.query(
            'SELECT 1 FROM users WHERE username = $1 OR email = $2', 
            [adminUsername.toLowerCase(), adminEmail.toLowerCase()]
        );
        if (userCheck.rows.length > 0) {
            return res.status(409).json({ 
                error: 'USER_EXISTS', 
                message: 'Username or email already exists' 
            });
        }
        
        // Hash password
        const passwordHash = await bcrypt.hash(adminPassword, 12);
        
        // Create organization
        const orgResult = await client.query(
            `INSERT INTO organizations (name, code, email, phone, address, gstin, pan, is_active, settings)
             VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8)
             RETURNING id, name, code`,
            [orgName, orgCode.toUpperCase(), orgEmail, orgPhone, orgAddress, orgGstin, orgPan, 
                JSON.stringify({ financialYearStart: '04-01', timezone: 'Asia/Kolkata' })]
        );
        
        const org = orgResult.rows[0];
        
        // Create default branch
        const branchResult = await client.query(
            `INSERT INTO branches (org_id, name, code, address, is_head_office, is_active)
             VALUES ($1, $2, $3, $4, true, true)
             RETURNING id`,
            [org.id, 'Head Office', 'HO', orgAddress]
        );
        const branchId = branchResult.rows[0].id;
        
        // Create default warehouse
        const warehouseResult = await client.query(
            `INSERT INTO warehouses (org_id, branch_id, name, code, address, is_default, is_active)
             VALUES ($1, $2, $3, $4, $5, true, true)
             RETURNING id`,
            [org.id, branchId, 'Main Warehouse', 'MAIN', orgAddress]
        );
        const warehouseId = warehouseResult.rows[0].id;
        
        // Create admin user
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const userResult = await client.query(
            `INSERT INTO users (
                org_id, branch_id, warehouse_id, username, email, password_hash, 
                full_name, phone, employee_id, designation, department, 
                status, session_token, is_super_admin
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active', $12, true)
            RETURNING id`,
            [org.id, branchId, warehouseId, adminUsername.toLowerCase(), adminEmail.toLowerCase(), 
                passwordHash, adminFullName, adminPhone, 'EMP001', 'Administrator', 'Administration', sessionToken]
        );
        const userId = userResult.rows[0].id;
        
        // Assign Company Admin role
        const roleResult = await client.query(
            'SELECT id FROM roles WHERE name = \'Company Admin\' AND org_id = $1', [org.id]
        );
        if (roleResult.rows.length > 0) {
            await client.query(
                'INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $1)',
                [userId, roleResult.rows[0].id]
            );
        }
        
        // Create default voucher sequences
        const prefixes = ['PIU', 'RFQU', 'QRU', 'PO', 'MRN', 'MRI', 'STN', 'JV', 'PV', 'RV', 'CN', 'DN'];
        for (const prefix of prefixes) {
            await client.query(
                `INSERT INTO voucher_sequences (org_id, prefix, current_number, financial_year, padding_length)
                 VALUES ($1, $2, 0, to_char(CURRENT_DATE, 'YY') || '-' || to_char(CURRENT_DATE + INTERVAL '1 year', 'YY'), 5)
                 ON CONFLICT (org_id, prefix, financial_year) DO NOTHING`,
                [org.id, prefix]
            );
        }
        
        // Create default notification preferences
        await client.query(
            `INSERT INTO notification_preferences (org_id, user_id, email_enabled, push_enabled, in_app_enabled)
             VALUES ($1, $2, true, true, true)`,
            [org.id, userId]
        );
        
        await client.query('COMMIT');
        
        // Generate tokens for immediate login
        const rolesResult = await db.query(
            'SELECT r.id, r.name, r.priority FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1', [userId]
        );
        const permissionsResult = await db.query(
            'SELECT DISTINCT p.resource, p.action, p.scope, p.conditions FROM user_roles ur JOIN permissions p ON p.role_id = ur.role_id WHERE ur.user_id = $1', [userId]
        );
        
        const accessPayload = {
            userId, username: adminUsername, email: adminEmail, fullName: adminFullName,
            orgId: org.id, orgName: org.name, branchId, warehouseId,
            roles: rolesResult.rows.map(r => r.name),
            permissions: permissionsResult.rows.map(p => `${p.resource}:${p.action}:${p.scope}`),
            sessionId: sessionToken
        };
        
        const accessToken = generateAccessToken(accessPayload);
        const refreshToken = generateRefreshToken({ userId, orgId: org.id, sessionId: sessionToken });
        
        res.status(201).json({
            success: true,
            message: 'Organization registered successfully',
            org: { id: org.id, name: org.name, code: org.code },
            user: { id: userId, username: adminUsername, email: adminEmail, fullName: adminFullName },
            tokens: { accessToken, refreshToken, expiresIn: 15 * 60 }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Registration error:', err);
        res.status(500).json({ 
            error: 'REGISTRATION_FAILED', 
            message: 'Registration failed. Please try again.' 
        });
    } finally {
        client.release();
    }
});

/**
 * POST /api/v1/auth/refresh
 * Refresh access token using refresh token
 */
router.post('/refresh', async (req, res) => {
    try {
        const { refreshToken } = req.body;
        
        if (!refreshToken) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Refresh token required' 
            });
        }
        
        const result = await verifyRefreshToken(refreshToken);
        if (!result.valid) {
            return res.status(401).json({ 
                error: result.error, 
                message: result.message 
            });
        }
        
        const payload = result.payload;
        
        // Verify user still exists and session is valid
        const { rows } = await db.query(
            `SELECT u.*, o.name as org_name, o.is_active as org_active
             FROM users u
             JOIN organizations o ON o.id = u.org_id
             WHERE u.id = $1 AND u.org_id = $2 AND u.status = 'active' AND o.is_active = true
             AND u.session_token = $3`,
            [payload.userId, payload.orgId, payload.sessionId]
        );
        
        if (rows.length === 0) {
            return res.status(401).json({ 
                error: 'SESSION_INVALID', 
                message: 'Session no longer valid' 
            });
        }
        
        const user = rows[0];
        
        // Get fresh roles and permissions
        const rolesResult = await db.query(
            'SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)',
            [user.id]
        );
        
        const permissionsResult = await db.query(
            'SELECT DISTINCT p.resource, p.action, p.scope, p.conditions FROM user_roles ur JOIN permissions p ON p.role_id = ur.role_id WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)',
            [user.id]
        );
        
        // Generate new tokens
        const accessPayload = {
            userId: user.id,
            username: user.username,
            email: user.email,
            fullName: user.full_name,
            orgId: user.org_id,
            orgName: user.org_name,
            branchId: user.branch_id,
            warehouseId: user.warehouse_id,
            roles: rolesResult.rows.map(r => r.name),
            permissions: permissionsResult.rows.map(p => `${p.resource}:${p.action}:${p.scope}`),
            sessionId: payload.sessionId
        };
        
        const newAccessToken = generateAccessToken(accessPayload);
        const newRefreshToken = generateRefreshToken({ userId: user.id, orgId: user.org_id, sessionId: payload.sessionId });
        
        // Update session activity
        await db.query(
            'UPDATE user_sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE session_token = $1',
            [payload.sessionId]
        );
        
        res.json({
            success: true,
            tokens: {
                accessToken: newAccessToken,
                refreshToken: newRefreshToken,
                expiresIn: 15 * 60
            }
        });
    } catch (err) {
        console.error('Token refresh error:', err);
        res.status(500).json({ 
            error: 'REFRESH_FAILED', 
            message: 'Failed to refresh token' 
        });
    }
});

/**
 * POST /api/v1/auth/logout
 * Logout and invalidate session
 */
router.post('/logout', authenticate, async (req, res) => {
    try {
        const { sessionId } = req.auth;
        
        // Blacklist current access token
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(' ')[1];
        if (token) {await blacklistToken(token);}
        
        // Invalidate session
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE session_token = $1',
            [sessionId]
        );
        
        // Clear user session token
        await db.query(
            'UPDATE users SET session_token = NULL, last_seen_at = CURRENT_TIMESTAMP WHERE id = $1',
            [req.auth.user.id]
        );
        
        // Log logout
        await db.query(
            `INSERT INTO audit_logs (org_id, user_id, action, resource_type, resource_id, ip_address, user_agent, status)
             VALUES ($1, $2, 'LOGOUT', 'user', $2, $3, $4, 'success')`,
            [req.auth.org.id, req.auth.user.id, req.ip, req.get('User-Agent')]
        );
        
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (err) {
        console.error('Logout error:', err);
        res.status(500).json({ 
            error: 'LOGOUT_FAILED', 
            message: 'Logout failed' 
        });
    }
});

/**
 * POST /api/v1/auth/logout-all
 * Logout from all devices
 */
router.post('/logout-all', authenticate, async (req, res) => {
    try {
        const { userId, orgId, sessionId } = req.auth;
        
        // Blacklist current token
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(' ')[1];
        if (token) {await blacklistToken(token);}
        
        // Invalidate all sessions
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND org_id = $2',
            [userId, orgId]
        );
        
        // Clear user session token
        await db.query(
            'UPDATE users SET session_token = NULL WHERE id = $1',
            [userId]
        );
        
        res.json({ success: true, message: 'Logged out from all devices' });
    } catch (err) {
        console.error('Logout all error:', err);
        res.status(500).json({ 
            error: 'LOGOUT_ALL_FAILED', 
            message: 'Failed to logout from all devices' 
        });
    }
});

/**
 * GET /api/v1/auth/me
 * Get current user profile
 */
router.get('/me', authenticate, setOrgContext, async (req, res) => {
    try {
        const { user, org, roles, permissions } = req.auth;
        
        // Get branch and warehouse names
        let branchName = null, warehouseName = null;
        if (user.branchId) {
            const { rows } = await db.query('SELECT name FROM branches WHERE id = $1', [user.branchId]);
            branchName = rows[0]?.name;
        }
        if (user.warehouseId) {
            const { rows } = await db.query('SELECT name FROM warehouses WHERE id = $1', [user.warehouseId]);
            warehouseName = rows[0]?.name;
        }
        
        res.json({
            user: {
                ...user,
                branchName,
                warehouseName
            },
            org,
            roles,
            permissions,
            permissionScope: req.permissionScope
        });
    } catch (err) {
        console.error('Get profile error:', err);
        res.status(500).json({ 
            error: 'PROFILE_FETCH_FAILED', 
            message: 'Failed to fetch profile' 
        });
    }
});

/**
 * PUT /api/v1/auth/me
 * Update current user profile
 */
router.put('/me', authenticate, setOrgContext, async (req, res) => {
    try {
        const { userId, orgId } = req.auth;
        const { fullName, phone, designation, department, avatarUrl } = req.body;
        
        const { rows } = await db.query(
            `UPDATE users SET 
                full_name = COALESCE($1, full_name),
                phone = COALESCE($2, phone),
                designation = COALESCE($3, designation),
                department = COALESCE($4, department),
                avatar_url = COALESCE($5, avatar_url),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $6 AND org_id = $7
             RETURNING id, username, email, full_name, phone, designation, department, avatar_url`,
            [fullName, phone, designation, department, avatarUrl, userId, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        res.json({ success: true, user: rows[0] });
    } catch (err) {
        console.error('Update profile error:', err);
        res.status(500).json({ 
            error: 'PROFILE_UPDATE_FAILED', 
            message: 'Failed to update profile' 
        });
    }
});

/**
 * PUT /api/v1/auth/change-password
 * Change password
 */
router.put('/change-password', authenticate, async (req, res) => {
    try {
        const { userId, orgId } = req.auth;
        const { currentPassword, newPassword } = req.body;
        
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Current and new password required' 
            });
        }
        
        if (newPassword.length < 8) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'New password must be at least 8 characters' 
            });
        }
        
        // Get current password hash
        const { rows } = await db.query(
            'SELECT password_hash FROM users WHERE id = $1 AND org_id = $2',
            [userId, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
        }
        
        // Verify current password
        const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
        if (!valid) {
            return res.status(401).json({ 
                error: 'INVALID_PASSWORD', 
                message: 'Current password is incorrect' 
            });
        }
        
        // Hash new password
        const newHash = await bcrypt.hash(newPassword, 12);
        
        // Update password and invalidate all sessions
        await db.query(
            'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [newHash, userId]
        );
        
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND org_id = $2',
            [userId, orgId]
        );
        
        // Blacklist current token
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(' ')[1];
        if (token) {await blacklistToken(token);}
        
        res.json({ success: true, message: 'Password changed. Please login again.' });
    } catch (err) {
        console.error('Change password error:', err);
        res.status(500).json({ 
            error: 'PASSWORD_CHANGE_FAILED', 
            message: 'Failed to change password' 
        });
    }
});

/**
 * POST /api/v1/auth/forgot-password
 * Request password reset
 */
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        
        if (!email) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Email required' 
            });
        }
        
        const { rows } = await db.query(
            `SELECT u.id, u.org_id, u.full_name, o.name as org_name 
             FROM users u JOIN organizations o ON o.id = u.org_id 
             WHERE u.email = $1 AND u.status = 'active'`,
            [email.toLowerCase()]
        );
        
        // Always return success to prevent email enumeration
        if (rows.length === 0) {
            return res.json({ success: true, message: 'If the email exists, a reset link has been sent' });
        }
        
        const user = rows[0];
        const reset = generatePasswordResetToken();
        
        // Store reset token
        await db.query(
            'UPDATE users SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3',
            [reset.token, reset.expiresAt, user.id]
        );
        
        // TODO: Send email with reset link
        // await sendPasswordResetEmail(user.email, user.full_name, reset.token, user.org_name);
        
        console.log(`Password reset token for ${user.email}: ${reset.token}`);
        
        res.json({ success: true, message: 'If the email exists, a reset link has been sent' });
    } catch (err) {
        console.error('Forgot password error:', err);
        res.status(500).json({ 
            error: 'RESET_REQUEST_FAILED', 
            message: 'Failed to process reset request' 
        });
    }
});

/**
 * POST /api/v1/auth/reset-password
 * Reset password with token
 */
router.post('/reset-password', async (req, res) => {
    try {
        const { token, newPassword } = req.body;
        
        if (!token || !newPassword) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Token and new password required' 
            });
        }
        
        if (newPassword.length < 8) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Password must be at least 8 characters' 
            });
        }
        
        const { rows } = await db.query(
            'SELECT id, org_id FROM users WHERE password_reset_token = $1 AND password_reset_expires > CURRENT_TIMESTAMP',
            [token]
        );
        
        if (rows.length === 0) {
            return res.status(400).json({ 
                error: 'INVALID_TOKEN', 
                message: 'Invalid or expired reset token' 
            });
        }
        
        const user = rows[0];
        const newHash = await bcrypt.hash(newPassword, 12);
        
        await db.query(
            `UPDATE users SET 
                password_hash = $1, 
                password_reset_token = NULL, 
                password_reset_expires = NULL,
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [newHash, user.id]
        );
        
        // Invalidate all sessions
        await db.query(
            'UPDATE user_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE user_id = $1',
            [user.id]
        );
        
        res.json({ success: true, message: 'Password reset successful. Please login.' });
    } catch (err) {
        console.error('Reset password error:', err);
        res.status(500).json({ 
            error: 'PASSWORD_RESET_FAILED', 
            message: 'Failed to reset password' 
        });
    }
});

// ============================================
// VENDOR PORTAL AUTHENTICATION
// ============================================

/**
 * POST /api/v1/auth/vendor/login
 * Vendor portal login
 */
router.post('/vendor/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({ 
                error: 'VALIDATION_ERROR', 
                message: 'Email and password required' 
            });
        }
        
        const { rows } = await db.query(
            `SELECT vpu.*, a.name as vendor_name, a.gstin as vendor_gstin, o.name as org_name
             FROM vendor_portal_users vpu
             JOIN accounts a ON a.id = vpu.vendor_id
             JOIN organizations o ON o.id = vpu.org_id
             WHERE vpu.email = $1 AND vpu.status = 'active' AND a.status = 'active' AND o.is_active = true`,
            [email.toLowerCase()]
        );
        
        if (rows.length === 0) {
            return res.status(401).json({ 
                error: 'INVALID_CREDENTIALS', 
                message: 'Invalid credentials' 
            });
        }
        
        const vendorUser = rows[0];
        
        // Verify password
        const validPassword = await bcrypt.compare(password, vendorUser.password_hash);
        if (!validPassword) {
            return res.status(401).json({ 
                error: 'INVALID_CREDENTIALS', 
                message: 'Invalid credentials' 
            });
        }
        
        // Create session
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
        
        await db.query(
            `INSERT INTO vendor_portal_sessions (org_id, vendor_user_id, session_token, ip_address, user_agent, device_info, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [vendorUser.org_id, vendorUser.id, sessionToken, req.ip, req.get('User-Agent'), 
                JSON.stringify({}), expiresAt]
        );
        
        await db.query(
            'UPDATE vendor_portal_users SET last_login_at = CURRENT_TIMESTAMP, last_seen_at = CURRENT_TIMESTAMP, session_token = $1 WHERE id = $2',
            [sessionToken, vendorUser.id]
        );
        
        // Generate vendor token
        const vendorPayload = {
            vendorUserId: vendorUser.id,
            vendorId: vendorUser.vendor_id,
            vendorName: vendorUser.vendor_name,
            orgId: vendorUser.org_id,
            orgName: vendorUser.org_name,
            email: vendorUser.email,
            fullName: vendorUser.full_name
        };
        
        const vendorToken = generateVendorToken(vendorPayload);
        
        res.json({
            success: true,
            vendorUser: {
                id: vendorUser.id,
                vendorId: vendorUser.vendor_id,
                vendorName: vendorUser.vendor_name,
                vendorGstin: vendorUser.vendor_gstin,
                email: vendorUser.email,
                fullName: vendorUser.full_name,
                phone: vendorUser.phone,
                designation: vendorUser.designation
            },
            org: { id: vendorUser.org_id, name: vendorUser.org_name },
            tokens: {
                accessToken: vendorToken,
                expiresIn: 24 * 60 * 60
            }
        });
    } catch (err) {
        console.error('Vendor login error:', err);
        res.status(500).json({ 
            error: 'VENDOR_LOGIN_FAILED', 
            message: 'Login failed' 
        });
    }
});

/**
 * POST /api/v1/auth/vendor/logout
 * Vendor portal logout
 */
router.post('/vendor/logout', async (req, res) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader?.split(' ')[1];
        
        if (token) {
            // Invalidate vendor session
            await db.query(
                'UPDATE vendor_portal_sessions SET status = \'logged_out\', logged_out_at = CURRENT_TIMESTAMP WHERE session_token = $1',
                [token]
            );
            
            // Clear vendor user session token
            await db.query(
                'UPDATE vendor_portal_users SET session_token = NULL, last_seen_at = CURRENT_TIMESTAMP WHERE session_token = $1',
                [token]
            );
        }
        
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (err) {
        console.error('Vendor logout error:', err);
        res.status(500).json({ 
            error: 'VENDOR_LOGOUT_FAILED', 
            message: 'Logout failed' 
        });
    }
});

/**
 * GET /api/v1/auth/vendor/me
 * Get vendor user profile
 */
router.get('/vendor/me', async (req, res) => {
    // This will be protected by authenticateVendor middleware in the main router
    res.json({ success: true, vendorUser: req.vendorAuth?.vendorUser, org: req.vendorAuth?.org });
});

module.exports = router;