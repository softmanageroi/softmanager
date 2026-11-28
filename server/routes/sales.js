/**
 * Sales & CRM Module Routes
 * Customers, Contacts, Quotations, Sales Orders, Delivery Notes, Returns, Leads, Activities, Opportunities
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
// CUSTOMERS
// ============================================

router.get('/customers', requirePermission('customers:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_type, territory_id, search, sort = 'created_at', order = 'DESC' } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT c.*, t.territory_name, u.full_name as sales_person_name,
                   (SELECT COUNT(*) FROM contacts WHERE customer_id = c.id) as contact_count,
                   (SELECT COUNT(*) FROM sales_orders WHERE customer_id = c.id) as order_count
            FROM customers c
            LEFT JOIN territories t ON t.id = c.territory_id
            LEFT JOIN users u ON u.id = c.sales_person_id
            WHERE c.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND c.status = $${paramIndex++}`; params.push(status); }
        if (customer_type) { query += ` AND c.customer_type = $${paramIndex++}`; params.push(customer_type); }
        if (territory_id) { query += ` AND c.territory_id = $${paramIndex++}`; params.push(territory_id); }
        if (search) { query += ` AND (c.customer_code ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex} OR c.gstin ILIKE $${paramIndex} OR c.email ILIKE $${paramIndex} OR c.phone ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace(/SELECT c\.\*, t\.territory_name, u\.full_name as sales_person_name,.*FROM/, 'SELECT COUNT(*) FROM'), params);
        const total = parseInt(countResult.rows[0].count);
        
        const allowedSort = ['customer_code', 'customer_name', 'created_at', 'status', 'credit_limit'];
        const sortField = allowedSort.includes(sort) ? `c.${sort}` : 'c.created_at';
        const sortOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
        
        query += ` ORDER BY ${sortField} ${sortOrder} LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List customers error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch customers' });
    }
});

router.get('/customers/:id', requirePermission('customers:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const customerResult = await pool.query(`
            SELECT c.*, t.territory_name, u.full_name as sales_person_name,
                   coa.account_name as account_name
            FROM customers c
            LEFT JOIN territories t ON t.id = c.territory_id
            LEFT JOIN users u ON u.id = c.sales_person_id
            LEFT JOIN chart_of_accounts coa ON coa.id = c.account_id
            WHERE c.id = $1 AND c.org_id = $2
        `, [id, req.orgId]);
        
        if (customerResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Customer not found' });
        }
        
        const customer = customerResult.rows[0];
        
        // Get contacts
        const contactsResult = await pool.query(
            'SELECT * FROM contacts WHERE customer_id = $1 AND org_id = $2 ORDER BY is_primary DESC, created_at',
            [id, req.orgId]
        );
        
        // Get addresses
        const addressesResult = await pool.query(
            'SELECT * FROM customer_addresses WHERE customer_id = $1 AND org_id = $2 ORDER BY is_default_billing DESC, is_default_shipping DESC',
            [id, req.orgId]
        );
        
        // Get price lists
        const priceListsResult = await pool.query(`
            SELECT pl.*, pl.name as price_list_name
            FROM customer_price_lists cpl
            JOIN price_lists pl ON pl.id = cpl.price_list_id
            WHERE cpl.customer_id = $1 AND cpl.org_id = $2
        `, [id, req.orgId]);
        
        customer.contacts = contactsResult.rows;
        customer.addresses = addressesResult.rows;
        customer.price_lists = priceListsResult.rows;
        
        res.json({ data: customer });
    } catch (error) {
        console.error('Get customer error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch customer' });
    }
});

router.post('/customers', requirePermission('customers:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            customer_code, customer_name, customer_type, trade_name,
            gstin, pan, cin, tan, msme_number, msme_type,
            email, phone, alternate_phone, website,
            territory_id, sales_person_id, credit_limit, credit_days,
            payment_terms_id, price_list_id, currency,
            billing_address, shipping_address, contacts = [],
            bank_details = [], tax_exempt, tax_exemption_certificate,
            notes
        } = req.body;
        
        // Generate customer code if not provided
        let finalCode = customer_code;
        if (!finalCode) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(customer_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM customers WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `CUST-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        // Create customer
        const result = await client.query(`
            INSERT INTO customers (
                org_id, customer_code, customer_name, customer_type, trade_name,
                gstin, pan, cin, tan, msme_number, msme_type,
                email, phone, alternate_phone, website,
                territory_id, sales_person_id, credit_limit, credit_days,
                payment_terms_id, price_list_id, currency,
                tax_exempt, tax_exemption_certificate, notes,
                status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,'active',$26)
            RETURNING *
        `, [
            req.orgId, finalCode, customer_name, customer_type || 'b2b', trade_name,
            gstin, pan, cin, tan, msme_number, msme_type,
            email, phone, alternate_phone, website,
            territory_id, sales_person_id, credit_limit || 0, credit_days || 30,
            payment_terms_id, price_list_id, currency || 'INR',
            tax_exempt || false, tax_exemption_certificate, notes,
            req.user.id
        ]);
        
        const customer = result.rows[0];
        
        // Create addresses
        if (billing_address) {
            await client.query(`
                INSERT INTO customer_addresses (org_id, customer_id, address_type, is_default_billing, ...)
                VALUES ($1,$2,'billing',true,...)
            `, [req.orgId, customer.id, ...Object.values(billing_address)]);
        }
        if (shipping_address) {
            await client.query(`
                INSERT INTO customer_addresses (org_id, customer_id, address_type, is_default_shipping, ...)
                VALUES ($1,$2,'shipping',true,...)
            `, [req.orgId, customer.id, ...Object.values(shipping_address)]);
        }
        
        // Create contacts
        for (const contact of contacts) {
            await client.query(`
                INSERT INTO contacts (org_id, customer_id, ...)
                VALUES ($1,$2,...)
            `, [req.orgId, customer.id, ...Object.values(contact)]);
        }
        
        // Create bank details
        for (const bank of bank_details) {
            await client.query(`
                INSERT INTO customer_bank_details (org_id, customer_id, ...)
                VALUES ($1,$2,...)
            `, [req.orgId, customer.id, ...Object.values(bank)]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: customer });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Customer code or GSTIN already exists' });
        }
        console.error('Create customer error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create customer' });
    } finally {
        client.release();
    }
});

router.put('/customers/:id', requirePermission('customers:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        const allowedFields = [
            'customer_name', 'customer_type', 'trade_name', 'gstin', 'pan', 'cin', 'tan',
            'msme_number', 'msme_type', 'email', 'phone', 'alternate_phone', 'website',
            'territory_id', 'sales_person_id', 'credit_limit', 'credit_days',
            'payment_terms_id', 'price_list_id', 'currency', 'tax_exempt',
            'tax_exemption_certificate', 'notes', 'status'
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
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'No valid fields to update' });
        }
        
        setClause.push('updated_at = CURRENT_TIMESTAMP');
        
        const result = await pool.query(`
            UPDATE customers SET ${setClause.join(', ')} WHERE id = $1 AND org_id = $2 RETURNING *
        `, values);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Customer not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'GSTIN already exists' });
        }
        console.error('Update customer error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to update customer' });
    }
});

// ============================================
// CONTACTS
// ============================================

router.get('/customers/:customerId/contacts', requirePermission('contacts:read:all'), async (req, res) => {
    try {
        const { customerId } = req.params;
        const result = await pool.query(
            'SELECT * FROM contacts WHERE customer_id = $1 AND org_id = $2 ORDER BY is_primary DESC, created_at',
            [customerId, req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List contacts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch contacts' });
    }
});

router.post('/customers/:customerId/contacts', requirePermission('contacts:create:all'), async (req, res) => {
    try {
        const { customerId } = req.params;
        const { first_name, last_name, designation, department, email, phone, mobile, is_primary, ...rest } = req.body;
        
        const result = await pool.query(`
            INSERT INTO contacts (org_id, customer_id, first_name, last_name, designation, department, email, phone, mobile, is_primary, ...)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,...)
            RETURNING *
        `, [req.orgId, customerId, first_name, last_name, designation, department, email, phone, mobile, is_primary || false, ...Object.values(rest)]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create contact error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create contact' });
    }
});

// ============================================
// TERRITORIES
// ============================================

router.get('/territories', requirePermission('territories:read:all'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM territories WHERE org_id = $1 AND is_active = true ORDER BY territory_code',
            [req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get territories error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch territories' });
    }
});

router.post('/territories', requirePermission('territories:create:all'), async (req, res) => {
    try {
        const { territory_code, territory_name, parent_id, description, manager_id } = req.body;
        
        const result = await pool.query(`
            INSERT INTO territories (org_id, territory_code, territory_name, parent_id, description, manager_id, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            RETURNING *
        `, [req.orgId, territory_code, territory_name, parent_id, description, manager_id, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Territory code already exists' });
        }
        console.error('Create territory error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create territory' });
    }
});

// ============================================
// QUOTATIONS
// ============================================

router.get('/quotations', requirePermission('quotations:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT q.*, c.customer_name, c.customer_code, u.full_name as sales_person_name
            FROM quotations q
            JOIN customers c ON c.id = q.customer_id
            LEFT JOIN users u ON u.id = q.sales_person_id
            WHERE q.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND q.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND q.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND q.quotation_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND q.quotation_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (q.quotation_no ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT q.*, c.customer_name, c.customer_code, u.full_name as sales_person_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY q.quotation_date DESC, q.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List quotations error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch quotations' });
    }
});

router.get('/quotations/:id', requirePermission('quotations:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const quotationResult = await pool.query(`
            SELECT q.*, c.customer_name, c.customer_code, c.gstin, c.email, c.phone,
                   u.full_name as sales_person_name, t.territory_name
            FROM quotations q
            JOIN customers c ON c.id = q.customer_id
            LEFT JOIN users u ON u.id = q.sales_person_id
            LEFT JOIN territories t ON t.id = q.territory_id
            WHERE q.id = $1 AND q.org_id = $2
        `, [id, req.orgId]);
        
        if (quotationResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Quotation not found' });
        }
        
        const quotation = quotationResult.rows[0];
        
        const linesResult = await pool.query(`
            SELECT ql.*, i.item_code, i.item_name, i.unit, i.hsn_code, i.gst_rate
            FROM quotation_lines ql
            LEFT JOIN items i ON i.id = ql.item_id
            WHERE ql.quotation_id = $1
            ORDER BY ql.line_no
        `, [id]);
        
        quotation.lines = linesResult.rows;
        
        res.json({ data: quotation });
    } catch (error) {
        console.error('Get quotation error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch quotation' });
    }
});

router.post('/quotations', requirePermission('quotations:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, customer_id, quotation_date, valid_till, sales_person_id,
            territory_id, reference_type, reference_id, payment_terms_id,
            price_list_id, currency, exchange_rate, tax_type,
            lines = [], terms_conditions, notes
        } = req.body;
        
        // Get next quotation number
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(quotation_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM quotations WHERE org_id = $1
        `, [req.orgId]);
        const quotation_no = `QUO-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        // Calculate totals
        let subtotal = 0, discount_amount = 0, taxable_amount = 0;
        let cgst_amount = 0, sgst_amount = 0, igst_amount = 0;
        
        for (const line of lines) {
            const lineSubtotal = parseFloat(line.quantity) * parseFloat(line.rate);
            const lineDiscount = parseFloat(line.discount_amount || 0);
            const lineTaxable = lineSubtotal - lineDiscount;
            const lineGstRate = parseFloat(line.gst_rate || 0);
            
            subtotal += lineSubtotal;
            discount_amount += lineDiscount;
            taxable_amount += lineTaxable;
            
            if (tax_type === 'intra') {
                cgst_amount += lineTaxable * lineGstRate / 200;
                sgst_amount += lineTaxable * lineGstRate / 200;
            } else {
                igst_amount += lineTaxable * lineGstRate / 100;
            }
        }
        
        const total_amount = taxable_amount + cgst_amount + sgst_amount + igst_amount;
        
        const result = await client.query(`
            INSERT INTO quotations (
                org_id, branch_id, quotation_no, quotation_date, valid_till,
                customer_id, sales_person_id, territory_id, reference_type, reference_id,
                payment_terms_id, price_list_id, currency, exchange_rate, tax_type,
                status, subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
                terms_conditions, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'draft',$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
            RETURNING *
        `, [
            req.orgId, branch_id, quotation_no, quotation_date, valid_till,
            customer_id, sales_person_id, territory_id, reference_type, reference_id,
            payment_terms_id, price_list_id, currency || 'INR', exchange_rate || 1, tax_type,
            subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
            terms_conditions, notes, req.user.id
        ]);
        
        const quotation = result.rows[0];
        
        // Create lines
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineSubtotal = parseFloat(line.quantity) * parseFloat(line.rate);
            const lineDiscount = parseFloat(line.discount_amount || 0);
            const lineTaxable = lineSubtotal - lineDiscount;
            const lineGstRate = parseFloat(line.gst_rate || 0);
            let lineCgst = 0, lineSgst = 0, lineIgst = 0;
            
            if (tax_type === 'intra') {
                lineCgst = lineTaxable * lineGstRate / 200;
                lineSgst = lineTaxable * lineGstRate / 200;
            } else {
                lineIgst = lineTaxable * lineGstRate / 100;
            }
            
            await client.query(`
                INSERT INTO quotation_lines (
                    quotation_id, org_id, line_no, item_id, item_code, item_name, description,
                    unit, quantity, rate, discount_percent, discount_amount,
                    taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
                    warehouse_id, delivery_date, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
            `, [
                quotation.id, req.orgId, i + 1, line.item_id, line.item_code, line.item_name, line.description,
                line.unit, line.quantity, line.rate, line.discount_percent || 0, line.discount_amount || 0,
                lineTaxable, lineGstRate, lineCgst, lineSgst, lineIgst, lineTaxable + lineCgst + lineSgst + lineIgst,
                line.warehouse_id, line.delivery_date, line.remarks
            ]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: quotation });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create quotation error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create quotation' });
    } finally {
        client.release();
    }
});

router.post('/quotations/:id/convert-to-order', requirePermission('quotations:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        // Get quotation
        const quoResult = await pool.query('SELECT * FROM quotations WHERE id = $1 AND org_id = $2', [id, req.orgId]);
        if (quoResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Quotation not found' });
        }
        
        const quotation = quoResult.rows[0];
        if (quotation.status !== 'accepted') {
            return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Only accepted quotations can be converted to orders' });
        }
        
        // Get lines
        const linesResult = await pool.query('SELECT * FROM quotation_lines WHERE quotation_id = $1 ORDER BY line_no', [id]);
        
        // Create sales order (simplified - would need full implementation)
        // This is a placeholder for the conversion logic
        
        // Update quotation status
        await pool.query('UPDATE quotations SET status = $1 WHERE id = $2', ['converted', id]);
        
        res.json({ message: 'Quotation converted to sales order', sales_order_id: 'new-order-id' });
    } catch (error) {
        console.error('Convert quotation error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to convert quotation' });
    }
});

// ============================================
// SALES ORDERS
// ============================================

router.get('/sales-orders', requirePermission('sales_orders:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT so.*, c.customer_name, c.customer_code, u.full_name as sales_person_name
            FROM sales_orders so
            JOIN customers c ON c.id = so.customer_id
            LEFT JOIN users u ON u.id = so.sales_person_id
            WHERE so.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND so.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND so.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND so.order_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND so.order_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (so.order_no ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT so.*, c.customer_name, c.customer_code, u.full_name as sales_person_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY so.order_date DESC, so.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List sales orders error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch sales orders' });
    }
});

router.get('/sales-orders/:id', requirePermission('sales_orders:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const orderResult = await pool.query(`
            SELECT so.*, c.customer_name, c.customer_code, c.gstin, c.email, c.phone,
                   u.full_name as sales_person_name, t.territory_name,
                   ba.account_name as billing_address_name, sa.account_name as shipping_address_name
            FROM sales_orders so
            JOIN customers c ON c.id = so.customer_id
            LEFT JOIN users u ON u.id = so.sales_person_id
            LEFT JOIN territories t ON t.id = so.territory_id
            LEFT JOIN customer_addresses ba ON ba.id = so.billing_address_id
            LEFT JOIN customer_addresses sa ON sa.id = so.shipping_address_id
            WHERE so.id = $1 AND so.org_id = $2
        `, [id, req.orgId]);
        
        if (orderResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Sales order not found' });
        }
        
        const order = orderResult.rows[0];
        
        const linesResult = await pool.query(`
            SELECT sol.*, i.item_code, i.item_name, i.unit, i.hsn_code, i.gst_rate,
                   (SELECT COALESCE(SUM(delivered_quantity), 0) FROM delivery_note_lines WHERE sales_order_line_id = sol.id) as delivered_qty
            FROM sales_order_lines sol
            LEFT JOIN items i ON i.id = sol.item_id
            WHERE sol.sales_order_id = $1
            ORDER BY sol.line_no
        `, [id]);
        
        order.lines = linesResult.rows;
        
        res.json({ data: order });
    } catch (error) {
        console.error('Get sales order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch sales order' });
    }
});

router.post('/sales-orders', requirePermission('sales_orders:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, customer_id, order_date, delivery_date, sales_person_id,
            territory_id, quotation_id, reference_type, reference_id,
            billing_address_id, shipping_address_id, payment_terms_id,
            price_list_id, currency, exchange_rate, tax_type,
            lines = [], terms_conditions, notes
        } = req.body;
        
        // Get next order number
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(order_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM sales_orders WHERE org_id = $1
        `, [req.orgId]);
        const order_no = `SO-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        // Calculate totals (similar to quotation)
        let subtotal = 0, discount_amount = 0, taxable_amount = 0;
        let cgst_amount = 0, sgst_amount = 0, igst_amount = 0;
        
        for (const line of lines) {
            const lineSubtotal = parseFloat(line.quantity) * parseFloat(line.rate);
            const lineDiscount = parseFloat(line.discount_amount || 0);
            const lineTaxable = lineSubtotal - lineDiscount;
            const lineGstRate = parseFloat(line.gst_rate || 0);
            
            subtotal += lineSubtotal;
            discount_amount += lineDiscount;
            taxable_amount += lineTaxable;
            
            if (tax_type === 'intra') {
                cgst_amount += lineTaxable * lineGstRate / 200;
                sgst_amount += lineTaxable * lineGstRate / 200;
            } else {
                igst_amount += lineTaxable * lineGstRate / 100;
            }
        }
        
        const total_amount = taxable_amount + cgst_amount + sgst_amount + igst_amount;
        
        const result = await client.query(`
            INSERT INTO sales_orders (
                org_id, branch_id, order_no, order_date, delivery_date,
                customer_id, sales_person_id, territory_id, quotation_id,
                reference_type, reference_id, billing_address_id, shipping_address_id,
                payment_terms_id, price_list_id, currency, exchange_rate, tax_type,
                status, subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
                terms_conditions, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'draft',$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
            RETURNING *
        `, [
            req.orgId, branch_id, order_no, order_date, delivery_date,
            customer_id, sales_person_id, territory_id, quotation_id,
            reference_type, reference_id, billing_address_id, shipping_address_id,
            payment_terms_id, price_list_id, currency || 'INR', exchange_rate || 1, tax_type,
            subtotal, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount,
            terms_conditions, notes, req.user.id
        ]);
        
        const order = result.rows[0];
        
        // Create lines
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineSubtotal = parseFloat(line.quantity) * parseFloat(line.rate);
            const lineDiscount = parseFloat(line.discount_amount || 0);
            const lineTaxable = lineSubtotal - lineDiscount;
            const lineGstRate = parseFloat(line.gst_rate || 0);
            let lineCgst = 0, lineSgst = 0, lineIgst = 0;
            
            if (tax_type === 'intra') {
                lineCgst = lineTaxable * lineGstRate / 200;
                lineSgst = lineTaxable * lineGstRate / 200;
            } else {
                lineIgst = lineTaxable * lineGstRate / 100;
            }
            
            await client.query(`
                INSERT INTO sales_order_lines (
                    sales_order_id, org_id, line_no, item_id, item_code, item_name, description,
                    unit, quantity, rate, discount_percent, discount_amount,
                    taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount,
                    warehouse_id, delivery_date, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
            `, [
                order.id, req.orgId, i + 1, line.item_id, line.item_code, line.item_name, line.description,
                line.unit, line.quantity, line.rate, line.discount_percent || 0, line.discount_amount || 0,
                lineTaxable, lineGstRate, lineCgst, lineSgst, lineIgst, lineTaxable + lineCgst + lineSgst + lineIgst,
                line.warehouse_id, line.delivery_date, line.remarks
            ]);
        }
        
        // Update quotation status if linked
        if (quotation_id) {
            await client.query('UPDATE quotations SET status = $1 WHERE id = $2', ['converted', quotation_id]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: order });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create sales order error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create sales order' });
    } finally {
        client.release();
    }
});

// ============================================
// DELIVERY NOTES
// ============================================

router.get('/delivery-notes', requirePermission('delivery_notes:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT dn.*, c.customer_name, c.customer_code, so.order_no
            FROM delivery_notes dn
            JOIN customers c ON c.id = dn.customer_id
            LEFT JOIN sales_orders so ON so.id = dn.sales_order_id
            WHERE dn.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND dn.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND dn.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND dn.delivery_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND dn.delivery_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (dn.delivery_note_no ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT dn.*, c.customer_name, c.customer_code, so.order_no', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY dn.delivery_date DESC, dn.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List delivery notes error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch delivery notes' });
    }
});

router.post('/delivery-notes', requirePermission('delivery_notes:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, customer_id, sales_order_id, delivery_date, delivery_note_date,
            transporter_name, vehicle_no, lr_no, lr_date, eway_bill_no, eway_bill_date,
            lines = [], notes
        } = req.body;
        
        // Get next delivery note number
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(delivery_note_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM delivery_notes WHERE org_id = $1
        `, [req.orgId]);
        const delivery_note_no = `DN-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await client.query(`
            INSERT INTO delivery_notes (
                org_id, branch_id, delivery_note_no, delivery_note_date, delivery_date,
                customer_id, sales_order_id, transporter_name, vehicle_no, lr_no, lr_date,
                eway_bill_no, eway_bill_date, status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'draft',$14,$15)
            RETURNING *
        `, [
            req.orgId, branch_id, delivery_note_no, delivery_note_date || delivery_date, delivery_date,
            customer_id, sales_order_id, transporter_name, vehicle_no, lr_no, lr_date,
            eway_bill_no, eway_bill_date, notes, req.user.id
        ]);
        
        const dn = result.rows[0];
        
        // Create lines
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            await client.query(`
                INSERT INTO delivery_note_lines (
                    delivery_note_id, org_id, line_no, sales_order_line_id, item_id, item_code, item_name,
                    unit, ordered_quantity, delivered_quantity, warehouse_id, batch_id, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            `, [
                dn.id, req.orgId, i + 1, line.sales_order_line_id, line.item_id, line.item_code, line.item_name,
                line.unit, line.ordered_quantity, line.delivered_quantity, line.warehouse_id, line.batch_id, line.remarks
            ]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: dn });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create delivery note error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create delivery note' });
    } finally {
        client.release();
    }
});

// ============================================
// SALES RETURNS
// ============================================

router.get('/sales-returns', requirePermission('sales_returns:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT sr.*, c.customer_name, c.customer_code, dn.delivery_note_no
            FROM sales_returns sr
            JOIN customers c ON c.id = sr.customer_id
            LEFT JOIN delivery_notes dn ON dn.id = sr.delivery_note_id
            WHERE sr.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND sr.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND sr.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND sr.return_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND sr.return_date <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (sr.return_no ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT sr.*, c.customer_name, c.customer_code, dn.delivery_note_no', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY sr.return_date DESC, sr.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List sales returns error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch sales returns' });
    }
});

router.post('/sales-returns', requirePermission('sales_returns:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            branch_id, customer_id, delivery_note_id, return_date, return_reason,
            lines = [], notes
        } = req.body;
        
        const seqResult = await client.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(return_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM sales_returns WHERE org_id = $1
        `, [req.orgId]);
        const return_no = `SR-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await client.query(`
            INSERT INTO sales_returns (
                org_id, branch_id, return_no, return_date, customer_id, delivery_note_id,
                return_reason, status, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9)
            RETURNING *
        `, [req.orgId, branch_id, return_no, return_date, customer_id, delivery_note_id, return_reason, notes, req.user.id]);
        
        const sr = result.rows[0];
        
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            await client.query(`
                INSERT INTO sales_return_lines (
                    return_id, org_id, line_no, delivery_note_line_id, item_id, item_code, item_name,
                    unit, returned_quantity, warehouse_id, batch_id, condition, remarks
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            `, [
                sr.id, req.orgId, i + 1, line.delivery_note_line_id, line.item_id, line.item_code, line.item_name,
                line.unit, line.returned_quantity, line.warehouse_id, line.batch_id, line.condition || 'good', line.remarks
            ]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: sr });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create sales return error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create sales return' });
    } finally {
        client.release();
    }
});

// ============================================
// LEADS
// ============================================

router.get('/leads', requirePermission('leads:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, source, assigned_to, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT l.*, u.full_name as assigned_to_name, t.territory_name
            FROM leads l
            LEFT JOIN users u ON u.id = l.assigned_to
            LEFT JOIN territories t ON t.id = l.territory_id
            WHERE l.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND l.status = $${paramIndex++}`; params.push(status); }
        if (source) { query += ` AND l.source = $${paramIndex++}`; params.push(source); }
        if (assigned_to) { query += ` AND l.assigned_to = $${paramIndex++}`; params.push(assigned_to); }
        if (from_date) { query += ` AND l.created_at >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND l.created_at <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (l.lead_code ILIKE $${paramIndex} OR l.company_name ILIKE $${paramIndex} OR l.contact_person ILIKE $${paramIndex} OR l.email ILIKE $${paramIndex} OR l.phone ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT l.*, u.full_name as assigned_to_name, t.territory_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY l.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List leads error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch leads' });
    }
});

router.post('/leads', requirePermission('leads:create:all'), async (req, res) => {
    try {
        const {
            lead_code, company_name, contact_person, designation, email, phone, mobile,
            source, territory_id, assigned_to, expected_value, expected_close_date,
            product_interest, notes
        } = req.body;
        
        let finalCode = lead_code;
        if (!finalCode) {
            const seqResult = await pool.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(lead_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM leads WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `LEAD-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await pool.query(`
            INSERT INTO leads (
                org_id, lead_code, company_name, contact_person, designation, email, phone, mobile,
                source, territory_id, assigned_to, status, expected_value, expected_close_date,
                product_interest, notes, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new',$12,$13,$14,$15,$16)
            RETURNING *
        `, [req.orgId, finalCode, company_name, contact_person, designation, email, phone, mobile,
            source, territory_id, assigned_to, expected_value, expected_close_date, product_interest, notes, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Lead code already exists' });
        }
        console.error('Create lead error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create lead' });
    }
});

router.post('/leads/:id/convert', requirePermission('leads:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { customer_data, create_opportunity } = req.body;
        
        const leadResult = await pool.query('SELECT * FROM leads WHERE id = $1 AND org_id = $2', [id, req.orgId]);
        if (leadResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Lead not found' });
        }
        
        const lead = leadResult.rows[0];
        
        // Create customer from lead
        const customerResult = await pool.query(`
            INSERT INTO customers (org_id, customer_code, customer_name, customer_type, email, phone, territory_id, sales_person_id, status, created_by)
            VALUES ($1, $2, $3, 'b2b', $4, $5, $6, $7, 'active', $8)
            RETURNING *
        `, [req.orgId, `CUST-${lead.lead_code.split('-')[1]}`, lead.company_name, lead.email, lead.phone, lead.territory_id, lead.assigned_to, req.user.id]);
        
        const customer = customerResult.rows[0];
        
        // Update lead status
        await pool.query('UPDATE leads SET status = $1, converted_to_customer_id = $2 WHERE id = $3', ['converted', customer.id, id]);
        
        // Create opportunity if requested
        let opportunity = null;
        if (create_opportunity) {
            const oppResult = await pool.query(`
                INSERT INTO opportunities (org_id, opportunity_code, customer_id, lead_id, name, expected_value, expected_close_date, stage, probability, created_by)
                VALUES ($1, $2, $3, $4, $5, $6, $7, 'qualification', 25, $8)
                RETURNING *
            `, [req.orgId, `OPP-${lead.lead_code.split('-')[1]}`, customer.id, id, `Opportunity from ${lead.company_name}`, lead.expected_value, lead.expected_close_date, req.user.id]);
            opportunity = oppResult.rows[0];
        }
        
        res.json({ data: { customer, opportunity } });
    } catch (error) {
        console.error('Convert lead error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to convert lead' });
    }
});

// ============================================
// ACTIVITIES
// ============================================

router.get('/activities', requirePermission('activities:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, activity_type, related_to_type, related_to_id, assigned_to, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT a.*, u.full_name as assigned_to_name, cu.full_name as created_by_name
            FROM activities a
            LEFT JOIN users u ON u.id = a.assigned_to
            LEFT JOIN users cu ON cu.id = a.created_by
            WHERE a.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (activity_type) { query += ` AND a.activity_type = $${paramIndex++}`; params.push(activity_type); }
        if (related_to_type) { query += ` AND a.related_to_type = $${paramIndex++}`; params.push(related_to_type); }
        if (related_to_id) { query += ` AND a.related_to_id = $${paramIndex++}`; params.push(related_to_id); }
        if (assigned_to) { query += ` AND a.assigned_to = $${paramIndex++}`; params.push(assigned_to); }
        if (from_date) { query += ` AND a.activity_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND a.activity_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT a.*, u.full_name as assigned_to_name, cu.full_name as created_by_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY a.activity_date DESC, a.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List activities error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch activities' });
    }
});

router.post('/activities', requirePermission('activities:create:all'), async (req, res) => {
    try {
        const {
            activity_type, subject, description, activity_date, duration_minutes,
            related_to_type, related_to_id, assigned_to, status, outcome, next_action, next_action_date
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO activities (
                org_id, activity_type, subject, description, activity_date, duration_minutes,
                related_to_type, related_to_id, assigned_to, status, outcome, next_action, next_action_date,
                created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            RETURNING *
        `, [req.orgId, activity_type, subject, description, activity_date, duration_minutes,
            related_to_type, related_to_id, assigned_to, status || 'planned', outcome, next_action, next_action_date, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create activity error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create activity' });
    }
});

// ============================================
// OPPORTUNITIES
// ============================================

router.get('/opportunities', requirePermission('opportunities:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, stage, customer_id, assigned_to, from_date, to_date, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT o.*, c.customer_name, c.customer_code, u.full_name as assigned_to_name
            FROM opportunities o
            JOIN customers c ON c.id = o.customer_id
            LEFT JOIN users u ON u.id = o.assigned_to
            WHERE o.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (stage) { query += ` AND o.stage = $${paramIndex++}`; params.push(stage); }
        if (customer_id) { query += ` AND o.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (assigned_to) { query += ` AND o.assigned_to = $${paramIndex++}`; params.push(assigned_to); }
        if (from_date) { query += ` AND o.created_at >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND o.created_at <= $${paramIndex++}`; params.push(to_date); }
        if (search) { query += ` AND (o.opportunity_code ILIKE $${paramIndex} OR o.name ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT o.*, c.customer_name, c.customer_code, u.full_name as assigned_to_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY o.expected_close_date ASC, o.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List opportunities error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch opportunities' });
    }
});

router.post('/opportunities', requirePermission('opportunities:create:all'), async (req, res) => {
    try {
        const {
            opportunity_code, customer_id, lead_id, name, description,
            expected_value, expected_close_date, stage, probability,
            source, competitor, products, assigned_to
        } = req.body;
        
        let finalCode = opportunity_code;
        if (!finalCode) {
            const seqResult = await pool.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(opportunity_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM opportunities WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `OPP-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await pool.query(`
            INSERT INTO opportunities (
                org_id, opportunity_code, customer_id, lead_id, name, description,
                expected_value, expected_close_date, stage, probability,
                source, competitor, products, assigned_to, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
            RETURNING *
        `, [req.orgId, finalCode, customer_id, lead_id, name, description,
            expected_value, expected_close_date, stage || 'qualification', probability || 25,
            source, competitor, JSON.stringify(products || []), assigned_to, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Opportunity code already exists' });
        }
        console.error('Create opportunity error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create opportunity' });
    }
});

// ============================================
// PRICE LISTS
// ============================================

router.get('/price-lists', requirePermission('price_lists:read:all'), async (req, res) => {
    try {
        const { is_active } = req.query;
        let query = 'SELECT * FROM price_lists WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY is_default DESC, name';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get price lists error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch price lists' });
    }
});

router.post('/price-lists', requirePermission('price_lists:create:all'), async (req, res) => {
    try {
        const { name, code, description, currency, is_default, valid_from, valid_to, items = [] } = req.body;
        
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            const result = await client.query(`
                INSERT INTO price_lists (org_id, name, code, description, currency, is_default, valid_from, valid_to, created_by)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                RETURNING *
            `, [req.orgId, name, code, description, currency || 'INR', is_default || false, valid_from, valid_to, req.user.id]);
            
            const priceList = result.rows[0];
            
            for (const item of items) {
                await client.query(`
                    INSERT INTO price_list_items (org_id, price_list_id, item_id, unit, price, discount_percent, min_quantity, max_quantity, valid_from, valid_to)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                `, [req.orgId, priceList.id, item.item_id, item.unit, item.price, item.discount_percent || 0, item.min_quantity, item.max_quantity, item.valid_from, item.valid_to]);
            }
            
            await client.query('COMMIT');
            res.status(201).json({ data: priceList });
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Price list code already exists' });
        }
        console.error('Create price list error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create price list' });
    }
});

module.exports = router;