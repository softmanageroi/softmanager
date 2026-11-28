#!/usr/bin/env node
/**
 * Migration Runner for BusinessOS
 * Applies SQL migration files in order with proper PostgreSQL function support
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config();

const { Pool } = require('pg');

const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

const MIGRATIONS_DIR = path.join(__dirname, '../migrations');

async function ensureMigrationsTable(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS migrations (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL UNIQUE,
            checksum VARCHAR(64) NOT NULL,
            applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

function getMigrationFiles() {
    if (!fs.existsSync(MIGRATIONS_DIR)) {
        console.error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
        process.exit(1);
    }
    
    return fs.readdirSync(MIGRATIONS_DIR)
        .filter(f => f.endsWith('.sql'))
        .sort(); // Assumes files are named with numeric prefix: 001_, 002_, etc.
}

function calculateChecksum(content) {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(content).digest('hex');
}

async function getAppliedMigrations(client) {
    const { rows } = await client.query('SELECT name, checksum FROM migrations ORDER BY applied_at');
    return new Map(rows.map(r => [r.name, r.checksum]));
}

/**
 * Parse SQL content into individual statements, properly handling:
 * - Dollar-quoted strings ($tag$...$tag$)
 * - Single-quoted strings
 * - Double-quoted identifiers
 * - Block comments ( / * ... * / )
 * - Line comments (-- ...)
 * - Function bodies with semicolons inside
 */
function parseSqlStatements(content) {
    const statements = [];
    let current = '';
    let inSingleQuote = false;
    let inDoubleQuote = false;
    let inDollarQuote = false;
    let dollarTag = '';
    let inBlockComment = false;
    let inLineComment = false;
    let i = 0;
    
    while (i < content.length) {
        const char = content[i];
        const nextChar = content[i + 1] || '';
        const twoChars = char + nextChar;
        
        // Handle line comments - skip them entirely
        if (!inSingleQuote && !inDoubleQuote && !inDollarQuote && !inBlockComment) {
            if (twoChars === '--') {
                inLineComment = true;
                i += 2;
                continue;
            }
        }
        
        if (inLineComment) {
            if (char === '\n') {
                inLineComment = false;
            }
            i++;
            continue;
        }

        // Handle block comments - skip them entirely
        if (!inSingleQuote && !inDoubleQuote && !inDollarQuote && !inLineComment) {
            if (twoChars === '/*') {
                inBlockComment = true;
                i += 2;
                continue;
            }
        }

        if (inBlockComment) {
            if (twoChars === '*/') {
                inBlockComment = false;
                i += 2;
                continue;
            }
            i++;
            continue;
        }
        
        // Handle dollar-quoted strings (PostgreSQL specific)
        if (!inSingleQuote && !inDoubleQuote && !inBlockComment && !inLineComment) {
            // Check for dollar quote start ($tag$ or $$)
            if (char === '$') {
                let tagEnd = content.indexOf('$', i + 1);
                if (tagEnd !== -1) {
                    const potentialTag = content.substring(i, tagEnd + 1);
                    // Check if this is a valid dollar quote tag (alphanumeric + underscore)
                    if (/^\$[a-zA-Z0-9_]*\$$/.test(potentialTag)) {
                        if (!inDollarQuote) {
                            inDollarQuote = true;
                            dollarTag = potentialTag;
                            current += potentialTag;
                            i = tagEnd + 1;
                            continue;
                        } else if (potentialTag === dollarTag) {
                            inDollarQuote = false;
                            dollarTag = '';
                            current += potentialTag;
                            i = tagEnd + 1;
                            continue;
                        }
                    }
                }
            }
        }
        
        if (inDollarQuote) {
            current += char;
            i++;
            continue;
        }
        
        // Handle single quotes
        if (!inDoubleQuote && !inBlockComment && !inLineComment) {
            if (char === '\'' && nextChar !== '\'') {
                inSingleQuote = !inSingleQuote;
            } else if (char === '\'' && nextChar === '\'') {
                // Escaped single quote
                current += '\'\'';
                i += 2;
                continue;
            }
        }
        
        // Handle double quotes
        if (!inSingleQuote && !inBlockComment && !inLineComment) {
            if (char === '"') {
                inDoubleQuote = !inDoubleQuote;
            }
        }
        
        // Handle statement terminator (semicolon)
        if (!inSingleQuote && !inDoubleQuote && !inDollarQuote && !inBlockComment && !inLineComment) {
            if (char === ';') {
                const trimmed = current.trim();
                if (trimmed.length > 0) {
                    statements.push(trimmed);
                }
                current = '';
                i++;
                continue;
            }
        }
        
        current += char;
        i++;
    }
    
    // Add any remaining content
    const trimmed = current.trim();
    if (trimmed.length > 0) {
        statements.push(trimmed);
    }
    
    return statements;
}

async function runMigrations() {
    const client = await db.connect();
    
    try {
        await ensureMigrationsTable(client);
        const applied = await getAppliedMigrations(client);
        const files = getMigrationFiles();
        
        console.log(`Found ${files.length} migration files`);
        console.log(`${applied.size} migrations already applied`);
        
        let appliedCount = 0;
        
        for (const file of files) {
            if (applied.has(file)) {
                // Verify checksum
                const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
                const checksum = calculateChecksum(content);
                
                if (applied.get(file) !== checksum) {
                    console.error(`⚠️  CHECKSUM MISMATCH: ${file} has been modified after application!`);
                    console.error('   This is dangerous. Manual intervention required.');
                    process.exit(1);
                }
                
                console.log(`⏭  Skipping ${file} (already applied)`);
                continue;
            }
            
            console.log(`▶️  Applying ${file}...`);
            
            const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
            const checksum = calculateChecksum(content);
            
            try {
                await client.query('BEGIN');
                
                // Parse SQL statements properly (handles functions, dollar quotes, etc.)
                const statements = parseSqlStatements(content);
                
                console.log(`   Parsed ${statements.length} statement(s)`);
                
                for (const stmt of statements) {
                    if (stmt.trim()) {
                        // Log first 80 chars of statement for debugging
                        const preview = stmt.length > 80 ? stmt.substring(0, 80) + '...' : stmt;
                        console.log(`   → ${preview.replace(/\n/g, ' ')}`);
                        await client.query(stmt);
                    }
                }
                
                // Record migration
                await client.query(
                    'INSERT INTO migrations (name, checksum) VALUES ($1, $2)',
                    [file, checksum]
                );
                
                await client.query('COMMIT');
                console.log(`✅  Applied ${file}`);
                appliedCount++;
            } catch (err) {
                await client.query('ROLLBACK');
                console.error(`❌  Failed to apply ${file}:`, err.message);
                throw err;
            }
        }
        
        if (appliedCount === 0) {
            console.log('✨  No new migrations to apply');
        } else {
            console.log(`\n🎉  Successfully applied ${appliedCount} migration(s)`);
        }
        
    } catch (err) {
        console.error('\n💥  Migration failed:', err.message);
        process.exit(1);
    } finally {
        client.release();
        await db.end();
    }
}

// Run if executed directly
if (require.main === module) {
    runMigrations();
}

module.exports = { runMigrations, parseSqlStatements };