/**
 * Sidebar Component for BusinessOS
 * Collapsible navigation sidebar with module groups, search, and responsive behavior
 */

class Sidebar {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.modules = options.modules || this.getDefaultModules();
        this.currentModule = options.currentModule || null;
        this.currentRoute = options.currentRoute || '/';
        this.collapsed = options.collapsed || false;
        this.onModuleChange = options.onModuleChange || (() => {});
        this.onRouteChange = options.onRouteChange || (() => {});
        this.onToggle = options.onToggle || (() => {});
        this.user = options.user || null;
        this.organization = options.organization || null;
        
        this.init();
    }
    
    getDefaultModules() {
        return [
            {
                key: 'dashboard',
                label: 'Dashboard',
                icon: 'dashboard',
                route: '/dashboard',
                badge: null,
                children: []
            },
            {
                key: 'analytics',
                label: 'Analytics',
                icon: 'analytics',
                route: '/analytics',
                badge: null,
                children: [
                    { key: 'reports', label: 'Reports', route: '/analytics/reports' },
                    { key: 'dashboards', label: 'Custom Dashboards', route: '/analytics/dashboards' },
                    { key: 'kpis', label: 'KPIs', route: '/analytics/kpis' }
                ]
            },
            {
                key: 'procurement',
                label: 'Procurement',
                icon: 'procurement',
                route: '/procurement',
                badge: null,
                children: [
                    { key: 'purchase-indent', label: 'Purchase Indent', route: '/procurement/indent' },
                    { key: 'rfq', label: 'RFQ', route: '/procurement/rfq' },
                    { key: 'vendor-quotations', label: 'Vendor Quotations', route: '/procurement/quotations' },
                    { key: 'purchase-orders', label: 'Purchase Orders', route: '/procurement/orders' },
                    { key: 'purchase-approvals', label: 'Approvals', route: '/procurement/approvals' }
                ]
            },
            {
                key: 'inventory',
                label: 'Inventory',
                icon: 'inventory',
                route: '/inventory',
                badge: null,
                children: [
                    { key: 'stock-management', label: 'Stock Management', route: '/inventory/stock' },
                    { key: 'warehouse-management', label: 'Warehouses', route: '/inventory/warehouses' },
                    { key: 'grn', label: 'GRN', route: '/inventory/grn' },
                    { key: 'mrn', label: 'MRN', route: '/inventory/mrn' },
                    { key: 'material-issue', label: 'Material Issue', route: '/inventory/issue' },
                    { key: 'stock-transfer', label: 'Stock Transfer', route: '/inventory/transfer' },
                    { key: 'stock-ledger', label: 'Stock Ledger', route: '/inventory/ledger' }
                ]
            },
            {
                key: 'finance',
                label: 'Finance',
                icon: 'finance',
                route: '/finance',
                badge: null,
                children: [
                    { key: 'purchase-billing', label: 'Purchase Billing', route: '/finance/purchase-billing' },
                    { key: 'sales-billing', label: 'Sales Billing', route: '/finance/sales-billing' },
                    { key: 'expenses', label: 'Expenses', route: '/finance/expenses' },
                    { key: 'payments', label: 'Payments', route: '/finance/payments' },
                    { key: 'receivables', label: 'Receivables', route: '/finance/receivables' },
                    { key: 'payables', label: 'Payables', route: '/finance/payables' },
                    { key: 'vendor-ledger', label: 'Vendor Ledger', route: '/finance/vendor-ledger' }
                ]
            },
            {
                key: 'sales',
                label: 'Sales',
                icon: 'sales',
                route: '/sales',
                badge: null,
                children: [
                    { key: 'customers', label: 'Customers', route: '/sales/customers' },
                    { key: 'sales-orders', label: 'Sales Orders', route: '/sales/orders' },
                    { key: 'crm', label: 'CRM', route: '/sales/crm' }
                ]
            },
            {
                key: 'manufacturing',
                label: 'Manufacturing',
                icon: 'manufacturing',
                route: '/manufacturing',
                badge: null,
                children: [
                    { key: 'bom', label: 'Bill of Materials', route: '/manufacturing/bom' },
                    { key: 'production', label: 'Production', route: '/manufacturing/production' },
                    { key: 'quality-control', label: 'Quality Control', route: '/manufacturing/qc' },
                    { key: 'job-work', label: 'Job Work', route: '/manufacturing/job-work' }
                ]
            },
            {
                key: 'operations',
                label: 'Operations',
                icon: 'operations',
                route: '/operations',
                badge: null,
                children: [
                    { key: 'projects', label: 'Projects', route: '/operations/projects' },
                    { key: 'service-management', label: 'Service Management', route: '/operations/services' },
                    { key: 'amc', label: 'AMC', route: '/operations/amc' }
                ]
            },
            {
                key: 'administration',
                label: 'Administration',
                icon: 'administration',
                route: '/administration',
                badge: null,
                children: [
                    { key: 'employee-directory', label: 'Employee Directory', route: '/administration/employees' },
                    { key: 'live-monitoring', label: 'Live Monitoring', route: '/administration/monitoring' },
                    { key: 'user-management', label: 'User Management', route: '/administration/users' },
                    { key: 'roles-permissions', label: 'Roles & Permissions', route: '/administration/roles' },
                    { key: 'audit-logs', label: 'Audit Logs', route: '/administration/audit-logs' },
                    { key: 'branch-management', label: 'Branch Management', route: '/administration/branches' }
                ]
            },
            {
                key: 'communication',
                label: 'Communication',
                icon: 'communication',
                route: '/communication',
                badge: null,
                children: [
                    { key: 'whatsapp', label: 'WhatsApp Integration', route: '/communication/whatsapp' },
                    { key: 'notifications', label: 'Notifications', route: '/communication/notifications' }
                ]
            },
            {
                key: 'intelligence',
                label: 'Intelligence',
                icon: 'intelligence',
                route: '/intelligence',
                badge: null,
                children: [
                    { key: 'ai-assistant', label: 'AI Assistant', route: '/intelligence/ai' },
                    { key: 'reports', label: 'Reports', route: '/intelligence/reports' },
                    { key: 'analytics', label: 'Business Analytics', route: '/intelligence/analytics' }
                ]
            },
            {
                key: 'vendor-portal',
                label: 'Vendor Portal',
                icon: 'vendor-portal',
                route: '/vendor-portal',
                badge: null,
                children: [
                    { key: 'vendor-dashboard', label: 'Dashboard', route: '/vendor-portal/dashboard' },
                    { key: 'purchase-orders', label: 'Purchase Orders', route: '/vendor-portal/orders' },
                    { key: 'sales-records', label: 'Sales Records', route: '/vendor-portal/sales' },
                    { key: 'invoices', label: 'Invoices', route: '/vendor-portal/invoices' },
                    { key: 'payment-status', label: 'Payment Status', route: '/vendor-portal/payments' },
                    { key: 'vendor-ledger', label: 'Vendor Ledger', route: '/vendor-portal/ledger' },
                    { key: 'employee-management', label: 'Employee Management', route: '/vendor-portal/employees' },
                    { key: 'import-export', label: 'Excel Import/Export', route: '/vendor-portal/import-export' }
                ]
            }
        ];
    }
    
    init() {
        this.render();
        this.bindEvents();
        this.applyCollapsedState();
        this.handleResize();
        window.addEventListener('resize', () => this.handleResize());
    }
    
    render() {
        this.container.innerHTML = `
            <aside class="sidebar ${this.collapsed ? 'collapsed' : ''}" data-component="sidebar" role="navigation" aria-label="Main navigation">
                <div class="sidebar-header">
                    <div class="sidebar-brand">
                        <a href="/dashboard" class="brand-link" aria-label="BusinessOS Home">
                            <svg class="brand-icon" width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <rect width="32" height="32" rx="8" fill="currentColor"/>
                                <path d="M8 16L14 22L24 10" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                            <span class="brand-text">BusinessOS</span>
                        </a>
                    </div>
                    <button class="sidebar-toggle" type="button" aria-label="${this.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}" aria-expanded="${!this.collapsed}">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="${this.collapsed ? '9 18 15 12 9 6' : '15 18 9 12 15 6'}"></polyline>
                        </svg>
                    </button>
                </div>
                
                ${this.organization ? this.renderOrgInfo() : ''}
                
                <nav class="sidebar-nav" role="navigation" aria-label="Module navigation">
                    <div class="sidebar-search">
                        <svg class="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                        </svg>
                        <input type="search" class="sidebar-search-input" placeholder="Search modules..." aria-label="Search modules" autocomplete="off">
                        <div class="sidebar-search-results" hidden></div>
                    </div>
                    
                    <div class="sidebar-modules">
                        ${this.modules.map(module => this.renderModule(module)).join('')}
                    </div>
                </nav>
                
                <div class="sidebar-footer">
                    ${this.user ? this.renderUserMenu() : ''}
                    <div class="sidebar-links">
                        <a href="#/help" class="sidebar-link" target="_blank">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="10"></circle>
                                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                                <line x1="12" y1="17" x2="12.01" y2="17"></line>
                            </svg>
                            <span>Help</span>
                        </a>
                        <a href="#/shortcuts" class="sidebar-link">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                                <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M6 16h.01M10 16h.01M14 16h.01M18 16h.01"></path>
                            </svg>
                            <span>Shortcuts</span>
                        </a>
                        <a href="#/settings" class="sidebar-link">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="3"></circle>
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                            </svg>
                            <span>Settings</span>
                        </a>
                    </div>
                </div>
            </aside>
            
            <div class="sidebar-overlay" ${this.collapsed ? 'hidden' : ''} aria-hidden="true"></div>
        `;
        
        this.sidebar = this.container.querySelector('.sidebar');
        this.toggleBtn = this.container.querySelector('.sidebar-toggle');
        this.searchInput = this.container.querySelector('.sidebar-search-input');
        this.searchResults = this.container.querySelector('.sidebar-search-results');
        this.overlay = this.container.querySelector('.sidebar-overlay');
    }
    
    renderOrgInfo() {
        return `
            <div class="sidebar-org-info">
                <div class="org-avatar">
                    ${this.organization.logo_url ? 
                        `<img src="${this.organization.logo_url}" alt="${this.organization.name}" class="org-logo">` :
                        `<div class="org-placeholder">${this.organization.name?.charAt(0).toUpperCase() || 'B'}</div>`
                    }
                </div>
                <div class="org-details">
                    <h4 class="org-name">${this.organization.name}</h4>
                    ${this.organization.branch_name ? `<span class="org-branch">${this.organization.branch_name}</span>` : ''}
                </div>
                <button class="org-switcher" type="button" aria-label="Switch organization" aria-expanded="false">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                        <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                        <line x1="12" y1="22.08" x2="12" y2="12"></line>
                    </svg>
                </button>
            </div>
        `;
    }
    
    renderModule(module) {
        const isActive = this.currentModule === module.key || this.currentRoute.startsWith(module.route);
        const hasChildren = module.children && module.children.length > 0;
        const childActive = hasChildren && module.children.some(child => this.currentRoute === child.route);
        
        return `
            <div class="sidebar-module ${isActive ? 'active' : ''} ${hasChildren ? 'has-children' : ''}" data-module="${module.key}">
                <a href="${module.route}" class="sidebar-module-link ${hasChildren ? 'expandable' : ''}" 
                   data-module="${module.key}"
                   ${hasChildren ? 'aria-expanded="false" aria-controls="module-' + module.key + '-children"' : ''}>
                    <svg class="module-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        ${this.getModuleIcon(module.icon)}
                    </svg>
                    <span class="module-label">${module.label}</span>
                    ${module.badge ? `<span class="module-badge">${module.badge}</span>` : ''}
                    ${hasChildren ? `
                        <svg class="module-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="9 18 15 12 9 6"></polyline>
                        </svg>
                    ` : ''}
                </a>
                ${hasChildren ? `
                    <div class="sidebar-module-children" id="module-${module.key}-children" role="group" aria-label="${module.label} submenu" hidden>
                        ${module.children.map(child => `
                            <a href="${child.route}" class="sidebar-child-link ${this.currentRoute === child.route ? 'active' : ''}" 
                               data-module="${module.key}" data-child="${child.key}">
                                <span class="child-label">${child.label}</span>
                            </a>
                        `).join('')}
                    </div>
                ` : ''}
            </div>
        `;
    }
    
    getModuleIcon(key) {
        const icons = {
            dashboard: '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect>',
            analytics: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>',
            procurement: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
            inventory: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
            finance: '<line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>',
            sales: '<path d="M20 6L12 18L4 6"></path><path d="M12 18V6"></path>',
            manufacturing: '<rect x="2" y="3" width="20" height="14" rx="2"></rect><path d="M12 17v4"></path><path d="M8 21h8"></path>',
            operations: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>',
            administration: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
            communication: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>',
            intelligence: '<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z"></path><path d="M12 6v6l4 2"></path>',
            'vendor-portal': '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>'
        };
        return icons[key] || icons.dashboard;
    }
    
    renderUserMenu() {
        return `
            <div class="sidebar-user">
                <div class="user-avatar">
                    ${this.user.avatar_url ? 
                        `<img src="${this.user.avatar_url}" alt="${this.user.name}" class="user-img">` :
                        `<div class="user-placeholder">${this.getInitials(this.user.name)}</div>`
                    }
                    <span class="user-status ${this.user.status || 'offline'}" aria-label="${this.user.status || 'Offline'}"></span>
                </div>
                <div class="user-info">
                    <span class="user-name">${this.user.name}</span>
                    <span class="user-role">${this.user.role || 'User'}</span>
                </div>
                <button class="user-menu-toggle" type="button" aria-label="User menu" aria-expanded="false">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </button>
            </div>
        `;
    }
    
    getInitials(name) {
        return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    }
    
    bindEvents() {
        // Toggle sidebar
        this.toggleBtn.addEventListener('click', () => this.toggle());
        
        // Overlay click to close on mobile
        this.overlay.addEventListener('click', () => this.closeMobile());
        
        // Module expansion
        this.container.querySelectorAll('.sidebar-module-link.expandable').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                this.toggleModule(link.dataset.module);
            });
        });
        
        // Module navigation
        this.container.querySelectorAll('.sidebar-module-link:not(.expandable), .sidebar-child-link').forEach(link => {
            link.addEventListener('click', (e) => {
                // Allow default navigation for links
                this.setActiveModule(link.dataset.module, link.dataset.child);
            });
        });
        
        // Search
        this.searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        this.searchInput.addEventListener('focus', () => this.handleSearch(this.searchInput.value));
        
        document.addEventListener('click', (e) => {
            if (!this.searchInput.contains(e.target) && !this.searchResults.contains(e.target)) {
                this.hideSearchResults();
            }
        });
        
        // Keyboard navigation
        this.container.addEventListener('keydown', (e) => this.handleKeydown(e));
        
        // User menu toggle
        const userMenuToggle = this.container.querySelector('.user-menu-toggle');
        if (userMenuToggle) {
            userMenuToggle.addEventListener('click', () => this.toggleUserMenu());
        }
        
        // Org switcher
        const orgSwitcher = this.container.querySelector('.org-switcher');
        if (orgSwitcher) {
            orgSwitcher.addEventListener('click', () => this.toggleOrgSwitcher());
        }
    }
    
    toggle() {
        this.collapsed = !this.collapsed;
        this.applyCollapsedState();
        this.onToggle(this.collapsed);
        
        // Update toggle button
        this.toggleBtn.setAttribute('aria-expanded', !this.collapsed);
        this.toggleBtn.setAttribute('aria-label', this.collapsed ? 'Expand sidebar' : 'Collapse sidebar');
        this.toggleBtn.querySelector('svg polyline').setAttribute('points', this.collapsed ? '9 18 15 12 9 6' : '15 18 9 12 15 6');
    }
    
    applyCollapsedState() {
        this.sidebar.classList.toggle('collapsed', this.collapsed);
        this.overlay.hidden = this.collapsed || window.innerWidth >= 1024;
    }
    
    closeMobile() {
        if (window.innerWidth < 1024) {
            this.collapsed = true;
            this.applyCollapsedState();
        }
    }
    
    handleResize() {
        if (window.innerWidth < 1024) {
            this.sidebar.classList.add('mobile');
            if (!this.collapsed) {
                this.overlay.hidden = false;
            }
        } else {
            this.sidebar.classList.remove('mobile');
            this.overlay.hidden = true;
        }
    }
    
    toggleModule(moduleKey) {
        const moduleEl = this.container.querySelector(`.sidebar-module[data-module="${moduleKey}"]`);
        const childrenEl = this.container.querySelector(`#module-${moduleKey}-children`);
        const link = moduleEl.querySelector('.sidebar-module-link');
        
        if (!moduleEl || !childrenEl) return;
        
        const isExpanded = !childrenEl.hidden;
        childrenEl.hidden = isExpanded;
        link.setAttribute('aria-expanded', !isExpanded);
        moduleEl.classList.toggle('expanded', !isExpanded);
        
        // Update chevron
        const chevron = link.querySelector('.module-chevron polyline');
        if (chevron) {
            chevron.setAttribute('points', isExpanded ? '9 18 15 12 9 6' : '15 18 9 12 15 6');
        }
    }
    
    setActiveModule(moduleKey, childKey = null) {
        // Update active states
        this.container.querySelectorAll('.sidebar-module, .sidebar-child-link').forEach(el => {
            el.classList.remove('active');
        });
        
        const moduleEl = this.container.querySelector(`.sidebar-module[data-module="${moduleKey}"]`);
        if (moduleEl) {
            moduleEl.classList.add('active');
        }
        
        if (childKey) {
            const childEl = this.container.querySelector(`.sidebar-child-link[data-module="${moduleKey}"][data-child="${childKey}"]`);
            if (childEl) {
                childEl.classList.add('active');
            }
        }
        
        this.currentModule = moduleKey;
        this.onModuleChange(moduleKey, childKey);
    }
    
    handleSearch(query) {
        if (!query || query.length < 2) {
            this.hideSearchResults();
            return;
        }
        
        const results = this.searchModules(query);
        this.renderSearchResults(results);
        this.searchResults.hidden = results.length === 0;
    }
    
    searchModules(query) {
        const lowerQuery = query.toLowerCase();
        const results = [];
        
        this.modules.forEach(module => {
            if (module.label.toLowerCase().includes(lowerQuery)) {
                results.push({ type: 'module', module, label: module.label, route: module.route });
            }
            
            module.children?.forEach(child => {
                if (child.label.toLowerCase().includes(lowerQuery)) {
                    results.push({ type: 'child', module, child, label: `${module.label} > ${child.label}`, route: child.route });
                }
            });
        });
        
        return results.slice(0, 10);
    }
    
    renderSearchResults(results) {
        this.searchResults.innerHTML = results.map(result => `
            <a href="${result.route}" class="search-result-item" data-route="${result.route}">
                <span class="search-result-label">${this.highlightMatch(result.label, this.searchInput.value)}</span>
                <span class="search-result-type">${result.type === 'module' ? 'Module' : 'Page'}</span>
            </a>
        `).join('');
        
        this.searchResults.querySelectorAll('.search-result-item').forEach(item => {
            item.addEventListener('click', () => {
                this.hideSearchResults();
                this.searchInput.value = '';
            });
        });
    }
    
    highlightMatch(text, query) {
        if (!query) return text;
        const regex = new RegExp(`(${this.escapeRegex(query)})`, 'gi');
        return text.replace(regex, '<mark>$1</mark>');
    }
    
    escapeRegex(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    
    hideSearchResults() {
        this.searchResults.hidden = true;
    }
    
    handleKeydown(e) {
        // Escape to close mobile sidebar
        if (e.key === 'Escape' && window.innerWidth < 1024 && !this.collapsed) {
            this.closeMobile();
        }
        
        // Arrow key navigation in search results
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const items = this.searchResults.querySelectorAll('.search-result-item:not([hidden])');
            const active = this.searchResults.querySelector('.search-result-item.active');
            let index = active ? Array.from(items).indexOf(active) : -1;
            
            if (e.key === 'ArrowDown') {
                index = Math.min(index + 1, items.length - 1);
            } else {
                index = Math.max(index - 1, 0);
            }
            
            if (index >= 0) {
                items.forEach(item => item.classList.remove('active'));
                items[index].classList.add('active');
                items[index].scrollIntoView({ block: 'nearest' });
            }
        }
        
        // Enter to select search result
        if (e.key === 'Enter') {
            const active = this.searchResults.querySelector('.search-result-item.active');
            if (active) {
                active.click();
            }
        }
    }
    
    toggleUserMenu() {
        // This would typically open a dropdown - for now just emit event
        const toggle = this.container.querySelector('.user-menu-toggle');
        const expanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', !expanded);
        
        // Could dispatch custom event for user menu
        this.container.dispatchEvent(new CustomEvent('sidebar:usermenu', { detail: { open: !expanded } }));
    }
    
    toggleOrgSwitcher() {
        // Dispatch event for org switcher
        this.container.dispatchEvent(new CustomEvent('sidebar:orgswitcher', { detail: { open: true } }));
    }
    
    // Public methods
    setCollapsed(collapsed) {
        if (this.collapsed !== collapsed) {
            this.toggle();
        }
    }
    
    setCurrentRoute(route) {
        this.currentRoute = route;
        
        // Find matching module/child
        for (const module of this.modules) {
            if (route === module.route || route.startsWith(module.route + '/')) {
                let childKey = null;
                for (const child of module.children || []) {
                    if (route === child.route) {
                        childKey = child.key;
                        break;
                    }
                }
                this.setActiveModule(module.key, childKey);
                break;
            }
        }
    }
    
    setUser(user) {
        this.user = user;
        const userEl = this.container.querySelector('.sidebar-user');
        if (userEl) {
            userEl.outerHTML = this.renderUserMenu();
            this.bindEvents(); // Re-bind user menu events
        }
    }
    
    setOrganization(org) {
        this.organization = org;
        const orgEl = this.container.querySelector('.sidebar-org-info');
        if (orgEl) {
            orgEl.outerHTML = this.renderOrgInfo();
            this.bindEvents(); // Re-bind org switcher events
        }
    }
    
    updateModuleBadge(moduleKey, badge) {
        const module = this.modules.find(m => m.key === moduleKey);
        if (module) {
            module.badge = badge;
            const badgeEl = this.container.querySelector(`.sidebar-module[data-module="${moduleKey}"] .module-badge`);
            if (badgeEl) {
                if (badge) {
                    badgeEl.textContent = badge;
                    badgeEl.hidden = false;
                } else {
                    badgeEl.hidden = true;
                }
            }
        }
    }
    
    destroy() {
        window.removeEventListener('resize', this.handleResize);
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Sidebar;
}