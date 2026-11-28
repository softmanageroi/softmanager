/**
 * Organization Scope Middleware for BusinessOS
 * Sets PostgreSQL session variables for Row Level Security (RLS)
 * Ensures all queries are automatically scoped to the current organization
 */

const db = require('../../database');

/**
 * Set organization context for RLS
 * Must be called after authentication middleware
 */
async function setOrgContext(req, res, next) {
    try {
        if (!req.auth || !req.auth.org) {
            return res.status(401).json({ 
                error: 'ORG_CONTEXT_REQUIRED', 
                message: 'Organization context not available' 
            });
        }
        
        const { org, user, branch, warehouse, sessionId } = req.auth;
        
        // Set PostgreSQL session variables for RLS policies
        const queries = [
            'SET LOCAL app.current_org_id = $1',
            'SET LOCAL app.current_user_id = $2',
            'SET LOCAL app.current_session_id = $3'
        ];
        const params = [org.id, user.id, sessionId];
        
        if (branch) {
            queries.push('SET LOCAL app.current_branch_id = $1');
            params.push(branch.id);
        }
        
        if (warehouse) {
            queries.push('SET LOCAL app.current_warehouse_id = $1');
            params.push(warehouse.id);
        }
        
        // Execute all SET commands
        for (let i = 0; i < queries.length; i++) {
            await db.query(queries[i], [params[i]]);
        }
        
        // Store org context in request for easy access
        req.orgContext = {
            orgId: org.id,
            orgName: org.name,
            userId: user.id,
            branchId: branch?.id || null,
            warehouseId: warehouse?.id || null,
            sessionId: sessionId
        };
        
        next();
    } catch (err) {
        console.error('Org context error:', err);
        res.status(500).json({ 
            error: 'ORG_CONTEXT_ERROR', 
            message: 'Failed to set organization context' 
        });
    }
}

/**
 * Middleware to validate organization access
 * Ensures user can only access their own organization's data
 */
function validateOrgAccess(req, res, next) {
    // For API routes, the org_id should come from authenticated user context
    // not from request params/body (prevents org traversal attacks)
    
    if (req.auth && req.auth.org) {
        // Override any org_id in params/body with authenticated user's org
        if (req.params.orgId && req.params.orgId !== req.auth.org.id) {
            return res.status(403).json({ 
                error: 'ORG_ACCESS_DENIED', 
                message: 'Cannot access other organization\'s data' 
            });
        }
        if (req.body.orgId && req.body.orgId !== req.auth.org.id) {
            return res.status(403).json({ 
                error: 'ORG_ACCESS_DENIED', 
                message: 'Cannot create data for other organization' 
            });
        }
        if (req.query.orgId && req.query.orgId !== req.auth.org.id) {
            return res.status(403).json({ 
                error: 'ORG_ACCESS_DENIED', 
                message: 'Cannot query other organization\'s data' 
            });
        }
    }
    
    next();
}

/**
 * Middleware for super admin routes
 * Allows super admins to access any organization
 */
function requireSuperAdmin(req, res, next) {
    if (!req.auth || !req.auth.user.isSuperAdmin) {
        return res.status(403).json({ 
            error: 'SUPER_ADMIN_REQUIRED', 
            message: 'Super admin access required' 
        });
    }
    next();
}

/**
 * Middleware to allow super admin to impersonate org context
 * Super admins can optionally specify org_id in header for cross-org operations
 */
async function superAdminOrgScope(req, res, next) {
    if (!req.auth || !req.auth.user.isSuperAdmin) {
        return next(); // Not a super admin, use normal org context
    }
    
    // Super admin can override org context via header
    const overrideOrgId = req.headers['x-org-id'];
    
    if (overrideOrgId) {
        // Validate the org exists and is active
        const { rows } = await db.query(
            'SELECT id, name FROM organizations WHERE id = $1 AND is_active = true',
            [overrideOrgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ 
                error: 'ORG_NOT_FOUND', 
                message: 'Organization not found or inactive' 
            });
        }
        
        // Override the org context
        await db.query('SET LOCAL app.current_org_id = $1', [overrideOrgId]);
        await db.query('SET LOCAL app.current_user_id = $1', [req.auth.user.id]);
        await db.query('SET LOCAL app.current_session_id = $1', [req.auth.sessionId]);
        
        req.orgContext = {
            ...req.orgContext,
            orgId: overrideOrgId,
            orgName: rows[0].name,
            isImpersonating: true
        };
    }
    
    next();
}

/**
 * Branch scope middleware
 * For users with branch-level access, ensure branch context is set
 */
async function setBranchContext(req, res, next) {
    if (!req.auth || !req.auth.branch) {
        return next(); // No branch context needed
    }
    
    try {
        // Verify branch belongs to user's org
        const { rows } = await db.query(
            'SELECT id, name FROM branches WHERE id = $1 AND org_id = $2 AND is_active = true',
            [req.auth.branch.id, req.auth.org.id]
        );
        
        if (rows.length === 0) {
            return res.status(403).json({ 
                error: 'INVALID_BRANCH', 
                message: 'Branch not found or access denied' 
            });
        }
        
        await db.query('SET LOCAL app.current_branch_id = $1', [req.auth.branch.id]);
        req.orgContext.branchId = req.auth.branch.id;
        req.orgContext.branchName = rows[0].name;
        
        next();
    } catch (err) {
        console.error('Branch context error:', err);
        res.status(500).json({ 
            error: 'BRANCH_CONTEXT_ERROR', 
            message: 'Failed to set branch context' 
        });
    }
}

/**
 * Warehouse scope middleware
 */
async function setWarehouseContext(req, res, next) {
    if (!req.auth || !req.auth.warehouse) {
        return next();
    }
    
    try {
        const { rows } = await db.query(
            'SELECT id, name FROM warehouses WHERE id = $1 AND org_id = $2 AND is_active = true',
            [req.auth.warehouse.id, req.auth.org.id]
        );
        
        if (rows.length === 0) {
            return res.status(403).json({ 
                error: 'INVALID_WAREHOUSE', 
                message: 'Warehouse not found or access denied' 
            });
        }
        
        await db.query('SET LOCAL app.current_warehouse_id = $1', [req.auth.warehouse.id]);
        req.orgContext.warehouseId = req.auth.warehouse.id;
        req.orgContext.warehouseName = rows[0].name;
        
        next();
    } catch (err) {
        console.error('Warehouse context error:', err);
        res.status(500).json({ 
            error: 'WAREHOUSE_CONTEXT_ERROR', 
            message: 'Failed to set warehouse context' 
        });
    }
}

/**
 * Get current org context from request
 */
function getOrgContext(req) {
    return req.orgContext || (req.auth ? {
        orgId: req.auth.org?.id,
        orgName: req.auth.org?.name,
        userId: req.auth.user?.id,
        branchId: req.auth.branch?.id || null,
        warehouseId: req.auth.warehouse?.id || null,
        sessionId: req.auth.sessionId
    } : null);
}

/**
 * Middleware to ensure org context is available
 * Useful for routes that need org context but might not have full auth
 */
function requireOrgContext(req, res, next) {
    const ctx = getOrgContext(req);
    if (!ctx || !ctx.orgId) {
        return res.status(400).json({ 
            error: 'ORG_CONTEXT_MISSING', 
            message: 'Organization context is required for this operation' 
        });
    }
    next();
}

module.exports = {
    setOrgContext,
    validateOrgAccess,
    requireSuperAdmin,
    superAdminOrgScope,
    setBranchContext,
    setWarehouseContext,
    getOrgContext,
    requireOrgContext
};