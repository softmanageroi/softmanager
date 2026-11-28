/**
 * JWT Utility for BusinessOS
 * Handles access tokens, refresh tokens, and vendor portal tokens
 */

const crypto = require('crypto');
const { TokenBlacklist } = require('./redis');

// Token configuration
const ACCESS_TOKEN_EXPIRY = '15m';      // 15 minutes
const REFRESH_TOKEN_EXPIRY = '7d';      // 7 days
const VENDOR_TOKEN_EXPIRY = '24h';      // 24 hours for vendor portal
const TOKEN_ISSUER = 'businessos';
const TOKEN_AUDIENCE = 'businessos-api';

/**
 * Generate a secure random token
 */
function generateSecureToken(bytes = 32) {
    return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate access token payload
 */
function createAccessTokenPayload(user, org, roles, permissions) {
    const now = Math.floor(Date.now() / 1000);
    return {
        iss: TOKEN_ISSUER,
        aud: TOKEN_AUDIENCE,
        sub: user.id,
        type: 'access',
        iat: now,
        exp: now + 15 * 60, // 15 minutes
        jti: generateSecureToken(16),
        // User info
        userId: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        // Organization context
        orgId: org.id,
        orgName: org.name,
        branchId: user.branch_id,
        warehouseId: user.warehouse_id,
        // RBAC
        roles: roles.map(r => r.name),
        permissions: permissions.map(p => `${p.resource}:${p.action}:${p.scope}`),
        // Session
        sessionId: user.session_token
    };
}

/**
 * Generate refresh token payload
 */
function createRefreshTokenPayload(user, org) {
    const now = Math.floor(Date.now() / 1000);
    return {
        iss: TOKEN_ISSUER,
        aud: TOKEN_AUDIENCE,
        sub: user.id,
        type: 'refresh',
        iat: now,
        exp: now + 7 * 24 * 60 * 60, // 7 days
        jti: generateSecureToken(16),
        userId: user.id,
        orgId: org.id,
        sessionId: user.session_token
    };
}

/**
 * Generate vendor portal token payload
 */
function createVendorTokenPayload(vendorUser, vendor, org) {
    const now = Math.floor(Date.now() / 1000);
    return {
        iss: TOKEN_ISSUER,
        aud: 'businessos-vendor-portal',
        sub: vendorUser.id,
        type: 'vendor',
        iat: now,
        exp: now + 24 * 60 * 60, // 24 hours
        jti: generateSecureToken(16),
        vendorUserId: vendorUser.id,
        vendorId: vendor.id,
        vendorName: vendor.name,
        orgId: org.id,
        orgName: org.name,
        email: vendorUser.email,
        fullName: vendorUser.full_name
    };
}

/**
 * Verify token signature and expiry (using crypto.subtle for Web Crypto API compatibility)
 * In Node.js, we'll use the 'jsonwebtoken' package - this is a placeholder for the interface
 */
async function verifyToken(token, secret, options = {}) {
    // This will be implemented using jsonwebtoken package
    // Placeholder for the interface
    throw new Error('Use jsonwebtoken package for verification');
}

/**
 * Decode token without verification (for reading payload)
 */
function decodeToken(token) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) {return null;}
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
        return payload;
    } catch (e) {
        return null;
    }
}

/**
 * Check if token is expired
 */
function isTokenExpired(payload) {
    if (!payload || !payload.exp) {return true;}
    return Math.floor(Date.now() / 1000) >= payload.exp;
}

/**
 * Extract token from Authorization header
 */
function extractTokenFromHeader(authHeader) {
    if (!authHeader) {return null;}
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {return null;}
    if (!parts[1] || parts[1].trim() === '') {return null;}
    return parts[1];
}

/**
 * Token blacklist using Redis (falls back to in-memory if Redis unavailable)
 */
const memoryBlacklist = new Set();

async function blacklistToken(token) {
    const payload = decodeToken(token);
    if (!payload || !payload.jti) {return false;}
    
    const ttlSeconds = payload.exp - Math.floor(Date.now() / 1000);
    if (ttlSeconds <= 0) {return false;}
    
    // Try Redis first
    const redisResult = await TokenBlacklist.add(payload.jti, ttlSeconds);
    if (redisResult) {return true;}
    
    // Fallback to in-memory
    memoryBlacklist.add(payload.jti);
    setTimeout(() => memoryBlacklist.delete(payload.jti), ttlSeconds * 1000);
    return true;
}

async function isTokenBlacklisted(token) {
    const payload = decodeToken(token);
    if (!payload || !payload.jti) {return false;}
    
    // Check Redis first
    const redisResult = await TokenBlacklist.has(payload.jti);
    if (redisResult) {return true;}
    
    // Fallback to in-memory
    return memoryBlacklist.has(payload.jti);
}

/**
 * Generate password reset token
 */
function generatePasswordResetToken() {
    return {
        token: generateSecureToken(32),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000) // 1 hour
    };
}

/**
 * Generate email verification token
 */
function generateEmailVerificationToken() {
    return {
        token: generateSecureToken(32),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
    };
}

module.exports = {
    ACCESS_TOKEN_EXPIRY,
    REFRESH_TOKEN_EXPIRY,
    VENDOR_TOKEN_EXPIRY,
    TOKEN_ISSUER,
    TOKEN_AUDIENCE,
    generateSecureToken,
    createAccessTokenPayload,
    createRefreshTokenPayload,
    createVendorTokenPayload,
    verifyToken,
    decodeToken,
    isTokenExpired,
    extractTokenFromHeader,
    blacklistToken,
    isTokenBlacklisted,
    generatePasswordResetToken,
    generateEmailVerificationToken
};