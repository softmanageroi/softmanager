/**
 * RBAC Middleware for BusinessOS
 * Role-Based Access Control with resource/action/scope permissions
 */

const db = require('../../database');

/**
 * Permission check result
 */
class PermissionResult {
    constructor(allowed, reason = null, scope = null) {
        this.allowed = allowed;
        this.reason = reason;
        this.scope = scope;
    }
    
    static allow(scope = 'all') {
        return new PermissionResult(true, null, scope);
    }
    
    static deny(reason) {
        return new PermissionResult(false, reason, null);
    }
}

/**
 * Check if user has specific permission
 * @param {Object} req - Express request with auth context
 * @param {string} resource - Resource name (e.g., 'purchase_order')
 * @param {string} action - Action name (e.g., 'create', 'read', 'update', 'delete', 'approve')
 * @param {Object} options - Additional options
 * @returns {Promise<PermissionResult>}
 */
async function checkPermission(req, resource, action, options = {}) {
    if (!req.auth || !req.auth.permissions) {
        return PermissionResult.deny('No authentication context');
    }
    
    const { permissions, user, org, branch, warehouse } = req.auth;
    const { resourceId, scope: requestedScope, bypassSuperAdmin = true } = options;
    
    // Super admin bypass
    if (bypassSuperAdmin && user.isSuperAdmin) {
        return PermissionResult.allow('all');
    }
    
    // Find matching permissions
    const matchingPermissions = permissions.filter(p => 
        p.resource === resource && p.action === action
    );
    
    if (matchingPermissions.length === 0) {
        return PermissionResult.deny(`No permission for ${resource}:${action}`);
    }
    
    // Check each matching permission's scope
    for (const perm of matchingPermissions) {
        const scopeCheck = await checkScope(req, perm, resourceId, requestedScope);
        if (scopeCheck.allowed) {
            return PermissionResult.allow(scopeCheck.scope);
        }
    }
    
    return PermissionResult.deny('Insufficient scope for this resource');
}

/**
 * Check permission scope
 * @param {Object} req - Express request
 * @param {Object} perm - Permission object from database
 * @param {string} resourceId - Specific resource ID being accessed
 * @param {string} requestedScope - Explicitly requested scope
 * @returns {Promise<PermissionResult>}
 */
async function checkScope(req, perm, resourceId, requestedScope) {
    const { user, org, branch, warehouse } = req.auth;
    const scope = requestedScope || perm.scope;
    const conditions = perm.conditions || {};
    
    switch (scope) {
    case 'all':
        // Organization-wide access
        return PermissionResult.allow('all');
            
    case 'branch':
        // Branch-level access
        if (!branch) {
            return PermissionResult.deny('Branch context required');
        }
        // If resourceId provided, verify it belongs to user's branch
        if (resourceId) {
            const belongs = await resourceBelongsToBranch(req, resourceId, branch.id, perm.resource);
            if (!belongs) {
                return PermissionResult.deny('Resource not in your branch');
            }
        }
        return PermissionResult.allow('branch');
            
    case 'warehouse':
        // Warehouse-level access
        if (!warehouse) {
            return PermissionResult.deny('Warehouse context required');
        }
        if (resourceId) {
            const belongs = await resourceBelongsToWarehouse(req, resourceId, warehouse.id, perm.resource);
            if (!belongs) {
                return PermissionResult.deny('Resource not in your warehouse');
            }
        }
        return PermissionResult.allow('warehouse');
            
    case 'own': {
        // Own records only
        if (!resourceId) {
            return PermissionResult.deny('Resource ID required for own scope');
        }
        const isOwner = await resourceOwnedByUser(resourceId, user.id, perm.resource);
        if (!isOwner) {
            return PermissionResult.deny('Not authorized to access this resource');
        }
        return PermissionResult.allow('own');
    }
            
    case 'team':
        // Team/department level
        if (!user.department) {
            return PermissionResult.deny('Department context required');
        }
        if (resourceId) {
            const belongs = await resourceBelongsToDepartment(req, resourceId, user.department, perm.resource);
            if (!belongs) {
                return PermissionResult.deny('Resource not in your department');
            }
        }
        return PermissionResult.allow('team');
            
    case 'vendor':
        // Vendor portal access - vendor can only see their own data
        // This is handled by vendor authentication middleware
        return PermissionResult.allow('vendor');
            
    default:
        // Custom scope - evaluate conditions
        return await evaluateCustomScope(req, perm, resourceId, conditions);
    }
}

/**
 * Check if resource belongs to branch
 */
async function resourceBelongsToBranch(req, resourceId, branchId, resourceType) {
    const tableMap = {
        'purchase_order': 'purchase_orders',
        'purchase_indent': 'purchase_indents',
        'rfq': 'rfqs',
        'quotation': 'vendor_quotations',
        'mrn': 'mrns',
        'stock_transfer': 'stock_transfers',
        'material_issue': 'material_issues',
        'item': 'items',
        'account': 'accounts',
        'user': 'users'
    };
    
    const table = tableMap[resourceType];
    if (!table) {
        return true; // Unknown resource, allow
    }
    
    const { rows } = await db.query(
        `SELECT 1 FROM ${table} WHERE id = $1 AND branch_id = $2 AND org_id = $3`,
        [resourceId, branchId, req.auth.org.id]
    );
    
    return rows.length > 0;
}

/**
 * Check if resource belongs to warehouse
 */
async function resourceBelongsToWarehouse(req, resourceId, warehouseId, resourceType) {
    const tableMap = {
        'stock_ledger': 'stock_ledger',
        'stock_balance': 'stock_balances',
        'material_issue': 'material_issues',
        'stock_transfer': 'stock_transfers',
        'mrn': 'mrns'
    };
    
    const table = tableMap[resourceType];
    if (!table) {
        return true;
    }
    
    const { rows } = await db.query(
        `SELECT 1 FROM ${table} WHERE id = $1 AND warehouse_id = $2 AND org_id = $3`,
        [resourceId, warehouseId, req.auth.org.id]
    );
    
    return rows.length > 0;
}

/**
 * Check if resource owned by user
 */
async function resourceOwnedByUser(req, resourceId, userId, resourceType) {
    const tableMap = {
        'purchase_order': 'purchase_orders',
        'purchase_indent': 'purchase_indents',
        'rfq': 'rfqs',
        'quotation': 'vendor_quotations',
        'mrn': 'mrns',
        'expense': 'expenses',
        'payment': 'payments',
        'receipt': 'receipts'
    };
    
    const table = tableMap[resourceType];
    if (!table) {
        return true;
    }
    
    const { rows } = await db.query(
        `SELECT 1 FROM ${table} WHERE id = $1 AND created_by = $2 AND org_id = $3`,
        [resourceId, userId, req.auth.org.id]
    );
    
    return rows.length > 0;
}

/**
 * Check if resource belongs to department
 */
async function resourceBelongsToDepartment(req, resourceId, department, resourceType) {
    // For users, check department
    if (resourceType === 'user') {
        const { rows } = await db.query(
            'SELECT 1 FROM users WHERE id = $1 AND department = $2 AND org_id = $3',
            [resourceId, department, req.auth.org.id]
        );
        return rows.length > 0;
    }
    return true;
}

/**
 * Evaluate custom scope conditions
 */
async function evaluateCustomScope(req, perm, resourceId, conditions) {
    // Custom conditions can include:
    // - min_amount, max_amount (for financial approvals)
    // - status (only certain statuses)
    // - custom SQL condition
    
    if (conditions.min_amount || conditions.max_amount) {
        // Would need to fetch resource and check amount
        // Implementation depends on resource type
    }
    
    if (conditions.allowed_statuses) {
        // Check resource status
    }
    
    return PermissionResult.allow('custom');
}

/**
 * Middleware factory for permission checking
 * Usage: router.post('/po', requirePermission('purchase_order', 'create'), handler)
 */
function requirePermission(resource, action, options = {}) {
    return async (req, res, next) => {
        try {
            const result = await checkPermission(req, resource, action, {
                resourceId: req.params.id || req.body.id,
                ...options
            });
            
            if (!result.allowed) {
                return res.status(403).json({
                    error: 'PERMISSION_DENIED',
                    message: result.reason || `Permission denied for ${resource}:${action}`,
                    resource,
                    action,
                    requiredScope: options.scope
                });
            }
            
            // Attach permission scope to request for downstream use
            req.permissionScope = result.scope;
            next();
        } catch (err) {
            console.error('Permission check error:', err);
            res.status(500).json({ 
                error: 'PERMISSION_CHECK_FAILED', 
                message: 'Failed to verify permissions' 
            });
        }
    };
}

/**
 * Middleware for multiple permissions (OR logic)
 * User needs at least one of the permissions
 */
function requireAnyPermission(permissions) {
    return async (req, res, next) => {
        try {
            for (const { resource, action, options } of permissions) {
                const result = await checkPermission(req, resource, action, options);
                if (result.allowed) {
                    req.permissionScope = result.scope;
                    return next();
                }
            }
            
            res.status(403).json({
                error: 'PERMISSION_DENIED',
                message: `Requires one of: ${permissions.map(p => `${p.resource}:${p.action}`).join(', ')}`
            });
        } catch (err) {
            console.error('Permission check error:', err);
            res.status(500).json({ 
                error: 'PERMISSION_CHECK_FAILED', 
                message: 'Failed to verify permissions' 
            });
        }
    };
}

/**
 * Middleware for all permissions (AND logic)
 * User needs all permissions
 */
function requireAllPermissions(permissions) {
    return async (req, res, next) => {
        try {
            for (const { resource, action, options } of permissions) {
                const result = await checkPermission(req, resource, action, options);
                if (!result.allowed) {
                    return res.status(403).json({
                        error: 'PERMISSION_DENIED',
                        message: `Missing permission: ${resource}:${action}`,
                        resource,
                        action
                    });
                }
            }
            next();
        } catch (err) {
            console.error('Permission check error:', err);
            res.status(500).json({ 
                error: 'PERMISSION_CHECK_FAILED', 
                message: 'Failed to verify permissions' 
            });
        }
    };
}

/**
 * Get user's effective permissions for a resource
 * Returns all actions user can perform on resource
 */
async function getUserResourcePermissions(req, resource) {
    if (!req.auth || !req.auth.permissions) {return [];}
    
    return req.auth.permissions
        .filter(p => p.resource === resource)
        .map(p => ({
            action: p.action,
            scope: p.scope,
            conditions: p.conditions
        }));
}

/**
 * Check if user can access specific resource instance
 * Combines permission check with resource ownership/visibility
 */
async function canAccessResource(req, resource, resourceId, action = 'read') {
    const permResult = await checkPermission(req, resource, action, { resourceId });
    return permResult.allowed;
}

/**
 * Middleware to filter query results based on permissions
 * Automatically adds WHERE clauses for branch/warehouse/own scope
 */
function applyPermissionFilter(resource, action) {
    return async (req, res, next) => {
        try {
            const permissions = await getUserResourcePermissions(req, resource);
            
            if (permissions.length === 0) {
                return res.status(403).json({
                    error: 'PERMISSION_DENIED',
                    message: `No access to ${resource}`
                });
            }
            
            // Check if user has 'all' scope
            const hasAllScope = permissions.some(p => p.scope === 'all');
            if (hasAllScope) {
                req.permissionFilter = { type: 'all' };
                return next();
            }
            
            // Build filter based on scopes
            const scopes = [...new Set(permissions.map(p => p.scope))];
            req.permissionFilter = { type: 'scoped', scopes, resource };
            
            next();
        } catch (err) {
            console.error('Permission filter error:', err);
            res.status(500).json({ 
                error: 'PERMISSION_FILTER_FAILED', 
                message: 'Failed to apply permission filter' 
            });
        }
    };
}

/**
 * Resource-specific permission helpers
 */
const ResourcePermissions = {
    // Purchase module
    purchaseOrder: {
        create: 'purchase_order:create',
        read: 'purchase_order:read',
        update: 'purchase_order:update',
        delete: 'purchase_order:delete',
        approve: 'purchase_order:approve',
        acknowledge: 'purchase_order:acknowledge',
        print: 'purchase_order:print'
    },
    purchaseIndent: {
        create: 'purchase_indent:create',
        read: 'purchase_indent:read',
        update: 'purchase_indent:update',
        delete: 'purchase_indent:delete',
        approve: 'purchase_indent:approve',
        convertToRFQ: 'purchase_indent:convert_rfq'
    },
    rfq: {
        create: 'rfq:create',
        read: 'rfq:read',
        update: 'rfq:update',
        delete: 'rfq:delete',
        send: 'rfq:send',
        receiveQuotation: 'rfq:receive_quotation'
    },
    vendorQuotation: {
        create: 'vendor_quotation:create',
        read: 'vendor_quotation:read',
        update: 'vendor_quotation:update',
        delete: 'vendor_quotation:delete',
        compare: 'vendor_quotation:compare',
        select: 'vendor_quotation:select'
    },
    mrn: {
        create: 'mrn:create',
        read: 'mrn:read',
        update: 'mrn:update',
        delete: 'mrn:delete',
        qualityCheck: 'mrn:quality_check',
        post: 'mrn:post'
    },
    
    // Inventory module
    stock: {
        read: 'stock:read',
        adjust: 'stock:adjust',
        transfer: 'stock:transfer',
        issue: 'stock:issue',
        viewLedger: 'stock:view_ledger',
        viewValuation: 'stock:view_valuation'
    },
    warehouse: {
        create: 'warehouse:create',
        read: 'warehouse:read',
        update: 'warehouse:update',
        delete: 'warehouse:delete'
    },
    
    // Finance module
    voucher: {
        create: 'voucher:create',
        read: 'voucher:read',
        update: 'voucher:update',
        delete: 'voucher:delete',
        approve: 'voucher:approve',
        cancel: 'voucher:cancel'
    },
    payment: {
        create: 'payment:create',
        read: 'payment:read',
        update: 'payment:update',
        delete: 'payment:delete',
        approve: 'payment:approve'
    },
    receipt: {
        create: 'receipt:create',
        read: 'receipt:read',
        update: 'receipt:update',
        delete: 'receipt:delete',
        approve: 'receipt:approve'
    },
    expense: {
        create: 'expense:create',
        read: 'expense:read',
        update: 'expense:update',
        delete: 'expense:delete',
        approve: 'expense:approve'
    },
    
    // Master data
    item: {
        create: 'item:create',
        read: 'item:read',
        update: 'item:update',
        delete: 'item:delete',
        import: 'item:import',
        export: 'item:export'
    },
    account: {
        create: 'account:create',
        read: 'account:read',
        update: 'account:update',
        delete: 'account:delete',
        import: 'account:import',
        export: 'account:export'
    },
    
    // Administration
    user: {
        create: 'user:create',
        read: 'user:read',
        update: 'user:update',
        delete: 'user:delete',
        assignRole: 'user:assign_role',
        resetPassword: 'user:reset_password'
    },
    role: {
        create: 'role:create',
        read: 'role:read',
        update: 'role:update',
        delete: 'role:delete',
        assignPermission: 'role:assign_permission'
    },
    organization: {
        create: 'organization:create',
        read: 'organization:read',
        update: 'organization:update',
        delete: 'organization:delete',
        manageSettings: 'organization:manage_settings'
    },
    
    // Vendor Portal
    vendorPortal: {
        viewPO: 'vendor_portal:view_po',
        acknowledgePO: 'vendor_portal:acknowledge_po',
        submitInvoice: 'vendor_portal:submit_invoice',
        viewPayments: 'vendor_portal:view_payments',
        viewLedger: 'vendor_portal:view_ledger',
        uploadDocument: 'vendor_portal:upload_document'
    },
    
    // Reports & Analytics
    report: {
        view: 'report:view',
        export: 'report:export',
        schedule: 'report:schedule',
        custom: 'report:custom'
    },
    
    // Audit
    audit: {
        view: 'audit:view',
        export: 'audit:export'
    }
};

/**
 * Helper to create permission string
 */
function perm(resource, action) {
    return `${resource}:${action}`;
}

module.exports = {
    checkPermission,
    requirePermission,
    requireAnyPermission,
    requireAllPermissions,
    getUserResourcePermissions,
    canAccessResource,
    applyPermissionFilter,
    ResourcePermissions,
    perm,
    PermissionResult
};