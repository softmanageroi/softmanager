/**
 * Integration Tests for BusinessOS API
 * Tests API endpoints with real database
 */

const request = require('supertest');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.test') });

const {
    setupTestEnvironment,
    teardownTestEnvironment,
    cleanDatabase,
    getTestPool,
    createTestOrgAndUser,
    generateTestToken,
    closePools
} = require('./setup');

let app;
let pool;
let testOrg;
let testUser;
let authToken;

beforeAll(async () => {
    // Set test environment
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-key-for-testing-only-min-32-chars';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-for-testing-only-min-32-chars';
    
    await setupTestEnvironment();
    pool = getTestPool();
    
    // Create test org and user
    const result = await createTestOrgAndUser(pool);
    testOrg = result.org;
    testUser = result.user;
    
    // Generate auth token
    authToken = generateTestToken({
        userId: testUser.id,
        orgId: testOrg.id,
        sessionId: 'test-session-id',
        isSuperAdmin: testUser.is_super_admin
    });
    
    // Import app after env is set
    const server = require('../../server');
    app = server;
}, 120000);

afterAll(async () => {
    await closePools();
    await teardownTestEnvironment();
}, 60000);

beforeEach(async () => {
    await cleanDatabase();
    // Recreate test org/user after clean
    const result = await createTestOrgAndUser(pool);
    testOrg = result.org;
    testUser = result.user;
    authToken = generateTestToken({
        userId: testUser.id,
        orgId: testOrg.id,
        sessionId: 'test-session-id',
        isSuperAdmin: testUser.is_super_admin
    });
});

describe('Health Check', () => {
    test('GET /api/v1/health should return ok', async () => {
        const res = await request(app)
            .get('/api/v1/health')
            .expect(200);
        
        expect(res.body.status).toBe('ok');
        expect(res.body.service).toBe('businessos-api');
    });
});

describe('Authentication', () => {
    test('POST /api/v1/auth/login should authenticate valid user', async () => {
        const res = await request(app)
            .post('/api/v1/auth/login')
            .send({
                username: 'testadmin',
                password: 'password123'
            })
            .expect(200);
        
        expect(res.body.success).toBe(true);
        expect(res.body.accessToken).toBeDefined();
        expect(res.body.refreshToken).toBeDefined();
        expect(res.body.user.username).toBe('testadmin');
    });

    test('POST /api/v1/auth/login should reject invalid credentials', async () => {
        const res = await request(app)
            .post('/api/v1/auth/login')
            .send({
                username: 'testadmin',
                password: 'wrongpassword'
            })
            .expect(401);
        
        expect(res.body.error).toBe('INVALID_CREDENTIALS');
    });

    test('POST /api/v1/auth/refresh should refresh access token', async () => {
        // First login to get refresh token
        const loginRes = await request(app)
            .post('/api/v1/auth/login')
            .send({
                username: 'testadmin',
                password: 'password123'
            });
        
        const refreshToken = loginRes.body.refreshToken;
        
        const res = await request(app)
            .post('/api/v1/auth/refresh')
            .send({ refreshToken })
            .expect(200);
        
        expect(res.body.accessToken).toBeDefined();
        expect(res.body.refreshToken).toBeDefined();
    });

    test('GET /api/v1/auth/me should return current user with valid token', async () => {
        const res = await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(res.body.user.id).toBe(testUser.id);
        expect(res.body.user.username).toBe('testadmin');
        expect(res.body.org.id).toBe(testOrg.id);
    });

    test('GET /api/v1/auth/me should reject invalid token', async () => {
        const res = await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', 'Bearer invalid-token')
            .expect(401);
        
        expect(res.body.error).toBe('INVALID_TOKEN');
    });
});

describe('Organizations', () => {
    test('GET /api/v1/orgs should list organizations (super admin)', async () => {
        const res = await request(app)
            .get('/api/v1/orgs')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(res.body.data.length).toBeGreaterThan(0);
    });

    test('GET /api/v1/orgs/:id should get organization details', async () => {
        const res = await request(app)
            .get(`/api/v1/orgs/${testOrg.id}`)
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(res.body.data.id).toBe(testOrg.id);
        expect(res.body.data.name).toBe('Test Organization');
    });

    test('POST /api/v1/orgs should create new organization (super admin)', async () => {
        const res = await request(app)
            .post('/api/v1/orgs')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                name: 'New Test Org',
                gstin: '29BBBBB0000B1Z5',
                address: 'New Address',
                phone: '8888888888',
                email: 'new@test.com'
            })
            .expect(201);
        
        expect(res.body.data.name).toBe('New Test Org');
        expect(res.body.data.gstin).toBe('29BBBBB0000B1Z5');
    });
});

describe('Users', () => {
    test('GET /api/v1/users should list users', async () => {
        const res = await request(app)
            .get('/api/v1/users')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(res.body.data.length).toBeGreaterThan(0);
    });

    test('POST /api/v1/users should create new user', async () => {
        const res = await request(app)
            .post('/api/v1/users')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                username: 'newuser',
                email: 'newuser@test.com',
                password: 'password123',
                full_name: 'New User',
                role: 'user'
            })
            .expect(201);
        
        expect(res.body.data.username).toBe('newuser');
        expect(res.body.data.email).toBe('newuser@test.com');
    });
});

describe('Finance - Chart of Accounts', () => {
    test('GET /api/v1/finance/accounts should list accounts', async () => {
        const res = await request(app)
            .get('/api/v1/finance/accounts')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('POST /api/v1/finance/accounts should create account', async () => {
        const res = await request(app)
            .post('/api/v1/finance/accounts')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                code: '1000',
                name: 'Test Asset Account',
                type: 'asset',
                group: 'current_asset'
            })
            .expect(201);
        
        expect(res.body.data.code).toBe('1000');
        expect(res.body.data.name).toBe('Test Asset Account');
    });
});

describe('Sales - Customers', () => {
    test('GET /api/v1/sales/customers should list customers', async () => {
        const res = await request(app)
            .get('/api/v1/sales/customers')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
    });

    test('POST /api/v1/sales/customers should create customer', async () => {
        const res = await request(app)
            .post('/api/v1/sales/customers')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                name: 'Test Customer',
                gstin: '29CCCCC0000C1Z5',
                email: 'customer@test.com',
                phone: '7777777777',
                address: 'Customer Address'
            })
            .expect(201);
        
        expect(res.body.data.name).toBe('Test Customer');
        expect(res.body.data.gstin).toBe('29CCCCC0000C1Z5');
    });
});

describe('Manufacturing - BOMs', () => {
    test('GET /api/v1/manufacturing/boms should list BOMs', async () => {
        const res = await request(app)
            .get('/api/v1/manufacturing/boms')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
    });
});

describe('Operations - Projects', () => {
    test('GET /api/v1/operations/projects should list projects', async () => {
        const res = await request(app)
            .get('/api/v1/operations/projects')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
    });
});

describe('Communication - Notifications', () => {
    test('GET /api/v1/communication/notifications should list notifications', async () => {
        const res = await request(app)
            .get('/api/v1/communication/notifications')
            .set('Authorization', `Bearer ${authToken}`)
            .expect(200);
        
        expect(Array.isArray(res.body.data)).toBe(true);
    });
});

describe('Vendor Portal', () => {
    test('GET /api/v1/vendor-portal/dashboard should return dashboard data', async () => {
        // Create vendor user first
        await pool.query(`
            INSERT INTO vendor_portal_users (org_id, vendor_id, email, password_hash, full_name, vendor_name, vendor_gstin, status)
            VALUES ($1, gen_random_uuid(), 'vendor@test.com', '$2a$10$test', 'Test Vendor', 'Test Vendor Co', '29VENDOR0001V1Z5', 'active')
        `, [testOrg.id]);

        const vendorToken = generateTestToken({
            userId: 'vendor-user-id',
            orgId: testOrg.id,
            sessionId: 'vendor-session-id',
            isVendor: true
        });

        const res = await request(app)
            .get('/api/v1/vendor-portal/dashboard')
            .set('Authorization', `Bearer ${vendorToken}`)
            .expect(200);
        
        expect(res.body.success).toBe(true);
        expect(res.body.data).toBeDefined();
    });
});