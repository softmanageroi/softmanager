/**
 * Redis Utility for BusinessOS
 * Handles token blacklisting, session storage, and caching
 * Falls back to in-memory storage when Redis is unavailable
 */

const Redis = require('ioredis');
require('dotenv').config();

// Redis connection
let redis = null;
let isRedisAvailable = false;

// In-memory fallbacks
const memoryBlacklist = new Map(); // jti -> expiry timestamp
const memorySessions = new Map(); // sid -> { data, expiry }
const memoryCache = new Map(); // key -> { value, expiry }
const memoryRateLimit = new Map(); // key -> { count, expiry }

function getRedisClient() {
    if (redis) {return redis;}
    
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    
    try {
        redis = new Redis(redisUrl, {
            maxRetriesPerRequest: 3,
            retryStrategy: (times) => {
                if (times > 3) {
                    console.warn('Redis connection failed after 3 retries, disabling Redis features');
                    isRedisAvailable = false;
                    return null; // Stop retrying
                }
                return Math.min(times * 200, 2000);
            },
            lazyConnect: true,
            enableReadyCheck: true,
            connectTimeout: 5000,
        });
        
        redis.on('connect', () => {
            isRedisAvailable = true;
            console.log('Redis connected');
        });
        
        redis.on('error', (err) => {
            isRedisAvailable = false;
            console.error('Redis error:', err.message);
        });
        
        redis.on('close', () => {
            isRedisAvailable = false;
            console.warn('Redis connection closed');
        });
        
        // Try to connect
        redis.connect().catch(err => {
            console.warn('Redis initial connection failed:', err.message);
            isRedisAvailable = false;
        });
        
    } catch (err) {
        console.warn('Redis initialization failed:', err.message);
        isRedisAvailable = false;
    }
    
    return redis;
}

// Cleanup expired entries from in-memory stores
function cleanupMemoryStores() {
    const now = Date.now();
    
    // Clean blacklist
    for (const [jti, expiry] of memoryBlacklist.entries()) {
        if (expiry < now) {memoryBlacklist.delete(jti);}
    }
    
    // Clean sessions
    for (const [sid, session] of memorySessions.entries()) {
        if (session.expiry < now) {memorySessions.delete(sid);}
    }
    
    // Clean cache
    for (const [key, entry] of memoryCache.entries()) {
        if (entry.expiry < now) {memoryCache.delete(key);}
    }
    
    // Clean rate limit
    for (const [key, entry] of memoryRateLimit.entries()) {
        if (entry.expiry < now) {memoryRateLimit.delete(key);}
    }
}

// Run cleanup every minute (skip in test environment)
let cleanupInterval = null;
if (process.env.NODE_ENV !== 'test') {
    cleanupInterval = setInterval(cleanupMemoryStores, 60000);
    // Prevent interval from keeping process alive
    cleanupInterval.unref();
}

/**
 * Token Blacklist using Redis
 * Stores revoked token JTIs with TTL matching token expiry
 * Falls back to in-memory storage when Redis is unavailable
 */
const TokenBlacklist = {
    /**
     * Add token to blacklist
     * @param {string} jti - Token JWT ID
     * @param {number} ttlSeconds - Time to live in seconds
     */
    async add(jti, ttlSeconds) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.setex(`blacklist:${jti}`, ttlSeconds, '1');
                return true;
            } catch (err) {
                console.error('Redis blacklist add error:', err.message);
            }
        }
        // In-memory fallback
        memoryBlacklist.set(jti, Date.now() + ttlSeconds * 1000);
        return true;
    },
    
    /**
     * Check if token is blacklisted
     * @param {string} jti - Token JWT ID
     * @returns {Promise<boolean>}
     */
    async has(jti) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                const result = await client.exists(`blacklist:${jti}`);
                return result === 1;
            } catch (err) {
                console.error('Redis blacklist check error:', err.message);
            }
        }
        // In-memory fallback
        const expiry = memoryBlacklist.get(jti);
        if (expiry && expiry > Date.now()) {return true;}
        if (expiry) {memoryBlacklist.delete(jti);} // Clean up expired
        return false;
    },
    
    /**
     * Remove token from blacklist (early expiry)
     * @param {string} jti - Token JWT ID
     */
    async remove(jti) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.del(`blacklist:${jti}`);
                return true;
            } catch (err) {
                console.error('Redis blacklist remove error:', err.message);
            }
        }
        // In-memory fallback
        memoryBlacklist.delete(jti);
        return true;
    }
};

/**
 * Session Store using Redis
 * For express-session with Redis backend
 * Falls back to in-memory storage when Redis is unavailable
 */
const SessionStore = {
    /**
     * Get session data
     * @param {string} sid - Session ID
     */
    async get(sid) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                const data = await client.get(`session:${sid}`);
                return data ? JSON.parse(data) : null;
            } catch (err) {
                console.error('Redis session get error:', err.message);
            }
        }
        // In-memory fallback
        const session = memorySessions.get(sid);
        if (session && session.expiry > Date.now()) {return session.data;}
        if (session) {memorySessions.delete(sid);} // Clean up expired
        return null;
    },
    
    /**
     * Set session data
     * @param {string} sid - Session ID
     * @param {Object} session - Session object
     * @param {number} ttlSeconds - TTL in seconds
     */
    async set(sid, session, ttlSeconds = 86400) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.setex(`session:${sid}`, ttlSeconds, JSON.stringify(session));
                return true;
            } catch (err) {
                console.error('Redis session set error:', err.message);
            }
        }
        // In-memory fallback
        memorySessions.set(sid, { data: session, expiry: Date.now() + ttlSeconds * 1000 });
        return true;
    },
    
    /**
     * Destroy session
     * @param {string} sid - Session ID
     */
    async destroy(sid) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.del(`session:${sid}`);
                return true;
            } catch (err) {
                console.error('Redis session destroy error:', err.message);
            }
        }
        // In-memory fallback
        memorySessions.delete(sid);
        return true;
    },
    
    /**
     * Touch session (extend TTL)
     * @param {string} sid - Session ID
     * @param {number} ttlSeconds - TTL in seconds
     */
    async touch(sid, ttlSeconds = 86400) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.expire(`session:${sid}`, ttlSeconds);
                return true;
            } catch (err) {
                console.error('Redis session touch error:', err.message);
            }
        }
        // In-memory fallback
        const session = memorySessions.get(sid);
        if (session) {
            session.expiry = Date.now() + ttlSeconds * 1000;
            return true;
        }
        return false;
    },
    
    /**
     * Alias for destroy (for compatibility)
     * @param {string} sid - Session ID
     */
    async delete(sid) {
        return this.destroy(sid);
    },
    
    /**
     * Alias for touch (for compatibility)
     * @param {string} sid - Session ID
     * @param {number} ttlSeconds - TTL in seconds
     */
    async refresh(sid, ttlSeconds = 86400) {
        return this.touch(sid, ttlSeconds);
    }
};

/**
 * Generic Cache with TTL
 * Falls back to in-memory storage when Redis is unavailable
 */
const Cache = {
    /**
     * Get cached value
     * @param {string} key - Cache key
     */
    async get(key) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                const data = await client.get(`cache:${key}`);
                return data ? JSON.parse(data) : null;
            } catch (err) {
                console.error('Redis cache get error:', err.message);
            }
        }
        // In-memory fallback
        const entry = memoryCache.get(key);
        if (entry && entry.expiry > Date.now()) {return entry.value;}
        if (entry) {memoryCache.delete(key);} // Clean up expired
        return null;
    },
    
    /**
     * Set cached value
     * @param {string} key - Cache key
     * @param {any} value - Value to cache
     * @param {number} ttlSeconds - TTL in seconds
     */
    async set(key, value, ttlSeconds = 300) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.setex(`cache:${key}`, ttlSeconds, JSON.stringify(value));
                return true;
            } catch (err) {
                console.error('Redis cache set error:', err.message);
            }
        }
        // In-memory fallback
        memoryCache.set(key, { value, expiry: Date.now() + ttlSeconds * 1000 });
        return true;
    },
    
    /**
     * Delete cached value
     * @param {string} key - Cache key
     */
    async del(key) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.del(`cache:${key}`);
                return true;
            } catch (err) {
                console.error('Redis cache del error:', err.message);
            }
        }
        // In-memory fallback
        memoryCache.delete(key);
        return true;
    },
    
    /**
     * Alias for del (for compatibility)
     * @param {string} key - Cache key
     */
    async delete(key) {
        return this.del(key);
    },
    
    /**
     * Check if key exists
     * @param {string} key - Cache key
     */
    async has(key) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                const result = await client.exists(`cache:${key}`);
                return result === 1;
            } catch (err) {
                console.error('Redis cache has error:', err.message);
            }
        }
        // In-memory fallback
        const entry = memoryCache.get(key);
        if (entry && entry.expiry > Date.now()) {return true;}
        if (entry) {memoryCache.delete(key);}
        return false;
    },
    
    /**
     * Delete multiple keys by pattern
     * @param {string} pattern - Key pattern (e.g., 'cache:user:*')
     */
    async delPattern(pattern) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                const keys = await client.keys(pattern);
                if (keys.length > 0) {
                    await client.del(...keys);
                }
                return true;
            } catch (err) {
                console.error('Redis cache delPattern error:', err.message);
            }
        }
        // In-memory fallback - simple pattern matching
        const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
        for (const key of memoryCache.keys()) {
            if (regex.test(key)) {memoryCache.delete(key);}
        }
        return true;
    }
};

/**
 * Rate limiting counters
 * Falls back to in-memory storage when Redis is unavailable
 */
const RateLimit = {
    /**
     * Check rate limit and increment
     * @param {string} key - Rate limit key
     * @param {number} limit - Maximum requests allowed
     * @param {number} windowMs - Window in milliseconds
     * @returns {Promise<{allowed: boolean, remaining: number, resetTime: number}>}
     */
    async check(key, limit, windowMs) {
        const client = getRedisClient();
        const windowSeconds = Math.ceil(windowMs / 1000);
        
        if (isRedisAvailable && client) {
            try {
                const redisKey = `ratelimit:${key}`;
                const count = await client.incr(redisKey);
                
                if (count === 1) {
                    await client.expire(redisKey, windowSeconds);
                }
                
                const ttl = await client.ttl(redisKey);
                const resetTime = Date.now() + (ttl > 0 ? ttl : windowSeconds) * 1000;
                
                return {
                    allowed: count <= limit,
                    remaining: Math.max(0, limit - count),
                    resetTime
                };
            } catch (err) {
                console.error('Redis rate limit error:', err.message);
            }
        }
        
        // In-memory fallback
        const now = Date.now();
        const entry = memoryRateLimit.get(key);
        
        if (!entry || entry.expiry < now) {
            // New window
            memoryRateLimit.set(key, { count: 1, expiry: now + windowMs });
            return {
                allowed: true,
                remaining: limit - 1,
                resetTime: now + windowMs
            };
        }
        
        entry.count++;
        const remaining = Math.max(0, limit - entry.count);
        return {
            allowed: entry.count <= limit,
            remaining,
            resetTime: entry.expiry
        };
    },
    
    /**
     * Get current count without incrementing
     * @param {string} key - Rate limit key
     */
    async get(key) {
        const client = getRedisClient();
        
        if (isRedisAvailable && client) {
            try {
                const count = await client.get(`ratelimit:${key}`);
                const ttl = await client.ttl(`ratelimit:${key}`);
                return { count: parseInt(count) || 0, ttl: ttl > 0 ? ttl : 0 };
            } catch (err) {
                console.error('Redis rate limit get error:', err.message);
            }
        }
        
        // In-memory fallback
        const now = Date.now();
        const entry = memoryRateLimit.get(key);
        if (entry && entry.expiry > now) {
            return { count: entry.count, ttl: Math.ceil((entry.expiry - now) / 1000) };
        }
        return { count: 0, ttl: 0 };
    },
    
    /**
     * Reset rate limit counter
     * @param {string} key - Rate limit key
     */
    async reset(key) {
        const client = getRedisClient();
        if (isRedisAvailable && client) {
            try {
                await client.del(`ratelimit:${key}`);
                return true;
            } catch (err) {
                console.error('Redis rate limit reset error:', err.message);
            }
        }
        // In-memory fallback
        memoryRateLimit.delete(key);
        return true;
    }
};

/**
 * Health check
 */
async function healthCheck() {
    const client = getRedisClient();
    if (!isRedisAvailable || !client) {return false;}
    
    try {
        const result = await client.ping();
        return result === 'PONG';
    } catch (err) {
        return false;
    }
}

/**
 * Graceful shutdown
 */
async function shutdown() {
    if (redis) {
        await redis.quit();
        redis = null;
        isRedisAvailable = false;
    }
}

module.exports = {
    getRedisClient,
    isRedisAvailable: () => isRedisAvailable,
    TokenBlacklist,
    SessionStore,
    Cache,
    RateLimit,
    healthCheck,
    shutdown
};