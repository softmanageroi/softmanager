/**
 * Tests for JWT Utilities
 */

const {
    generateSecureToken,
    createAccessTokenPayload,
    createRefreshTokenPayload,
    createVendorTokenPayload,
    decodeToken,
    isTokenExpired,
    extractTokenFromHeader,
    generatePasswordResetToken,
    generateEmailVerificationToken
} = require('../server/utils/jwt.js');

describe('JWT Utilities', () => {
    describe('generateSecureToken', () => {
        test('generates token of correct length', () => {
            const token = generateSecureToken(32);
            expect(token).toHaveLength(64); // 32 bytes = 64 hex chars
        });

        test('generates different tokens each call', () => {
            const token1 = generateSecureToken(16);
            const token2 = generateSecureToken(16);
            expect(token1).not.toBe(token2);
        });

        test('generates valid hex string', () => {
            const token = generateSecureToken(16);
            expect(token).toMatch(/^[0-9a-f]+$/);
        });
    });

    describe('createAccessTokenPayload', () => {
        const mockUser = {
            id: 'user-123',
            username: 'testuser',
            email: 'test@example.com',
            full_name: 'Test User',
            branch_id: 'branch-1',
            warehouse_id: 'wh-1',
            session_token: 'session-abc'
        };

        const mockOrg = {
            id: 'org-123',
            name: 'Test Org'
        };

        const mockRoles = [{ name: 'admin' }, { name: 'manager' }];
        const mockPermissions = [
            { resource: 'purchase_order', action: 'create', scope: 'all' },
            { resource: 'purchase_order', action: 'read', scope: 'all' }
        ];

        test('creates valid access token payload', () => {
            const payload = createAccessTokenPayload(mockUser, mockOrg, mockRoles, mockPermissions);

            expect(payload.iss).toBe('businessos');
            expect(payload.aud).toBe('businessos-api');
            expect(payload.sub).toBe('user-123');
            expect(payload.type).toBe('access');
            expect(payload.userId).toBe('user-123');
            expect(payload.username).toBe('testuser');
            expect(payload.email).toBe('test@example.com');
            expect(payload.fullName).toBe('Test User');
            expect(payload.orgId).toBe('org-123');
            expect(payload.orgName).toBe('Test Org');
            expect(payload.branchId).toBe('branch-1');
            expect(payload.warehouseId).toBe('wh-1');
            expect(payload.roles).toEqual(['admin', 'manager']);
            expect(payload.permissions).toEqual([
                'purchase_order:create:all',
                'purchase_order:read:all'
            ]);
            expect(payload.sessionId).toBe('session-abc');
            expect(payload.jti).toBeDefined();
            expect(payload.iat).toBeDefined();
            expect(payload.exp).toBeDefined();
        });

        test('expiry is 15 minutes from now', () => {
            const before = Math.floor(Date.now() / 1000);
            const payload = createAccessTokenPayload(mockUser, mockOrg, mockRoles, mockPermissions);
            const after = Math.floor(Date.now() / 1000);

            expect(payload.exp).toBeGreaterThanOrEqual(before + 15 * 60 - 1);
            expect(payload.exp).toBeLessThanOrEqual(after + 15 * 60 + 1);
        });
    });

    describe('createRefreshTokenPayload', () => {
        const mockUser = { id: 'user-123', session_token: 'session-abc' };
        const mockOrg = { id: 'org-123' };

        test('creates valid refresh token payload', () => {
            const payload = createRefreshTokenPayload(mockUser, mockOrg);

            expect(payload.iss).toBe('businessos');
            expect(payload.aud).toBe('businessos-api');
            expect(payload.sub).toBe('user-123');
            expect(payload.type).toBe('refresh');
            expect(payload.userId).toBe('user-123');
            expect(payload.orgId).toBe('org-123');
            expect(payload.sessionId).toBe('session-abc');
            expect(payload.jti).toBeDefined();
        });

        test('expiry is 7 days from now', () => {
            const before = Math.floor(Date.now() / 1000);
            const payload = createRefreshTokenPayload(mockUser, mockOrg);
            const after = Math.floor(Date.now() / 1000);

            expect(payload.exp).toBeGreaterThanOrEqual(before + 7 * 24 * 60 * 60 - 1);
            expect(payload.exp).toBeLessThanOrEqual(after + 7 * 24 * 60 * 60 + 1);
        });
    });

    describe('createVendorTokenPayload', () => {
        const mockVendorUser = {
            id: 'vendor-user-123',
            email: 'vendor@example.com',
            full_name: 'Vendor User'
        };
        const mockVendor = { id: 'vendor-123', name: 'Test Vendor' };
        const mockOrg = { id: 'org-123', name: 'Test Org' };

        test('creates valid vendor token payload', () => {
            const payload = createVendorTokenPayload(mockVendorUser, mockVendor, mockOrg);

            expect(payload.iss).toBe('businessos');
            expect(payload.aud).toBe('businessos-vendor-portal');
            expect(payload.sub).toBe('vendor-user-123');
            expect(payload.type).toBe('vendor');
            expect(payload.vendorUserId).toBe('vendor-user-123');
            expect(payload.vendorId).toBe('vendor-123');
            expect(payload.vendorName).toBe('Test Vendor');
            expect(payload.orgId).toBe('org-123');
            expect(payload.orgName).toBe('Test Org');
            expect(payload.email).toBe('vendor@example.com');
            expect(payload.fullName).toBe('Vendor User');
            expect(payload.jti).toBeDefined();
        });

        test('expiry is 24 hours from now', () => {
            const before = Math.floor(Date.now() / 1000);
            const payload = createVendorTokenPayload(mockVendorUser, mockVendor, mockOrg);
            const after = Math.floor(Date.now() / 1000);

            expect(payload.exp).toBeGreaterThanOrEqual(before + 24 * 60 * 60 - 1);
            expect(payload.exp).toBeLessThanOrEqual(after + 24 * 60 * 60 + 1);
        });
    });

    describe('decodeToken', () => {
        test('decodes valid JWT token', () => {
            // Create a simple JWT-like token (header.payload.signature)
            const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
            const payload = Buffer.from(JSON.stringify({ userId: '123', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
            const signature = 'signature';
            const token = `${header}.${payload}.${signature}`;

            const decoded = decodeToken(token);
            expect(decoded).toEqual({ userId: '123', exp: expect.any(Number) });
        });

        test('returns null for invalid token', () => {
            expect(decodeToken('invalid')).toBeNull();
            expect(decodeToken('')).toBeNull();
            expect(decodeToken('a.b')).toBeNull();
            expect(decodeToken('a.b.c.d')).toBeNull();
        });

        test('returns null for malformed base64', () => {
            const token = 'header.!!!invalid!!!.signature';
            expect(decodeToken(token)).toBeNull();
        });
    });

    describe('isTokenExpired', () => {
        test('returns true for expired token', () => {
            const payload = { exp: Math.floor(Date.now() / 1000) - 100 };
            expect(isTokenExpired(payload)).toBe(true);
        });

        test('returns false for valid token', () => {
            const payload = { exp: Math.floor(Date.now() / 1000) + 3600 };
            expect(isTokenExpired(payload)).toBe(false);
        });

        test('returns true for missing exp', () => {
            expect(isTokenExpired({})).toBe(true);
            expect(isTokenExpired(null)).toBe(true);
            expect(isTokenExpired(undefined)).toBe(true);
        });
    });

    describe('extractTokenFromHeader', () => {
        test('extracts Bearer token', () => {
            const token = extractTokenFromHeader('Bearer abc123');
            expect(token).toBe('abc123');
        });

        test('handles case insensitive Bearer', () => {
            expect(extractTokenFromHeader('bearer abc123')).toBe('abc123');
            expect(extractTokenFromHeader('BEARER abc123')).toBe('abc123');
        });

        test('returns null for missing header', () => {
            expect(extractTokenFromHeader(null)).toBeNull();
            expect(extractTokenFromHeader(undefined)).toBeNull();
            expect(extractTokenFromHeader('')).toBeNull();
        });

        test('returns null for malformed header', () => {
            expect(extractTokenFromHeader('Basic abc123')).toBeNull();
            expect(extractTokenFromHeader('Bearer')).toBeNull();
            expect(extractTokenFromHeader('Bearer ')).toBeNull();
        });
    });

    describe('generatePasswordResetToken', () => {
        test('generates token with expiry', () => {
            const result = generatePasswordResetToken();
            expect(result.token).toBeDefined();
            expect(result.token).toHaveLength(64); // 32 bytes
            expect(result.expiresAt).toBeInstanceOf(Date);
            expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
            expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000 + 1000);
        });
    });

    describe('generateEmailVerificationToken', () => {
        test('generates token with expiry', () => {
            const result = generateEmailVerificationToken();
            expect(result.token).toBeDefined();
            expect(result.token).toHaveLength(64); // 32 bytes
            expect(result.expiresAt).toBeInstanceOf(Date);
            expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
            expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000 + 1000);
        });
    });
});