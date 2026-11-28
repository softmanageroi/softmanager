/**
 * Finance Module Routes
 * Purchase Billing, Sales Billing, Expenses, Payments, Receivables, Payables, Vendor Ledger
 */

const express = require('express');
const { pool } = require('../../database');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { setOrgContext } = require('../middleware/orgScope');

const router = express.Router();

// All finance routes require authentication and org context
router.use(authenticate);
router.use(setOrgContext);

// ============================================
// CHART OF ACCOUNTS
// ============================================

// Get chart of accounts (tree structure)
router.get('/chart-of-accounts', requirePermission('chart_of_accounts:read:all'), async (req, res) => {
    try {
        const { type, is_active, search } = req.query;
        let query = `
            SELECT id, account_code, account_name, account_type, account_subtype, 
                   parent_id, is_group, is_active, gst_applicable, gst_rate,
                   tds_applicable, tds_section, opening_balance, balance_type,
                   description, created_at
            FROM chart_of_accounts
            WHERE org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (type) {
            query += ` AND account_type = $${paramIndex++}`;
            params.push(type);
        }
        if (is_active !== undefined) {
            query += ` AND is_active = $${paramIndex++}`;
            params.push(is_active === 'true');
        }
        if (search) {
            query += ` AND (account_code ILIKE $${paramIndex} OR account_name ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
        }
        
        query += ' ORDER BY account_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get chart of accounts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch chart of accounts' });
    }
});

// Create account
router.post('/chart-of-accounts', requirePermission('chart_of_accounts:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            account_code, account_name, account_type, account_subtype,
            parent_id, is_group, is_active, gst_applicable, gst_rate,
            tds_applicable, tds_section, opening_balance, balance_type, description
        } = req.body;
        
        // Validate parent if provided
        if (parent_id) {
            const parentCheck = await client.query(
                'SELECT id FROM chart_of_accounts WHERE id = $1 AND org_id = $2 AND is_group = true',
                [parent_id, req.orgId]
            );
            if (parentCheck.rows.length === 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid parent account' });
            }
        }
        
        const result = await client.query(`
            INSERT INTO chart_of_accounts (
                org_id, account_code, account_name, account_type, account_subtype,
                parent_id, is_group, is_active, gst_applicable, gst_rate,
                tds_applicable, tds_section, opening_balance, balance_type, description,
                created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
            RETURNING *
        `, [
            req.orgId, account_code, account_name, account_type, account_subtype,
            parent_id, is_group, is_active !== false, gst_applicable, gst_rate || 0,
            tds_applicable, tds_section, opening_balance || 0, balance_type || 'debit', description,
            req.user.id
        ]);
        
        await client.query('COMMIT');
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Account code already exists' });
        }
        console.error('Create account error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create account' });
    } finally {
        client.release();
    }
});

// Update account
router.put('/chart-of-accounts/:id', requirePermission('chart_of_accounts:update:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const { id } = req.params;
        const updates = req.body;
        
        // Build dynamic update query
        const allowedFields = [
            'account_name', 'account_type', 'account_subtype', 'parent_id',
            'is_group', 'is_active', 'gst_applicable', 'gst_rate',
            'tds_applicable', 'tds_section', 'opening_balance', 'balance_type', 'description'
        ];
        
        const setClause = [];
        const values = [id, req.orgId];
        let paramIndex = 3;
        
        for (const field of allowedFields) {
            if (updates[field] !== undefined) {
                setClause.push(`${field} = $${paramIndex++}`);
                values.push(updates[field]);
            }
        }
        
        if (setClause.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'No valid fields to update' });
        }
        
        setClause.push('updated_at = CURRENT_TIMESTAMP');
        
        const result = await client.query(`
            UPDATE chart_of_accounts
            SET ${setClause.join(', ')}
            WHERE id = $1 AND org_id = $2
            RETURNING *
        `, values);
        
        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Account not found' });
        }
        
        await client.query('COMMIT');
        res.json({ data: result.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Update account error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to update account' });
    } finally {
        client.release();
    }
});

// ============================================
// VOUCHER TYPES & SEQUENCES
// ============================================

router.get('/voucher-types', requirePermission('voucher_types:read:all'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM voucher_types WHERE org_id = $1 AND is_active = true ORDER BY code',
            [req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get voucher types error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch voucher types' });
    }
});

router.get('/financial-years', requirePermission('financial_years:read:all'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM financial_years WHERE org_id = $1 ORDER BY start_date DESC',
            [req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get financial years error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch financial years' });
    }
});

// ============================================
// VOUCHERS
// ============================================

// List vouchers with filters
router.get('/vouchers', requirePermission('vouchers:read:all'), async (req, res) => {
    try {
        const {
            page = 1, limit = 20, status, voucher_type_id, party_id, party_type,
            from_date, to_date, search, sort = 'voucher_date', order = 'DESC'
        } = req.query;
        
        const offset = (page - 1) * limit;
        let query = `
            SELECT v.*, vt.name as voucher_type_name, vt.code as voucher_type_code,
                   fy.name as financial_year_name
            FROM vouchers v
            JOIN voucher_types vt ON vt.id = v.voucher_type_id
            JOIN financial_years fy ON fy.id = v.financial_year_id
            WHERE v.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) {
            query += ` AND v.status = $${paramIndex++}`;
            params.push(status);
        }
        if (voucher_type_id) {
            query += ` AND v.voucher_type_id = $${paramIndex++}`;
            params.push(voucher_type_id);
        }
        if (party_id) {
            query += ` AND v.party_id = $${paramIndex++}`;
            params.push(party_id);
        }
        if (party_type) {
            query += ` AND v.party_type = $${paramIndex++}`;
            params.push(party_type);
        }
        if (from_date) {
            query += ` AND v.voucher_date >= $${paramIndex++}`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND v.voucher_date <= $${paramIndex++}`;
            params.push(to_date);
        }
        if (search) {
            query += ` AND (v.voucher_no ILIKE $${paramIndex} OR v.reference_no ILIKE $${paramIndex} OR v.narration ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
        }
        
        // Count total
        const countQuery = query.replace('SELECT v.*, vt.name as voucher_type_name, vt.code as voucher_type_code, fy.name as financial_year_name', 'SELECT COUNT(*)');
        const countResult = await pool.query(countQuery, params);
        const total = parseInt(countResult.rows[0].count);
        
        // Add sorting and pagination
        const allowedSort = ['voucher_date', 'voucher_no', 'total_amount', 'created_at', 'status'];
        const sortField = allowedSort.includes(sort) ? `v.${sort}` : 'v.voucher_date';
        const sortOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
        
        query += ` ORDER BY ${sortField} ${sortOrder} LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({
            data: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('List vouchers error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch vouchers' });
    }
});

// Get voucher with lines
router.get('/vouchers/:id', requirePermission('vouchers:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const voucherResult = await pool.query(`
            SELECT v.*, vt.name as voucher_type_name, vt.code as voucher_type_code,
                   fy.name as financial_year_name,
                   b.branch_name, w.warehouse_name,
                   a.account_name as party_name
            FROM vouchers v
            JOIN voucher_types vt ON vt.id = v.voucher_type_id
            JOIN financial_years fy ON fy.id = v.financial_year_id
            LEFT JOIN branches b ON b.id = v.branch_id
            LEFT JOIN warehouses w ON w.id = v.warehouse_id
            LEFT JOIN accounts a ON a.id = v.party_id
            WHERE v.id = $1 AND v.org_id = $2
        `, [id, req.orgId]);
        
        if (voucherResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Voucher not found' });
        }
        
        const voucher = voucherResult.rows[0];
        
        // Get accounting lines
        const linesResult = await pool.query(`
            SELECT vl.*, coa.account_code, coa.account_name, coa.account_type,
                   cc.code as cost_center_code, cc.name as cost_center_name,
                   p.project_code, p.project_name
            FROM voucher_lines vl
            JOIN chart_of_accounts coa ON coa.id = vl.account_id
            LEFT JOIN cost_centers cc ON cc.id = vl.cost_center_id
            LEFT JOIN projects p ON p.id = vl.project_id
            WHERE vl.voucher_id = $1
            ORDER BY vl.line_no
        `, [id]);
        
        // Get inventory lines if any
        const invLinesResult = await pool.query(`
            SELECT vil.*, i.item_code, i.item_name, i.unit as item_unit,
                   w.warehouse_name, b.batch_number
            FROM voucher_inventory_lines vil
            JOIN items i ON i.id = vil.item_id
            LEFT JOIN warehouses w ON w.id = vil.warehouse_id
            LEFT JOIN batches b ON b.id = vil.batch_id
            WHERE vil.voucher_id = $1
            ORDER BY vil.line_no
        `, [id]);
        
        voucher.accounting_lines = linesResult.rows;
        voucher.inventory_lines = invLinesResult.rows;
        
        res.json({ data: voucher });
    } catch (error) {
        console.error('Get voucher error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch voucher' });
    }
});

// Create voucher (draft)
router.post('/vouchers', requirePermission('vouchers:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            voucher_type_id, financial_year_id, branch_id, warehouse_id,
            voucher_date, reference_no, reference_date, reference_type, reference_id,
            party_id, party_type, narration,
            accounting_lines = [], inventory_lines = []
        } = req.body;
        
        // Get voucher type for numbering
        const vtResult = await client.query(
            'SELECT * FROM voucher_types WHERE id = $1 AND org_id = $2',
            [voucher_type_id, req.orgId]
        );
        if (vtResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid voucher type' });
        }
        
        // Get next voucher number
        const seqResult = await client.query(
            'SELECT * FROM get_next_voucher_number($1, $2, $3, $4)',
            [req.orgId, voucher_type_id, financial_year_id, branch_id]
        );
        const voucher_no = seqResult.rows[0].voucher_no;
        
        // Calculate totals from accounting lines
        let total_debit = 0, total_credit = 0;
        for (const line of accounting_lines) {
            total_debit += parseFloat(line.debit_amount || 0);
            total_credit += parseFloat(line.credit_amount || 0);
        }
        
        if (Math.abs(total_debit - total_credit) > 0.01) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Debit and credit amounts must match' });
        }
        
        // Create voucher
        const voucherResult = await client.query(`
            INSERT INTO vouchers (
                org_id, branch_id, warehouse_id, voucher_type_id, financial_year_id,
                voucher_no, voucher_date, reference_no, reference_date, reference_type, reference_id,
                party_id, party_type, narration, total_amount, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'draft',$16)
            RETURNING *
        `, [
            req.orgId, branch_id, warehouse_id, voucher_type_id, financial_year_id,
            voucher_no, voucher_date, reference_no, reference_date, reference_type, reference_id,
            party_id, party_type, narration, total_debit, req.user.id
        ]);
        
        const voucher = voucherResult.rows[0];
        
        // Create accounting lines
        for (let i = 0; i < accounting_lines.length; i++) {
            const line = accounting_lines[i];
            await client.query(`
                INSERT INTO voucher_lines (
                    voucher_id, org_id, line_no, account_id, debit_amount, credit_amount,
                    narration, cost_center_id, project_id
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            `, [
                voucher.id, req.orgId, i + 1, line.account_id,
                line.debit_amount || 0, line.credit_amount || 0,
                line.narration, line.cost_center_id, line.project_id
            ]);
        }
        
        // Create inventory lines
        for (let i = 0; i < inventory_lines.length; i++) {
            const line = inventory_lines[i];
            await client.query(`
                INSERT INTO voucher_inventory_lines (
                    voucher_id, org_id, line_no, item_id, warehouse_id, batch_id,
                    quantity, unit, rate, discount_percent, discount_amount,
                    taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
                    stock_tracking, narration
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
            `, [
                voucher.id, req.orgId, i + 1, line.item_id, line.warehouse_id, line.batch_id,
                line.quantity, line.unit, line.rate, line.discount_percent || 0, line.discount_amount || 0,
                line.taxable_amount, line.gst_rate || 0, line.cgst_amount || 0, line.sgst_amount || 0, line.igst_amount || 0, line.total_amount,
                line.stock_tracking !== false, line.narration
            ]);
        }
        
        await client.query('COMMIT');
        
        // Fetch complete voucher
        const fullVoucher = await pool.query(`
            SELECT v.*, vt.name as voucher_type_name, vt.code as voucher_type_code
            FROM vouchers v
            JOIN voucher_types vt ON vt.id = v.voucher_type_id
            WHERE v.id = $1
        `, [voucher.id]);
        
        res.status(201).json({ data: fullVoucher.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create voucher error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create voucher' });
    } finally {
        client.release();
    }
});

// Post voucher
router.post('/vouchers/:id/post', requirePermission('vouchers:post:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(
            'SELECT * FROM post_voucher($1, $2)',
            [id, req.user.id]
        );
        
        if (!result.rows[0].success) {
            return res.status(400).json({ error: 'POST_FAILED', message: result.rows[0].message });
        }
        
        res.json({ message: 'Voucher posted successfully' });
    } catch (error) {
        console.error('Post voucher error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to post voucher' });
    }
});

// ============================================
// PURCHASE INVOICES
// ============================================

router.get('/purchase-invoices', requirePermission('purchase_invoices:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, vendor_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT pi.*, a.account_name as vendor_name, a.account_code as vendor_code,
                   v.voucher_no, v.status as voucher_status
            FROM purchase_invoices pi
            JOIN accounts a ON a.id = pi.vendor_id
            LEFT JOIN vouchers v ON v.id = pi.voucher_id
            WHERE pi.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND pi.status = $${paramIndex++}`; params.push(status); }
        if (vendor_id) { query += ` AND pi.vendor_id = $${paramIndex++}`; params.push(vendor_id); }
        if (from_date) { query += ` AND pi.vendor_invoice_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND pi.vendor_invoice_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (pi.vendor_invoice_no ILIKE $${paramIndex} OR a.account_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT pi.*, a.account_name as vendor_name, a.account_code as vendor_code, v.voucher_no, v.status as voucher_status', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY pi.vendor_invoice_date DESC, pi.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List purchase invoices error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch purchase invoices' });
    }
});

router.post('/purchase-invoices', requirePermission('purchase_invoices:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, vendor_id, vendor_invoice_no, vendor_invoice_date,
            po_id, grn_id, tax_type, due_date, payment_terms,
            tds_deducted, tds_section, lines = []
        } = req.body;
        
        // Calculate totals
        let subtotal = 0, discount_amount = 0, taxable_amount = 0;
        let cgst_amount = 0, sgst_amount = 0, igst_amount = 0;
        
        for (const line of lines) {
            subtotal += parseFloat(line.rate) * parseFloat(line.quantity);
            discount_amount += parseFloat(line.discount_amount || 0);
            taxable_amount += parseFloat(line.taxable_amount || 0);
            cgst_amount += parseFloat(line.cgst_amount || 0);
            sgst_amount += parseFloat(line.sgst_amount || 0);
            igst_amount += parseFloat(line.igst_amount || 0);
        }
        
        const total_amount = taxable_amount + cgst_amount + sgst_amount + igst_amount;
        
        const result = await client.query(`
            INSERT INTO purchase_invoices (
                org_id, branch_id, vendor_id, vendor_invoice_no, vendor_invoice_date,
                po_id, grn_id, tax_type, status, due_date, payment_terms,
                subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
                tds_deducted, tds_section, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
            RETURNING *
        `, [
            req.orgId, branch_id, vendor_id, vendor_invoice_no, vendor_invoice_date,
            po_id, grn_id, tax_type, due_date, payment_terms,
            subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
            tds_deducted || 0, tds_section, req.user.id
        ]);
        
        const invoice = result.rows[0];
        
        // Create invoice lines
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            await client.query(`
                INSERT INTO purchase_invoice_lines (
                    invoice_id, org_id, line_no, item_id, item_code, item_name, description,
                    unit, quantity, rate, discount_percent, discount_amount,
                    taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
                    po_line_id, grn_line_id, warehouse_id, batch_id, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
            `, [
                invoice.id, req.orgId, i + 1, line.item_id, line.item_code, line.item_name, line.description,
                line.unit, line.quantity, line.rate, line.discount_percent || 0, line.discount_amount || 0,
                line.taxable_amount, line.gst_rate || 0, line.cgst_amount || 0, line.sgst_amount || 0, line.igst_amount || 0, line.total_amount,
                line.po_line_id, line.grn_line_id, line.warehouse_id, line.batch_id, line.remarks
            ]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: invoice });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Vendor invoice number already exists for this vendor' });
        }
        console.error('Create purchase invoice error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create purchase invoice' });
    } finally {
        client.release();
    }
});

// ============================================
// EXPENSES
// ============================================

router.get('/expenses', requirePermission('expenses:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, employee_id, expense_type, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT e.*, u.full_name as employee_name, u.employee_code,
                   coa.account_name as category_name,
                   a.account_name as vendor_name
            FROM expenses e
            LEFT JOIN users u ON u.id = e.employee_id
            LEFT JOIN chart_of_accounts coa ON coa.id = e.category_id
            LEFT JOIN accounts a ON a.id = e.vendor_id
            WHERE e.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND e.status = $${paramIndex++}`; params.push(status); }
        if (employee_id) { query += ` AND e.employee_id = $${paramIndex++}`; params.push(employee_id); }
        if (expense_type) { query += ` AND e.expense_type = $${paramIndex++}`; params.push(expense_type); }
        if (from_date) { query += ` AND e.expense_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND e.expense_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT e.*, u.full_name as employee_name, u.employee_code, coa.account_name as category_name, a.account_name as vendor_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY e.expense_date DESC, e.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List expenses error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch expenses' });
    }
});

router.post('/expenses', requirePermission('expenses:create:all'), async (req, res) => {
    try {
        const {
            branch_id, expense_date, expense_type, category_id, vendor_id, employee_id,
            amount, tax_amount, payment_mode, reference_no, description, receipt_file_path
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO expenses (
                org_id, branch_id, expense_date, expense_type, category_id, vendor_id, employee_id,
                amount, tax_amount, payment_mode, reference_no, description, receipt_file_path,
                status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'submitted',$14)
            RETURNING *
        `, [
            req.orgId, branch_id, expense_date, expense_type, category_id, vendor_id, employee_id,
            amount, tax_amount || 0, payment_mode, reference_no, description, receipt_file_path,
            req.user.id
        ]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create expense error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create expense' });
    }
});

// ============================================
// PAYMENTS & RECEIPTS
// ============================================

router.get('/payments', requirePermission('payments:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, vendor_id, payment_mode, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT p.*, a.account_name as vendor_name, ba.account_name as bank_account_name
            FROM payments p
            LEFT JOIN accounts a ON a.id = p.vendor_id
            LEFT JOIN bank_accounts ba ON ba.id = p.bank_account_id
            WHERE p.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND p.status = $${paramIndex++}`; params.push(status); }
        if (vendor_id) { query += ` AND p.vendor_id = $${paramIndex++}`; params.push(vendor_id); }
        if (payment_mode) { query += ` AND p.payment_mode = $${paramIndex++}`; params.push(payment_mode); }
        if (from_date) { query += ` AND p.payment_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND p.payment_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT p.*, a.account_name as vendor_name, ba.account_name as bank_account_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY p.payment_date DESC, p.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List payments error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch payments' });
    }
});

router.post('/payments', requirePermission('payments:create:all'), async (req, res) => {
    try {
        const {
            branch_id, payment_date, payment_mode, payment_type, vendor_id, employee_id,
            bank_account_id, amount, tds_amount, reference_no, bank_name, bank_branch,
            cheque_date, narration, allocated_invoices
        } = req.body;
        
        // Get next payment number
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(payment_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM payments WHERE org_id = $1
        `, [req.orgId]);
        const payment_no = `PY-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO payments (
                org_id, branch_id, payment_no, payment_date, payment_mode, payment_type,
                vendor_id, employee_id, bank_account_id, amount, tds_amount,
                reference_no, bank_name, bank_branch, cheque_date, narration,
                allocated_invoices, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
            RETURNING *
        `, [
            req.orgId, branch_id, payment_no, payment_date, payment_mode, payment_type,
            vendor_id, employee_id, bank_account_id, amount, tds_amount || 0,
            reference_no, bank_name, bank_branch, cheque_date, narration,
            JSON.stringify(allocated_invoices || []), req.user.id
        ]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create payment error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create payment' });
    }
});

router.get('/receipts', requirePermission('receipts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, receipt_mode, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT r.*, a.account_name as customer_name, ba.account_name as bank_account_name
            FROM receipts r
            LEFT JOIN accounts a ON a.id = r.customer_id
            LEFT JOIN bank_accounts ba ON ba.id = r.bank_account_id
            WHERE r.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND r.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND r.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (receipt_mode) { query += ` AND r.receipt_mode = $${paramIndex++}`; params.push(receipt_mode); }
        if (from_date) { query += ` AND r.receipt_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND r.receipt_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT r.*, a.account_name as customer_name, ba.account_name as bank_account_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY r.receipt_date DESC, r.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List receipts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch receipts' });
    }
});

router.post('/receipts', requirePermission('receipts:create:all'), async (req, res) => {
    try {
        const {
            branch_id, receipt_date, receipt_mode, receipt_type, customer_id,
            bank_account_id, amount, tds_amount, reference_no, bank_name, bank_branch,
            cheque_date, narration, allocated_invoices
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(receipt_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM receipts WHERE org_id = $1
        `, [req.orgId]);
        const receipt_no = `RC-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO receipts (
                org_id, branch_id, receipt_no, receipt_date, receipt_mode, receipt_type,
                customer_id, bank_account_id, amount, tds_amount,
                reference_no, bank_name, bank_branch, cheque_date, narration,
                allocated_invoices, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
            RETURNING *
        `, [
            req.orgId, branch_id, receipt_no, receipt_date, receipt_mode, receipt_type,
            customer_id, bank_account_id, amount, tds_amount || 0,
            reference_no, bank_name, bank_branch, cheque_date, narration,
            JSON.stringify(allocated_invoices || []), req.user.id
        ]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create receipt error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create receipt' });
    }
});

// ============================================
// BANK ACCOUNTS
// ============================================

router.get('/bank-accounts', requirePermission('bank_accounts:read:all'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM bank_accounts WHERE org_id = $1 AND is_active = true ORDER BY is_default DESC, account_name',
            [req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get bank accounts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch bank accounts' });
    }
});

router.post('/bank-accounts', requirePermission('bank_accounts:create:all'), async (req, res) => {
    try {
        const {
            branch_id, account_name, bank_name, branch_name, account_number,
            ifsc_code, account_type, is_default, opening_balance, opening_balance_date,
            upi_id, gst_number
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO bank_accounts (
                org_id, branch_id, account_name, bank_name, branch_name, account_number,
                ifsc_code, account_type, is_default, opening_balance, opening_balance_date,
                current_balance, upi_id, gst_number, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
            RETURNING *
        `, [
            req.orgId, branch_id, account_name, bank_name, branch_name, account_number,
            ifsc_code, account_type || 'current', is_default || false, opening_balance || 0, opening_balance_date,
            opening_balance || 0, upi_id, gst_number, req.user.id
        ]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Account number already exists' });
        }
        console.error('Create bank account error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create bank account' });
    }
});

// ============================================
// REPORTS - TRIAL BALANCE, P&L, BALANCE SHEET
// ============================================

router.get('/reports/trial-balance', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { financial_year_id, as_on_date, branch_id } = req.query;
        
        if (!financial_year_id) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Financial year is required' });
        }
        
        const result = await pool.query(
            'SELECT * FROM get_trial_balance($1, $2, $3, $4)',
            [req.orgId, financial_year_id, as_on_date || null, branch_id || null]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Trial balance error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to generate trial balance' });
    }
});

router.get('/reports/profit-loss', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { financial_year_id, from_date, to_date, branch_id } = req.query;
        
        if (!financial_year_id) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Financial year is required' });
        }
        
        const result = await pool.query(
            'SELECT * FROM get_profit_loss($1, $2, $3, $4, $5)',
            [req.orgId, financial_year_id, from_date || null, to_date || null, branch_id || null]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Profit & loss error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to generate profit & loss' });
    }
});

router.get('/reports/balance-sheet', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { financial_year_id, as_on_date, branch_id } = req.query;
        
        if (!financial_year_id) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Financial year is required' });
        }
        
        const result = await pool.query(
            'SELECT * FROM get_balance_sheet($1, $2, $3, $4)',
            [req.orgId, financial_year_id, as_on_date || null, branch_id || null]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Balance sheet error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to generate balance sheet' });
    }
});

// Party ledger
router.get('/reports/party-ledger', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { party_id, party_type, from_date, to_date, limit = 100, offset = 0 } = req.query;
        
        if (!party_id || !party_type) {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Party ID and type are required' });
        }
        
        const result = await pool.query(
            'SELECT * FROM get_party_ledger($1, $2, $3, $4, $5, $6, $7)',
            [req.orgId, party_id, party_type, from_date || null, to_date || null, limit, offset]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Party ledger error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to generate party ledger' });
    }
});

// ============================================
// GST & TDS MASTERS
// ============================================

router.get('/gst-rates', requirePermission('gst_rates:read:all'), async (req, res) => {
    try {
        const { hsn_code, is_active } = req.query;
        let query = 'SELECT * FROM gst_rates WHERE 1=1';
        const params = [];
        let paramIndex = 1;
        
        if (hsn_code) { query += ` AND hsn_code = $${paramIndex++}`; params.push(hsn_code); }
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY hsn_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get GST rates error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch GST rates' });
    }
});

router.get('/tds-tcs-sections', requirePermission('tds_tcs_sections:read:all'), async (req, res) => {
    try {
        const { type, is_active } = req.query;
        let query = 'SELECT * FROM tds_tcs_sections WHERE 1=1';
        const params = [];
        let paramIndex = 1;
        
        if (type) { query += ` AND type = $${paramIndex++}`; params.push(type); }
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY section_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get TDS/TCS sections error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch TDS/TCS sections' });
    }
});

module.exports = router;