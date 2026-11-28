/**
 * API v1 Router for BusinessOS
 * Combines all API v1 routes
 */

const express = require('express');
const authRoutes = require('./auth');
const orgRoutes = require('./orgs');
const userRoutes = require('./users');
const financeRoutes = require('./finance');
const salesRoutes = require('./sales');
const manufacturingRoutes = require('./manufacturing');
const operationsRoutes = require('./operations');
const communicationRoutes = require('./communication');

const router = express.Router();

// Health check
router.get('/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        service: 'businessos-api'
    });
});

// Mount routes
router.use('/auth', authRoutes);
router.use('/orgs', orgRoutes);
router.use('/users', userRoutes);
router.use('/finance', financeRoutes);
router.use('/sales', salesRoutes);
router.use('/manufacturing', manufacturingRoutes);
router.use('/operations', operationsRoutes);
router.use('/communication', communicationRoutes);
router.use('/vendor-portal', require('./vendor-portal'));

// 404 handler for API v1
router.use((req, res) => {
    res.status(404).json({ 
        error: 'NOT_FOUND', 
        message: `API endpoint ${req.method} ${req.path} not found` 
    });
});

module.exports = router;