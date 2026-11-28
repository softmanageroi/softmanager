/**
 * Authentication Middleware for BusinessOS
 * Handles JWT verification, session validation, and user context
 */

const jwt = require('jsonwebtoken');
const db = require('../../database');
const { 
    decodeToken, 
    isTokenExpired, 
    extractTokenFromHeader, 
    isTokenBlacklisted,
    TOKEN_ISSUER,
    TOKEN_AUDIENCE 
} = require('../utils/jwt');

// JWT Secret from environment
const JWT_SECRET = process.env.JWT_SECRET || 'businessos_jwt_secret_change_in_production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'businessos_refresh_secret_change_in_production';

/**
 * Verify access token
 */
async function verifyAccessToken(token) {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            issuer: TOKEN_ISSUER,
            audience: TOKEN_AUDIENCE,
            algorithms: ['HS256']
        });
        return { valid: true, payload: decoded };
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return { valid: false, error: 'TOKEN_EXPIRED', message: 'Access token has expired' };
        }
        if (err.name === 'JsonWebTokenError') {
            return { valid: false, error: 'INVALID_TOKEN', message: 'Invalid access token' };
        }
        return { valid: false, error: 'VERIFICATION_FAILED', message: err.message };
    }
}

/**
 * Verify refresh token
 */
async function verifyRefreshToken(token) {
    try {
        const decoded = jwt.verify(token, JWT_REFRESH_SECRET, {
            issuer: TOKEN_ISSUER,
            audience: TOKEN_AUDIENCE,
            algorithms: ['HS256']
        });
        return { valid: true, payload: decoded };
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return { valid: false, error: 'REFRESH_EXPIRED', message: 'Refresh token has expired' };
        }
        return { valid: false, error: 'INVALID_REFRESH', message: 'Invalid refresh token' };
    }
}

/**
 * Verify vendor portal token
 */
async function verifyVendorToken(token) {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            issuer: TOKEN_ISSUER,
            audience: 'businessos-vendor-portal',
            algorithms: ['HS256']
        });
        return { valid: true, payload: decoded };
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return { valid: false, error: 'VENDOR_TOKEN_EXPIRED', message: 'Vendor token has expired' };
        }
        return { valid: false, error: 'INVALID_VENDOR_TOKEN', message: 'Invalid vendor token' };
    }
}

/**
 * Main authentication middleware
 * Attaches user, org, and permissions to req.auth
 */
async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const token = extractTokenFromHeader(authHeader);
        
        if (!token) {
            return res.status(401).json({ 
                error: 'AUTHENTICATION_REQUIRED', 
                message: 'Access token required' 
            });
        }
        
        // Check blacklist (async with Redis support)
        const blacklisted = await isTokenBlacklisted(token);
        if (blacklisted) {
            return res.status(401).json({ 
                error: 'TOKEN_REVOKED', 
                message: 'Token has been revoked' 
            });
        }
        
        // Verify token
        const result = await verifyAccessToken(token);
        if (!result.valid) {
            return res.status(401).json({ 
                error: result.error, 
                message: result.message 
            });
        }
        
        const payload = result.payload;
        
        // Verify user still exists and is active
        const { rows } = await db.query(
            `SELECT u.*, o.name as org_name, o.settings as org_settings
             FROM users u
             JOIN organizations o ON o.id = u.org_id
             WHERE u.id = $1 AND u.org_id = $2 AND u.status = 'active' AND o.is_active = true`,
            [payload.userId, payload.orgId]
        );
        
        if (rows.length === 0) {
            return res.status(401).json({ 
                error: 'USER_NOT_FOUND', 
                message: 'User not found or inactive' 
            });
        }
        
        const user = rows[0];
        
        // Check if session matches (for concurrent session control)
        if (user.session_token && user.session_token !== payload.sessionId) {
            return res.status(401).json({ 
                error: 'SESSION_INVALIDATED', 
                message: 'Session has been invalidated' 
            });
        }
        
        // Get user roles and permissions
        const rolesResult = await db.query(
            `SELECT r.id, r.name, r.priority
             FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)`,
            [user.id]
        );
        
        const permissionsResult = await db.query(
            `SELECT DISTINCT p.resource, p.action, p.scope, p.conditions
             FROM user_roles ur
             JOIN permissions p ON p.role_id = ur.role_id
             WHERE ur.user_id = $1 AND (ur.expires_at IS NULL OR ur.expires_at > CURRENT_TIMESTAMP)`,
            [user.id]
        );
        
        // Attach auth context to request
        req.auth = {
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
                isSuperAdmin: user.is_super_admin
            },
            org: {
                id: user.org_id,
                name: user.org_name,
                settings: user.org_settings
            },
            branch: user.branch_id ? { id: user.branch_id } : null,
            warehouse: user.warehouse_id ? { id: user.warehouse_id } : null,
            roles: rolesResult.rows,
            permissions: permissionsResult.rows,
            sessionId: payload.sessionId,
            tokenId: payload.jti
        };
        
        // Set PostgreSQL session variables for RLS
        await db.query('SET LOCAL app.current_user_id = $1', [user.id]);
        await db.query('SET LOCAL app.current_org_id = $1', [user.org_id]);
        if (user.branch_id) {
            await db.query('SET LOCAL app.current_branch_id = $1', [user.branch_id]);
        }
        if (user.warehouse_id) {
            await db.query('SET LOCAL app.current_warehouse_id = $1', [user.warehouse_id]);
        }
        await db.query('SET LOCAL app.current_session_id = $1', [payload.sessionId]);
        
        next();
    } catch (err) {
        console.error('Authentication error:', err);
        res.status(500).json({ 
            error: 'AUTHENTICATION_ERROR', 
            message: 'Authentication failed' 
        });
    }
}

/**
 * Optional authentication - doesn't fail if no token
 */
async function optionalAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = extractTokenFromHeader(authHeader);
    
    if (!token) {
        req.auth = null;
        return next();
    }
    
    // Try to authenticate but don't fail
    try {
        const result = await verifyAccessToken(token);
        const blacklisted = await isTokenBlacklisted(token);
        if (result.valid && !blacklisted) {
            const payload = result.payload;
            const { rows } = await db.query(
                'SELECT u.*, o.name as org_name FROM users u JOIN organizations o ON o.id = u.org_id WHERE u.id = $1 AND u.org_id = $2 AND u.status = \'active\'',
                [payload.userId, payload.orgId]
            );
            if (rows.length > 0) {
                req.auth = { user: rows[0], org: { id: rows[0].org_id, name: rows[0].org_name } };
            }
        }
    } catch (e) {
        // Ignore errors for optional auth
    }
    
    next();
}

/**
 * Vendor portal authentication middleware
 */
async function authenticateVendor(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const token = extractTokenFromHeader(authHeader);
        
        if (!token) {
            return res.status(401).json({ 
                error: 'VENDOR_AUTH_REQUIRED', 
                message: 'Vendor portal token required' 
            });
        }
        
        const result = await verifyVendorToken(token);
        if (!result.valid) {
            return res.status(401).json({ 
                error: result.error, 
                message: result.message 
            });
        }
        
        const payload = result.payload;
        
        // Verify vendor user exists and is active
        const { rows } = await db.query(
            `SELECT vpu.*, a.name as vendor_name, a.gstin as vendor_gstin, o.name as org_name
             FROM vendor_portal_users vpu
             JOIN accounts a ON a.id = vpu.vendor_id
             JOIN organizations o ON o.id = vpu.org_id
             WHERE vpu.id = $1 AND vpu.org_id = $2 AND vpu.status = 'active' AND a.status = 'active'`,
            [payload.vendorUserId, payload.orgId]
        );
        
        if (rows.length === 0) {
            return res.status(401).json({ 
                error: 'VENDOR_USER_NOT_FOUND', 
                message: 'Vendor user not found or inactive' 
            });
        }
        
        const vendorUser = rows[0];
        
        // Verify session
        const sessionResult = await db.query(
            'SELECT * FROM vendor_portal_sessions WHERE session_token = $1 AND vendor_user_id = $2 AND status = \'active\' AND expires_at > CURRENT_TIMESTAMP',
            [token, vendorUser.id]
        );
        
        if (sessionResult.rows.length === 0) {
            return res.status(401).json({ 
                error: 'VENDOR_SESSION_INVALID', 
                message: 'Vendor session invalid or expired' 
            });
        }
        
        // Update last activity
        await db.query(
            'UPDATE vendor_portal_sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = $1',
            [sessionResult.rows[0].id]
        );
        
        req.vendorAuth = {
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
            org: {
                id: vendorUser.org_id,
                name: vendorUser.org_name
            },
            sessionId: sessionResult.rows[0].id
        };
        
        // Set RLS context
        await db.query('SET LOCAL app.current_org_id = $1', [vendorUser.org_id]);
        await db.query('SET LOCAL app.current_vendor_id = $1', [vendorUser.vendor_id]);
        await db.query('SET LOCAL app.current_user_role = \'vendor\'');
        
        next();
    } catch (err) {
        console.error('Vendor authentication error:', err);
        res.status(500).json({ 
            error: 'VENDOR_AUTH_ERROR', 
            message: 'Vendor authentication failed' 
        });
    }
}

/**
 * Generate access token
 */
function generateAccessToken(payload) {
    return jwt.sign(payload, JWT_SECRET, {
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        expiresIn: '15m',
        algorithm: 'HS256',
        jwtid: require('crypto').randomBytes(16).toString('hex')
    });
}

/**
 * Generate refresh token
 */
function generateRefreshToken(payload) {
    return jwt.sign(payload, JWT_REFRESH_SECRET, {
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        expiresIn: '7d',
        algorithm: 'HS256',
        jwtid: require('crypto').randomBytes(16).toString('hex')
    });
}

/**
 * Generate vendor portal token
 */
function generateVendorToken(payload) {
    return jwt.sign(payload, JWT_SECRET, {
        issuer: TOKEN_ISSUER,
        audience: 'businessos-vendor-portal',
        expiresIn: '24h',
        algorithm: 'HS256',
        jwtid: require('crypto').randomBytes(16).toString('hex')
    });
}

module.exports = {
    authenticate,
    optionalAuth,
    authenticateVendor,
    verifyAccessToken,
    verifyRefreshToken,
    verifyVendorToken,
    generateAccessToken,
    generateRefreshToken,
    generateVendorToken,
    JWT_SECRET,
    JWT_REFRESH_SECRET
};