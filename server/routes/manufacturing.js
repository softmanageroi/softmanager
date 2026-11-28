/**
 * Manufacturing Module Routes
 * BOM, Production Orders, Work Centers, Quality Control, Job Work
 */

const express = require('express');
const { pool } = require('../../database');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { setOrgContext } = require('../middleware/orgScope');

const router = express.Router();

router.use(authenticate);
router.use(setOrgContext);

// ============================================
// BILL OF MATERIALS (BOM)
// ============================================

router.get('/boms', requirePermission('boms:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, item_id, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT b.*, i.item_code, i.item_name, i.unit as item_unit,
                   u.full_name as created_by_name
            FROM boms b
            JOIN items i ON i.id = b.item_id
            LEFT JOIN users u ON u.id = b.created_by
            WHERE b.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND b.status = $${paramIndex++}`; params.push(status); }
        if (item_id) { query += ` AND b.item_id = $${paramIndex++}`; params.push(item_id); }
        if (search) { query += ` AND (b.bom_no ILIKE $${paramIndex} OR i.item_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT b.*, i.item_code, i.item_name, i.unit as item_unit, u.full_name as created_by_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY b.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List BOMs error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch BOMs' });
    }
});

router.get('/boms/:id', requirePermission('boms:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const bomResult = await pool.query(`
            SELECT b.*, i.item_code, i.item_name, i.unit as item_unit,
                   u.full_name as created_by_name
            FROM boms b
            JOIN items i ON i.id = b.item_id
            LEFT JOIN users u ON u.id = b.created_by
            WHERE b.id = $1 AND b.org_id = $2
        `, [id, req.orgId]);
        
        if (bomResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'BOM not found' });
        }
        
        const bom = bomResult.rows[0];
        
        // Get BOM components
        const componentsResult = await pool.query(`
            SELECT bc.*, i.item_code, i.item_name, i.unit, i.hsn_code, i.gst_rate,
                   w.warehouse_name
            FROM bom_components bc
            JOIN items i ON i.id = bc.item_id
            LEFT JOIN warehouses w ON w.id = bc.warehouse_id
            WHERE bc.bom_id = $1
            ORDER BY bc.line_no
        `, [id]);
        
        // Get BOM operations
        const operationsResult = await pool.query(`
            SELECT bo.*, wc.work_center_code, wc.work_center_name
            FROM bom_operations bo
            LEFT JOIN work_centers wc ON wc.id = bo.work_center_id
            WHERE bo.bom_id = $1
            ORDER BY bo.sequence_no
        `, [id]);
        
        // Get BOM by-products
        const byproductsResult = await pool.query(`
            SELECT bp.*, i.item_code, i.item_name, i.unit
            FROM bom_byproducts bp
            JOIN items i ON i.id = bp.item_id
            WHERE bp.bom_id = $1
            ORDER BY bp.line_no
        `, [id]);
        
        bom.components = componentsResult.rows;
        bom.operations = operationsResult.rows;
        bom.byproducts = byproductsResult.rows;
        
        res.json({ data: bom });
    } catch (error) {
        console.error('Get BOM error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch BOM' });
    }
});

router.post('/boms', requirePermission('boms:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            item_id, bom_no, version, description, status, yield_quantity,
            components = [], operations = [], byproducts = []
        } = req.body;
        
        let finalBomNo = bom_no;
        if (!finalBomNo) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(bom_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM boms WHERE org_id = $1
            `, [req.orgId]);
            finalBomNo = `BOM-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO boms (
                org_id, item_id, bom_no, version, description, status, yield_quantity, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING *
        `, [req.orgId, item_id, finalBomNo, version || '1.0', description, status || 'draft', yield_quantity || 1, req.user.id]);
        
        const bom = result.rows[0];
        
        // Create components
        for (let i = 0; i < components.length; i++) {
            const comp = components[i];
            await client.query(`
                INSERT INTO bom_components (
                    bom_id, org_id, line_no, item_id, quantity, unit, scrap_percent,
                    warehouse_id, is_phantom, is_alternate, alternate_group, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            `, [bom.id, req.orgId, i + 1, comp.item_id, comp.quantity, comp.unit, comp.scrap_percent || 0,
                comp.warehouse_id, comp.is_phantom || false, comp.is_alternate || false, comp.alternate_group, comp.remarks]);
        }
        
        // Create operations
        for (let i = 0; i < operations.length; i++) {
            const op = operations[i];
            await client.query(`
                INSERT INTO bom_operations (
                    bom_id, org_id, sequence_no, work_center_id, operation_name, description,
                    setup_time_minutes, run_time_per_unit_minutes, labor_rate_per_hour, machine_rate_per_hour,
                    overhead_rate_percent, instructions
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            `, [bom.id, req.orgId, i + 1, op.work_center_id, op.operation_name, op.description,
                op.setup_time_minutes || 0, op.run_time_per_unit_minutes || 0, op.labor_rate_per_hour || 0,
                op.machine_rate_per_hour || 0, op.overhead_rate_percent || 0, op.instructions]);
        }
        
        // Create by-products
        for (let i = 0; i < byproducts.length; i++) {
            const bp = byproducts[i];
            await client.query(`
                INSERT INTO bom_byproducts (
                    bom_id, org_id, line_no, item_id, quantity, unit, warehouse_id, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            `, [bom.id, req.orgId, i + 1, bp.item_id, bp.quantity, bp.unit, bp.warehouse_id, bp.remarks]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: bom });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'BOM number already exists' });
        }
        console.error('Create BOM error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create BOM' });
    } finally {
        client.release();
    }
});

router.post('/boms/:id/explode', requirePermission('boms:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { quantity = 1 } = req.body;
        
        const result = await pool.query('SELECT * FROM explode_bom($1, $2)', [id, quantity]);
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Explode BOM error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to explode BOM' });
    }
});

// ============================================
// WORK CENTERS
// ============================================

router.get('/work-centers', requirePermission('work_centers:read:all'), async (req, res) => {
    try {
        const { is_active } = req.query;
        let query = 'SELECT * FROM work_centers WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY work_center_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get work centers error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch work centers' });
    }
});

router.post('/work-centers', requirePermission('work_centers:create:all'), async (req, res) => {
    try {
        const {
            work_center_code, work_center_name, work_center_type, description,
            capacity_per_day, capacity_uom, efficiency_percent, labor_rate_per_hour,
            machine_rate_per_hour, overhead_rate_percent, location, cost_center_id, shift_ids
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO work_centers (
                org_id, work_center_code, work_center_name, work_center_type, description,
                capacity_per_day, capacity_uom, efficiency_percent, labor_rate_per_hour,
                machine_rate_per_hour, overhead_rate_percent, location, cost_center_id, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            RETURNING *
        `, [req.orgId, work_center_code, work_center_name, work_center_type, description,
            capacity_per_day, capacity_uom, efficiency_percent || 100, labor_rate_per_hour || 0,
            machine_rate_per_hour || 0, overhead_rate_percent || 0, location, cost_center_id, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Work center code already exists' });
        }
        console.error('Create work center error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create work center' });
    }
});

// ============================================
// ROUTINGS
// ============================================

router.get('/routings', requirePermission('routings:read:all'), async (req, res) => {
    try {
        const { item_id, is_active } = req.query;
        let query = `
            SELECT r.*, i.item_code, i.item_name
            FROM routings r
            JOIN items i ON i.id = r.item_id
            WHERE r.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (item_id) { query += ` AND r.item_id = $${paramIndex++}`; params.push(item_id); }
        if (is_active !== undefined) { query += ` AND r.is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY r.routing_no';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get routings error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch routings' });
    }
});

router.post('/routings', requirePermission('routings:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const { item_id, routing_no, version, description, operations = [] } = req.body;
        
        let finalRoutingNo = routing_no;
        if (!finalRoutingNo) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(routing_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM routings WHERE org_id = $1
            `, [req.orgId]);
            finalRoutingNo = `RTG-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO routings (org_id, item_id, routing_no, version, description, created_by)
            VALUES ($1,$2,$3,$4,$5,$6)
            RETURNING *
        `, [req.orgId, item_id, finalRoutingNo, version || '1.0', description, req.user.id]);
        
        const routing = result.rows[0];
        
        for (let i = 0; i < operations.length; i++) {
            const op = operations[i];
            await client.query(`
                INSERT INTO routing_operations (
                    routing_id, org_id, sequence_no, work_center_id, operation_name, description,
                    setup_time_minutes, run_time_per_unit_minutes, labor_rate_per_hour, machine_rate_per_hour,
                    overhead_rate_percent, is_outsourced, vendor_id, instructions
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            `, [routing.id, req.orgId, i + 1, op.work_center_id, op.operation_name, op.description,
                op.setup_time_minutes || 0, op.run_time_per_unit_minutes || 0, op.labor_rate_per_hour || 0,
                op.machine_rate_per_hour || 0, op.overhead_rate_percent || 0, op.is_outsourced || false,
                op.vendor_id, op.instructions]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: routing });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Routing number already exists' });
        }
        console.error('Create routing error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create routing' });
    } finally {
        client.release();
    }
});

// ============================================
// PRODUCTION ORDERS
// ============================================

router.get('/production-orders', requirePermission('production_orders:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, item_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT po.*, i.item_code, i.item_name, i.unit,
                   b.bom_no, b.version as bom_version,
                   u.full_name as created_by_name
            FROM production_orders po
            JOIN items i ON i.id = po.item_id
            LEFT JOIN boms b ON b.id = po.bom_id
            LEFT JOIN users u ON u.id = po.created_by
            WHERE po.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND po.status = $${paramIndex++}`; params.push(status); }
        if (item_id) { query += ` AND po.item_id = $${paramIndex++}`; params.push(item_id); }
        if (from_date) { query += ` AND po.planned_start_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND po.planned_start_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (po.production_order_no ILIKE $${paramIndex} OR i.item_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT po.*, i.item_code, i.item_name, i.unit, b.bom_no, b.version as bom_version, u.full_name as created_by_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY po.planned_start_date DESC, po.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List production orders error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch production orders' });
    }
});

router.get('/production-orders/:id', requirePermission('production_orders:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const poResult = await pool.query(`
            SELECT po.*, i.item_code, i.item_name, i.unit,
                   b.bom_no, b.version as bom_version,
                   u.full_name as created_by_name
            FROM production_orders po
            JOIN items i ON i.id = po.item_id
            LEFT JOIN boms b ON b.id = po.bom_id
            LEFT JOIN users u ON u.id = po.created_by
            WHERE po.id = $1 AND po.org_id = $2
        `, [id, req.orgId]);
        
        if (poResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Production order not found' });
        }
        
        const po = poResult.rows[0];
        
        // Get operations
        const opsResult = await pool.query(`
            SELECT poo.*, wc.work_center_code, wc.work_center_name
            FROM production_order_operations poo
            LEFT JOIN work_centers wc ON wc.id = poo.work_center_id
            WHERE poo.production_order_id = $1
            ORDER BY poo.sequence_no
        `, [id]);
        
        // Get material issues
        const issuesResult = await pool.query(`
            SELECT pmi.*, i.item_code, i.item_name, i.unit, w.warehouse_name
            FROM production_material_issues pmi
            JOIN items i ON i.id = pmi.item_id
            LEFT JOIN warehouses w ON w.id = pmi.warehouse_id
            WHERE pmi.production_order_id = $1
            ORDER BY pmi.issue_date DESC
        `, [id]);
        
        // Get production receipts
        const receiptsResult = await pool.query(`
            SELECT pr.*, i.item_code, i.item_name, i.unit, w.warehouse_name
            FROM production_receipts pr
            JOIN items i ON i.id = pr.item_id
            LEFT JOIN warehouses w ON w.id = pr.warehouse_id
            WHERE pr.production_order_id = $1
            ORDER BY pr.receipt_date DESC
        `, [id]);
        
        // Get scrap
        const scrapResult = await pool.query(`
            SELECT ps.*, i.item_code, i.item_name, i.unit, wc.work_center_name
            FROM production_scrap ps
            JOIN items i ON i.id = ps.item_id
            LEFT JOIN work_centers wc ON wc.id = ps.work_center_id
            WHERE ps.production_order_id = $1
            ORDER BY ps.scrap_date DESC
        `, [id]);
        
        po.operations = opsResult.rows;
        po.material_issues = issuesResult.rows;
        po.production_receipts = receiptsResult.rows;
        po.scrap = scrapResult.rows;
        
        res.json({ data: po });
    } catch (error) {
        console.error('Get production order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch production order' });
    }
});

router.post('/production-orders', requirePermission('production_orders:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, item_id, bom_id, routing_id, production_order_no,
            planned_quantity, planned_start_date, planned_end_date,
            priority, sales_order_id, sales_order_line_id, notes
        } = req.body;
        
        let finalPoNo = production_order_no;
        if (!finalPoNo) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(production_order_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM production_orders WHERE org_id = $1
            `, [req.orgId]);
            finalPoNo = `PO-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        // Get BOM if not provided
        let finalBomId = bom_id;
        if (!finalBomId) {
            const bomResult = await client.query(
                'SELECT id FROM boms WHERE item_id = $1 AND org_id = $2 AND status = $3 ORDER BY version DESC LIMIT 1',
                [item_id, req.orgId, 'active']
            );
            if (bomResult.rows.length > 0) {
                finalBomId = bomResult.rows[0].id;
            }
        }
        
        const result = await client.query(`
            INSERT INTO production_orders (
                org_id, branch_id, production_order_no, item_id, bom_id, routing_id,
                planned_quantity, planned_start_date, planned_end_date, priority,
                sales_order_id, sales_order_line_id, status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'planned',$13,$14)
            RETURNING *
        `, [req.orgId, branch_id, finalPoNo, item_id, finalBomId, routing_id,
            planned_quantity, planned_start_date, planned_end_date, priority || 'normal',
            sales_order_id, sales_order_line_id, notes, req.user.id]);
        
        const po = result.rows[0];
        
        // Create operations from routing or BOM
        let operations = [];
        if (routing_id) {
            const routingOps = await client.query(
                'SELECT * FROM routing_operations WHERE routing_id = $1 ORDER BY sequence_no',
                [routing_id]
            );
            operations = routingOps.rows;
        } else if (finalBomId) {
            const bomOps = await client.query(
                'SELECT * FROM bom_operations WHERE bom_id = $1 ORDER BY sequence_no',
                [finalBomId]
            );
            operations = bomOps.rows;
        }
        
        for (const op of operations) {
            const plannedSetup = op.setup_time_minutes || 0;
            const plannedRun = (op.run_time_per_unit_minutes || 0) * planned_quantity;
            
            await client.query(`
                INSERT INTO production_order_operations (
                    production_order_id, org_id, sequence_no, work_center_id, operation_name,
                    planned_setup_minutes, planned_run_minutes, status
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')
            `, [po.id, req.orgId, op.sequence_no, op.work_center_id, op.operation_name,
                plannedSetup, plannedRun]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: po });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Production order number already exists' });
        }
        console.error('Create production order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create production order' });
    } finally {
        client.release();
    }
});

router.post('/production-orders/:id/release', requirePermission('production_orders:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(
            'UPDATE production_orders SET status = $1, actual_start_date = CURRENT_DATE WHERE id = $2 AND org_id = $3 RETURNING *',
            ['released', id, req.orgId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Production order not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Release production order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to release production order' });
    }
});

router.post('/production-orders/:id/complete', requirePermission('production_orders:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { completed_quantity, rejected_quantity } = req.body;
        
        const result = await pool.query(
            'UPDATE production_orders SET status = $1, completed_quantity = $2, rejected_quantity = $3, actual_end_date = CURRENT_DATE WHERE id = $4 AND org_id = $5 RETURNING *',
            ['completed', completed_quantity, rejected_quantity || 0, id, req.orgId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Production order not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Complete production order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to complete production order' });
    }
});

// ============================================
// MATERIAL ISSUES
// ============================================

router.get('/material-issues', requirePermission('material_issues:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, production_order_id, status, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT mi.*, po.production_order_no, i.item_code, i.item_name, i.unit, w.warehouse_name
            FROM production_material_issues mi
            JOIN production_orders po ON po.id = mi.production_order_id
            JOIN items i ON i.id = mi.item_id
            LEFT JOIN warehouses w ON w.id = mi.warehouse_id
            WHERE mi.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (production_order_id) { query += ` AND mi.production_order_id = $${paramIndex++}`; params.push(production_order_id); }
        if (status) { query += ` AND mi.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND mi.issue_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND mi.issue_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT mi.*, po.production_order_no, i.item_code, i.item_name, i.unit, w.warehouse_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY mi.issue_date DESC, mi.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List material issues error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch material issues' });
    }
});

router.post('/material-issues', requirePermission('material_issues:create:all'), async (req, res) => {
    try {
        const {
            production_order_id, issue_date, warehouse_id, item_id, quantity,
            unit, batch_id, reference_type, reference_id, notes
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(issue_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM production_material_issues WHERE org_id = $1
        `, [req.orgId]);
        const issue_no = `MI-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO production_material_issues (
                org_id, production_order_id, issue_no, issue_date, warehouse_id, item_id,
                quantity, unit, batch_id, reference_type, reference_id, status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'issued',$12,$13)
            RETURNING *
        `, [req.orgId, production_order_id, issue_no, issue_date, warehouse_id, item_id,
            quantity, unit, batch_id, reference_type, reference_id, notes, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create material issue error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create material issue' });
    }
});

// ============================================
// PRODUCTION RECEIPTS
// ============================================

router.get('/production-receipts', requirePermission('production_receipts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, production_order_id, status, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT pr.*, po.production_order_no, i.item_code, i.item_name, i.unit, w.warehouse_name
            FROM production_receipts pr
            JOIN production_orders po ON po.id = pr.production_order_id
            JOIN items i ON i.id = pr.item_id
            LEFT JOIN warehouses w ON w.id = pr.warehouse_id
            WHERE pr.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (production_order_id) { query += ` AND pr.production_order_id = $${paramIndex++}`; params.push(production_order_id); }
        if (status) { query += ` AND pr.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND pr.receipt_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND pr.receipt_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT pr.*, po.production_order_no, i.item_code, i.item_name, i.unit, w.warehouse_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY pr.receipt_date DESC, pr.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List production receipts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch production receipts' });
    }
});

router.post('/production-receipts', requirePermission('production_receipts:create:all'), async (req, res) => {
    try {
        const {
            production_order_id, receipt_date, item_id, quantity, unit,
            warehouse_id, batch_id, quality_status, notes
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(receipt_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM production_receipts WHERE org_id = $1
        `, [req.orgId]);
        const receipt_no = `PR-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO production_receipts (
                org_id, production_order_id, receipt_no, receipt_date, item_id, quantity,
                unit, warehouse_id, batch_id, quality_status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            RETURNING *
        `, [req.orgId, production_order_id, receipt_no, receipt_date, item_id, quantity,
            unit, warehouse_id, batch_id, quality_status || 'pending', notes, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create production receipt error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create production receipt' });
    }
});

// ============================================
// SCRAP
// ============================================

router.get('/scrap', requirePermission('scrap:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, production_order_id, work_center_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT s.*, po.production_order_no, i.item_code, i.item_name, i.unit, wc.work_center_name
            FROM production_scrap s
            JOIN production_orders po ON po.id = s.production_order_id
            JOIN items i ON i.id = s.item_id
            LEFT JOIN work_centers wc ON wc.id = s.work_center_id
            WHERE s.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (production_order_id) { query += ` AND s.production_order_id = $${paramIndex++}`; params.push(production_order_id); }
        if (work_center_id) { query += ` AND s.work_center_id = $${paramIndex++}`; params.push(work_center_id); }
        if (from_date) { query += ` AND s.scrap_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND s.scrap_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT s.*, po.production_order_no, i.item_code, i.item_name, i.unit, wc.work_center_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY s.scrap_date DESC, s.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List scrap error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch scrap records' });
    }
});

router.post('/scrap', requirePermission('scrap:create:all'), async (req, res) => {
    try {
        const {
            production_order_id, scrap_date, item_id, quantity, unit,
            work_center_id, scrap_reason, scrap_category, disposition, notes
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(scrap_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM production_scrap WHERE org_id = $1
        `, [req.orgId]);
        const scrap_no = `SC-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO production_scrap (
                org_id, production_order_id, scrap_no, scrap_date, item_id, quantity,
                unit, work_center_id, scrap_reason, scrap_category, disposition, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING *
        `, [req.orgId, production_order_id, scrap_no, scrap_date, item_id, quantity,
            unit, work_center_id, scrap_reason, scrap_category, disposition, notes, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create scrap error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create scrap record' });
    }
});

// ============================================
// QUALITY INSPECTION PLANS
// ============================================

router.get('/quality-plans', requirePermission('quality_plans:read:all'), async (req, res) => {
    try {
        const { item_id, inspection_type, is_active } = req.query;
        let query = `
            SELECT qip.*, i.item_code, i.item_name
            FROM quality_inspection_plans qip
            LEFT JOIN items i ON i.id = qip.item_id
            WHERE qip.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (item_id) { query += ` AND qip.item_id = $${paramIndex++}`; params.push(item_id); }
        if (inspection_type) { query += ` AND qip.inspection_type = $${paramIndex++}`; params.push(inspection_type); }
        if (is_active !== undefined) { query += ` AND qip.is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY qip.plan_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get quality plans error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch quality plans' });
    }
});

router.post('/quality-plans', requirePermission('quality_plans:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const { plan_code, name, description, item_id, inspection_type, sampling_plan, parameters = [] } = req.body;
        
        let finalCode = plan_code;
        if (!finalCode) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(plan_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM quality_inspection_plans WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `QIP-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO quality_inspection_plans (
                org_id, plan_code, name, description, item_id, inspection_type, sampling_plan, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING *
        `, [req.orgId, finalCode, name, description, item_id, inspection_type, sampling_plan, req.user.id]);
        
        const plan = result.rows[0];
        
        for (let i = 0; i < parameters.length; i++) {
            const param = parameters[i];
            await client.query(`
                INSERT INTO quality_inspection_parameters (
                    plan_id, org_id, sequence_no, parameter_name, parameter_type, uom,
                    target_value, min_value, max_value, lower_spec_limit, upper_spec_limit,
                    is_critical, inspection_method, acceptance_criteria
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            `, [plan.id, req.orgId, i + 1, param.parameter_name, param.parameter_type, param.uom,
                param.target_value, param.min_value, param.max_value, param.lower_spec_limit,
                param.upper_spec_limit, param.is_critical || false, param.inspection_method, param.acceptance_criteria]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: plan });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Plan code already exists' });
        }
        console.error('Create quality plan error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create quality plan' });
    } finally {
        client.release();
    }
});

// ============================================
// QUALITY INSPECTIONS
// ============================================

router.get('/quality-inspections', requirePermission('quality_inspections:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, inspection_type, reference_type, reference_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT qi.*, qip.name as plan_name, i.item_code, i.item_name,
                   u.full_name as inspector_name
            FROM quality_inspections qi
            LEFT JOIN quality_inspection_plans qip ON qip.id = qi.plan_id
            LEFT JOIN items i ON i.id = qi.item_id
            LEFT JOIN users u ON u.id = qi.inspector_id
            WHERE qi.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND qi.status = $${paramIndex++}`; params.push(status); }
        if (inspection_type) { query += ` AND qi.inspection_type = $${paramIndex++}`; params.push(inspection_type); }
        if (reference_type) { query += ` AND qi.reference_type = $${paramIndex++}`; params.push(reference_type); }
        if (reference_id) { query += ` AND qi.reference_id = $${paramIndex++}`; params.push(reference_id); }
        if (from_date) { query += ` AND qi.inspection_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND qi.inspection_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT qi.*, qip.name as plan_name, i.item_code, i.item_name, u.full_name as inspector_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY qi.inspection_date DESC, qi.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List quality inspections error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch quality inspections' });
    }
});

router.post('/quality-inspections', requirePermission('quality_inspections:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            plan_id, inspection_type, reference_type, reference_id, item_id,
            inspection_date, inspector_id, sample_size, lot_size, batch_id, notes
        } = req.body;
        
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(inspection_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM quality_inspections WHERE org_id = $1
        `, [req.orgId]);
        const inspection_no = `QI-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await client.query(`
            INSERT INTO quality_inspections (
                org_id, plan_id, inspection_no, inspection_type, reference_type, reference_id,
                item_id, inspection_date, inspector_id, sample_size, lot_size, batch_id,
                status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'in_progress',$13,$14)
            RETURNING *
        `, [req.orgId, plan_id, inspection_no, inspection_type, reference_type, reference_id,
            item_id, inspection_date, inspector_id, sample_size, lot_size, batch_id, notes, req.user.id]);
        
        const inspection = result.rows[0];
        
        // Create inspection results from plan parameters
        if (plan_id) {
            const paramsResult = await client.query(
                'SELECT * FROM quality_inspection_parameters WHERE plan_id = $1 ORDER BY sequence_no',
                [plan_id]
            );
            
            for (const param of paramsResult.rows) {
                await client.query(`
                    INSERT INTO quality_inspection_results (
                        inspection_id, org_id, parameter_id, parameter_name, parameter_type, uom,
                        target_value, min_value, max_value, lower_spec_limit, upper_spec_limit, is_critical
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
                `, [inspection.id, req.orgId, param.id, param.parameter_name, param.parameter_type, param.uom,
                    param.target_value, param.min_value, param.max_value, param.lower_spec_limit,
                    param.upper_spec_limit, param.is_critical]);
            }
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: inspection });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create quality inspection error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create quality inspection' });
    } finally {
        client.release();
    }
});

router.post('/quality-inspections/:id/record-result', requirePermission('quality_inspections:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { results = [] } = req.body; // [{parameter_id, measured_value, result, remarks}]
        
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            let passedCount = 0, failedCount = 0;
            
            for (const result of results) {
                const { parameter_id, measured_value, result: testResult, remarks } = result;
                
                // Get parameter details for validation
                const paramResult = await client.query(
                    'SELECT * FROM quality_inspection_parameters WHERE id = $1',
                    [parameter_id]
                );
                
                let isPassed = testResult === 'pass';
                if (paramResult.rows.length > 0 && measured_value !== null && measured_value !== undefined) {
                    const param = paramResult.rows[0];
                    if (param.parameter_type === 'numeric') {
                        const val = parseFloat(measured_value);
                        if (param.min_value !== null && val < parseFloat(param.min_value)) {isPassed = false;}
                        if (param.max_value !== null && val > parseFloat(param.max_value)) {isPassed = false;}
                    }
                }
                
                await client.query(`
                    UPDATE quality_inspection_results
                    SET measured_value = $1, result = $2, is_passed = $3, remarks = $4, inspected_at = CURRENT_TIMESTAMP
                    WHERE id = $5 AND inspection_id = $6
                `, [measured_value, isPassed ? 'pass' : 'fail', isPassed, remarks, parameter_id, id]);
                
                if (isPassed) {passedCount++;} else {failedCount++;}
            }
            
            // Update inspection status
            const overallResult = failedCount > 0 ? 'failed' : 'passed';
            await client.query(`
                UPDATE quality_inspections
                SET status = $1, overall_result = $2, completed_at = CURRENT_TIMESTAMP
                WHERE id = $3
            `, ['completed', overallResult, id]);
            
            await client.query('COMMIT');
            res.json({ message: 'Results recorded', passed: passedCount, failed: failedCount, overall: overallResult });
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('Record inspection result error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to record inspection results' });
    }
});

// ============================================
// NON-CONFORMANCE REPORTS (NCR)
// ============================================

router.get('/ncrs', requirePermission('ncrs:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, severity, reference_type, reference_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT n.*, i.item_code, i.item_name, u.full_name as reported_by_name, u2.full_name as assigned_to_name
            FROM ncrs n
            LEFT JOIN items i ON i.id = n.item_id
            LEFT JOIN users u ON u.id = n.reported_by
            LEFT JOIN users u2 ON u2.id = n.assigned_to
            WHERE n.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND n.status = $${paramIndex++}`; params.push(status); }
        if (severity) { query += ` AND n.severity = $${paramIndex++}`; params.push(severity); }
        if (reference_type) { query += ` AND n.reference_type = $${paramIndex++}`; params.push(reference_type); }
        if (reference_id) { query += ` AND n.reference_id = $${paramIndex++}`; params.push(reference_id); }
        if (from_date) { query += ` AND n.reported_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND n.reported_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT n.*, i.item_code, i.item_name, u.full_name as reported_by_name, u2.full_name as assigned_to_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY n.reported_date DESC, n.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List NCRs error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch NCRs' });
    }
});

router.post('/ncrs', requirePermission('ncrs:create:all'), async (req, res) => {
    try {
        const {
            ncr_no, reference_type, reference_id, item_id, batch_id,
            reported_date, reported_by, severity, description, root_cause,
            immediate_action, assigned_to, due_date
        } = req.body;
        
        let finalNcrNo = ncr_no;
        if (!finalNcrNo) {
            const seqResult = await pool.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(ncr_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM ncrs WHERE org_id = $1
            `, [req.orgId]);
            finalNcrNo = `NCR-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await pool.query(`
            INSERT INTO ncrs (
                org_id, ncr_no, reference_type, reference_id, item_id, batch_id,
                reported_date, reported_by, severity, description, root_cause,
                immediate_action, assigned_to, due_date, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'open',$15)
            RETURNING *
        `, [req.orgId, finalNcrNo, reference_type, reference_id, item_id, batch_id,
            reported_date, reported_by, severity, description, root_cause,
            immediate_action, assigned_to, due_date, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'NCR number already exists' });
        }
        console.error('Create NCR error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create NCR' });
    }
});

// ============================================
// JOB WORK
// ============================================

router.get('/job-work-orders', requirePermission('job_work_orders:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, vendor_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT jwo.*, a.account_name as vendor_name, i.item_code, i.item_name
            FROM job_work_orders jwo
            JOIN accounts a ON a.id = jwo.vendor_id
            JOIN items i ON i.id = jwo.item_id
            WHERE jwo.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND jwo.status = $${paramIndex++}`; params.push(status); }
        if (vendor_id) { query += ` AND jwo.vendor_id = $${paramIndex++}`; params.push(vendor_id); }
        if (from_date) { query += ` AND jwo.order_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND jwo.order_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT jwo.*, a.account_name as vendor_name, i.item_code, i.item_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY jwo.order_date DESC, jwo.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List job work orders error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch job work orders' });
    }
});

router.post('/job-work-orders', requirePermission('job_work_orders:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            vendor_id, item_id, order_date, required_date, quantity, unit,
            job_work_type, process_description, rate, rate_type,
            material_issued = [], operations = [], terms_conditions, notes
        } = req.body;
        
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(job_work_order_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM job_work_orders WHERE org_id = $1
        `, [req.orgId]);
        const job_work_order_no = `JWO-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await client.query(`
            INSERT INTO job_work_orders (
                org_id, job_work_order_no, order_date, required_date, vendor_id, item_id,
                quantity, unit, job_work_type, process_description, rate, rate_type,
                terms_conditions, notes, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'draft',$15)
            RETURNING *
        `, [req.orgId, job_work_order_no, order_date, required_date, vendor_id, item_id,
            quantity, unit, job_work_type, process_description, rate, rate_type,
            terms_conditions, notes, req.user.id]);
        
        const jwo = result.rows[0];
        
        // Create material issued
        for (let i = 0; i < material_issued.length; i++) {
            const mat = material_issued[i];
            await client.query(`
                INSERT INTO job_work_material_issued (
                    job_work_order_id, org_id, line_no, item_id, quantity, unit, warehouse_id, batch_id, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            `, [jwo.id, req.orgId, i + 1, mat.item_id, mat.quantity, mat.unit, mat.warehouse_id, mat.batch_id, mat.remarks]);
        }
        
        // Create operations
        for (let i = 0; i < operations.length; i++) {
            const op = operations[i];
            await client.query(`
                INSERT INTO job_work_operations (
                    job_work_order_id, org_id, sequence_no, operation_name, description,
                    rate, rate_type, estimated_time_minutes, instructions
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            `, [jwo.id, req.orgId, i + 1, op.operation_name, op.description,
                op.rate, op.rate_type, op.estimated_time_minutes, op.instructions]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: jwo });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Job work order number already exists' });
        }
        console.error('Create job work order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create job work order' });
    } finally {
        client.release();
    }
});

router.get('/job-work-receipts', requirePermission('job_work_receipts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, job_work_order_id, status, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT jwr.*, jwo.job_work_order_no, a.account_name as vendor_name, i.item_code, i.item_name
            FROM job_work_receipts jwr
            JOIN job_work_orders jwo ON jwo.id = jwr.job_work_order_id
            JOIN accounts a ON a.id = jwo.vendor_id
            JOIN items i ON i.id = jwr.item_id
            WHERE jwr.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (job_work_order_id) { query += ` AND jwr.job_work_order_id = $${paramIndex++}`; params.push(job_work_order_id); }
        if (status) { query += ` AND jwr.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND jwr.receipt_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND jwr.receipt_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT jwr.*, jwo.job_work_order_no, a.account_name as vendor_name, i.item_code, i.item_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY jwr.receipt_date DESC, jwr.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List job work receipts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch job work receipts' });
    }
});

router.post('/job-work-receipts', requirePermission('job_work_receipts:create:all'), async (req, res) => {
    try {
        const {
            job_work_order_id, receipt_date, item_id, quantity, unit,
            warehouse_id, batch_id, quality_status, rejected_quantity, rejection_reason, notes
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(receipt_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM job_work_receipts WHERE org_id = $1
        `, [req.orgId]);
        const receipt_no = `JWR-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO job_work_receipts (
                org_id, job_work_order_id, receipt_no, receipt_date, item_id, quantity,
                unit, warehouse_id, batch_id, quality_status, rejected_quantity, rejection_reason, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            RETURNING *
        `, [req.orgId, job_work_order_id, receipt_no, receipt_date, item_id, quantity,
            unit, warehouse_id, batch_id, quality_status || 'pending', rejected_quantity || 0, rejection_reason, notes, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create job work receipt error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create job work receipt' });
    }
});

// ============================================
// PRODUCTION COSTING
// ============================================

router.get('/production-orders/:id/cost', requirePermission('production_orders:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query('SELECT * FROM calculate_production_cost($1)', [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Production order not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Calculate production cost error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to calculate production cost' });
    }
});

module.exports = router;