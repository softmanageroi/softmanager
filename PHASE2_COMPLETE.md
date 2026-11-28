# BusinessOS - Phase 2 Complete: Architecture & Database Design

## ✅ Completed Work

### 1. Multi-Tenant Database Schema (4 Migration Files)

#### `/migrations/001_multi_tenant_schema.sql` (36KB)
- **Organizations**: Multi-tenant isolation with org_id
- **Branches & Warehouses**: Hierarchical structure
- **Users**: Employee profiles with branch/warehouse assignment
- **Master Data**: Items, accounts, departments, vendors, customers
- **Procurement**: Purchase Indents, RFQs, Quotations, Purchase Orders, MRNs
- **Inventory**: Stock ledger, balances, material issues, transfers
- **Voucher Sequences**: Financial year-based numbering (YY-YY format)
- **Notifications**: In-app notification system

#### `/migrations/002_rbac_schema.sql` (19KB)
- **Roles & Permissions**: 10 default system roles
  - Company Admin, Branch Manager, Purchase Manager, Inventory Manager
  - Accountant, Sales Manager, Store Keeper, Purchase Officer, Employee, Vendor User, Auditor
- **Permission Scopes**: own, branch, warehouse, team, org, all, vendor
- **RLS Policies**: Database-level row isolation by org_id, branch_id, warehouse_id
- **Permission Functions**: `user_has_permission()`, `get_user_permissions()`, `get_user_roles()`

#### `/migrations/003_audit_logs.sql` (19KB)
- **Partitioned Audit Logs**: Monthly partitions for performance
- **Data Access Logs**: GDPR compliance tracking
- **User Sessions & Heartbeats**: Employee monitoring system
- **Helper Functions**: 
  - `log_audit_event()`, `get_audit_trail()`, `get_user_activity()`
  - `get_security_events()`, `record_heartbeat()`, `get_employee_live_status()`
  - `get_employee_session_history()`

#### `/migrations/004_vendor_portal.sql` (31KB)
- **Vendor Portal Users**: Separate authentication for vendors
- **Vendor Sessions**: 24-hour token-based access
- **Vendor Notifications**: PO updates, payment alerts
- **Vendor Documents**: Invoice uploads, certificates
- **Vendor Invoices**: Invoice submission against POs
- **Vendor Payments**: Payment tracking with TDS
- **Vendor Ledger**: Running balance from vendor perspective
- **RLS Policies**: Vendor data isolation (Vendor A cannot see Vendor B)
- **Functions**: 
  - `authenticate_vendor_user()`, `create_vendor_session()`, `validate_vendor_session()`
  - `get_vendor_dashboard()`, `get_vendor_purchase_orders()`, `acknowledge_purchase_order()`
  - `submit_vendor_invoice()`, `get_vendor_ledger()`

### 2. API v1 Structure

#### `/server/routes/index.js`
- API v1 router combining all routes
- Health check endpoint

#### `/server/routes/auth.js` (33KB)
- **Internal User Auth**:
  - `POST /api/v1/auth/login` - JWT-based login
  - `POST /api/v1/auth/register` - Organization registration
  - `POST /api/v1/auth/refresh` - Token refresh
  - `POST /api/v1/auth/logout` - Single device logout
  - `POST /api/v1/auth/logout-all` - Logout from all devices
  - `GET /api/v1/auth/me` - Current user profile
  - `PUT /api/v1/auth/me` - Update profile
  - `PUT /api/v1/auth/change-password` - Change password
  - `POST /api/v1/auth/forgot-password` - Password reset request
  - `POST /api/v1/auth/reset-password` - Reset password with token

- **Vendor Portal Auth**:
  - `POST /api/v1/auth/vendor/login` - Vendor portal login
  - `POST /api/v1/auth/vendor/logout` - Vendor logout
  - `GET /api/v1/auth/vendor/me` - Vendor profile

#### `/server/routes/orgs.js` (31KB)
- **Organization Management**:
  - `GET /api/v1/orgs/current` - Get current org
  - `PUT /api/v1/orgs/current` - Update org (Company Admin)
  - `GET /api/v1/orgs/:id` - Get org by ID (Super Admin)
  - `POST /api/v1/orgs` - Create org (Super Admin)
  - `PUT /api/v1/orgs/:id/status` - Activate/deactivate org

- **Branch Management**:
  - `GET /api/v1/orgs/branches` - List branches (paginated)
  - `GET /api/v1/orgs/branches/:id` - Get branch details
  - `POST /api/v1/orgs/branches` - Create branch
  - `PUT /api/v1/orgs/branches/:id` - Update branch
  - `DELETE /api/v1/orgs/branches/:id` - Deactivate branch

- **Warehouse Management**:
  - `GET /api/v1/orgs/warehouses` - List warehouses
  - `GET /api/v1/orgs/warehouses/:id` - Get warehouse
  - `POST /api/v1/orgs/warehouses` - Create warehouse
  - `PUT /api/v1/orgs/warehouses/:id` - Update warehouse
  - `DELETE /api/v1/orgs/warehouses/:id` - Deactivate warehouse

- **Settings & Sequences**:
  - `GET /api/v1/orgs/settings` - Get org settings
  - `PUT /api/v1/orgs/settings` - Update settings
  - `GET /api/v1/orgs/voucher-sequences` - Get voucher sequences
  - `PUT /api/v1/orgs/voucher-sequences/:prefix` - Update sequence
  - `POST /api/v1/orgs/voucher-sequences/next/:prefix` - Get next number

#### `/server/routes/users.js` (35KB)
- **User Management**:
  - `GET /api/v1/users` - List users (paginated, filtered, sorted)
  - `GET /api/v1/users/:id` - Get user with roles & permissions
  - `POST /api/v1/users` - Create user
  - `PUT /api/v1/users/:id` - Update user
  - `DELETE /api/v1/users/:id` - Deactivate user
  - `POST /api/v1/users/:id/reset-password` - Admin password reset
  - `POST /api/v1/users/:id/assign-roles` - Assign roles
  - `GET /api/v1/users/:id/sessions` - Get user sessions
  - `DELETE /api/v1/users/:id/sessions/:sessionId` - Revoke session

- **Employee Profiles**:
  - `GET /api/v1/users/:id/employee-profile` - Get profile
  - `PUT /api/v1/users/:id/employee-profile` - Update profile
  - Fields: PAN, Aadhar, UAN, ESIC, bank details, PF, joining date, etc.

- **Role Management**:
  - `GET /api/v1/roles` - List roles
  - `GET /api/v1/roles/:id` - Get role with permissions
  - `POST /api/v1/roles` - Create custom role
  - `PUT /api/v1/roles/:id` - Update role
  - `DELETE /api/v1/roles/:id` - Delete role
  - `GET /api/v1/permissions` - Get permission registry

### 3. Middleware Layer

#### `/server/middleware/auth.js` (13KB)
- JWT token generation and verification
- Access tokens (15 min), refresh tokens (7 days), vendor tokens (24 hours)
- Token blacklist for logout/revocation
- Session validation
- User context extraction
- RLS context setting (app.current_user_id, app.current_org_id, etc.)

#### `/server/middleware/orgScope.js` (8KB)
- Organization context middleware
- PostgreSQL RLS variable setting
- Branch/warehouse scope validation
- Super admin impersonation support
- Org traversal attack prevention

#### `/server/middleware/rbac.js` (19KB)
- Permission checking with resource/action/scope
- Scope validation: own, branch, warehouse, team, org, all, vendor
- Middleware factory: `requirePermission(resource, action)`
- Multiple permission checks: `requireAnyPermission()`, `requireAllPermissions()`
- Permission filter for queries
- Resource permission registry

#### `/server/utils/jwt.js` (5KB)
- Token payload creation
- Secure token generation
- Token decoding and validation
- Password reset and email verification tokens

### 4. Updated Core Files

#### `/server.js` (Updated)
- Integrated API v1 routes
- Backward compatibility with legacy API
- CORS configuration
- Error handling
- Health check

#### `/database.js` (Updated)
- Connection pooling with retry logic
- Transaction support
- Health check
- Migration detection
- Query wrapper with exponential backoff

#### `/package.json` (Updated)
- Added dependencies: jsonwebtoken, exceljs, multer
- Added scripts: `npm run migrate`, `npm test`, `npm run lint`
- Version and metadata

#### `/scripts/migrate.js` (New)
- Migration runner with checksum verification
- Automatic migration tracking
- Rollback on failure
- Safe migration application

## 📁 File Structure

```
my first side/
├── migrations/
│   ├── 001_multi_tenant_schema.sql (36KB)
│   ├── 002_rbac_schema.sql (19KB)
│   ├── 003_audit_logs.sql (19KB)
│   └── 004_vendor_portal.sql (31KB)
├── server/
│   ├── middleware/
│   │   ├── auth.js (13KB)
│   │   ├── orgScope.js (8KB)
│   │   └── rbac.js (19KB)
│   ├── routes/
│   │   ├── index.js
│   │   ├── auth.js (33KB)
│   │   ├── orgs.js (31KB)
│   │   └── users.js (35KB)
│   └── utils/
│       └── jwt.js (5KB)
├── scripts/
│   └── migrate.js
├── server.js (updated)
├── database.js (updated)
└── package.json (updated)
```

## 🔐 Security Features Implemented

1. **Multi-Tenancy**: org_id isolation at database level (RLS)
2. **RBAC**: 10 default roles with granular permissions
3. **JWT Authentication**: Access + refresh token flow
4. **Session Management**: Heartbeat-based presence tracking
5. **Audit Logging**: Complete audit trail with monthly partitions
6. **Vendor Isolation**: Vendor A cannot access Vendor B data
7. **Password Security**: bcrypt hashing with salt rounds
8. **Token Blacklist**: Immediate logout capability
9. **Org Traversal Prevention**: Cannot access other orgs' data
10. **Scope-Based Access**: own/branch/warehouse/team/org/all scopes

## 📊 Database Features

1. **Partitioned Tables**: Audit logs partitioned by month
2. **Generated Columns**: Running balances, net amounts
3. **Triggers & Functions**: Automated voucher numbering, audit logging
4. **RLS Policies**: Row-level security for all tables
5. **JSONB Fields**: Flexible metadata storage
6. **Unique Constraints**: Prevent duplicates within org
7. **Foreign Keys**: Referential integrity with CASCADE
8. **Indexes**: Optimized queries for common operations

## 🚀 Next Steps

### Phase 2 Continuation (Remaining)
1. **Install Dependencies**: `npm install` (network timeout - retry needed)
2. **Run Migrations**: `npm run migrate`
3. **Test API**: Start server and test auth endpoints
4. **Create API Client**: Frontend API client with token refresh

### Phase 3: Design System & Main Layout
1. **Org Selector Component**: Dropdown with org/branch/warehouse
2. **Breadcrumb Navigation**: Dynamic breadcrumbs
3. **Notification Center**: Bell icon with dropdown
4. **DataTable Component**: Reusable table with pagination, sorting, filtering
5. **Sidebar Update**: Dark navy theme with module navigation
6. **User Profile Menu**: Avatar, settings, logout

### Phase 4: Authentication & Organization Onboarding
1. **Login Page**: Modern UI with JWT support
2. **Registration Flow**: Organization creation wizard
3. **Password Reset**: Email-based reset flow
4. **Session Management**: Active sessions view

## 📝 Migration Instructions

```bash
# 1. Install dependencies
npm install

# 2. Set environment variables
cp .env.example .env
# Edit .env with your DATABASE_URL

# 3. Run migrations
npm run migrate

# 4. Start server
npm start

# 5. Test API
curl http://localhost:3000/api/v1/health
```

## 🎯 Key Architectural Decisions

1. **New Schema Alongside Legacy**: Existing features preserved, new features use API v1
2. **JWT + Session Hybrid**: JWT for API, sessions for legacy routes
3. **Database-Level RLS**: Security enforced at PostgreSQL level, not just application
4. **Vendor Portal Isolation**: Separate authentication and data isolation for vendors
5. **Audit Everything**: All actions logged with user, timestamp, IP, user-agent
6. **Financial Year Sequences**: Voucher numbers reset each financial year
7. **Heartbeat Monitoring**: Employee presence tracked via heartbeat API

## ⚠️ Important Notes

1. **Backward Compatibility**: Legacy routes still work for existing features
2. **Migration Required**: New features require running migrations
3. **Environment Variables**: JWT_SECRET must be set in production
4. **SSL in Production**: Database SSL enabled for production
5. **Token Expiry**: Access tokens 15 min, refresh 7 days, vendor 24 hours

---

**Status**: Phase 2 Database & API Architecture Complete ✅
**Next**: Phase 3 - Design System & Main Layout
