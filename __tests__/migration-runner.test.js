/**
 * Tests for Migration Runner
 */

const { parseSqlStatements, runMigrations } = require('../scripts/migrate.js');

describe('Migration Runner', () => {
    describe('parseSqlStatements', () => {
        test('parses simple CREATE TABLE statement', () => {
            const sql = 'CREATE TABLE test (id UUID PRIMARY KEY);';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
            expect(statements[0]).toContain('CREATE TABLE test');
        });

        test('parses multiple statements', () => {
            const sql = 'CREATE TABLE a (id INT); CREATE TABLE b (id INT);';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(2);
        });

        test('handles dollar-quoted function bodies', () => {
            const sql = `
                CREATE OR REPLACE FUNCTION test_func() RETURNS VOID AS $$
                BEGIN
                    INSERT INTO test VALUES (1);
                END;
                $$ LANGUAGE plpgsql;
            `;
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
            expect(statements[0]).toContain('CREATE OR REPLACE FUNCTION');
        });

        test('handles tagged dollar quotes', () => {
            const sql = `
                CREATE OR REPLACE FUNCTION test_func() RETURNS VOID AS $func$
                BEGIN
                    INSERT INTO test VALUES (1);
                END;
                $func$ LANGUAGE plpgsql;
            `;
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('skips line comments', () => {
            const sql = '-- This is a comment\nCREATE TABLE test (id INT);';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('skips block comments', () => {
            const sql = '/* This is a block comment */ CREATE TABLE test (id INT);';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('handles single quotes with escaped quotes', () => {
            const sql = 'INSERT INTO test VALUES (\'It\'\'s working\');';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('handles double-quoted identifiers', () => {
            const sql = 'CREATE TABLE "MyTable" ("MyColumn" INT);';
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('handles semicolons inside function bodies', () => {
            const sql = `
                CREATE OR REPLACE FUNCTION test_func() RETURNS VOID AS $$
                BEGIN
                    INSERT INTO test VALUES (1);
                    INSERT INTO test VALUES (2);
                END;
                $$ LANGUAGE plpgsql;
            `;
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });

        test('handles empty input', () => {
            const statements = parseSqlStatements('');
            expect(statements).toHaveLength(0);
        });

        test('handles whitespace only', () => {
            const statements = parseSqlStatements('   \n\t  ');
            expect(statements).toHaveLength(0);
        });

        test('handles mixed comments and statements', () => {
            const sql = `
                -- Comment 1
                CREATE TABLE a (id INT);
                /* Comment 2 */
                CREATE TABLE b (id INT);
                -- Comment 3
            `;
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(2);
        });

        test('handles function with comments inside', () => {
            const sql = `
                CREATE OR REPLACE FUNCTION test_func() RETURNS VOID AS $$
                BEGIN
                    -- This is a comment inside function
                    INSERT INTO test VALUES (1);
                END;
                $$ LANGUAGE plpgsql;
            `;
            const statements = parseSqlStatements(sql);
            expect(statements).toHaveLength(1);
        });
    });

    describe('runMigrations', () => {
        test('exports runMigrations function', () => {
            expect(typeof runMigrations).toBe('function');
        });
    });
});