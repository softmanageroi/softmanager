/**
 * User Profile Menu Component for BusinessOS
 * Dropdown menu with user profile, settings, organization switching, and logout
 */

class UserProfileMenu {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.user = options.user || null;
        this.organizations = options.organizations || [];
        this.currentOrg = options.currentOrg || null;
        this.onProfileClick = options.onProfileClick || (() => {});
        this.onSettingsClick = options.onSettingsClick || (() => {});
        this.onOrgSwitch = options.onOrgSwitch || (() => {});
        this.onLogout = options.onLogout || (() => {});
        this.onHelpClick = options.onHelpClick || (() => {});
        this.onShortcutsClick = options.onShortcutsClick || (() => {});
        this.apiBase = options.apiBase || '/api/v1';
        
        this.isOpen = false;
        this.dropdown = null;
        this.trigger = null;
        
        this.init();
    }
    
    init() {
        this.render();
        this.bindEvents();
    }
    
    render() {
        this.container.innerHTML = `
            <div class="user-profile-menu" data-component="user-profile-menu">
                <button class="user-profile-trigger" type="button" aria-expanded="false" aria-haspopup="menu" aria-label="User menu">
                    <div class="trigger-avatar">
                        ${this.user?.avatar_url ? 
                            `<img src="${this.user.avatar_url}" alt="${this.user.name}" class="avatar-img">` :
                            `<div class="avatar-placeholder">${this.getInitials(this.user?.name || 'User')}</div>`
                        }
                        <span class="trigger-status ${this.user?.status || 'offline'}" aria-label="${this.user?.status || 'Offline'}"></span>
                    </div>
                    <div class="trigger-info">
                        <span class="trigger-name">${this.user?.name || 'User'}</span>
                        <span class="trigger-role">${this.user?.role || 'User'}</span>
                    </div>
                    <svg class="trigger-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </button>
                
                <div class="user-profile-dropdown" role="menu" aria-label="User menu" hidden>
                    <div class="dropdown-header">
                        <div class="header-avatar">
                            ${this.user?.avatar_url ? 
                                `<img src="${this.user.avatar_url}" alt="${this.user.name}" class="avatar-img">` :
                                `<div class="avatar-placeholder large">${this.getInitials(this.user?.name || 'User')}</div>`
                            }
                        </div>
                        <div class="header-info">
                            <h4 class="header-name">${this.user?.name || 'User'}</h4>
                            <p class="header-email">${this.user?.email || ''}</p>
                            <span class="header-role">${this.user?.role || 'User'}</span>
                        </div>
                    </div>
                    
                    <div class="dropdown-divider"></div>
                    
                    ${this.organizations.length > 1 ? this.renderOrgSection() : ''}
                    
                    <div class="dropdown-section">
                        <button class="dropdown-item" type="button" role="menuitem" data-action="profile">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                <circle cx="12" cy="7" r="4"></circle>
                            </svg>
                            <span>My Profile</span>
                            <kbd class="shortcut">⌘P</kbd>
                        </button>
                        <button class="dropdown-item" type="button" role="menuitem" data-action="settings">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="3"></circle>
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                            </svg>
                            <span>Settings</span>
                            <kbd class="shortcut">⌘,</kbd>
                        </button>
                    </div>
                    
                    <div class="dropdown-divider"></div>
                    
                    <div class="dropdown-section">
                        <button class="dropdown-item" type="button" role="menuitem" data-action="help">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="10"></circle>
                                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                                <line x1="12" y1="17" x2="12.01" y2="17"></line>
                            </svg>
                            <span>Help & Documentation</span>
                            <kbd class="shortcut">F1</kbd>
                        </button>
                        <button class="dropdown-item" type="button" role="menuitem" data-action="shortcuts">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                                <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M6 16h.01M10 16h.01M14 16h.01M18 16h.01"></path>
                            </svg>
                            <span>Keyboard Shortcuts</span>
                            <kbd class="shortcut">⌘/</kbd>
                        </button>
                        <button class="dropdown-item" type="button" role="menuitem" data-action="feedback">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                            </svg>
                            <span>Send Feedback</span>
                        </button>
                    </div>
                    
                    <div class="dropdown-divider"></div>
                    
                    <div class="dropdown-section dropdown-danger">
                        <button class="dropdown-item danger" type="button" role="menuitem" data-action="logout">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                                <polyline points="16 17 21 12 16 7"></polyline>
                                <line x1="21" y1="12" x2="9" y2="12"></line>
                            </svg>
                            <span>Sign Out</span>
                        </button>
                    </div>
                    
                    <div class="dropdown-footer">
                        <span class="app-version">BusinessOS v1.0.0</span>
                    </div>
                </div>
            </div>
        `;
        
        this.trigger = this.container.querySelector('.user-profile-trigger');
        this.dropdown = this.container.querySelector('.user-profile-dropdown');
    }
    
    renderOrgSection() {
        return `
            <div class="dropdown-section dropdown-org-section">
                <div class="dropdown-section-label">Organization</div>
                <div class="current-org">
                    ${this.currentOrg?.logo_url ? 
                        `<img src="${this.currentOrg.logo_url}" alt="${this.currentOrg.name}" class="org-logo-sm">` :
                        `<div class="org-placeholder-sm">${this.currentOrg?.name?.charAt(0).toUpperCase() || 'B'}</div>`
                    }
                    <div class="current-org-info">
                        <span class="current-org-name">${this.currentOrg?.name || 'Select Organization'}</span>
                        ${this.currentOrg?.branch_name ? `<span class="current-org-branch">${this.currentOrg.branch_name}</span>` : ''}
                    </div>
                    <svg class="org-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="9 18 15 12 9 6"></polyline>
                    </svg>
                </div>
                <div class="org-switcher-dropdown" hidden>
                    ${this.organizations.map(org => `
                        <button class="org-switcher-item ${org.id === this.currentOrg?.id ? 'active' : ''}" 
                                type="button" role="menuitem" data-org-id="${org.id}">
                            ${org.logo_url ? 
                                `<img src="${org.logo_url}" alt="${org.name}" class="org-logo-sm">` :
                                `<div class="org-placeholder-sm">${org.name?.charAt(0).toUpperCase() || 'B'}</div>`
                            }
                            <div class="org-switcher-info">
                                <span class="org-switcher-name">${org.name}</span>
                                ${org.branch_name ? `<span class="org-switcher-branch">${org.branch_name}</span>` : ''}
                            </div>
                            ${org.id === this.currentOrg?.id ? `
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="20 6 9 17 4 12"></polyline>
                                </svg>
                            ` : ''}
                        </button>
                    `).join('')}
                    <div class="org-switcher-divider"></div>
                    <button class="org-switcher-item org-switcher-add" type="button" role="menuitem" data-action="add-org">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                        </svg>
                        <span>Add Organization</span>
                    </button>
                </div>
            </div>
        `;
    }
    
    getInitials(name) {
        return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    }
    
    bindEvents() {
        // Toggle dropdown
        this.trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggle();
        });
        
        // Dropdown item clicks
        this.dropdown.addEventListener('click', (e) => {
            const item = e.target.closest('[data-action]');
            if (item) {
                e.preventDefault();
                e.stopPropagation();
                this.handleAction(item.dataset.action, item);
            }
            
            const orgItem = e.target.closest('[data-org-id]');
            if (orgItem) {
                e.preventDefault();
                e.stopPropagation();
                this.handleOrgSwitch(orgItem.dataset.orgId);
            }
        });
        
        // Current org click to open switcher
        const currentOrg = this.dropdown.querySelector('.current-org');
        if (currentOrg) {
            currentOrg.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleOrgSwitcher();
            });
        }
        
        // Close on outside click
        document.addEventListener('click', (e) => {
            if (!this.container.contains(e.target)) {
                this.close();
            }
        });
        
        // Keyboard navigation
        this.container.addEventListener('keydown', (e) => this.handleKeydown(e));
        
        // Trap focus within dropdown when open
        this.dropdown.addEventListener('keydown', (e) => this.trapFocus(e));
    }
    
    toggle() {
        this.isOpen = !this.isOpen;
        this.dropdown.hidden = !this.isOpen;
        this.trigger.setAttribute('aria-expanded', this.isOpen);
        
        if (this.isOpen) {
            // Focus first menu item
            const firstItem = this.dropdown.querySelector('[role="menuitem"]');
            firstItem?.focus();
            
            // Close org switcher if open
            this.closeOrgSwitcher();
        }
    }
    
    close() {
        this.isOpen = false;
        this.dropdown.hidden = true;
        this.trigger.setAttribute('aria-expanded', 'false');
        this.closeOrgSwitcher();
    }
    
    toggleOrgSwitcher() {
        const switcher = this.dropdown.querySelector('.org-switcher-dropdown');
        const chevron = this.dropdown.querySelector('.org-chevron');
        
        if (switcher) {
            const isOpen = !switcher.hidden;
            switcher.hidden = isOpen;
            chevron?.style.transform = isOpen ? '' : 'rotate(180deg)';
            
            if (!isOpen) {
                // Focus first org item
                const firstOrg = switcher.querySelector('.org-switcher-item');
                firstOrg?.focus();
            }
        }
    }
    
    closeOrgSwitcher() {
        const switcher = this.dropdown.querySelector('.org-switcher-dropdown');
        const chevron = this.dropdown.querySelector('.org-chevron');
        if (switcher && !switcher.hidden) {
            switcher.hidden = true;
            chevron?.style.transform = '';
        }
    }
    
    handleAction(action, item) {
        switch (action) {
            case 'profile':
                this.onProfileClick();
                break;
            case 'settings':
                this.onSettingsClick();
                break;
            case 'help':
                this.onHelpClick();
                break;
            case 'shortcuts':
                this.onShortcutsClick();
                break;
            case 'feedback':
                this.openFeedback();
                break;
            case 'logout':
                this.confirmLogout();
                break;
            case 'add-org':
                this.openAddOrg();
                break;
        }
        
        this.close();
    }
    
    handleOrgSwitch(orgId) {
        const org = this.organizations.find(o => o.id === orgId);
        if (org && org.id !== this.currentOrg?.id) {
            this.onOrgSwitch(org);
            this.close();
        } else {
            this.closeOrgSwitcher();
        }
    }
    
    openFeedback() {
        // Open feedback modal or navigate to feedback page
        window.open('/feedback', '_blank');
    }
    
    confirmLogout() {
        if (confirm('Are you sure you want to sign out?')) {
            this.onLogout();
        }
    }
    
    openAddOrg() {
        // Navigate to add organization page
        window.location.href = '/organizations/new';
    }
    
    handleKeydown(e) {
        if (e.key === 'Escape') {
            this.close();
        }
        
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            this.navigateMenu(e.key === 'ArrowDown' ? 1 : -1);
        }
        
        if (e.key === 'Enter' || e.key === ' ') {
            const active = this.dropdown.querySelector('[role="menuitem"]:focus, .org-switcher-item:focus');
            if (active) {
                e.preventDefault();
                active.click();
            }
        }
        
        if (e.key === 'Tab') {
            // Let browser handle tab, but close org switcher
            this.closeOrgSwitcher();
        }
    }
    
    navigateMenu(direction) {
        const switcher = this.dropdown.querySelector('.org-switcher-dropdown');
        const isSwitcherOpen = switcher && !switcher.hidden;
        
        if (isSwitcherOpen) {
            const items = switcher.querySelectorAll('.org-switcher-item:not([hidden])');
            const active = switcher.querySelector('.org-switcher-item:focus');
            let index = active ? Array.from(items).indexOf(active) : -1;
            index = (index + direction + items.length) % items.length;
            items[index]?.focus();
        } else {
            const items = this.dropdown.querySelectorAll('[role="menuitem"]:not([hidden])');
            const active = this.dropdown.querySelector('[role="menuitem"]:focus');
            let index = active ? Array.from(items).indexOf(active) : -1;
            index = (index + direction + items.length) % items.length;
            items[index]?.focus();
        }
    }
    
    trapFocus(e) {
        if (e.key !== 'Tab') return;
        
        const focusableElements = this.dropdown.querySelectorAll(
            'button[role="menuitem"], .org-switcher-item, .current-org'
        );
        
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        
        if (e.shiftKey && document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
        } else if (!e.shiftKey && document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
        }
    }
    
    // Public methods
    setUser(user) {
        this.user = user;
        this.render();
        this.bindEvents();
    }
    
    setOrganizations(orgs, currentOrg) {
        this.organizations = orgs;
        this.currentOrg = currentOrg;
        this.render();
        this.bindEvents();
    }
    
    setCurrentOrg(org) {
        this.currentOrg = org;
        this.render();
        this.bindEvents();
    }
    
    updateStatus(status) {
        if (this.user) {
            this.user.status = status;
            const statusEl = this.container.querySelector('.trigger-status, .header-status');
            if (statusEl) {
                statusEl.className = `trigger-status ${status}`;
                statusEl.setAttribute('aria-label', status);
            }
        }
    }
    
    destroy() {
        // Clean up if needed
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = UserProfileMenu;
}