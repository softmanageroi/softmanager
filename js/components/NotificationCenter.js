/**
 * Notification Center Component for BusinessOS
 * Real-time notifications with WebSocket support and in-app display
 */

class NotificationCenter {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.apiBase = options.apiBase || '/api/v1';
        this.wsUrl = options.wsUrl || this.getWebSocketUrl();
        this.onNotificationClick = options.onNotificationClick || (() => {});
        this.onActionClick = options.onActionClick || (() => {});
        
        this.notifications = [];
        this.unreadCount = 0;
        this.isOpen = false;
        this.ws = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 3000;
        
        this.init();
    }
    
    getWebSocketUrl() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${protocol}//${window.location.host}/ws/notifications`;
    }
    
    async init() {
        await this.fetchNotifications();
        this.render();
        this.bindEvents();
        this.connectWebSocket();
        this.startHeartbeat();
    }
    
    async fetchNotifications() {
        try {
            const response = await fetch(`${this.apiBase}/notifications?limit=50`, {
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    this.notifications = data.notifications || [];
                    this.unreadCount = this.notifications.filter(n => !n.is_read).length;
                }
            }
        } catch (err) {
            console.error('Failed to fetch notifications:', err);
        }
    }
    
    getAuthHeaders() {
        const token = localStorage.getItem('businessos_access_token');
        return {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` })
        };
    }
    
    connectWebSocket() {
        if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
            return;
        }
        
        try {
            const token = localStorage.getItem('businessos_access_token');
            const wsUrl = `${this.wsUrl}?token=${encodeURIComponent(token)}`;
            
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('Notification WebSocket connected');
                this.reconnectAttempts = 0;
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    this.handleWebSocketMessage(message);
                } catch (err) {
                    console.error('Failed to parse WS message:', err);
                }
            };
            
            this.ws.onclose = () => {
                console.log('Notification WebSocket disconnected');
                this.scheduleReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('Notification WebSocket error:', error);
            };
        } catch (err) {
            console.error('Failed to create WebSocket:', err);
            this.scheduleReconnect();
        }
    }
    
    scheduleReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
            console.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
            setTimeout(() => this.connectWebSocket(), delay);
        }
    }
    
    handleWebSocketMessage(message) {
        switch (message.type) {
            case 'notification':
                this.addNotification(message.data);
                break;
            case 'unread_count':
                this.unreadCount = message.count;
                this.updateBadge();
                break;
            case 'notification_read':
                this.markAsRead(message.notificationId);
                break;
            case 'notification_deleted':
                this.removeNotification(message.notificationId);
                break;
            case 'pong':
                // Heartbeat response
                break;
        }
    }
    
    addNotification(notification) {
        // Check if already exists
        const exists = this.notifications.some(n => n.id === notification.id);
        if (exists) return;
        
        this.notifications.unshift(notification);
        if (!notification.is_read) {
            this.unreadCount++;
        }
        this.updateBadge();
        this.renderList();
        this.showToast(notification);
    }
    
    markAsRead(notificationId) {
        const notification = this.notifications.find(n => n.id === notificationId);
        if (notification && !notification.is_read) {
            notification.is_read = true;
            this.unreadCount = Math.max(0, this.unreadCount - 1);
            this.updateBadge();
            this.renderList();
        }
    }
    
    removeNotification(notificationId) {
        const index = this.notifications.findIndex(n => n.id === notificationId);
        if (index !== -1) {
            const wasUnread = !this.notifications[index].is_read;
            this.notifications.splice(index, 1);
            if (wasUnread) {
                this.unreadCount = Math.max(0, this.unreadCount - 1);
            }
            this.updateBadge();
            this.renderList();
        }
    }
    
    async markAllAsRead() {
        try {
            const response = await fetch(`${this.apiBase}/notifications/read-all`, {
                method: 'POST',
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                this.notifications.forEach(n => n.is_read = true);
                this.unreadCount = 0;
                this.updateBadge();
                this.renderList();
            }
        } catch (err) {
            console.error('Failed to mark all as read:', err);
        }
    }
    
    async markAsReadApi(notificationId) {
        try {
            const response = await fetch(`${this.apiBase}/notifications/${notificationId}/read`, {
                method: 'POST',
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                this.markAsRead(notificationId);
            }
        } catch (err) {
            console.error('Failed to mark as read:', err);
        }
    }
    
    showToast(notification) {
        // Create toast notification
        const toast = document.createElement('div');
        toast.className = `notification-toast ${notification.priority > 0 ? 'high-priority' : ''}`;
        toast.innerHTML = `
            <div class="toast-icon">${this.getTypeIcon(notification.type)}</div>
            <div class="toast-content">
                <div class="toast-title">${notification.title}</div>
                <div class="toast-message">${notification.message}</div>
            </div>
            <button class="toast-close" aria-label="Dismiss">&times;</button>
        `;
        
        // Add to toast container
        let toastContainer = document.querySelector('.notification-toast-container');
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.className = 'notification-toast-container';
            document.body.appendChild(toastContainer);
        }
        
        toastContainer.appendChild(toast);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 300);
        }, 5000);
        
        // Click to navigate
        toast.addEventListener('click', (e) => {
            if (!e.target.classList.contains('toast-close')) {
                this.handleNotificationClick(notification);
            }
        });
        
        // Close button
        toast.querySelector('.toast-close').addEventListener('click', (e) => {
            e.stopPropagation();
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 300);
        });
    }
    
    getTypeIcon(type) {
        const icons = {
            info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
            success: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
            warning: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
            error: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
            approval_required: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>'
        };
        return icons[type] || icons.info;
    }
    
    render() {
        this.container.innerHTML = `
            <div class="notification-center" data-component="notification-center">
                <button class="notification-trigger" type="button" aria-expanded="false" aria-haspopup="dialog" aria-label="Notifications">
                    <svg class="notification-bell" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                    </svg>
                    ${this.unreadCount > 0 ? `<span class="notification-badge">${this.unreadCount > 99 ? '99+' : this.unreadCount}</span>` : ''}
                </button>
                
                <div class="notification-dropdown" role="dialog" aria-label="Notifications" hidden>
                    <div class="notification-header">
                        <h3 class="notification-title">Notifications</h3>
                        <div class="notification-header-actions">
                            ${this.unreadCount > 0 ? `
                                <button class="btn btn-text btn-sm mark-all-read" type="button">Mark all read</button>
                            ` : ''}
                        </div>
                    </div>
                    
                    <div class="notification-tabs" role="tablist">
                        <button class="notification-tab active" role="tab" data-tab="all" aria-selected="true">All</button>
                        <button class="notification-tab" role="tab" data-tab="unread" aria-selected="false">Unread</button>
                    </div>
                    
                    <div class="notification-list" role="listbox">
                        ${this.renderNotifications()}
                    </div>
                    
                    <div class="notification-footer">
                        <a href="#/notifications" class="notification-view-all">View all notifications</a>
                    </div>
                </div>
            </div>
        `;
        
        this.dropdown = this.container.querySelector('.notification-dropdown');
        this.trigger = this.container.querySelector('.notification-trigger');
        this.list = this.container.querySelector('.notification-list');
    }
    
    renderNotifications(filter = 'all') {
        let filtered = this.notifications;
        if (filter === 'unread') {
            filtered = this.notifications.filter(n => !n.is_read);
        }
        
        if (filtered.length === 0) {
            return `
                <div class="notification-empty">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                    </svg>
                    <p>${filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}</p>
                </div>
            `;
        }
        
        return filtered.map(n => `
            <div class="notification-item ${!n.is_read ? 'unread' : ''}" 
                 data-id="${n.id}" 
                 role="option"
                 tabindex="0">
                <div class="notification-icon ${n.type}">
                    ${this.getTypeIcon(n.type)}
                </div>
                <div class="notification-content">
                    <div class="notification-title-row">
                        <h4 class="notification-title">${n.title}</h4>
                        <time class="notification-time" datetime="${n.created_at}">${this.formatTime(n.created_at)}</time>
                    </div>
                    <p class="notification-message">${n.message}</p>
                    ${n.action_url ? `
                        <button class="notification-action btn btn-text btn-sm" data-action="${n.action_url}">
                            ${n.action_label || 'View'}
                        </button>
                    ` : ''}
                </div>
                ${!n.is_read ? '<div class="notification-unread-dot"></div>' : ''}
            </div>
        `).join('');
    }
    
    renderList(filter = 'all') {
        if (this.list) {
            this.list.innerHTML = this.renderNotifications(filter);
            this.bindListEvents();
        }
    }
    
    bindEvents() {
        // Toggle dropdown
        this.trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleDropdown();
        });
        
        // Tab switching
        this.container.querySelectorAll('.notification-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                this.switchTab(tab.dataset.tab);
            });
        });
        
        // Mark all read
        const markAllRead = this.container.querySelector('.mark-all-read');
        if (markAllRead) {
            markAllRead.addEventListener('click', () => this.markAllAsRead());
        }
        
        // Close on outside click
        document.addEventListener('click', (e) => {
            if (!this.container.contains(e.target)) {
                this.closeDropdown();
            }
        });
        
        // Keyboard navigation
        this.container.addEventListener('keydown', (e) => this.handleKeydown(e));
    }
    
    bindListEvents() {
        // Notification item click
        this.list.querySelectorAll('.notification-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (!e.target.classList.contains('notification-action')) {
                    const id = item.dataset.id;
                    this.handleNotificationClick(this.notifications.find(n => n.id === id));
                }
            });
            
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    item.click();
                }
            });
        });
        
        // Action button click
        this.list.querySelectorAll('.notification-action').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const action = btn.dataset.action;
                this.onActionClick(action);
                this.closeDropdown();
            });
        });
    }
    
    toggleDropdown() {
        const isOpen = !this.dropdown.hidden;
        this.dropdown.hidden = isOpen;
        this.trigger.setAttribute('aria-expanded', !isOpen);
        this.isOpen = !isOpen;
        
        if (!isOpen) {
            // Focus first tab
            this.container.querySelector('.notification-tab')?.focus();
        }
    }
    
    closeDropdown() {
        this.dropdown.hidden = true;
        this.trigger.setAttribute('aria-expanded', 'false');
        this.isOpen = false;
    }
    
    switchTab(tabName) {
        this.container.querySelectorAll('.notification-tab').forEach(tab => {
            const isActive = tab.dataset.tab === tabName;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', isActive);
        });
        
        this.renderList(tabName);
    }
    
    handleNotificationClick(notification) {
        if (!notification) return;
        
        // Mark as read if unread
        if (!notification.is_read) {
            this.markAsReadApi(notification.id);
        }
        
        // Navigate if action URL exists
        if (notification.action_url) {
            this.onNotificationClick(notification.action_url);
        }
        
        this.closeDropdown();
    }
    
    updateBadge() {
        const badge = this.trigger.querySelector('.notification-badge');
        if (this.unreadCount > 0) {
            if (badge) {
                badge.textContent = this.unreadCount > 99 ? '99+' : this.unreadCount;
            } else {
                const newBadge = document.createElement('span');
                newBadge.className = 'notification-badge';
                newBadge.textContent = this.unreadCount > 99 ? '99+' : this.unreadCount;
                this.trigger.appendChild(newBadge);
            }
        } else if (badge) {
            badge.remove();
        }
    }
    
    formatTime(dateString) {
        const date = new Date(dateString);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return 'Just now';
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
        if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
        
        return date.toLocaleDateString();
    }
    
    handleKeydown(e) {
        if (e.key === 'Escape') {
            this.closeDropdown();
        }
    }
    
    startHeartbeat() {
        // Send heartbeat every 30 seconds to keep WS alive
        this.heartbeatInterval = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 30000);
    }
    
    destroy() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
        }
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = NotificationCenter;
}