/**
 * Organization Routes for BusinessOS
 * Manage organizations, branches, warehouses, and organization settings
 */

const express = require('express');
const db = require('../../database');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { setOrgContext, validateOrgAccess, requireSuperAdmin, superAdminOrgScope } = require('../middleware/orgScope');
const { requirePermission, ResourcePermissions } = require('../middleware/rbac');

const router = express.Router();

// All routes require authentication and org context
router.use(authenticate);
router.use(setOrgContext);
router.use(validateOrgAccess);
router.use(superAdminOrgScope);

// ============================================
// ORGANIZATION ROUTES
// ============================================

/**
 * GET /api/v1/orgs/current
 * Get current organization details
 */
router.get('/current', async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT o.*, 
                (SELECT COUNT(*) FROM branches WHERE org_id = o.id AND is_active = true) as branch_count,
                (SELECT COUNT(*) FROM warehouses WHERE org_id = o.id AND is_active = true) as warehouse_count,
                (SELECT COUNT(*) FROM users WHERE org_id = o.id AND status = 'active') as user_count
             FROM organizations o
             WHERE o.id = $1`,
            [orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'ORG_NOT_FOUND', message: 'Organization not found' });
        }
        
        res.json({ success: true, organization: rows[0] });
    } catch (err) {
        console.error('Get org error:', err);
        res.status(500).json({ error: 'ORG_FETCH_FAILED', message: 'Failed to fetch organization' });
    }
});

/**
 * PUT /api/v1/orgs/current
 * Update current organization (Company Admin only)
 */
router.put('/current', requirePermission('organization', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { name, email, phone, address, gstin, pan, settings } = req.body;
        
        const { rows } = await db.query(
            `UPDATE organizations SET 
                name = COALESCE($1, name),
                email = COALESCE($2, email),
                phone = COALESCE($3, phone),
                address = COALESCE($4, address),
                gstin = COALESCE($5, gstin),
                pan = COALESCE($6, pan),
                settings = COALESCE($7, settings),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $8
             RETURNING *`,
            [name, email, phone, address, gstin, pan, settings ? JSON.stringify(settings) : null, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'ORG_NOT_FOUND', message: 'Organization not found' });
        }
        
        // Log audit
        await db.query(
            `INSERT INTO audit_logs (org_id, user_id, action, resource_type, resource_id, new_values, ip_address, user_agent, status)
             VALUES ($1, $2, 'UPDATE', 'organization', $1, $3, $4, $5, 'success')`,
            [orgId, req.auth.user.id, JSON.stringify(req.body), req.ip, req.get('User-Agent')]
        );
        
        res.json({ success: true, organization: rows[0] });
    } catch (err) {
        console.error('Update org error:', err);
        res.status(500).json({ error: 'ORG_UPDATE_FAILED', message: 'Failed to update organization' });
    }
});

/**
 * GET /api/v1/orgs/:id
 * Get organization by ID (Super Admin only)
 */
router.get('/:id', requireSuperAdmin, async (req, res) => {
    try {
        const { rows } = await db.query(
            `SELECT o.*, 
                (SELECT COUNT(*) FROM branches WHERE org_id = o.id AND is_active = true) as branch_count,
                (SELECT COUNT(*) FROM warehouses WHERE org_id = o.id AND is_active = true) as warehouse_count,
                (SELECT COUNT(*) FROM users WHERE org_id = o.id AND status = 'active') as user_count
             FROM organizations o
             WHERE o.id = $1`,
            [req.params.id]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'ORG_NOT_FOUND', message: 'Organization not found' });
        }
        
        res.json({ success: true, organization: rows[0] });
    } catch (err) {
        console.error('Get org error:', err);
        res.status(500).json({ error: 'ORG_FETCH_FAILED', message: 'Failed to fetch organization' });
    }
});

/**
 * POST /api/v1/orgs
 * Create new organization (Super Admin only)
 */
router.post('/', requireSuperAdmin, requirePermission('organization', 'create'), async (req, res) => {
    try {
        const { name, code, email, phone, address, gstin, pan, settings } = req.body;
        
        if (!name || !code) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Name and code are required' });
        }
        
        const { rows } = await db.query(
            `INSERT INTO organizations (name, code, email, phone, address, gstin, pan, settings, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
             RETURNING *`,
            [name, code.toUpperCase(), email, phone, address, gstin, pan, settings ? JSON.stringify(settings) : null]
        );
        
        // Create default branch and warehouse
        const org = rows[0];
        const branchResult = await db.query(
            `INSERT INTO branches (org_id, name, code, address, is_head_office, is_active)
             VALUES ($1, 'Head Office', 'HO', address, true, true)
             RETURNING id`,
            [org.id]
        );
        
        await db.query(
            `INSERT INTO warehouses (org_id, branch_id, name, code, address, is_default, is_active)
             VALUES ($1, $2, 'Main Warehouse', 'MAIN', address, true, true)`,
            [org.id, branchResult.rows[0].id]
        );
        
        // Create default voucher sequences
        const prefixes = ['PIU', 'RFQU', 'QRU', 'PO', 'MRN', 'MRI', 'STN', 'JV', 'PV', 'RV', 'CN', 'DN'];
        for (const prefix of prefixes) {
            await db.query(
                `INSERT INTO voucher_sequences (org_id, prefix, current_number, financial_year, padding_length)
                 VALUES ($1, $2, 0, to_char(CURRENT_DATE, 'YY') || '-' || to_char(CURRENT_DATE + INTERVAL '1 year', 'YY'), 5)
                 ON CONFLICT DO NOTHING`,
                [org.id, prefix]
            );
        }
        
        res.status(201).json({ success: true, organization: org });
    } catch (err) {
        console.error('Create org error:', err);
        if (err.code === '23505') { // Unique violation
            return res.status(409).json({ error: 'ORG_CODE_EXISTS', message: 'Organization code already exists' });
        }
        res.status(500).json({ error: 'ORG_CREATE_FAILED', message: 'Failed to create organization' });
    }
});

/**
 * PUT /api/v1/orgs/:id/status
 * Activate/deactivate organization (Super Admin only)
 */
router.put('/:id/status', requireSuperAdmin, async (req, res) => {
    try {
        const { isActive } = req.body;
        
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'isActive must be boolean' });
        }
        
        const { rows } = await db.query(
            'UPDATE organizations SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
            [isActive, req.params.id]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'ORG_NOT_FOUND', message: 'Organization not found' });
        }
        
        res.json({ success: true, organization: rows[0] });
    } catch (err) {
        console.error('Update org status error:', err);
        res.status(500).json({ error: 'ORG_STATUS_UPDATE_FAILED', message: 'Failed to update organization status' });
    }
});

// ============================================
// BRANCH ROUTES
// ============================================

/**
 * GET /api/v1/orgs/branches
 * List all branches for current organization
 */
router.get('/branches', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { page = 1, limit = 50, search, isActive } = req.query;
        const offset = (page - 1) * limit;
        
        let whereClause = 'WHERE org_id = $1';
        const params = [orgId];
        let paramIndex = 2;
        
        if (search) {
            whereClause += ` AND (name ILIKE $${paramIndex} OR code ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
            paramIndex++;
        }
        
        if (isActive !== undefined) {
            whereClause += ` AND is_active = $${paramIndex}`;
            params.push(isActive === 'true');
            paramIndex++;
        }
        
        const { rows: branches } = await db.query(
            `SELECT b.*, 
                (SELECT COUNT(*) FROM warehouses WHERE branch_id = b.id AND is_active = true) as warehouse_count,
                (SELECT COUNT(*) FROM users WHERE branch_id = b.id AND status = 'active') as user_count
             FROM branches b
             ${whereClause}
             ORDER BY b.is_head_office DESC, b.name
             LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
            [...params, parseInt(limit), offset]
        );
        
        const { rows: countResult } = await db.query(
            `SELECT COUNT(*) FROM branches ${whereClause}`,
            params
        );
        
        res.json({
            success: true,
            branches,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: parseInt(countResult[0].count),
                totalPages: Math.ceil(countResult[0].count / limit)
            }
        });
    } catch (err) {
        console.error('List branches error:', err);
        res.status(500).json({ error: 'BRANCHES_FETCH_FAILED', message: 'Failed to fetch branches' });
    }
});

/**
 * GET /api/v1/orgs/branches/:id
 * Get branch by ID
 */
router.get('/branches/:id', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT b.*, 
                (SELECT json_agg(w) FROM warehouses w WHERE w.branch_id = b.id AND w.is_active = true) as warehouses
             FROM branches b
             WHERE b.id = $1 AND b.org_id = $2`,
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
        }
        
        res.json({ success: true, branch: rows[0] });
    } catch (err) {
        console.error('Get branch error:', err);
        res.status(500).json({ error: 'BRANCH_FETCH_FAILED', message: 'Failed to fetch branch' });
    }
});

/**
 * POST /api/v1/orgs/branches
 * Create new branch
 */
router.post('/branches', requirePermission('organization', 'create'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { name, code, address, phone, email, gstin, isHeadOffice } = req.body;
        
        if (!name || !code) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Name and code are required' });
        }
        
        // Check code uniqueness within org
        const existing = await db.query(
            'SELECT 1 FROM branches WHERE org_id = $1 AND code = $2',
            [orgId, code.toUpperCase()]
        );
        if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'BRANCH_CODE_EXISTS', message: 'Branch code already exists in this organization' });
        }
        
        // If this is head office, unset other head offices
        if (isHeadOffice) {
            await db.query(
                'UPDATE branches SET is_head_office = false WHERE org_id = $1',
                [orgId]
            );
        }
        
        const { rows } = await db.query(
            `INSERT INTO branches (org_id, name, code, address, phone, email, gstin, is_head_office, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
             RETURNING *`,
            [orgId, name, code.toUpperCase(), address, phone, email, gstin, isHeadOffice || false]
        );
        
        res.status(201).json({ success: true, branch: rows[0] });
    } catch (err) {
        console.error('Create branch error:', err);
        res.status(500).json({ error: 'BRANCH_CREATE_FAILED', message: 'Failed to create branch' });
    }
});

/**
 * PUT /api/v1/orgs/branches/:id
 * Update branch
 */
router.put('/branches/:id', requirePermission('organization', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { name, code, address, phone, email, gstin, isHeadOffice, isActive } = req.body;
        
        // If setting as head office, unset others
        if (isHeadOffice) {
            await db.query(
                'UPDATE branches SET is_head_office = false WHERE org_id = $1 AND id != $2',
                [orgId, req.params.id]
            );
        }
        
        const { rows } = await db.query(
            `UPDATE branches SET 
                name = COALESCE($1, name),
                code = COALESCE($2, code),
                address = COALESCE($3, address),
                phone = COALESCE($4, phone),
                email = COALESCE($5, email),
                gstin = COALESCE($6, gstin),
                is_head_office = COALESCE($7, is_head_office),
                is_active = COALESCE($8, is_active),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $9 AND org_id = $10
             RETURNING *`,
            [name, code?.toUpperCase(), address, phone, email, gstin, isHeadOffice, isActive, req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
        }
        
        res.json({ success: true, branch: rows[0] });
    } catch (err) {
        console.error('Update branch error:', err);
        res.status(500).json({ error: 'BRANCH_UPDATE_FAILED', message: 'Failed to update branch' });
    }
});

/**
 * DELETE /api/v1/orgs/branches/:id
 * Delete branch (soft delete - set inactive)
 */
router.delete('/branches/:id', requirePermission('organization', 'delete'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        // Check if branch has active warehouses
        const { rows: warehouses } = await db.query(
            'SELECT 1 FROM warehouses WHERE branch_id = $1 AND is_active = true',
            [req.params.id]
        );
        if (warehouses.length > 0) {
            return res.status(400).json({ 
                error: 'BRANCH_HAS_WAREHOUSES', 
                message: 'Cannot delete branch with active warehouses. Deactivate warehouses first.' 
            });
        }
        
        // Check if branch has active users
        const { rows: users } = await db.query(
            'SELECT 1 FROM users WHERE branch_id = $1 AND status = \'active\'',
            [req.params.id]
        );
        if (users.length > 0) {
            return res.status(400).json({ 
                error: 'BRANCH_HAS_USERS', 
                message: 'Cannot delete branch with active users. Reassign users first.' 
            });
        }
        
        const { rows } = await db.query(
            'UPDATE branches SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND org_id = $2 RETURNING *',
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
        }
        
        res.json({ success: true, message: 'Branch deactivated successfully' });
    } catch (err) {
        console.error('Delete branch error:', err);
        res.status(500).json({ error: 'BRANCH_DELETE_FAILED', message: 'Failed to delete branch' });
    }
});

// ============================================
// WAREHOUSE ROUTES
// ============================================

/**
 * GET /api/v1/orgs/warehouses
 * List all warehouses for current organization
 */
router.get('/warehouses', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { page = 1, limit = 50, search, branchId, isActive } = req.query;
        const offset = (page - 1) * limit;
        
        let whereClause = 'WHERE w.org_id = $1';
        const params = [orgId];
        let paramIndex = 2;
        
        if (search) {
            whereClause += ` AND (w.name ILIKE $${paramIndex} OR w.code ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
            paramIndex++;
        }
        
        if (branchId) {
            whereClause += ` AND w.branch_id = $${paramIndex}`;
            params.push(branchId);
            paramIndex++;
        }
        
        if (isActive !== undefined) {
            whereClause += ` AND w.is_active = $${paramIndex}`;
            params.push(isActive === 'true');
            paramIndex++;
        }
        
        const { rows: warehouses } = await db.query(
            `SELECT w.*, b.name as branch_name, b.code as branch_code,
                (SELECT COUNT(*) FROM stock_balances WHERE warehouse_id = w.id AND quantity > 0) as items_in_stock
             FROM warehouses w
             LEFT JOIN branches b ON b.id = w.branch_id
             ${whereClause}
             ORDER BY w.is_default DESC, w.name
             LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
            [...params, parseInt(limit), offset]
        );
        
        const { rows: countResult } = await db.query(
            `SELECT COUNT(*) FROM warehouses w ${whereClause}`,
            params
        );
        
        res.json({
            success: true,
            warehouses,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: parseInt(countResult[0].count),
                totalPages: Math.ceil(countResult[0].count / limit)
            }
        });
    } catch (err) {
        console.error('List warehouses error:', err);
        res.status(500).json({ error: 'WAREHOUSES_FETCH_FAILED', message: 'Failed to fetch warehouses' });
    }
});

/**
 * GET /api/v1/orgs/warehouses/:id
 * Get warehouse by ID
 */
router.get('/warehouses/:id', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            `SELECT w.*, b.name as branch_name, b.code as branch_code
             FROM warehouses w
             LEFT JOIN branches b ON b.id = w.branch_id
             WHERE w.id = $1 AND w.org_id = $2`,
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'WAREHOUSE_NOT_FOUND', message: 'Warehouse not found' });
        }
        
        res.json({ success: true, warehouse: rows[0] });
    } catch (err) {
        console.error('Get warehouse error:', err);
        res.status(500).json({ error: 'WAREHOUSE_FETCH_FAILED', message: 'Failed to fetch warehouse' });
    }
});

/**
 * POST /api/v1/orgs/warehouses
 * Create new warehouse
 */
router.post('/warehouses', requirePermission('organization', 'create'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { branchId, name, code, address, phone, email, gstin, isDefault } = req.body;
        
        if (!branchId || !name || !code) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Branch ID, name and code are required' });
        }
        
        // Verify branch belongs to org
        const { rows: branchCheck } = await db.query(
            'SELECT 1 FROM branches WHERE id = $1 AND org_id = $2 AND is_active = true',
            [branchId, orgId]
        );
        if (branchCheck.rows.length === 0) {
            return res.status(400).json({ error: 'INVALID_BRANCH', message: 'Branch not found or inactive' });
        }
        
        // Check code uniqueness within org
        const existing = await db.query(
            'SELECT 1 FROM warehouses WHERE org_id = $1 AND code = $2',
            [orgId, code.toUpperCase()]
        );
        if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'WAREHOUSE_CODE_EXISTS', message: 'Warehouse code already exists in this organization' });
        }
        
        // If setting as default, unset other defaults in same branch
        if (isDefault) {
            await db.query(
                'UPDATE warehouses SET is_default = false WHERE branch_id = $1',
                [branchId]
            );
        }
        
        const { rows } = await db.query(
            `INSERT INTO warehouses (org_id, branch_id, name, code, address, phone, email, gstin, is_default, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
             RETURNING *`,
            [orgId, branchId, name, code.toUpperCase(), address, phone, email, gstin, isDefault || false]
        );
        
        res.status(201).json({ success: true, warehouse: rows[0] });
    } catch (err) {
        console.error('Create warehouse error:', err);
        res.status(500).json({ error: 'WAREHOUSE_CREATE_FAILED', message: 'Failed to create warehouse' });
    }
});

/**
 * PUT /api/v1/orgs/warehouses/:id
 * Update warehouse
 */
router.put('/warehouses/:id', requirePermission('organization', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { branchId, name, code, address, phone, email, gstin, isDefault, isActive } = req.body;
        
        // If changing branch, verify new branch belongs to org
        if (branchId) {
            const { rows: branchCheck } = await db.query(
                'SELECT 1 FROM branches WHERE id = $1 AND org_id = $2 AND is_active = true',
                [branchId, orgId]
            );
            if (branchCheck.rows.length === 0) {
                return res.status(400).json({ error: 'INVALID_BRANCH', message: 'Branch not found or inactive' });
            }
        }
        
        // If setting as default, unset other defaults in same branch
        if (isDefault) {
            const targetBranchId = branchId || (await db.query('SELECT branch_id FROM warehouses WHERE id = $1', [req.params.id])).rows[0]?.branch_id;
            if (targetBranchId) {
                await db.query(
                    'UPDATE warehouses SET is_default = false WHERE branch_id = $1 AND id != $2',
                    [targetBranchId, req.params.id]
                );
            }
        }
        
        const { rows } = await db.query(
            `UPDATE warehouses SET 
                branch_id = COALESCE($1, branch_id),
                name = COALESCE($2, name),
                code = COALESCE($3, code),
                address = COALESCE($4, address),
                phone = COALESCE($5, phone),
                email = COALESCE($6, email),
                gstin = COALESCE($7, gstin),
                is_default = COALESCE($8, is_default),
                is_active = COALESCE($9, is_active),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = $10 AND org_id = $11
             RETURNING *`,
            [branchId, name, code?.toUpperCase(), address, phone, email, gstin, isDefault, isActive, req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'WAREHOUSE_NOT_FOUND', message: 'Warehouse not found' });
        }
        
        res.json({ success: true, warehouse: rows[0] });
    } catch (err) {
        console.error('Update warehouse error:', err);
        res.status(500).json({ error: 'WAREHOUSE_UPDATE_FAILED', message: 'Failed to update warehouse' });
    }
});

/**
 * DELETE /api/v1/orgs/warehouses/:id
 * Delete warehouse (soft delete)
 */
router.delete('/warehouses/:id', requirePermission('organization', 'delete'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        // Check if warehouse has stock
        const { rows: stockCheck } = await db.query(
            'SELECT 1 FROM stock_balances WHERE warehouse_id = $1 AND quantity > 0',
            [req.params.id]
        );
        if (stockCheck.rows.length > 0) {
            return res.status(400).json({ 
                error: 'WAREHOUSE_HAS_STOCK', 
                message: 'Cannot delete warehouse with existing stock. Transfer stock first.' 
            });
        }
        
        // Check if warehouse is assigned to users
        const { rows: userCheck } = await db.query(
            'SELECT 1 FROM users WHERE warehouse_id = $1 AND status = \'active\'',
            [req.params.id]
        );
        if (userCheck.rows.length > 0) {
            return res.status(400).json({ 
                error: 'WAREHOUSE_HAS_USERS', 
                message: 'Cannot delete warehouse assigned to active users. Reassign users first.' 
            });
        }
        
        const { rows } = await db.query(
            'UPDATE warehouses SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND org_id = $2 RETURNING *',
            [req.params.id, orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'WAREHOUSE_NOT_FOUND', message: 'Warehouse not found' });
        }
        
        res.json({ success: true, message: 'Warehouse deactivated successfully' });
    } catch (err) {
        console.error('Delete warehouse error:', err);
        res.status(500).json({ error: 'WAREHOUSE_DELETE_FAILED', message: 'Failed to delete warehouse' });
    }
});

// ============================================
// ORGANIZATION SETTINGS
// ============================================

/**
 * GET /api/v1/orgs/settings
 * Get organization settings
 */
router.get('/settings', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            'SELECT settings FROM organizations WHERE id = $1',
            [orgId]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'ORG_NOT_FOUND', message: 'Organization not found' });
        }
        
        res.json({ success: true, settings: rows[0].settings || {} });
    } catch (err) {
        console.error('Get settings error:', err);
        res.status(500).json({ error: 'SETTINGS_FETCH_FAILED', message: 'Failed to fetch settings' });
    }
});

/**
 * PUT /api/v1/orgs/settings
 * Update organization settings
 */
router.put('/settings', requirePermission('organization', 'manageSettings'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { settings } = req.body;
        
        if (!settings || typeof settings !== 'object') {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Settings object required' });
        }
        
        // Get current settings and merge
        const { rows: current } = await db.query('SELECT settings FROM organizations WHERE id = $1', [orgId]);
        const mergedSettings = { ...(current[0]?.settings || {}), ...settings };
        
        const { rows } = await db.query(
            'UPDATE organizations SET settings = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING settings',
            [JSON.stringify(mergedSettings), orgId]
        );
        
        res.json({ success: true, settings: rows[0].settings });
    } catch (err) {
        console.error('Update settings error:', err);
        res.status(500).json({ error: 'SETTINGS_UPDATE_FAILED', message: 'Failed to update settings' });
    }
});

/**
 * GET /api/v1/orgs/voucher-sequences
 * Get voucher number sequences
 */
router.get('/voucher-sequences', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        
        const { rows } = await db.query(
            'SELECT * FROM voucher_sequences WHERE org_id = $1 ORDER BY prefix',
            [orgId]
        );
        
        res.json({ success: true, sequences: rows });
    } catch (err) {
        console.error('Get voucher sequences error:', err);
        res.status(500).json({ error: 'SEQUENCES_FETCH_FAILED', message: 'Failed to fetch voucher sequences' });
    }
});

/**
 * PUT /api/v1/orgs/voucher-sequences/:prefix
 * Update voucher sequence
 */
router.put('/voucher-sequences/:prefix', requirePermission('organization', 'update'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { prefix } = req.params;
        const { currentNumber, financialYear, paddingLength, prefix: newPrefix } = req.body;
        
        const { rows } = await db.query(
            `UPDATE voucher_sequences SET 
                current_number = COALESCE($1, current_number),
                financial_year = COALESCE($2, financial_year),
                padding_length = COALESCE($3, padding_length),
                prefix = COALESCE($4, prefix),
                updated_at = CURRENT_TIMESTAMP
             WHERE org_id = $5 AND prefix = $6
             RETURNING *`,
            [currentNumber, financialYear, paddingLength, newPrefix?.toUpperCase(), orgId, prefix.toUpperCase()]
        );
        
        if (rows.length === 0) {
            return res.status(404).json({ error: 'SEQUENCE_NOT_FOUND', message: 'Voucher sequence not found' });
        }
        
        res.json({ success: true, sequence: rows[0] });
    } catch (err) {
        console.error('Update voucher sequence error:', err);
        res.status(500).json({ error: 'SEQUENCE_UPDATE_FAILED', message: 'Failed to update voucher sequence' });
    }
});

/**
 * POST /api/v1/orgs/voucher-sequences/next/:prefix
 * Get next voucher number
 */
router.post('/voucher-sequences/next/:prefix', requirePermission('organization', 'read'), async (req, res) => {
    try {
        const { orgId } = req.orgContext;
        const { prefix } = req.params;
        
        const { rows } = await db.query(
            'SELECT get_next_voucher_number($1, $2) as next_number',
            [orgId, prefix.toUpperCase()]
        );
        
        if (rows.length === 0 || rows[0].next_number === null) {
            return res.status(404).json({ error: 'SEQUENCE_NOT_FOUND', message: 'Voucher sequence not found' });
        }
        
        res.json({ success: true, nextNumber: rows[0].next_number });
    } catch (err) {
        console.error('Get next voucher number error:', err);
        res.status(500).json({ error: 'NEXT_NUMBER_FAILED', message: 'Failed to get next voucher number' });
    }
});

module.exports = router;