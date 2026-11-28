
const express = require('express');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const pino = require('pino');
require('dotenv').config();

const db = require('./database');
const apiV1Routes = require('./server/routes');

// Logger setup
const logger = pino({
    level: process.env.LOG_LEVEL || 'info',
    transport: process.env.NODE_ENV !== 'production' ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname' }
    } : undefined
});

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

// Security headers with Helmet
app.use(helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false, // Disable CSP in dev for easier debugging
    crossOriginEmbedderPolicy: false,
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    }
}));

// CORS configuration
const corsOrigin = process.env.CORS_ORIGIN;
app.use(cors({
    origin: corsOrigin ? corsOrigin.split(',').map(o => o.trim()) : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Org-ID', 'X-Requested-With']
}));

// Rate limiting
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // limit each IP to 20 requests per windowMs
    message: { error: 'TOO_MANY_REQUESTS', message: 'Too many authentication attempts, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => process.env.NODE_ENV !== 'production' // Skip in development
});

const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100, // limit each IP to 100 requests per minute
    message: { error: 'TOO_MANY_REQUESTS', message: 'Too many requests, please slow down' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => process.env.NODE_ENV !== 'production'
});

// Apply rate limiting
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/refresh', authLimiter);
app.use('/api/v1', apiLimiter);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info({
            method: req.method,
            url: req.originalUrl,
            status: res.statusCode,
            duration: `${duration}ms`,
            ip: req.ip,
            userAgent: req.get('user-agent')
        }, 'HTTP Request');
    });
    next();
});

app.use(session({
    secret: process.env.SESSION_SECRET || 'softmanager_dev_secret_key_998877',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000, // 1 day
        secure: process.env.NODE_ENV === 'production'
    }
}));

// Serve static frontend assets (supports both public/ and root directory)
const serveStaticFolder = (urlPath, dirName) => {
    const pub = path.join(__dirname, 'public', dirName);
    const root = path.join(__dirname, dirName);
    app.use(urlPath, express.static(pub));
    app.use(urlPath, express.static(root));
};

serveStaticFolder('/html', 'html');
serveStaticFolder('/css', 'css');
serveStaticFolder('/js', 'js');

// Root redirect to login
app.get(['/', '/index.html'], (req, res) => {
    res.redirect('/html/index.html');
});

// ============================================
// LEGACY API ROUTES (for backward compatibility)
// ============================================

// Authentication middleware
function requireAuth(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    next();
}

// Check active session
app.get('/api/auth/session', (req, res) => {
    if (req.session && req.session.user) {
        return res.json({ authenticated: true, username: req.session.user.username });
    }
    return res.json({ authenticated: false });
});

// Login
app.post('/api/auth/login', async (req, res) => {
    let { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }

    // Force default credentials if requested or simplify for testing
    if (username.toLowerCase() === 'username' && password === 'password') {
        username = 'admin';
        password = 'password';
    }

    try {
        const { rows } = await db.query('SELECT * FROM users WHERE username = $1', [username]);
        let user = rows[0];

        if (!user) {
            const hash = await bcrypt.hash(password, 10);
            const { rows: newRows } = await db.query(
                'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id',
                [username, hash]
            );
            user = { id: newRows[0].id, username, password_hash: hash };
        } else {
            const valid = await bcrypt.compare(password, user.password_hash);
            if (!valid) {
                return res.status(401).json({ error: 'Invalid credentials' });
            }
        }

        req.session.user = { id: user.id, username: user.username };
        res.json({ success: true, username: user.username });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Server error during login' });
    }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => {
        res.json({ success: true });
    });
});

// Test API status
app.get('/api', (req, res) => {
    res.json({
        success: true,
        message: 'BusinessOS Backend is Running!',
        version: '1.0.0'
    });
});

// Migrate / bulk-sync data for data-store.js
app.post('/api/data/migrate', requireAuth, async (req, res) => {
    const username = req.session.user.username;
    const { records = {} } = req.body;

    try {
        const { rows } = await db.query('SELECT data_key, data_value FROM app_data WHERE username = $1', [username]);
        const serverRecords = {};
        for (const row of rows) {
            serverRecords[row.data_key] = row.data_value;
        }

        for (const [key, value] of Object.entries(records)) {
            if (!(key in serverRecords)) {
                await db.query(
                    `INSERT INTO app_data (username, data_key, data_value) 
                     VALUES ($1, $2, $3) 
                     ON CONFLICT (username, data_key) DO UPDATE SET data_value = EXCLUDED.data_value`,
                    [username, key, value]
                );
                serverRecords[key] = value;
            }
        }

        res.json({ imported: true, records: serverRecords });
    } catch (err) {
        console.error('Migrate error:', err);
        res.status(500).json({ error: err.message, code: 'POSTGRES_STORAGE_UNAVAILABLE' });
    }
});

// Store single key
app.put('/api/data', requireAuth, async (req, res) => {
    const username = req.session.user.username;
    const key = req.query.key;
    const { value } = req.body;

    if (!key) {
        return res.status(400).json({ error: 'Missing key parameter' });
    }

    try {
        await db.query(
            `INSERT INTO app_data (username, data_key, data_value) 
             VALUES ($1, $2, $3) 
             ON CONFLICT (username, data_key) DO UPDATE SET data_value = EXCLUDED.data_value`,
            [username, key, value]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('Save error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Delete single key
app.delete('/api/data', requireAuth, async (req, res) => {
    const username = req.session.user.username;
    const key = req.query.key;

    if (!key) {
        return res.status(400).json({ error: 'Missing key parameter' });
    }

    try {
        await db.query('DELETE FROM app_data WHERE username = $1 AND data_key = $2', [username, key]);
        res.json({ success: true });
    } catch (err) {
        console.error('Delete error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// NEW API v1 ROUTES (BusinessOS)
// ============================================

// Mount API v1 routes
app.use('/api/v1', apiV1Routes);

// ============================================
// ERROR HANDLING
// ============================================

// 404 handler
app.use((req, res, next) => {
    res.status(404).json({ 
        error: 'NOT_FOUND', 
        message: `Route ${req.method} ${req.path} not found` 
    });
});

// Global error handler
app.use((err, req, res, next) => {
    logger.error({ err, url: req.originalUrl, method: req.method, ip: req.ip }, 'Server error');
    res.status(500).json({ 
        error: 'INTERNAL_SERVER_ERROR', 
        message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message 
    });
});

// Local dev only — Vercel uses the exported app directly
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`BusinessOS Backend running on http://localhost:${PORT}`);
        console.log(`API v1 available at http://localhost:${PORT}/api/v1`);
    });
}

module.exports = app;