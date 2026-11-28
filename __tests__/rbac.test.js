/**
 * Tests for RBAC Middleware
 */

const { PermissionResult } = require('../server/middleware/rbac.js');

describe('RBAC PermissionResult', () => {
    test('allow creates allowed result with scope', () => {
        const result = PermissionResult.allow('all');
        expect(result.allowed).toBe(true);
        expect(result.reason).toBeNull();
        expect(result.scope).toBe('all');
    });

    test('allow defaults to all scope', () => {
        const result = PermissionResult.allow();
        expect(result.scope).toBe('all');
    });

    test('deny creates denied result with reason', () => {
        const result = PermissionResult.deny('Insufficient permissions');
        expect(result.allowed).toBe(false);
        expect(result.reason).toBe('Insufficient permissions');
        expect(result.scope).toBeNull();
    });
});

describe('RBAC Permission Helpers', () => {
    const { perm, ResourcePermissions } = require('../server/middleware/rbac.js');

    test('perm creates resource:action string', () => {
        expect(perm('purchase_order', 'create')).toBe('purchase_order:create');
        expect(perm('item', 'read')).toBe('item:read');
    });

    test('ResourcePermissions has all expected modules', () => {
        expect(ResourcePermissions.purchaseOrder).toBeDefined();
        expect(ResourcePermissions.purchaseIndent).toBeDefined();
        expect(ResourcePermissions.rfq).toBeDefined();
        expect(ResourcePermissions.vendorQuotation).toBeDefined();
        expect(ResourcePermissions.mrn).toBeDefined();
        expect(ResourcePermissions.stock).toBeDefined();
        expect(ResourcePermissions.warehouse).toBeDefined();
        expect(ResourcePermissions.voucher).toBeDefined();
        expect(ResourcePermissions.payment).toBeDefined();
        expect(ResourcePermissions.receipt).toBeDefined();
        expect(ResourcePermissions.expense).toBeDefined();
        expect(ResourcePermissions.item).toBeDefined();
        expect(ResourcePermissions.account).toBeDefined();
        expect(ResourcePermissions.user).toBeDefined();
        expect(ResourcePermissions.role).toBeDefined();
        expect(ResourcePermissions.organization).toBeDefined();
        expect(ResourcePermissions.vendorPortal).toBeDefined();
        expect(ResourcePermissions.report).toBeDefined();
        expect(ResourcePermissions.audit).toBeDefined();
    });

    test('ResourcePermissions has expected actions', () => {
        expect(ResourcePermissions.purchaseOrder.create).toBe('purchase_order:create');
        expect(ResourcePermissions.purchaseOrder.read).toBe('purchase_order:read');
        expect(ResourcePermissions.purchaseOrder.update).toBe('purchase_order:update');
        expect(ResourcePermissions.purchaseOrder.delete).toBe('purchase_order:delete');
        expect(ResourcePermissions.purchaseOrder.approve).toBe('purchase_order:approve');
    });
});