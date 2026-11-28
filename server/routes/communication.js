/**
 * Communication & Intelligence Module Routes
 * WhatsApp Integration, Notifications, AI Assistant, Reports, Business Analytics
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
// WHATSAPP BUSINESS ACCOUNTS
// ============================================

router.get('/whatsapp/accounts', requirePermission('whatsapp_accounts:read:all'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM whatsapp_business_accounts WHERE org_id = $1 AND is_active = true ORDER BY is_default DESC, created_at',
            [req.orgId]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get WhatsApp accounts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch WhatsApp accounts' });
    }
});

router.post('/whatsapp/accounts', requirePermission('whatsapp_accounts:create:all'), async (req, res) => {
    try {
        const {
            account_name, phone_number_id, business_account_id, access_token,
            app_id, app_secret, webhook_verify_token, webhook_url,
            template_namespace, is_default
        } = req.body;
        
        // If setting as default, unset other defaults
        if (is_default) {
            await pool.query(
                'UPDATE whatsapp_business_accounts SET is_default = false WHERE org_id = $1',
                [req.orgId]
            );
        }
        
        const result = await pool.query(`
            INSERT INTO whatsapp_business_accounts (
                org_id, account_name, phone_number_id, business_account_id, access_token,
                app_id, app_secret, webhook_verify_token, webhook_url,
                template_namespace, is_default, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            RETURNING *
        `, [req.orgId, account_name, phone_number_id, business_account_id, access_token,
            app_id, app_secret, webhook_verify_token, webhook_url,
            template_namespace, is_default || false, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Phone number ID already exists' });
        }
        console.error('Create WhatsApp account error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create WhatsApp account' });
    }
});

// ============================================
// WHATSAPP TEMPLATES
// ============================================

router.get('/whatsapp/templates', requirePermission('whatsapp_templates:read:all'), async (req, res) => {
    try {
        const { waba_id, status, category } = req.query;
        let query = `
            SELECT wt.*, wba.account_name as waba_name
            FROM whatsapp_templates wt
            JOIN whatsapp_business_accounts wba ON wba.id = wt.waba_id
            WHERE wt.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (waba_id) { query += ` AND wt.waba_id = $${paramIndex++}`; params.push(waba_id); }
        if (status) { query += ` AND wt.status = $${paramIndex++}`; params.push(status); }
        if (category) { query += ` AND wt.category = $${paramIndex++}`; params.push(category); }
        
        query += ' ORDER BY wt.created_at DESC';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get WhatsApp templates error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch WhatsApp templates' });
    }
});

router.post('/whatsapp/templates', requirePermission('whatsapp_templates:create:all'), async (req, res) => {
    try {
        const { waba_id, template_name, template_namespace, language, category, components } = req.body;
        
        const result = await pool.query(`
            INSERT INTO whatsapp_templates (
                org_id, waba_id, template_name, template_namespace, language, category, components, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING *
        `, [req.orgId, waba_id, template_name, template_namespace, language || 'en', category || 'utility', JSON.stringify(components), req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Template name already exists for this language' });
        }
        console.error('Create WhatsApp template error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create WhatsApp template' });
    }
});

// ============================================
// WHATSAPP MESSAGES
// ============================================

router.get('/whatsapp/messages', requirePermission('whatsapp_messages:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 50, waba_id, contact_wa_id, direction, status, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT wm.*, wba.account_name as waba_name, wc.display_name as contact_name
            FROM whatsapp_messages wm
            JOIN whatsapp_business_accounts wba ON wba.id = wm.waba_id
            LEFT JOIN whatsapp_contacts wc ON wc.org_id = wm.org_id AND wc.wa_id = wm.contact_wa_id
            WHERE wm.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (waba_id) { query += ` AND wm.waba_id = $${paramIndex++}`; params.push(waba_id); }
        if (contact_wa_id) { query += ` AND wm.contact_wa_id = $${paramIndex++}`; params.push(contact_wa_id); }
        if (direction) { query += ` AND wm.direction = $${paramIndex++}`; params.push(direction); }
        if (status) { query += ` AND wm.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND wm.sent_at >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND wm.sent_at <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT wm.*, wba.account_name as waba_name, wc.display_name as contact_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY wm.sent_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List WhatsApp messages error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch WhatsApp messages' });
    }
});

router.post('/whatsapp/messages/send', requirePermission('whatsapp_messages:create:all'), async (req, res) => {
    try {
        const {
            waba_id, contact_wa_id, message_type, text_body,
            template_id, template_params, media_url, media_caption,
            interactive_data, reference_type, reference_id
        } = req.body;
        
        // Call the database function to send message
        const result = await pool.query(
            'SELECT * FROM send_whatsapp_message($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
            [req.orgId, waba_id, contact_wa_id, message_type, text_body, template_id, template_params, media_url, media_caption, interactive_data, reference_type, reference_id, req.user.id]
        );
        
        if (!result.rows[0].success) {
            return res.status(400).json({ error: 'SEND_FAILED', message: result.rows[0].error });
        }
        
        res.json({ data: { message_id: result.rows[0].message_id } });
    } catch (error) {
        console.error('Send WhatsApp message error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to send WhatsApp message' });
    }
});

// WhatsApp webhook endpoint (no auth required)
router.post('/whatsapp/webhook/:wabaId', async (req, res) => {
    try {
        const { wabaId } = req.params;
        const { entry } = req.body;
        
        // Verify webhook
        const wabaResult = await pool.query(
            'SELECT * FROM whatsapp_business_accounts WHERE id = $1 AND webhook_verify_token = $2',
            [wabaId, req.query['hub.verify_token']]
        );
        
        if (wabaResult.rows.length === 0) {
            return res.status(403).json({ error: 'FORBIDDEN', message: 'Invalid webhook token' });
        }
        
        // Process webhook events
        if (entry && entry[0] && entry[0].changes) {
            for (const change of entry[0].changes) {
                if (change.field === 'messages') {
                    const messages = change.value.messages || [];
                    const contacts = change.value.contacts || [];
                    
                    for (const msg of messages) {
                        // Store inbound message
                        await pool.query(`
                            INSERT INTO whatsapp_messages (
                                org_id, waba_id, message_id, contact_wa_id, contact_name,
                                direction, message_type, text_body, media_url, media_mime_type,
                                media_size, media_caption, interactive_data, status, status_timestamp
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                            ON CONFLICT (org_id, message_id) DO NOTHING
                        `, [
                            wabaResult.rows[0].org_id, wabaId, msg.id,
                            msg.from, contacts.find(c => c.wa_id === msg.from)?.profile?.name,
                            'inbound', msg.type, msg.text?.body, msg.image?.url || msg.document?.url || msg.audio?.url || msg.video?.url,
                            msg.image?.mime_type || msg.document?.mime_type || msg.audio?.mime_type || msg.video?.mime_type,
                            msg.image?.file_size || msg.document?.file_size || msg.audio?.file_size || msg.video?.file_size,
                            msg.image?.caption || msg.document?.caption || msg.video?.caption,
                            JSON.stringify(msg.interactive || msg.button || msg.list_reply),
                            'received', new Date(msg.timestamp * 1000)
                        ]);
                        
                        // Update contact
                        await pool.query(`
                            INSERT INTO whatsapp_contacts (org_id, wa_id, display_name, last_message_at, message_count)
                            VALUES ($1,$2,$3,CURRENT_TIMESTAMP,1)
                            ON CONFLICT (org_id, wa_id) DO UPDATE SET
                                display_name = EXCLUDED.display_name,
                                last_message_at = CURRENT_TIMESTAMP,
                                message_count = whatsapp_contacts.message_count + 1
                        `, [wabaResult.rows[0].org_id, msg.from, contacts.find(c => c.wa_id === msg.from)?.profile?.name]);
                    }
                    
                    // Process status updates
                    const statuses = change.value.statuses || [];
                    for (const status of statuses) {
                        await pool.query(`
                            UPDATE whatsapp_messages
                            SET status = $1, status_timestamp = $2
                            WHERE org_id = $3 AND message_id = $4
                        `, [status.status, new Date(status.timestamp * 1000), wabaResult.rows[0].org_id, status.id]);
                    }
                }
            }
        }
        
        res.json({ status: 'ok' });
    } catch (error) {
        console.error('WhatsApp webhook error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Webhook processing failed' });
    }
});

// ============================================
// WHATSAPP CONTACTS
// ============================================

router.get('/whatsapp/contacts', requirePermission('whatsapp_contacts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 50, search, opt_in_status } = req.query;
        const offset = (page - 1) * limit;
        
        let query = 'SELECT * FROM whatsapp_contacts WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (search) { query += ` AND (wa_id ILIKE $${paramIndex} OR display_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        if (opt_in_status) { query += ` AND opt_in_status = $${paramIndex++}`; params.push(opt_in_status); }
        
        query += ` ORDER BY last_message_at DESC NULLS LAST LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        const countResult = await pool.query('SELECT COUNT(*) FROM whatsapp_contacts WHERE org_id = $1', [req.orgId]);
        const total = parseInt(countResult.rows[0].count);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('Get WhatsApp contacts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch WhatsApp contacts' });
    }
});

// ============================================
// WHATSAPP CAMPAIGNS
// ============================================

router.get('/whatsapp/campaigns', requirePermission('whatsapp_campaigns:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT wc.*, wba.account_name as waba_name, wt.template_name
            FROM whatsapp_campaigns wc
            JOIN whatsapp_business_accounts wba ON wba.id = wc.waba_id
            JOIN whatsapp_templates wt ON wt.id = wc.template_id
            WHERE wc.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND wc.status = $${paramIndex++}`; params.push(status); }
        
        const countResult = await pool.query(query.replace('SELECT wc.*, wba.account_name as waba_name, wt.template_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY wc.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List WhatsApp campaigns error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch WhatsApp campaigns' });
    }
});

router.post('/whatsapp/campaigns', requirePermission('whatsapp_campaigns:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            waba_id, campaign_name, template_id, audience_type, audience_filter,
            contact_list, scheduled_at
        } = req.body;
        
        const result = await client.query(`
            INSERT INTO whatsapp_campaigns (
                org_id, waba_id, campaign_name, template_id, audience_type, audience_filter,
                contact_list, scheduled_at, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9)
            RETURNING *
        `, [req.orgId, waba_id, campaign_name, template_id, audience_type || 'contact_list',
            JSON.stringify(audience_filter || {}), JSON.stringify(contact_list || []), scheduled_at, req.user.id]);
        
        const campaign = result.rows[0];
        
        // If contact_list provided, create recipients
        if (contact_list && contact_list.length > 0) {
            for (const contact of contact_list) {
                await client.query(`
                    INSERT INTO whatsapp_campaign_recipients (campaign_id, org_id, contact_wa_id, template_params)
                    VALUES ($1,$2,$3,$4)
                `, [campaign.id, req.orgId, contact.wa_id, JSON.stringify(contact.template_params || {})]);
            }
            
            await client.query(
                'UPDATE whatsapp_campaigns SET total_recipients = $1 WHERE id = $2',
                [contact_list.length, campaign.id]
            );
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: campaign });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Create WhatsApp campaign error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create WhatsApp campaign' });
    } finally {
        client.release();
    }
});

// ============================================
// NOTIFICATIONS
// ============================================

router.get('/notifications', requirePermission('notifications:read:own'), async (req, res) => {
    try {
        const { page = 1, limit = 20, is_read, type, priority } = req.query;
        const offset = (page - 1) * limit;
        
        let query = 'SELECT * FROM notifications WHERE org_id = $1 AND user_id = $2';
        const params = [req.orgId, req.user.id];
        let paramIndex = 3;
        
        if (is_read !== undefined) { query += ` AND is_read = $${paramIndex++}`; params.push(is_read === 'true'); }
        if (type) { query += ` AND type = $${paramIndex++}`; params.push(type); }
        if (priority !== undefined) { query += ` AND priority >= $${paramIndex++}`; params.push(parseInt(priority)); }
        
        query += ` AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP) ORDER BY priority DESC, created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        const countResult = await pool.query(
            'SELECT COUNT(*) FROM notifications WHERE org_id = $1 AND user_id = $2 AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)',
            [req.orgId, req.user.id]
        );
        const total = parseInt(countResult.rows[0].count);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List notifications error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch notifications' });
    }
});

router.get('/notifications/unread-count', requirePermission('notifications:read:own'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM get_unread_notification_count($1, $2)',
            [req.orgId, req.user.id]
        );
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Get unread count error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to get unread count' });
    }
});

router.post('/notifications/mark-read', requirePermission('notifications:update:own'), async (req, res) => {
    try {
        const { notification_ids } = req.body;
        
        const result = await pool.query(
            'SELECT * FROM mark_notifications_read($1, $2, $3)',
            [req.orgId, req.user.id, notification_ids || null]
        );
        
        res.json({ data: { updated_count: result.rows[0].updated_count } });
    } catch (error) {
        console.error('Mark notifications read error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to mark notifications as read' });
    }
});

router.get('/notifications/preferences', requirePermission('notifications:read:own'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM notification_preferences WHERE org_id = $1 AND user_id = $2',
            [req.orgId, req.user.id]
        );
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get notification preferences error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch notification preferences' });
    }
});

router.put('/notifications/preferences', requirePermission('notifications:update:own'), async (req, res) => {
    try {
        const { preferences } = req.body; // Array of {notification_type, in_app_enabled, email_enabled, sms_enabled, push_enabled, whatsapp_enabled, digest_frequency, quiet_hours_start, quiet_hours_end, timezone}
        
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            for (const pref of preferences) {
                await client.query(`
                    INSERT INTO notification_preferences (
                        org_id, user_id, notification_type, in_app_enabled, email_enabled,
                        sms_enabled, push_enabled, whatsapp_enabled, digest_frequency,
                        quiet_hours_start, quiet_hours_end, timezone
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
                    ON CONFLICT (org_id, user_id, notification_type) DO UPDATE SET
                        in_app_enabled = EXCLUDED.in_app_enabled,
                        email_enabled = EXCLUDED.email_enabled,
                        sms_enabled = EXCLUDED.sms_enabled,
                        push_enabled = EXCLUDED.push_enabled,
                        whatsapp_enabled = EXCLUDED.whatsapp_enabled,
                        digest_frequency = EXCLUDED.digest_frequency,
                        quiet_hours_start = EXCLUDED.quiet_hours_start,
                        quiet_hours_end = EXCLUDED.quiet_hours_end,
                        timezone = EXCLUDED.timezone,
                        updated_at = CURRENT_TIMESTAMP
                `, [req.orgId, req.user.id, pref.notification_type, pref.in_app_enabled, pref.email_enabled,
                    pref.sms_enabled, pref.push_enabled, pref.whatsapp_enabled, pref.digest_frequency,
                    pref.quiet_hours_start, pref.quiet_hours_end, pref.timezone]);
            }
            
            await client.query('COMMIT');
            res.json({ message: 'Preferences updated' });
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('Update notification preferences error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to update notification preferences' });
    }
});

// ============================================
// EMAIL TEMPLATES
// ============================================

router.get('/email-templates', requirePermission('email_templates:read:all'), async (req, res) => {
    try {
        const { category, is_active } = req.query;
        let query = 'SELECT * FROM email_templates WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (category) { query += ` AND category = $${paramIndex++}`; params.push(category); }
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY template_code';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get email templates error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch email templates' });
    }
});

router.post('/email-templates', requirePermission('email_templates:create:all'), async (req, res) => {
    try {
        const { template_code, template_name, subject, html_body, text_body, variables, category } = req.body;
        
        const result = await pool.query(`
            INSERT INTO email_templates (
                org_id, template_code, template_name, subject, html_body, text_body, variables, category, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            RETURNING *
        `, [req.orgId, template_code, template_name, subject, html_body, text_body, JSON.stringify(variables || []), category, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Template code already exists' });
        }
        console.error('Create email template error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create email template' });
    }
});

// ============================================
// AI ASSISTANT
// ============================================

router.get('/ai/conversations', requirePermission('ai_conversations:read:own'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status } = req.query;
        const offset = (page - 1) * limit;
        
        let query = 'SELECT * FROM ai_conversations WHERE org_id = $1 AND user_id = $2';
        const params = [req.orgId, req.user.id];
        let paramIndex = 3;
        
        if (status) { query += ` AND status = $${paramIndex++}`; params.push(status); }
        
        query += ` ORDER BY updated_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        const countResult = await pool.query('SELECT COUNT(*) FROM ai_conversations WHERE org_id = $1 AND user_id = $2', [req.orgId, req.user.id]);
        const total = parseInt(countResult.rows[0].count);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List AI conversations error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AI conversations' });
    }
});

router.post('/ai/conversations', requirePermission('ai_conversations:create:own'), async (req, res) => {
    try {
        const { session_id, title, model, system_prompt, context } = req.body;
        
        const result = await pool.query(`
            INSERT INTO ai_conversations (org_id, user_id, session_id, title, model, system_prompt, context, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING *
        `, [req.orgId, req.user.id, session_id, title, model || 'gpt-4', system_prompt, JSON.stringify(context || {}), req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create AI conversation error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create AI conversation' });
    }
});

router.get('/ai/conversations/:id/messages', requirePermission('ai_conversations:read:own'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(
            'SELECT * FROM ai_messages WHERE conversation_id = $1 AND org_id = $2 ORDER BY created_at',
            [id, req.orgId]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get AI messages error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AI messages' });
    }
});

router.post('/ai/conversations/:id/messages', requirePermission('ai_conversations:update:own'), async (req, res) => {
    try {
        const { id } = req.params;
        const { role, content, function_call, function_result, tokens_used, cost, model, metadata } = req.body;
        
        const result = await pool.query(`
            INSERT INTO ai_messages (conversation_id, org_id, role, content, function_call, function_result, tokens_used, cost, model, metadata)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *
        `, [id, req.orgId, role, content, JSON.stringify(function_call), JSON.stringify(function_result), tokens_used || 0, cost || 0, model, JSON.stringify(metadata || {})]);
        
        // Update conversation totals
        await pool.query(`
            UPDATE ai_conversations
            SET total_tokens = total_tokens + $1, total_cost = total_cost + $2, updated_at = CURRENT_TIMESTAMP
            WHERE id = $3
        `, [tokens_used || 0, cost || 0, id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Add AI message error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to add AI message' });
    }
});

router.get('/ai/tools', requirePermission('ai_tools:read:all'), async (req, res) => {
    try {
        const { is_active } = req.query;
        let query = 'SELECT * FROM ai_tools WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY tool_name';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get AI tools error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AI tools' });
    }
});

router.post('/ai/tools', requirePermission('ai_tools:create:all'), async (req, res) => {
    try {
        const { tool_name, display_name, description, function_schema, handler_type, handler_config, required_permissions } = req.body;
        
        const result = await pool.query(`
            INSERT INTO ai_tools (org_id, tool_name, display_name, description, function_schema, handler_type, handler_config, required_permissions, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            RETURNING *
        `, [req.orgId, tool_name, display_name, description, JSON.stringify(function_schema), handler_type || 'api', JSON.stringify(handler_config || {}), JSON.stringify(required_permissions || []), req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Tool name already exists' });
        }
        console.error('Create AI tool error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create AI tool' });
    }
});

// ============================================
// REPORTS
// ============================================

router.get('/reports', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { category, report_type, is_active } = req.query;
        let query = 'SELECT * FROM reports WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (category) { query += ` AND category = $${paramIndex++}`; params.push(category); }
        if (report_type) { query += ` AND report_type = $${paramIndex++}`; params.push(report_type); }
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY category, report_name';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get reports error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch reports' });
    }
});

router.get('/reports/:id', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query('SELECT * FROM reports WHERE id = $1 AND org_id = $2', [id, req.orgId]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Report not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Get report error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch report' });
    }
});

router.post('/reports', requirePermission('reports:create:all'), async (req, res) => {
    try {
        const {
            report_code, report_name, description, category, report_type,
            data_source, parameters, columns, chart_config, filters, sorting, grouping, formatting,
            permissions, is_scheduled, schedule_cron, schedule_recipients
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO reports (
                org_id, report_code, report_name, description, category, report_type,
                data_source, parameters, columns, chart_config, filters, sorting, grouping, formatting,
                permissions, is_scheduled, schedule_cron, schedule_recipients, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
            RETURNING *
        `, [req.orgId, report_code, report_name, description, category, report_type,
            data_source, JSON.stringify(parameters || []), JSON.stringify(columns || []), JSON.stringify(chart_config),
            JSON.stringify(filters || []), JSON.stringify(sorting || []), JSON.stringify(grouping || []), JSON.stringify(formatting || {}),
            JSON.stringify(permissions || []), is_scheduled || false, schedule_cron, JSON.stringify(schedule_recipients || []), req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Report code already exists' });
        }
        console.error('Create report error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create report' });
    }
});

router.post('/reports/:id/execute', requirePermission('reports:execute:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { parameters, format } = req.body;
        
        const result = await pool.query(
            'SELECT * FROM execute_report($1, $2, $3, $4)',
            [id, req.user.id, JSON.stringify(parameters || {}), format || 'json']
        );
        
        const execution = result.rows[0];
        
        if (execution.status === 'failed') {
            return res.status(500).json({ error: 'EXECUTION_FAILED', message: execution.error_message });
        }
        
        res.json({ data: execution });
    } catch (error) {
        console.error('Execute report error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to execute report' });
    }
});

router.get('/reports/:id/executions', requirePermission('reports:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { page = 1, limit = 20 } = req.query;
        const offset = (page - 1) * limit;
        
        const result = await pool.query(`
            SELECT * FROM report_executions WHERE report_id = $1 AND org_id = $2
            ORDER BY started_at DESC LIMIT $3 OFFSET $4
        `, [id, req.orgId, limit, offset]);
        
        const countResult = await pool.query('SELECT COUNT(*) FROM report_executions WHERE report_id = $1 AND org_id = $2', [id, req.orgId]);
        const total = parseInt(countResult.rows[0].count);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('Get report executions error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch report executions' });
    }
});

// ============================================
// DASHBOARDS
// ============================================

router.get('/dashboards', requirePermission('dashboards:read:all'), async (req, res) => {
    try {
        const { is_public } = req.query;
        let query = 'SELECT * FROM dashboards WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (is_public !== undefined) { query += ` AND is_public = $${paramIndex++}`; params.push(is_public === 'true'); }
        
        query += ' ORDER BY is_default DESC, dashboard_name';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get dashboards error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch dashboards' });
    }
});

router.get('/dashboards/:id', requirePermission('dashboards:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const dashboardResult = await pool.query('SELECT * FROM dashboards WHERE id = $1 AND org_id = $2', [id, req.orgId]);
        
        if (dashboardResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Dashboard not found' });
        }
        
        const dashboard = dashboardResult.rows[0];
        
        const widgetsResult = await pool.query('SELECT * FROM dashboard_widgets WHERE dashboard_id = $1 AND org_id = $2 AND is_active = true ORDER BY position->>\'y\', position->>\'x\'', [id, req.orgId]);
        
        dashboard.widgets = widgetsResult.rows;
        
        res.json({ data: dashboard });
    } catch (error) {
        console.error('Get dashboard error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch dashboard' });
    }
});

router.post('/dashboards', requirePermission('dashboards:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const { dashboard_code, dashboard_name, description, layout, is_default, is_public, allowed_roles, allowed_users, refresh_interval, widgets = [] } = req.body;
        
        // If setting as default, unset other defaults
        if (is_default) {
            await client.query('UPDATE dashboards SET is_default = false WHERE org_id = $1', [req.orgId]);
        }
        
        const result = await client.query(`
            INSERT INTO dashboards (org_id, dashboard_code, dashboard_name, description, layout, is_default, is_public, allowed_roles, allowed_users, refresh_interval, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            RETURNING *
        `, [req.orgId, dashboard_code, dashboard_name, description, JSON.stringify(layout), is_default || false, is_public || false, JSON.stringify(allowed_roles || []), JSON.stringify(allowed_users || []), refresh_interval || 300, req.user.id]);
        
        const dashboard = result.rows[0];
        
        // Create widgets
        for (const widget of widgets) {
            await client.query(`
                INSERT INTO dashboard_widgets (dashboard_id, org_id, widget_type, title, data_source, query_config, chart_config, display_config, position, refresh_interval, cache_ttl)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            `, [dashboard.id, req.orgId, widget.widget_type, widget.title, widget.data_source, JSON.stringify(widget.query_config || {}), JSON.stringify(widget.chart_config), JSON.stringify(widget.display_config || {}), JSON.stringify(widget.position), widget.refresh_interval, widget.cache_ttl || 60]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: dashboard });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Dashboard code already exists' });
        }
        console.error('Create dashboard error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create dashboard' });
    } finally {
        client.release();
    }
});

// ============================================
// KPI DEFINITIONS
// ============================================

router.get('/kpis', requirePermission('kpis:read:all'), async (req, res) => {
    try {
        const { category, is_active } = req.query;
        let query = 'SELECT * FROM kpi_definitions WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (category) { query += ` AND category = $${paramIndex++}`; params.push(category); }
        if (is_active !== undefined) { query += ` AND is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY category, kpi_name';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get KPIs error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch KPIs' });
    }
});

router.post('/kpis', requirePermission('kpis:create:all'), async (req, res) => {
    try {
        const {
            kpi_code, kpi_name, description, category, formula, unit,
            target_value, target_direction, warning_threshold, critical_threshold,
            frequency, calculation_function, parameters, chart_type, color_scheme
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO kpi_definitions (
                org_id, kpi_code, kpi_name, description, category, formula, unit,
                target_value, target_direction, warning_threshold, critical_threshold,
                frequency, calculation_function, parameters, chart_type, color_scheme, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
            RETURNING *
        `, [req.orgId, kpi_code, kpi_name, description, category, formula, unit,
            target_value, target_direction || 'higher', warning_threshold, critical_threshold,
            frequency || 'daily', calculation_function, JSON.stringify(parameters || {}), chart_type || 'line', color_scheme || 'blue', req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'KPI code already exists' });
        }
        console.error('Create KPI error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create KPI' });
    }
});

router.get('/kpis/:id/values', requirePermission('kpis:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { from_date, to_date, limit = 100 } = req.query;
        
        let query = 'SELECT * FROM kpi_values WHERE kpi_id = $1 AND org_id = $2';
        const params = [id, req.orgId];
        let paramIndex = 3;
        
        if (from_date) { query += ` AND period_start >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND period_end <= $${paramIndex++}`; params.push(to_date); }
        
        query += ` ORDER BY period_start DESC LIMIT $${paramIndex++}`;
        params.push(limit);
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Get KPI values error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch KPI values' });
    }
});

router.post('/kpis/refresh', requirePermission('kpis:update:all'), async (req, res) => {
    try {
        const { period_start, period_end } = req.body;
        
        const start = period_start || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
        const end = period_end || new Date().toISOString().split('T')[0];
        
        const result = await pool.query(
            'SELECT * FROM refresh_kpis($1, $2, $3)',
            [req.orgId, start, end]
        );
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('Refresh KPIs error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to refresh KPIs' });
    }
});

// ============================================
// ANALYTICS EVENTS
// ============================================

router.post('/analytics/events', async (req, res) => {
    try {
        const { event_name, event_category, session_id, properties, page_url, referrer_url, device_type, browser, os } = req.body;
        
        // Get client IP
        const ip = req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'] || 'unknown';
        
        await pool.query(
            'SELECT track_analytics_event($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
            [req.orgId, event_name, event_category, req.user?.id || null, session_id, JSON.stringify(properties || {}), page_url, referrer_url, device_type, browser, os, ip]
        );
        
        res.json({ success: true });
    } catch (error) {
        console.error('Track analytics event error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to track event' });
    }
});

router.get('/analytics/events', requirePermission('analytics:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 100, event_name, event_category, user_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = 'SELECT * FROM analytics_events WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (event_name) { query += ` AND event_name = $${paramIndex++}`; params.push(event_name); }
        if (event_category) { query += ` AND event_category = $${paramIndex++}`; params.push(event_category); }
        if (user_id) { query += ` AND user_id = $${paramIndex++}`; params.push(user_id); }
        if (from_date) { query += ` AND created_at >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND created_at <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT *', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('Get analytics events error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch analytics events' });
    }
});

// ============================================
// DATA EXPORT JOBS
// ============================================

router.get('/exports', requirePermission('data_exports:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, export_type } = req.query;
        const offset = (page - 1) * limit;
        
        let query = 'SELECT * FROM data_export_jobs WHERE org_id = $1';
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND status = $${paramIndex++}`; params.push(status); }
        if (export_type) { query += ` AND export_type = $${paramIndex++}`; params.push(export_type); }
        
        const countResult = await pool.query(query.replace('SELECT *', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List exports error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch exports' });
    }
});

router.post('/exports', requirePermission('data_exports:create:all'), async (req, res) => {
    try {
        const { export_type, resource_type, resource_id, filters, columns, format } = req.body;
        
        const result = await pool.query(`
            INSERT INTO data_export_jobs (org_id, user_id, export_type, resource_type, resource_id, filters, columns, format, status, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9)
            RETURNING *
        `, [req.orgId, req.user.id, export_type, resource_type, resource_id, JSON.stringify(filters || {}), JSON.stringify(columns || []), format || 'xlsx', req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create export job error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create export job' });
    }
});

module.exports = router;