/**
 * Vendor Portal API Routes for BusinessOS
 * Handles vendor-facing endpoints for purchase orders, invoices, payments, ledger, documents
 */

const express = require('express');
const db = require('../../database');
const { authenticateVendor } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');

const router = express.Router();

// Apply vendor authentication to all routes
router.use(authenticateVendor);

/**
 * GET /api/v1/vendor-portal/dashboard
 * Get vendor dashboard with summary statistics
 */
router.get('/dashboard', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;

        const result = await db.query(
            'SELECT * FROM get_vendor_dashboard($1, $2)',
            [org.id, vendorUser.vendor_id]
        );

        res.json({
            success: true,
            data: result.rows[0]
        });
    } catch (err) {
        console.error('Vendor dashboard error:', err);
        res.status(500).json({
            error: 'DASHBOARD_ERROR',
            message: 'Failed to load dashboard'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/purchase-orders
 * Get list of purchase orders for this vendor
 */
router.get('/purchase-orders', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { status, page = 1, limit = 20 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const result = await db.query(
            'SELECT * FROM get_vendor_purchase_orders($1, $2, $3, $4, $5)',
            [org.id, vendorUser.vendor_id, status || null, parseInt(limit), offset]
        );

        res.json({
            success: true,
            data: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: result.rows.length
            }
        });
    } catch (err) {
        console.error('Vendor purchase orders error:', err);
        res.status(500).json({
            error: 'PURCHASE_ORDERS_ERROR',
            message: 'Failed to load purchase orders'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/purchase-orders/:id
 * Get purchase order details
 */
router.get('/purchase-orders/:id', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { id } = req.params;

        const result = await db.query(
            'SELECT * FROM get_vendor_po_details($1, $2, $3)',
            [org.id, vendorUser.vendor_id, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'PO_NOT_FOUND',
                message: 'Purchase order not found'
            });
        }

        res.json({
            success: true,
            data: result.rows[0]
        });
    } catch (err) {
        console.error('Vendor PO details error:', err);
        res.status(500).json({
            error: 'PO_DETAILS_ERROR',
            message: 'Failed to load purchase order details'
        });
    }
});

/**
 * POST /api/v1/vendor-portal/purchase-orders/:id/acknowledge
 * Acknowledge receipt of purchase order
 */
router.post('/purchase-orders/:id/acknowledge', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { id } = req.params;
        const { notes } = req.body;

        const result = await db.query(
            'SELECT * FROM acknowledge_purchase_order($1, $2, $3, $4)',
            [org.id, vendorUser.vendor_id, id, notes || null]
        );

        res.json({
            success: true,
            data: result.rows[0]
        });
    } catch (err) {
        console.error('Vendor PO acknowledge error:', err);
        res.status(500).json({
            error: 'ACKNOWLEDGE_ERROR',
            message: 'Failed to acknowledge purchase order'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/invoices
 * Get list of vendor invoices
 */
router.get('/invoices', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { status, page = 1, limit = 20 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { rows } = await db.query(
            `SELECT vi.*, 
                    (SELECT COUNT(*) FROM vendor_invoice_lines WHERE invoice_id = vi.id) as line_count,
                    (SELECT SUM(quantity * unit_price) FROM vendor_invoice_lines WHERE invoice_id = vi.id) as total_amount
             FROM vendor_invoices vi
             WHERE vi.org_id = $1 AND vi.vendor_id = $2
             ${status ? 'AND vi.status = $3' : ''}
             ORDER BY vi.invoice_date DESC, vi.created_at DESC
             LIMIT $4 OFFSET $5`,
            status 
                ? [org.id, vendorUser.vendor_id, status, parseInt(limit), offset]
                : [org.id, vendorUser.vendor_id, parseInt(limit), offset]
        );

        res.json({
            success: true,
            data: rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: rows.length
            }
        });
    } catch (err) {
        console.error('Vendor invoices error:', err);
        res.status(500).json({
            error: 'INVOICES_ERROR',
            message: 'Failed to load invoices'
        });
    }
});

/**
 * POST /api/v1/vendor-portal/invoices
 * Submit a new invoice
 */
router.post('/invoices', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const {
            po_id,
            invoice_number,
            invoice_date,
            due_date,
            gstin,
            place_of_supply,
            notes,
            lines
        } = req.body;

        if (!invoice_number || !invoice_date || !lines || lines.length === 0) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Invoice number, date, and at least one line item are required'
            });
        }

        const result = await db.query(
            'SELECT * FROM submit_vendor_invoice($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
            [
                org.id,
                vendorUser.vendor_id,
                po_id || null,
                invoice_number,
                invoice_date,
                due_date || null,
                gstin || vendorUser.vendor_gstin,
                place_of_supply || null,
                notes || null,
                JSON.stringify(lines)
            ]
        );

        res.status(201).json({
            success: true,
            data: result.rows[0]
        });
    } catch (err) {
        console.error('Vendor invoice submit error:', err);
        res.status(500).json({
            error: 'INVOICE_SUBMIT_ERROR',
            message: 'Failed to submit invoice'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/invoices/:id
 * Get invoice details with line items
 */
router.get('/invoices/:id', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { id } = req.params;

        const { rows: invoices } = await db.query(
            'SELECT * FROM vendor_invoices WHERE id = $1 AND org_id = $2 AND vendor_id = $3',
            [id, org.id, vendorUser.vendor_id]
        );

        if (invoices.length === 0) {
            return res.status(404).json({
                error: 'INVOICE_NOT_FOUND',
                message: 'Invoice not found'
            });
        }

        const { rows: lines } = await db.query(
            'SELECT * FROM vendor_invoice_lines WHERE invoice_id = $1 ORDER BY line_number',
            [id]
        );

        res.json({
            success: true,
            data: {
                ...invoices[0],
                lines
            }
        });
    } catch (err) {
        console.error('Vendor invoice details error:', err);
        res.status(500).json({
            error: 'INVOICE_DETAILS_ERROR',
            message: 'Failed to load invoice details'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/payments
 * Get list of payments received
 */
router.get('/payments', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { page = 1, limit = 20 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { rows } = await db.query(
            `SELECT vp.*, 
                    vi.invoice_number,
                    vi.invoice_date
             FROM vendor_payments vp
             LEFT JOIN vendor_invoices vi ON vi.id = vp.invoice_id
             WHERE vp.org_id = $1 AND vp.vendor_id = $2
             ORDER BY vp.payment_date DESC, vp.created_at DESC
             LIMIT $3 OFFSET $4`,
            [org.id, vendorUser.vendor_id, parseInt(limit), offset]
        );

        res.json({
            success: true,
            data: rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: rows.length
            }
        });
    } catch (err) {
        console.error('Vendor payments error:', err);
        res.status(500).json({
            error: 'PAYMENTS_ERROR',
            message: 'Failed to load payments'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/ledger
 * Get vendor ledger entries
 */
router.get('/ledger', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { from_date, to_date, page = 1, limit = 50 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const result = await db.query(
            'SELECT * FROM get_vendor_ledger($1, $2, $3, $4, $5, $6)',
            [
                org.id,
                vendorUser.vendor_id,
                from_date || null,
                to_date || null,
                parseInt(limit),
                offset
            ]
        );

        res.json({
            success: true,
            data: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: result.rows.length
            }
        });
    } catch (err) {
        console.error('Vendor ledger error:', err);
        res.status(500).json({
            error: 'LEDGER_ERROR',
            message: 'Failed to load ledger'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/documents
 * Get list of vendor documents
 */
router.get('/documents', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { document_type, page = 1, limit = 20 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { rows } = await db.query(
            `SELECT vd.*, 
                    u.full_name as uploaded_by_name
             FROM vendor_documents vd
             LEFT JOIN users u ON u.id = vd.uploaded_by
             WHERE vd.org_id = $1 AND vd.vendor_id = $2
             ${document_type ? 'AND vd.document_type = $3' : ''}
             ORDER BY vd.created_at DESC
             LIMIT $4 OFFSET $5`,
            document_type
                ? [org.id, vendorUser.vendor_id, document_type, parseInt(limit), offset]
                : [org.id, vendorUser.vendor_id, parseInt(limit), offset]
        );

        res.json({
            success: true,
            data: rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: rows.length
            }
        });
    } catch (err) {
        console.error('Vendor documents error:', err);
        res.status(500).json({
            error: 'DOCUMENTS_ERROR',
            message: 'Failed to load documents'
        });
    }
});

/**
 * POST /api/v1/vendor-portal/documents
 * Upload a new document
 */
router.post('/documents', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const {
            document_type,
            document_name,
            document_url,
            file_size,
            mime_type,
            expiry_date,
            notes
        } = req.body;

        if (!document_type || !document_name || !document_url) {
            return res.status(400).json({
                error: 'VALIDATION_ERROR',
                message: 'Document type, name, and URL are required'
            });
        }

        const { rows } = await db.query(
            `INSERT INTO vendor_documents 
             (org_id, vendor_id, document_type, document_name, document_url, 
              file_size, mime_type, expiry_date, notes, uploaded_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             RETURNING *`,
            [
                org.id,
                vendorUser.vendor_id,
                document_type,
                document_name,
                document_url,
                file_size || null,
                mime_type || null,
                expiry_date || null,
                notes || null,
                vendorUser.id
            ]
        );

        res.status(201).json({
            success: true,
            data: rows[0]
        });
    } catch (err) {
        console.error('Vendor document upload error:', err);
        res.status(500).json({
            error: 'DOCUMENT_UPLOAD_ERROR',
            message: 'Failed to upload document'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/notifications
 * Get vendor notifications
 */
router.get('/notifications', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { unread_only = false, page = 1, limit = 20 } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { rows } = await db.query(
            `SELECT * FROM vendor_notifications
             WHERE org_id = $1 AND vendor_user_id = $2
             ${unread_only === 'true' ? 'AND read_at IS NULL' : ''}
             ORDER BY created_at DESC
             LIMIT $3 OFFSET $4`,
            [org.id, vendorUser.id, parseInt(limit), offset]
        );

        res.json({
            success: true,
            data: rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: rows.length
            }
        });
    } catch (err) {
        console.error('Vendor notifications error:', err);
        res.status(500).json({
            error: 'NOTIFICATIONS_ERROR',
            message: 'Failed to load notifications'
        });
    }
});

/**
 * PUT /api/v1/vendor-portal/notifications/:id/read
 * Mark notification as read
 */
router.put('/notifications/:id/read', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { org, vendorUser } = vendorAuth;
        const { id } = req.params;

        const { rows } = await db.query(
            `UPDATE vendor_notifications
             SET read_at = CURRENT_TIMESTAMP
             WHERE id = $1 AND org_id = $2 AND vendor_user_id = $3
             RETURNING *`,
            [id, org.id, vendorUser.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                error: 'NOTIFICATION_NOT_FOUND',
                message: 'Notification not found'
            });
        }

        res.json({
            success: true,
            data: rows[0]
        });
    } catch (err) {
        console.error('Vendor notification mark read error:', err);
        res.status(500).json({
            error: 'NOTIFICATION_UPDATE_ERROR',
            message: 'Failed to update notification'
        });
    }
});

/**
 * GET /api/v1/vendor-portal/profile
 * Get vendor user profile
 */
router.get('/profile', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { vendorUser } = vendorAuth;

        res.json({
            success: true,
            data: {
                id: vendorUser.id,
                vendor_id: vendorUser.vendor_id,
                vendor_name: vendorUser.vendor_name,
                vendor_gstin: vendorUser.vendor_gstin,
                email: vendorUser.email,
                full_name: vendorUser.full_name,
                phone: vendorUser.phone,
                designation: vendorUser.designation
            }
        });
    } catch (err) {
        console.error('Vendor profile error:', err);
        res.status(500).json({
            error: 'PROFILE_ERROR',
            message: 'Failed to load profile'
        });
    }
});

/**
 * PUT /api/v1/vendor-portal/profile
 * Update vendor user profile
 */
router.put('/profile', async (req, res) => {
    try {
        const { vendorAuth } = req;
        const { vendorUser } = vendorAuth;
        const { full_name, phone, designation } = req.body;

        const { rows } = await db.query(
            `UPDATE vendor_portal_users
             SET full_name = COALESCE($1, full_name),
                 phone = COALESCE($2, phone),
                 designation = COALESCE($3, designation),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $4
             RETURNING *`,
            [full_name, phone, designation, vendorUser.id]
        );

        res.json({
            success: true,
            data: rows[0]
        });
    } catch (err) {
        console.error('Vendor profile update error:', err);
        res.status(500).json({
            error: 'PROFILE_UPDATE_ERROR',
            message: 'Failed to update profile'
        });
    }
});

module.exports = router;