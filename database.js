
const { Pool } = require('pg');
require('dotenv').config();

// PostgreSQL connection pool
const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
});

// Handle pool errors
db.on('error', (err) => {
    console.error('Unexpected database pool error:', err);
});

/**
 * Initialize database - run migrations if needed
 * In production, migrations should be run separately via migration tool
 */
async function initDb() {
    try {
        const client = await db.connect();
        
        // Check if migrations table exists
        const { rows } = await client.query(`
            SELECT EXISTS (
                SELECT 1 FROM information_schema.tables 
                WHERE table_name = 'migrations'
            )
        `);
        
        if (!rows[0].exists) {
            console.log('Migrations table not found. Run migrations manually using: npm run migrate');
            console.log('Or apply migration files in /migrations directory');
        } else {
            // Check applied migrations
            const { rows: applied } = await client.query('SELECT name FROM migrations ORDER BY applied_at');
            console.log(`Found ${applied.length} applied migrations`);
        }
        
        // Create legacy tables for backward compatibility (if not exist)
        await client.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(100) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await client.query(`
            CREATE TABLE IF NOT EXISTS app_data (
                id SERIAL PRIMARY KEY,
                username VARCHAR(100) NOT NULL,
                data_key VARCHAR(255) NOT NULL,
                data_value TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (username, data_key)
            )
        `);

        client.release();
        console.log('Database connection verified.');
    } catch (err) {
        console.error('CRITICAL: Database initialization failed:', err.message);
        // Don't throw - allow app to start for debugging
    }
}

/**
 * Execute a query with automatic retry on transient errors
 */
async function query(text, params, retries = 3) {
    let lastError;
    
    for (let i = 0; i < retries; i++) {
        try {
            const result = await db.query(text, params);
            return result;
        } catch (err) {
            lastError = err;
            
            // Don't retry on certain errors
            if (err.code === '23505' || // unique_violation
                err.code === '23503' || // foreign_key_violation
                err.code === '23514' || // check_violation
                err.code === '42P01' || // undefined_table
                err.code === '42703') { // undefined_column
                throw err;
            }
            
            // Wait before retry (exponential backoff)
            if (i < retries - 1) {
                await new Promise(resolve => setTimeout(resolve, Math.pow(2, i) * 100));
            }
        }
    }
    
    throw lastError;
}

/**
 * Get a client from the pool for transactions
 */
async function getClient() {
    return db.connect();
}

/**
 * Run a transaction with automatic commit/rollback
 */
async function transaction(callback) {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

/**
 * Health check
 */
async function healthCheck() {
    try {
        const result = await db.query('SELECT 1 as healthy');
        return result.rows[0].healthy === 1;
    } catch (err) {
        return false;
    }
}

// Initialize on startup
initDb();

module.exports = {
    query,
    getClient,
    transaction,
    healthCheck,
    pool: db,
    // Backward compatibility
    connect: db.connect.bind(db)
};
