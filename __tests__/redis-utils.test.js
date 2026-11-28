/**
 * Tests for Redis Utilities
 */

const { TokenBlacklist, SessionStore, Cache, RateLimit } = require('../server/utils/redis.js');

describe('Redis Utilities', () => {
    describe('TokenBlacklist', () => {
        test('add and check token in memory fallback', async () => {
            const jti = 'test-jti-123';
            const ttl = 60; // 60 seconds

            await TokenBlacklist.add(jti, ttl);
            const isBlacklisted = await TokenBlacklist.has(jti);
            expect(isBlacklisted).toBe(true);
        });

        test('returns false for non-blacklisted token', async () => {
            const isBlacklisted = await TokenBlacklist.has('non-existent-jti');
            expect(isBlacklisted).toBe(false);
        });

        test('removes token from blacklist', async () => {
            const jti = 'test-jti-remove';
            await TokenBlacklist.add(jti, 60);
            await TokenBlacklist.remove(jti);
            const isBlacklisted = await TokenBlacklist.has(jti);
            expect(isBlacklisted).toBe(false);
        });
    });

    describe('SessionStore', () => {
        test('set and get session', async () => {
            const sessionId = 'session-123';
            const sessionData = { userId: 'user-1', orgId: 'org-1', roles: ['admin'] };

            await SessionStore.set(sessionId, sessionData, 3600);
            const retrieved = await SessionStore.get(sessionId);
            expect(retrieved).toEqual(sessionData);
        });

        test('returns null for non-existent session', async () => {
            const retrieved = await SessionStore.get('non-existent-session');
            expect(retrieved).toBeNull();
        });

        test('deletes session', async () => {
            const sessionId = 'session-delete';
            await SessionStore.set(sessionId, { data: 'test' }, 3600);
            await SessionStore.delete(sessionId);
            const retrieved = await SessionStore.get(sessionId);
            expect(retrieved).toBeNull();
        });

        test('refreshes session TTL', async () => {
            const sessionId = 'session-refresh';
            await SessionStore.set(sessionId, { data: 'test' }, 1); // 1 second TTL
            await new Promise(resolve => setTimeout(resolve, 50)); // wait a bit
            await SessionStore.refresh(sessionId, 3600);
            const retrieved = await SessionStore.get(sessionId);
            expect(retrieved).toEqual({ data: 'test' });
        });
    });

    describe('Cache', () => {
        test('set and get cache', async () => {
            const key = 'cache-key-1';
            const value = { data: 'test-value', count: 42 };

            await Cache.set(key, value, 3600);
            const retrieved = await Cache.get(key);
            expect(retrieved).toEqual(value);
        });

        test('returns null for non-existent key', async () => {
            const retrieved = await Cache.get('non-existent-key');
            expect(retrieved).toBeNull();
        });

        test('deletes cache key', async () => {
            const key = 'cache-delete';
            await Cache.set(key, 'value', 3600);
            await Cache.delete(key);
            const retrieved = await Cache.get(key);
            expect(retrieved).toBeNull();
        });

        test('checks if key exists', async () => {
            const key = 'cache-exists';
            await Cache.set(key, 'value', 3600);
            const exists = await Cache.has(key);
            expect(exists).toBe(true);

            const notExists = await Cache.has('non-existent');
            expect(notExists).toBe(false);
        });
    });

    describe('RateLimit', () => {
        test('checks rate limit and increments', async () => {
            const key = 'ratelimit-test-1';
            const limit = 5;
            const windowMs = 60000;

            // First request
            const result1 = await RateLimit.check(key, limit, windowMs);
            expect(result1.allowed).toBe(true);
            expect(result1.remaining).toBe(limit - 1);
            expect(result1.resetTime).toBeGreaterThan(Date.now());

            // Second request
            const result2 = await RateLimit.check(key, limit, windowMs);
            expect(result2.allowed).toBe(true);
            expect(result2.remaining).toBe(limit - 2);
        });

        test('blocks when limit exceeded', async () => {
            const key = 'ratelimit-test-2';
            const limit = 2;
            const windowMs = 60000;

            await RateLimit.check(key, limit, windowMs);
            await RateLimit.check(key, limit, windowMs);
            const result = await RateLimit.check(key, limit, windowMs);

            expect(result.allowed).toBe(false);
            expect(result.remaining).toBe(0);
        });

        test('resets after window expires', async () => {
            const key = 'ratelimit-test-3';
            const limit = 1;
            const windowMs = 50; // 50ms window

            await RateLimit.check(key, limit, windowMs);
            await new Promise(resolve => setTimeout(resolve, 60)); // wait for window to expire
            const result = await RateLimit.check(key, limit, windowMs);

            expect(result.allowed).toBe(true);
            expect(result.remaining).toBe(0);
        });
    });
});