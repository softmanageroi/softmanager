/**
 * Tests for SQL Parser
 */

const { parseSqlStatements } = require('../scripts/migrate.js');

describe('parseSqlStatements', () => {
    test('parses simple CREATE TABLE statement', () => {
        const sql = 'CREATE TABLE test (id INT);';
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toBe('CREATE TABLE test (id INT)');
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
                INSERT INTO test VALUES (2);
            END;
            $$ LANGUAGE plpgsql;
        `;
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toContain('CREATE OR REPLACE FUNCTION test_func()');
        expect(statements[0]).toContain('INSERT INTO test VALUES (1)');
        expect(statements[0]).toContain('INSERT INTO test VALUES (2)');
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
        expect(statements[0]).toContain('$func$');
    });

    test('skips line comments', () => {
        const sql = `
            -- This is a comment
            CREATE TABLE test (id INT);
            -- Another comment
        `;
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toBe('CREATE TABLE test (id INT)');
    });

    test('skips block comments', () => {
        const sql = `
            /* Block comment
               spanning multiple lines */
            CREATE TABLE test (id INT);
        `;
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toBe('CREATE TABLE test (id INT)');
    });

    test('handles single quotes with escaped quotes', () => {
        const sql = 'CREATE TABLE test (name TEXT DEFAULT \'O\'\'Reilly\');';
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toContain('O\'\'Reilly');
    });

    test('handles double-quoted identifiers', () => {
        const sql = 'CREATE TABLE "MyTable" ("id" INT);';
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(1);
        expect(statements[0]).toContain('"MyTable"');
        expect(statements[0]).toContain('"id"');
    });

    test('handles semicolons inside function bodies', () => {
        const sql = `
            CREATE OR REPLACE FUNCTION test_func() RETURNS VOID AS $$
            BEGIN
                INSERT INTO test VALUES (1); -- semicolon inside
                INSERT INTO test VALUES (2); -- another semicolon
            END;
            $$ LANGUAGE plpgsql;
            CREATE INDEX idx_test ON test(id);
        `;
        const statements = parseSqlStatements(sql);
        expect(statements).toHaveLength(2);
        expect(statements[0]).toContain('CREATE OR REPLACE FUNCTION');
        expect(statements[1]).toContain('CREATE INDEX');
    });

    test('handles empty input', () => {
        const statements = parseSqlStatements('');
        expect(statements).toHaveLength(0);
    });

    test('handles whitespace only', () => {
        const statements = parseSqlStatements('   \n\t  ');
        expect(statements).toHaveLength(0);
    });
});