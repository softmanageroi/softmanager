/**
 * Operations Module Routes
 * Projects, Service Management, AMC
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
// PROJECTS
// ============================================

router.get('/projects', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, project_type, customer_id, project_manager_id, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT p.*, c.customer_name, c.customer_code,
                   u.full_name as project_manager_name,
                   (SELECT COUNT(*) FROM project_phases WHERE project_id = p.id) as phase_count,
                   (SELECT COUNT(*) FROM project_tasks WHERE project_id = p.id) as task_count
            FROM projects p
            LEFT JOIN customers c ON c.id = p.customer_id
            LEFT JOIN users u ON u.id = p.project_manager_id
            WHERE p.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND p.status = $${paramIndex++}`; params.push(status); }
        if (project_type) { query += ` AND p.project_type = $${paramIndex++}`; params.push(project_type); }
        if (customer_id) { query += ` AND p.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (project_manager_id) { query += ` AND p.project_manager_id = $${paramIndex++}`; params.push(project_manager_id); }
        if (search) { query += ` AND (p.project_code ILIKE $${paramIndex} OR p.project_name ILIKE $${paramIndex} OR c.customer_name ILIKE $${paramIndex})`; params.push(`%${search}%`); }
        
        const countResult = await pool.query(query.replace('SELECT p.*, c.customer_name, c.customer_code, u.full_name as project_manager_name, (SELECT COUNT(*) FROM project_phases WHERE project_id = p.id) as phase_count, (SELECT COUNT(*) FROM project_tasks WHERE project_id = p.id) as task_count', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY p.start_date DESC, p.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List projects error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch projects' });
    }
});

router.get('/projects/:id', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const projectResult = await pool.query(`
            SELECT p.*, c.customer_name, c.customer_code, c.email as customer_email, c.phone as customer_phone,
                   u.full_name as project_manager_name
            FROM projects p
            LEFT JOIN customers c ON c.id = p.customer_id
            LEFT JOIN users u ON u.id = p.project_manager_id
            WHERE p.id = $1 AND p.org_id = $2
        `, [id, req.orgId]);
        
        if (projectResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Project not found' });
        }
        
        const project = projectResult.rows[0];
        
        // Get phases
        const phasesResult = await pool.query(`
            SELECT pp.*, 
                   (SELECT COUNT(*) FROM project_tasks WHERE phase_id = pp.id) as task_count,
                   (SELECT COUNT(*) FROM project_tasks WHERE phase_id = pp.id AND status = 'completed') as completed_tasks
            FROM project_phases pp
            WHERE pp.project_id = $1
            ORDER BY pp.sequence_no
        `, [id]);
        
        // Get tasks
        const tasksResult = await pool.query(`
            SELECT pt.*, pp.phase_name, u.full_name as assigned_to_name
            FROM project_tasks pt
            LEFT JOIN project_phases pp ON pp.id = pt.phase_id
            LEFT JOIN users u ON u.id = pt.assigned_to
            WHERE pt.project_id = $1
            ORDER BY pp.sequence_no, pt.sequence_no
        `, [id]);
        
        // Get time entries
        const timeEntriesResult = await pool.query(`
            SELECT pte.*, pt.task_name, u.full_name as user_name
            FROM project_time_entries pte
            LEFT JOIN project_tasks pt ON pt.id = pte.task_id
            LEFT JOIN users u ON u.id = pte.user_id
            WHERE pte.project_id = $1
            ORDER BY pte.entry_date DESC
        `, [id]);
        
        // Get expenses
        const expensesResult = await pool.query(`
            SELECT pe.*, u.full_name as incurred_by_name
            FROM project_expenses pe
            LEFT JOIN users u ON u.id = pe.incurred_by
            WHERE pe.project_id = $1
            ORDER BY pe.expense_date DESC
        `, [id]);
        
        // Get milestones
        const milestonesResult = await pool.query(`
            SELECT * FROM project_milestones WHERE project_id = $1 ORDER BY milestone_date
        `, [id]);
        
        project.phases = phasesResult.rows;
        project.tasks = tasksResult.rows;
        project.time_entries = timeEntriesResult.rows;
        project.expenses = expensesResult.rows;
        project.milestones = milestonesResult.rows;
        
        res.json({ data: project });
    } catch (error) {
        console.error('Get project error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch project' });
    }
});

router.post('/projects', requirePermission('projects:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            project_code, project_name, project_type, customer_id, project_manager_id,
            description, start_date, end_date, estimated_hours, estimated_cost,
            billing_type, contract_value, currency, payment_terms_id,
            phases = [], milestones = []
        } = req.body;
        
        let finalCode = project_code;
        if (!finalCode) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(project_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM projects WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `PRJ-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO projects (
                org_id, project_code, project_name, project_type, customer_id, project_manager_id,
                description, start_date, end_date, estimated_hours, estimated_cost,
                billing_type, contract_value, currency, payment_terms_id, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'planning',$16)
            RETURNING *
        `, [req.orgId, finalCode, project_name, project_type, customer_id, project_manager_id,
            description, start_date, end_date, estimated_hours, estimated_cost,
            billing_type, contract_value, currency || 'INR', payment_terms_id, req.user.id]);
        
        const project = result.rows[0];
        
        // Create phases
        for (let i = 0; i < phases.length; i++) {
            const phase = phases[i];
            const phaseResult = await client.query(`
                INSERT INTO project_phases (
                    project_id, org_id, phase_name, description, sequence_no,
                    planned_start_date, planned_end_date, estimated_hours, estimated_cost, status
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'planning')
                RETURNING *
            `, [project.id, req.orgId, phase.phase_name, phase.description, i + 1,
                phase.planned_start_date, phase.planned_end_date, phase.estimated_hours, phase.estimated_cost]);
            
            const createdPhase = phaseResult.rows[0];
            
            // Create tasks for this phase
            if (phase.tasks) {
                for (let j = 0; j < phase.tasks.length; j++) {
                    const task = phase.tasks[j];
                    await client.query(`
                        INSERT INTO project_tasks (
                            project_id, phase_id, org_id, task_name, description, sequence_no,
                            planned_start_date, planned_end_date, estimated_hours, assigned_to, priority, status
                        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending')
                    `, [project.id, createdPhase.id, req.orgId, task.task_name, task.description, j + 1,
                        task.planned_start_date, task.planned_end_date, task.estimated_hours, task.assigned_to, task.priority || 'medium']);
                }
            }
        }
        
        // Create milestones
        for (const milestone of milestones) {
            await client.query(`
                INSERT INTO project_milestones (
                    project_id, org_id, milestone_name, description, milestone_date, is_billable, amount
                ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            `, [project.id, req.orgId, milestone.milestone_name, milestone.description, milestone.milestone_date, milestone.is_billable || false, milestone.amount || 0]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: project });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Project code already exists' });
        }
        console.error('Create project error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create project' });
    } finally {
        client.release();
    }
});

router.put('/projects/:id', requirePermission('projects:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        const allowedFields = [
            'project_name', 'project_type', 'customer_id', 'project_manager_id',
            'description', 'start_date', 'end_date', 'estimated_hours', 'estimated_cost',
            'billing_type', 'contract_value', 'currency', 'payment_terms_id', 'status'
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
            UPDATE projects SET ${setClause.join(', ')} WHERE id = $1 AND org_id = $2 RETURNING *
        `, values);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Project not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Update project error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to update project' });
    }
});

// ============================================
// PROJECT PHASES
// ============================================

router.get('/projects/:projectId/phases', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        
        const result = await pool.query(`
            SELECT pp.*, 
                   (SELECT COUNT(*) FROM project_tasks WHERE phase_id = pp.id) as task_count,
                   (SELECT COUNT(*) FROM project_tasks WHERE phase_id = pp.id AND status = 'completed') as completed_tasks
            FROM project_phases pp
            WHERE pp.project_id = $1 AND pp.org_id = $2
            ORDER BY pp.sequence_no
        `, [projectId, req.orgId]);
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List project phases error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch project phases' });
    }
});

router.post('/projects/:projectId/phases', requirePermission('projects:create:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { phase_name, description, planned_start_date, planned_end_date, estimated_hours, estimated_cost } = req.body;
        
        const seqResult = await pool.query(
            'SELECT COALESCE(MAX(sequence_no), 0) + 1 as next_seq FROM project_phases WHERE project_id = $1',
            [projectId]
        );
        
        const result = await pool.query(`
            INSERT INTO project_phases (
                project_id, org_id, phase_name, description, sequence_no,
                planned_start_date, planned_end_date, estimated_hours, estimated_cost, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'planning')
            RETURNING *
        `, [projectId, req.orgId, phase_name, description, seqResult.rows[0].next_seq,
            planned_start_date, planned_end_date, estimated_hours, estimated_cost]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create project phase error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create project phase' });
    }
});

// ============================================
// PROJECT TASKS
// ============================================

router.get('/projects/:projectId/tasks', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { phase_id, status, assigned_to } = req.query;
        
        let query = `
            SELECT pt.*, pp.phase_name, u.full_name as assigned_to_name
            FROM project_tasks pt
            LEFT JOIN project_phases pp ON pp.id = pt.phase_id
            LEFT JOIN users u ON u.id = pt.assigned_to
            WHERE pt.project_id = $1 AND pt.org_id = $2
        `;
        const params = [projectId, req.orgId];
        let paramIndex = 3;
        
        if (phase_id) { query += ` AND pt.phase_id = $${paramIndex++}`; params.push(phase_id); }
        if (status) { query += ` AND pt.status = $${paramIndex++}`; params.push(status); }
        if (assigned_to) { query += ` AND pt.assigned_to = $${paramIndex++}`; params.push(assigned_to); }
        
        query += ' ORDER BY pp.sequence_no, pt.sequence_no';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List project tasks error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch project tasks' });
    }
});

router.post('/projects/:projectId/tasks', requirePermission('projects:create:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { phase_id, task_name, description, planned_start_date, planned_end_date, estimated_hours, assigned_to, priority } = req.body;
        
        const seqResult = await pool.query(
            'SELECT COALESCE(MAX(sequence_no), 0) + 1 as next_seq FROM project_tasks WHERE project_id = $1 AND phase_id = $2',
            [projectId, phase_id]
        );
        
        const result = await pool.query(`
            INSERT INTO project_tasks (
                project_id, phase_id, org_id, task_name, description, sequence_no,
                planned_start_date, planned_end_date, estimated_hours, assigned_to, priority, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending')
            RETURNING *
        `, [projectId, phase_id, req.orgId, task_name, description, seqResult.rows[0].next_seq,
            planned_start_date, planned_end_date, estimated_hours, assigned_to, priority || 'medium']);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create project task error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create project task' });
    }
});

router.put('/tasks/:id', requirePermission('projects:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        const allowedFields = [
            'task_name', 'description', 'planned_start_date', 'planned_end_date',
            'estimated_hours', 'actual_hours', 'assigned_to', 'priority', 'status',
            'progress_percent', 'actual_start_date', 'actual_end_date'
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
            UPDATE project_tasks SET ${setClause.join(', ')} WHERE id = $1 AND org_id = $2 RETURNING *
        `, values);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Task not found' });
        }
        
        res.json({ data: result.rows[0] });
    } catch (error) {
        console.error('Update task error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to update task' });
    }
});

// ============================================
// PROJECT TIME ENTRIES
// ============================================

router.get('/projects/:projectId/time-entries', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { user_id, task_id, from_date, to_date, is_billable } = req.query;
        
        let query = `
            SELECT pte.*, pt.task_name, u.full_name as user_name
            FROM project_time_entries pte
            LEFT JOIN project_tasks pt ON pt.id = pte.task_id
            LEFT JOIN users u ON u.id = pte.user_id
            WHERE pte.project_id = $1 AND pte.org_id = $2
        `;
        const params = [projectId, req.orgId];
        let paramIndex = 3;
        
        if (user_id) { query += ` AND pte.user_id = $${paramIndex++}`; params.push(user_id); }
        if (task_id) { query += ` AND pte.task_id = $${paramIndex++}`; params.push(task_id); }
        if (from_date) { query += ` AND pte.entry_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND pte.entry_date <= $${paramIndex++}`; params.push(to_date); }
        if (is_billable !== undefined) { query += ` AND pte.is_billable = $${paramIndex++}`; params.push(is_billable === 'true'); }
        
        query += ' ORDER BY pte.entry_date DESC, pte.created_at DESC';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List time entries error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch time entries' });
    }
});

router.post('/projects/:projectId/time-entries', requirePermission('projects:create:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { task_id, user_id, entry_date, hours, description, is_billable, billing_rate } = req.body;
        
        const result = await pool.query(`
            INSERT INTO project_time_entries (
                project_id, task_id, org_id, user_id, entry_date, hours, description, is_billable, billing_rate, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *
        `, [projectId, task_id, req.orgId, user_id || req.user.id, entry_date, hours, description, is_billable !== false, billing_rate, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create time entry error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create time entry' });
    }
});

// ============================================
// PROJECT EXPENSES
// ============================================

router.get('/projects/:projectId/expenses', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        
        const result = await pool.query(`
            SELECT pe.*, u.full_name as incurred_by_name
            FROM project_expenses pe
            LEFT JOIN users u ON u.id = pe.incurred_by
            WHERE pe.project_id = $1 AND pe.org_id = $2
            ORDER BY pe.expense_date DESC
        `, [projectId, req.orgId]);
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List project expenses error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch project expenses' });
    }
});

router.post('/projects/:projectId/expenses', requirePermission('projects:create:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { expense_date, category, description, amount, tax_amount, is_billable, incurred_by, receipt_file_path } = req.body;
        
        const result = await pool.query(`
            INSERT INTO project_expenses (
                project_id, org_id, expense_date, category, description, amount, tax_amount,
                is_billable, incurred_by, receipt_file_path, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            RETURNING *
        `, [projectId, req.orgId, expense_date, category, description, amount, tax_amount || 0,
            is_billable !== false, incurred_by || req.user.id, receipt_file_path, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create project expense error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create project expense' });
    }
});

// ============================================
// PROJECT MILESTONES
// ============================================

router.get('/projects/:projectId/milestones', requirePermission('projects:read:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        
        const result = await pool.query(`
            SELECT * FROM project_milestones WHERE project_id = $1 AND org_id = $2 ORDER BY milestone_date
        `, [projectId, req.orgId]);
        
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List milestones error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch milestones' });
    }
});

router.post('/projects/:projectId/milestones', requirePermission('projects:create:all'), async (req, res) => {
    try {
        const { projectId } = req.params;
        const { milestone_name, description, milestone_date, is_billable, amount } = req.body;
        
        const result = await pool.query(`
            INSERT INTO project_milestones (
                project_id, org_id, milestone_name, description, milestone_date, is_billable, amount
            ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            RETURNING *
        `, [projectId, req.orgId, milestone_name, description, milestone_date, is_billable || false, amount || 0]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create milestone error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create milestone' });
    }
});

// ============================================
// SERVICE CONTRACTS
// ============================================

router.get('/service-contracts', requirePermission('service_contracts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, contract_type, customer_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT sc.*, c.customer_name, c.customer_code,
                   u.full_name as account_manager_name
            FROM service_contracts sc
            JOIN customers c ON c.id = sc.customer_id
            LEFT JOIN users u ON u.id = sc.account_manager_id
            WHERE sc.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND sc.status = $${paramIndex++}`; params.push(status); }
        if (contract_type) { query += ` AND sc.contract_type = $${paramIndex++}`; params.push(contract_type); }
        if (customer_id) { query += ` AND sc.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND sc.start_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND sc.start_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT sc.*, c.customer_name, c.customer_code, u.full_name as account_manager_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY sc.start_date DESC, sc.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List service contracts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch service contracts' });
    }
});

router.get('/service-contracts/:id', requirePermission('service_contracts:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const contractResult = await pool.query(`
            SELECT sc.*, c.customer_name, c.customer_code, c.email, c.phone,
                   u.full_name as account_manager_name
            FROM service_contracts sc
            JOIN customers c ON c.id = sc.customer_id
            LEFT JOIN users u ON u.id = sc.account_manager_id
            WHERE sc.id = $1 AND sc.org_id = $2
        `, [id, req.orgId]);
        
        if (contractResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Service contract not found' });
        }
        
        const contract = contractResult.rows[0];
        
        // Get SLAs
        const slasResult = await pool.query(`
            SELECT * FROM service_slas WHERE contract_id = $1 ORDER BY priority_level
        `, [id]);
        
        // Get contract items
        const itemsResult = await pool.query(`
            SELECT sci.*, i.item_code, i.item_name
            FROM service_contract_items sci
            JOIN items i ON i.id = sci.item_id
            WHERE sci.contract_id = $1
        `, [id]);
        
        contract.slas = slasResult.rows;
        contract.items = itemsResult.rows;
        
        res.json({ data: contract });
    } catch (error) {
        console.error('Get service contract error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch service contract' });
    }
});

router.post('/service-contracts', requirePermission('service_contracts:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            contract_code, customer_id, contract_type, account_manager_id,
            start_date, end_date, auto_renew, renewal_notice_days,
            billing_frequency, contract_value, currency, payment_terms_id,
            response_time_hours, resolution_time_hours, support_hours,
            sla_penalty_percent, max_penalty_percent,
            items = [], slas = [], terms_conditions, notes
        } = req.body;
        
        let finalCode = contract_code;
        if (!finalCode) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(contract_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM service_contracts WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `SC-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO service_contracts (
                org_id, contract_code, customer_id, contract_type, account_manager_id,
                start_date, end_date, auto_renew, renewal_notice_days,
                billing_frequency, contract_value, currency, payment_terms_id,
                response_time_hours, resolution_time_hours, support_hours,
                sla_penalty_percent, max_penalty_percent,
                terms_conditions, notes, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'active',$21)
            RETURNING *
        `, [req.orgId, finalCode, customer_id, contract_type, account_manager_id,
            start_date, end_date, auto_renew || false, renewal_notice_days || 30,
            billing_frequency, contract_value, currency || 'INR', payment_terms_id,
            response_time_hours, resolution_time_hours, support_hours,
            sla_penalty_percent || 0, max_penalty_percent || 0,
            terms_conditions, notes, req.user.id]);
        
        const contract = result.rows[0];
        
        // Create contract items
        for (const item of items) {
            await client.query(`
                INSERT INTO service_contract_items (
                    contract_id, org_id, item_id, quantity, unit_rate, billing_cycle, description
                ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            `, [contract.id, req.orgId, item.item_id, item.quantity, item.unit_rate, item.billing_cycle, item.description]);
        }
        
        // Create SLAs
        for (const sla of slas) {
            await client.query(`
                INSERT INTO service_slas (
                    contract_id, org_id, sla_name, description, priority_level,
                    response_time_hours, resolution_time_hours, availability_percent,
                    measurement_period, penalty_type, penalty_value, escalation_matrix
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            `, [contract.id, req.orgId, sla.sla_name, sla.description, sla.priority_level,
                sla.response_time_hours, sla.resolution_time_hours, sla.availability_percent,
                sla.measurement_period, sla.penalty_type, sla.penalty_value, JSON.stringify(sla.escalation_matrix || [])]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: contract });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Contract code already exists' });
        }
        console.error('Create service contract error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create service contract' });
    } finally {
        client.release();
    }
});

// ============================================
// SERVICE REQUESTS
// ============================================

router.get('/service-requests', requirePermission('service_requests:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, priority, contract_id, customer_id, assigned_to, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT sr.*, c.customer_name, c.customer_code, sc.contract_code,
                   u.full_name as assigned_to_name, u2.full_name as created_by_name
            FROM service_requests sr
            JOIN customers c ON c.id = sr.customer_id
            LEFT JOIN service_contracts sc ON sc.id = sr.contract_id
            LEFT JOIN users u ON u.id = sr.assigned_to
            LEFT JOIN users u2 ON u2.id = sr.created_by
            WHERE sr.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND sr.status = $${paramIndex++}`; params.push(status); }
        if (priority) { query += ` AND sr.priority = $${paramIndex++}`; params.push(priority); }
        if (contract_id) { query += ` AND sr.contract_id = $${paramIndex++}`; params.push(contract_id); }
        if (customer_id) { query += ` AND sr.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (assigned_to) { query += ` AND sr.assigned_to = $${paramIndex++}`; params.push(assigned_to); }
        if (from_date) { query += ` AND sr.requested_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND sr.requested_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT sr.*, c.customer_name, c.customer_code, sc.contract_code, u.full_name as assigned_to_name, u2.full_name as created_by_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY sr.requested_date DESC, sr.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List service requests error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch service requests' });
    }
});

router.get('/service-requests/:id', requirePermission('service_requests:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const srResult = await pool.query(`
            SELECT sr.*, c.customer_name, c.customer_code, c.email, c.phone,
                   sc.contract_code, u.full_name as assigned_to_name, u2.full_name as created_by_name
            FROM service_requests sr
            JOIN customers c ON c.id = sr.customer_id
            LEFT JOIN service_contracts sc ON sc.id = sr.contract_id
            LEFT JOIN users u ON u.id = sr.assigned_to
            LEFT JOIN users u2 ON u2.id = sr.created_by
            WHERE sr.id = $1 AND sr.org_id = $2
        `, [id, req.orgId]);
        
        if (srResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'Service request not found' });
        }
        
        const sr = srResult.rows[0];
        
        // Get activities
        const activitiesResult = await pool.query(`
            SELECT sra.*, u.full_name as performed_by_name
            FROM service_request_activities sra
            LEFT JOIN users u ON u.id = sra.performed_by
            WHERE sra.service_request_id = $1
            ORDER BY sra.activity_date DESC
        `, [id]);
        
        // Get time entries
        const timeEntriesResult = await pool.query(`
            SELECT sre.*, u.full_name as technician_name
            FROM service_request_time_entries sre
            LEFT JOIN users u ON u.id = sre.technician_id
            WHERE sre.service_request_id = $1
            ORDER BY sre.entry_date DESC
        `, [id]);
        
        // Get parts used
        const partsResult = await pool.query(`
            SELECT srp.*, i.item_code, i.item_name, i.unit
            FROM service_request_parts srp
            JOIN items i ON i.id = srp.item_id
            WHERE srp.service_request_id = $1
        `, [id]);
        
        sr.activities = activitiesResult.rows;
        sr.time_entries = timeEntriesResult.rows;
        sr.parts_used = partsResult.rows;
        
        res.json({ data: sr });
    } catch (error) {
        console.error('Get service request error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch service request' });
    }
});

router.post('/service-requests', requirePermission('service_requests:create:all'), async (req, res) => {
    try {
        const {
            contract_id, customer_id, requested_date, request_type, priority,
            subject, description, reported_by, contact_person, contact_phone, contact_email,
            site_address, equipment_details, assigned_to, sla_response_by, sla_resolution_by
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(request_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM service_requests WHERE org_id = $1
        `, [req.orgId]);
        const request_no = `SR-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO service_requests (
                org_id, contract_id, request_no, requested_date, customer_id, request_type,
                priority, subject, description, reported_by, contact_person, contact_phone, contact_email,
                site_address, equipment_details, assigned_to, sla_response_by, sla_resolution_by,
                status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'open',$19)
            RETURNING *
        `, [req.orgId, contract_id, request_no, requested_date, customer_id, request_type,
            priority || 'medium', subject, description, reported_by, contact_person, contact_phone, contact_email,
            site_address, equipment_details, assigned_to, sla_response_by, sla_resolution_by, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create service request error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create service request' });
    }
});

router.post('/service-requests/:id/activities', requirePermission('service_requests:update:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { activity_type, description, performed_by, time_spent_minutes, is_billable, next_action, next_action_date } = req.body;
        
        const result = await pool.query(`
            INSERT INTO service_request_activities (
                service_request_id, org_id, activity_type, description, performed_by,
                time_spent_minutes, is_billable, next_action, next_action_date, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *
        `, [id, req.orgId, activity_type, description, performed_by || req.user.id,
            time_spent_minutes, is_billable !== false, next_action, next_action_date, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Add service request activity error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to add activity' });
    }
});

router.post('/service-requests/:id/time-entries', requirePermission('service_requests:create:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { technician_id, entry_date, hours, description, is_billable, billing_rate } = req.body;
        
        const result = await pool.query(`
            INSERT INTO service_request_time_entries (
                service_request_id, org_id, technician_id, entry_date, hours, description, is_billable, billing_rate, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            RETURNING *
        `, [id, req.orgId, technician_id, entry_date, hours, description, is_billable !== false, billing_rate, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Add service request time entry error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to add time entry' });
    }
});

router.post('/service-requests/:id/parts', requirePermission('service_requests:create:all'), async (req, res) => {
    try {
        const { id } = req.params;
        const { item_id, quantity, unit, unit_price, warehouse_id, batch_id, is_warranty, is_billable } = req.body;
        
        const result = await pool.query(`
            INSERT INTO service_request_parts (
                service_request_id, org_id, item_id, quantity, unit, unit_price,
                warehouse_id, batch_id, is_warranty, is_billable, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            RETURNING *
        `, [id, req.orgId, item_id, quantity, unit, unit_price, warehouse_id, batch_id, is_warranty || false, is_billable !== false, req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Add service request part error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to add part' });
    }
});

// ============================================
// PREVENTIVE MAINTENANCE SCHEDULES
// ============================================

router.get('/pm-schedules', requirePermission('pm_schedules:read:all'), async (req, res) => {
    try {
        const { contract_id, is_active } = req.query;
        let query = `
            SELECT pms.*, sc.contract_code, c.customer_name, i.item_code, i.item_name
            FROM pm_schedules pms
            JOIN service_contracts sc ON sc.id = pms.contract_id
            JOIN customers c ON c.id = sc.customer_id
            JOIN items i ON i.id = pms.item_id
            WHERE pms.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (contract_id) { query += ` AND pms.contract_id = $${paramIndex++}`; params.push(contract_id); }
        if (is_active !== undefined) { query += ` AND pms.is_active = $${paramIndex++}`; params.push(is_active === 'true'); }
        
        query += ' ORDER BY pms.next_due_date';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List PM schedules error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch PM schedules' });
    }
});

router.post('/pm-schedules', requirePermission('pm_schedules:create:all'), async (req, res) => {
    try {
        const {
            contract_id, item_id, schedule_name, description, frequency_type,
            frequency_value, start_date, end_date, estimated_duration_hours,
            assigned_to, checklist, instructions
        } = req.body;
        
        // Calculate next due date
        let nextDueDate = start_date;
        // This would be calculated based on frequency_type and frequency_value
        
        const result = await pool.query(`
            INSERT INTO pm_schedules (
                org_id, contract_id, item_id, schedule_name, description, frequency_type,
                frequency_value, start_date, end_date, next_due_date,
                estimated_duration_hours, assigned_to, checklist, instructions, is_active, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,$15)
            RETURNING *
        `, [req.orgId, contract_id, item_id, schedule_name, description, frequency_type,
            frequency_value, start_date, end_date, nextDueDate,
            estimated_duration_hours, assigned_to, JSON.stringify(checklist || []), JSON.stringify(instructions || {}), req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create PM schedule error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create PM schedule' });
    }
});

router.post('/pm-schedules/generate', requirePermission('pm_schedules:create:all'), async (req, res) => {
    try {
        const { from_date, to_date } = req.body;
        
        const result = await pool.query(
            'SELECT * FROM generate_pm_service_requests($1, $2, $3)',
            [req.orgId, from_date || new Date().toISOString().split('T')[0], to_date || new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0]]
        );
        
        res.json({ data: result.rows, message: `Generated ${result.rows.length} service requests` });
    } catch (error) {
        console.error('Generate PM service requests error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to generate PM service requests' });
    }
});

// ============================================
// AMC CONTRACTS
// ============================================

router.get('/amc-contracts', requirePermission('amc_contracts:read:all'), async (req, res) => {
    try {
        const { page = 1, limit = 20, status, customer_id, from_date, to_date } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT ac.*, c.customer_name, c.customer_code,
                   u.full_name as account_manager_name
            FROM amc_contracts ac
            JOIN customers c ON c.id = ac.customer_id
            LEFT JOIN users u ON u.id = ac.account_manager_id
            WHERE ac.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (status) { query += ` AND ac.status = $${paramIndex++}`; params.push(status); }
        if (customer_id) { query += ` AND ac.customer_id = $${paramIndex++}`; params.push(customer_id); }
        if (from_date) { query += ` AND ac.start_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND ac.start_date <= $${paramIndex++}`; params.push(to_date); }
        
        const countResult = await pool.query(query.replace('SELECT ac.*, c.customer_name, c.customer_code, u.full_name as account_manager_name', 'SELECT COUNT(*)'), params);
        const total = parseInt(countResult.rows[0].count);
        
        query += ` ORDER BY ac.start_date DESC, ac.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({ data: result.rows, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error('List AMC contracts error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AMC contracts' });
    }
});

router.get('/amc-contracts/:id', requirePermission('amc_contracts:read:all'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const contractResult = await pool.query(`
            SELECT ac.*, c.customer_name, c.customer_code, c.email, c.phone,
                   u.full_name as account_manager_name
            FROM amc_contracts ac
            JOIN customers c ON c.id = ac.customer_id
            LEFT JOIN users u ON u.id = ac.account_manager_id
            WHERE ac.id = $1 AND ac.org_id = $2
        `, [id, req.orgId]);
        
        if (contractResult.rows.length === 0) {
            return res.status(404).json({ error: 'NOT_FOUND', message: 'AMC contract not found' });
        }
        
        const contract = contractResult.rows[0];
        
        // Get items
        const itemsResult = await pool.query(`
            SELECT aci.*, i.item_code, i.item_name, i.serial_number
            FROM amc_contract_items aci
            JOIN items i ON i.id = aci.item_id
            WHERE aci.contract_id = $1
        `, [id]);
        
        // Get renewals
        const renewalsResult = await pool.query(`
            SELECT * FROM amc_renewals WHERE contract_id = $1 ORDER BY renewal_date DESC
        `, [id]);
        
        // Get invoices
        const invoicesResult = await pool.query(`
            SELECT * FROM amc_invoices WHERE contract_id = $1 ORDER BY invoice_date DESC
        `, [id]);
        
        contract.items = itemsResult.rows;
        contract.renewals = renewalsResult.rows;
        contract.invoices = invoicesResult.rows;
        
        res.json({ data: contract });
    } catch (error) {
        console.error('Get AMC contract error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AMC contract' });
    }
});

router.post('/amc-contracts', requirePermission('amc_contracts:create:all'), async (req, res) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const {
            contract_code, customer_id, account_manager_id,
            start_date, end_date, auto_renew, renewal_notice_days,
            contract_value, currency, payment_terms_id, billing_frequency,
            coverage_type, response_time_hours, resolution_time_hours,
            includes_parts, includes_labor, includes_preventive_maintenance,
            max_visits_per_year, penalty_clause,
            items = [], terms_conditions, notes
        } = req.body;
        
        let finalCode = contract_code;
        if (!finalCode) {
            const seqResult = await client.query(`
                SELECT COALESCE(MAX(CAST(SUBSTRING(contract_code FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
                FROM amc_contracts WHERE org_id = $1
            `, [req.orgId]);
            finalCode = `AMC-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        }
        
        const result = await client.query(`
            INSERT INTO amc_contracts (
                org_id, contract_code, customer_id, account_manager_id,
                start_date, end_date, auto_renew, renewal_notice_days,
                contract_value, currency, payment_terms_id, billing_frequency,
                coverage_type, response_time_hours, resolution_time_hours,
                includes_parts, includes_labor, includes_preventive_maintenance,
                max_visits_per_year, penalty_clause,
                terms_conditions, notes, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,'active',$23)
            RETURNING *
        `, [req.orgId, finalCode, customer_id, account_manager_id,
            start_date, end_date, auto_renew || false, renewal_notice_days || 30,
            contract_value, currency || 'INR', payment_terms_id, billing_frequency,
            coverage_type, response_time_hours, resolution_time_hours,
            includes_parts || false, includes_labor || false, includes_preventive_maintenance || false,
            max_visits_per_year, penalty_clause,
            terms_conditions, notes, req.user.id]);
        
        const contract = result.rows[0];
        
        // Create contract items
        for (const item of items) {
            await client.query(`
                INSERT INTO amc_contract_items (
                    contract_id, org_id, item_id, serial_number, warranty_expiry,
                    unit_rate, description
                ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            `, [contract.id, req.orgId, item.item_id, item.serial_number, item.warranty_expiry, item.unit_rate, item.description]);
        }
        
        await client.query('COMMIT');
        res.status(201).json({ data: contract });
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'DUPLICATE', message: 'Contract code already exists' });
        }
        console.error('Create AMC contract error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create AMC contract' });
    } finally {
        client.release();
    }
});

// ============================================
// AMC RENEWALS
// ============================================

router.get('/amc-renewals', requirePermission('amc_renewals:read:all'), async (req, res) => {
    try {
        const { contract_id, status, from_date, to_date } = req.query;
        let query = `
            SELECT ar.*, ac.contract_code, c.customer_name
            FROM amc_renewals ar
            JOIN amc_contracts ac ON ac.id = ar.contract_id
            JOIN customers c ON c.id = ac.customer_id
            WHERE ar.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (contract_id) { query += ` AND ar.contract_id = $${paramIndex++}`; params.push(contract_id); }
        if (status) { query += ` AND ar.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND ar.renewal_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND ar.renewal_date <= $${paramIndex++}`; params.push(to_date); }
        
        query += ' ORDER BY ar.renewal_date';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List AMC renewals error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AMC renewals' });
    }
});

router.post('/amc-renewals', requirePermission('amc_renewals:create:all'), async (req, res) => {
    try {
        const {
            contract_id, renewal_date, new_start_date, new_end_date,
            renewal_value, currency, payment_terms_id, billing_frequency,
            terms_changed, change_details, status
        } = req.body;
        
        const result = await pool.query(`
            INSERT INTO amc_renewals (
                org_id, contract_id, renewal_date, new_start_date, new_end_date,
                renewal_value, currency, payment_terms_id, billing_frequency,
                terms_changed, change_details, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING *
        `, [req.orgId, contract_id, renewal_date, new_start_date, new_end_date,
            renewal_value, currency || 'INR', payment_terms_id, billing_frequency,
            terms_changed || false, change_details, status || 'pending', req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create AMC renewal error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create AMC renewal' });
    }
});

// ============================================
// AMC INVOICES
// ============================================

router.get('/amc-invoices', requirePermission('amc_invoices:read:all'), async (req, res) => {
    try {
        const { contract_id, status, from_date, to_date } = req.query;
        let query = `
            SELECT ai.*, ac.contract_code, c.customer_name
            FROM amc_invoices ai
            JOIN amc_contracts ac ON ac.id = ai.contract_id
            JOIN customers c ON c.id = ac.customer_id
            WHERE ai.org_id = $1
        `;
        const params = [req.orgId];
        let paramIndex = 2;
        
        if (contract_id) { query += ` AND ai.contract_id = $${paramIndex++}`; params.push(contract_id); }
        if (status) { query += ` AND ai.status = $${paramIndex++}`; params.push(status); }
        if (from_date) { query += ` AND ai.invoice_date >= $${paramIndex++}`; params.push(from_date); }
        if (to_date) { query += ` AND ai.invoice_date <= $${paramIndex++}`; params.push(to_date); }
        
        query += ' ORDER BY ai.invoice_date DESC';
        
        const result = await pool.query(query, params);
        res.json({ data: result.rows });
    } catch (error) {
        console.error('List AMC invoices error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to fetch AMC invoices' });
    }
});

router.post('/amc-invoices', requirePermission('amc_invoices:create:all'), async (req, res) => {
    try {
        const {
            contract_id, invoice_date, period_start, period_end,
            invoice_value, tax_amount, total_amount, due_date, status
        } = req.body;
        
        const seqResult = await pool.query(`
            SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_no FROM '[0-9]++$') AS INT)), 0) + 1 as next_num
            FROM amc_invoices WHERE org_id = $1
        `, [req.orgId]);
        const invoice_no = `AMC-INV-${String(seqResult.rows[0].next_num).padStart(6, '0')}`;
        
        const result = await pool.query(`
            INSERT INTO amc_invoices (
                org_id, contract_id, invoice_no, invoice_date, period_start, period_end,
                invoice_value, tax_amount, total_amount, due_date, status, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            RETURNING *
        `, [req.orgId, contract_id, invoice_no, invoice_date, period_start, period_end,
            invoice_value, tax_amount || 0, total_amount, due_date, status || 'draft', req.user.id]);
        
        res.status(201).json({ data: result.rows[0] });
    } catch (error) {
        console.error('Create AMC invoice error:', error);
        res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Failed to create AMC invoice' });
    }
});

module.exports = router;