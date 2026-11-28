/**
 * Integration Test Setup for BusinessOS
 * Provides test database setup/teardown and test utilities
 */

const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.test') });

// Test database configuration
const TEST_DB_CONFIG = {
    host: process.env.TEST_DB_HOST || 'localhost',
    port: parseInt(process.env.TEST_DB_PORT) || 5432,
    user: process.env.TEST_DB_USER || 'softmanager',
    password: process.env.TEST_DB_PASSWORD || 'SoftManager@2026',
    database: process.env.TEST_DB_NAME || 'soft_manager_test',
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
};

// Main database pool for test setup/teardown
let adminPool = null;
let testPool = null;

/**
 * Get admin pool (connects to postgres database for DB creation)
 */
function getAdminPool() {
    if (!adminPool) {
        adminPool = new Pool({
            ...TEST_DB_CONFIG,
            database: 'postgres',
        });
    }
    return adminPool;
}

/**
 * Get test database pool
 */
function getTestPool() {
    if (!testPool) {
        testPool = new Pool(TEST_DB_CONFIG);
    }
    return testPool;
}

/**
 * Create test database
 */
async function createTestDatabase() {
    const admin = getAdminPool();
    const dbName = TEST_DB_CONFIG.database;

    try {
        await admin.query(`
            SELECT pg_terminate_backend(pid)
            FROM pg_stat_activity
            WHERE datname = $1 AND pid <> pg_backend_pid()
        `, [dbName]);

        await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
        await admin.query(`CREATE DATABASE ${dbName}`);

        console.log(`Test database ${dbName} created`);
    } catch (err) {
        console.error('Failed to create test database:', err.message);
        throw err;
    }
}

/**
 * Drop test database
 */
async function dropTestDatabase() {
    const admin = getAdminPool();
    const dbName = TEST_DB_CONFIG.database;

    try {
        await admin.query(`
            SELECT pg_terminate_backend(pid)
            FROM pg_stat_activity
            WHERE datname = $1 AND pid <> pg_backend_pid()
        `, [dbName]);

        await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);

        console.log(`Test database ${dbName} dropped`);
    } catch (err) {
        console.error('Failed to drop test database:', err.message);
        throw err;
    }
}

/**
 * Run migrations on test database
 */
async function runMigrations() {
    const pool = getTestPool();
    const fs = require('fs');

    const migrationsDir = path.join(__dirname, '..', '..', 'migrations');
    const migrationFiles = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort();

    await pool.query(`
        CREATE TABLE IF NOT EXISTS migrations (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL UNIQUE,
            applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
    `);

    for (const file of migrationFiles) {
        const { rows } = await pool.query(
            'SELECT 1 FROM migrations WHERE name = $1',
            [file]
        );

        if (rows.length > 0) {
            console.log(`Migration ${file} already applied, skipping`);
            continue;
        }

        console.log(`Applying migration: ${file}`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        const statements = splitSqlStatements(sql);

        for (const stmt of statements) {
            const trimmed = stmt.trim();
            if (trimmed && !trimmed.startsWith('--')) {
                await pool.query(trimmed);
            }
        }

        await pool.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
    }

    console.log('All migrations applied');
}

/**
 * Split SQL statements handling dollar quotes
 */
function splitSqlStatements(sql) {
    const statements = [];
    let current = '';
    let inDollarQuote = false;
    let dollarTag = '';
    let inSingleQuote = false;
    let inDoubleQuote = false;
    let inBlockComment = false;
    let inLineComment = false;

    for (let i = 0; i < sql.length; i++) {
        const char = sql[i];
        const nextChar = sql[i + 1] || '';

        if (!inSingleQuote && !inDoubleQuote && !inBlockComment && !inLineComment) {
            if (!inDollarQuote && char === '$' && nextChar && /[a-zA-Z0-9_]/.test(nextChar)) {
                let tag = '$';
                let j = i + 1;
                while (j < sql.length && /[a-zA-Z0-9_]/.test(sql[j])) {
                    tag += sql[j];
                    j++;
                }
                if (j < sql.length && sql[j] === '$') {
                    tag += '$';
                    inDollarQuote = true;
                    dollarTag = tag;
                    current += tag;
                    i = j;
                    continue;
                }
            } else if (inDollarQuote && char === '$') {
                let potentialTag = '$';
                let j = i + 1;
                while (j < sql.length && /[a-zA-Z0-9_]/.test(sql[j])) {
                    potentialTag += sql[j];
                    j++;
                }
                if (j < sql.length && sql[j] === '$') {
                    potentialTag += '$';
                    if (potentialTag === dollarTag) {
                        inDollarQuote = false;
                        dollarTag = '';
                        current += potentialTag;
                        i = j;
                        continue;
                    }
                }
            }
        }

        if (inDollarQuote) {
            current += char;
            continue;
        }

        if (!inDoubleQuote && !inBlockComment && !inLineComment) {
            if (char === '\'' && nextChar !== '\'') {
                inSingleQuote = !inSingleQuote;
            } else if (char === '\'' && nextChar === '\'') {
                current += '\'\'';
                i += 2;
                continue;
            }
        }

        if (!inSingleQuote && !inBlockComment && !inLineComment) {
            if (char === '"') {
                inDoubleQuote = !inDoubleQuote;
            }
        }

        if (!inSingleQuote && !inDoubleQuote && !inLineComment) {
            if (char === '/' && nextChar === '*') {
                inBlockComment = true;
                current += '/*';
                i++;
                continue;
            }
            if (inBlockComment && char === '*' && nextChar === '/') {
                inBlockComment = false;
                current += '*/';
                i++;
                continue;
            }
        }

        if (!inSingleQuote && !inDoubleQuote && !inBlockComment) {
            if (char === '-' && nextChar === '-') {
                inLineComment = true;
                current += '--';
                i++;
                continue;
            }
            if (inLineComment && char === '\n') {
                inLineComment = false;
            }
        }

        if (!inSingleQuote && !inDoubleQuote && !inBlockComment && !inLineComment && !inDollarQuote) {
            if (char === ';') {
                statements.push(current + ';');
                current = '';
                continue;
            }
        }

        current += char;
    }

    if (current.trim()) {
        statements.push(current);
    }

    return statements;
}

/**
 * Clean all tables (truncate with cascade)
 */
async function cleanDatabase() {
    const pool = getTestPool();

    const { rows } = await pool.query(`
        SELECT tablename FROM pg_tables 
        WHERE schemaname = 'public' 
        AND tablename NOT LIKE 'pg_%'
        AND tablename != 'migrations'
    `);

    if (rows.length > 0) {
        const tables = rows.map(r => r.tablename).join(', ');
        await pool.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
    }
}

/**
 * Close all pools
 */
async function closePools() {
    if (testPool) {
        await testPool.end();
        testPool = null;
    }
    if (adminPool) {
        await adminPool.end();
        adminPool = null;
    }
}

/**
 * Setup test environment (create DB, run migrations)
 */
async function setupTestEnvironment() {
    console.log('Setting up test environment...');
    await createTestDatabase();
    await runMigrations();
    console.log('Test environment ready');
}

/**
 * Teardown test environment (drop DB)
 */
async function teardownTestEnvironment() {
    console.log('Tearing down test environment...');
    await closePools();
    await dropTestDatabase();
    console.log('Test environment cleaned up');
}

/**
 * Create test organization and admin user
 */
async function createTestOrgAndUser(pool = getTestPool()) {
    const { rows: orgRows } = await pool.query(`
        INSERT INTO organizations (name, gstin, address, phone, email, status)
        VALUES ('Test Organization', '29AAAAA0000A1Z5', 'Test Address', '9999999999', 'test@example.com', 'active')
        RETURNING *
    `);
    const org = orgRows[0];

    const bcrypt = require('bcryptjs');
    const passwordHash = await bcrypt.hash('password123', 10);

    const { rows: userRows } = await pool.query(`
        INSERT INTO users (org_id, username, email, password_hash, full_name, status, is_super_admin)
        VALUES ($1, 'testadmin', 'admin@test.com', $2, 'Test Admin', 'active', true)
        RETURNING *
    `, [org.id, passwordHash]);
    const user = userRows[0];

    const { rows: branchRows } = await pool.query(`
        INSERT INTO branches (org_id, name, code, address, is_default)
        VALUES ($1, 'Main Branch', 'MB', 'Test Address', true)
        RETURNING *
    `, [org.id]);
    const branch = branchRows[0];

    const { rows: warehouseRows } = await pool.query(`
        INSERT INTO warehouses (org_id, branch_id, name, code, address, is_default)
        VALUES ($1, $2, 'Main Warehouse', 'MW', 'Test Address', true)
        RETURNING *
    `, [org.id, branch.id]);
    const warehouse = warehouseRows[0];

    await pool.query(`
        UPDATE users SET branch_id = $1, warehouse_id = $2 WHERE id = $3
    `, [branch.id, warehouse.id, user.id]);

    return {
        org,
        user: { ...user, branch_id: branch.id, warehouse_id: warehouse.id },
        branch,
        warehouse
    };
}

/**
 * Generate test JWT token
 */
function generateTestToken(payload = {}) {
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-testing-only';

    return jwt.sign({
        userId: payload.userId || 'test-user-id',
        orgId: payload.orgId || 'test-org-id',
        sessionId: payload.sessionId || 'test-session-id',
        isSuperAdmin: payload.isSuperAdmin || false,
        ...payload
    }, JWT_SECRET, {
        issuer: 'businessos',
        audience: 'businessos-api',
        expiresIn: '1h',
        algorithm: 'HS256',
        jwtid: require('crypto').randomBytes(16).toString('hex')
    });
}

module.exports = {
    TEST_DB_CONFIG,
    getTestPool,
    getAdminPool,
    createTestDatabase,
    dropTestDatabase,
    runMigrations,
    cleanDatabase,
    closePools,
    setupTestEnvironment,
    teardownTestEnvironment,
    createTestOrgAndUser,
    generateTestToken,
    splitSqlStatements,
};