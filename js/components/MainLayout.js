/**
 * MainLayout Component for BusinessOS
 * Complete application layout with sidebar, header, breadcrumb, notification center, and user menu
 */

class MainLayout {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.user = options.user || null;
        this.organization = options.organization || null;
        this.organizations = options.organizations || [];
        this.currentRoute = options.currentRoute || '/';
        this.currentModule = options.currentModule || null;
        this.pageTitle = options.pageTitle || 'BusinessOS';
        this.pageDescription = options.pageDescription || '';
        this.breadcrumbs = options.breadcrumbs || [];
        this.actions = options.actions || [];
        this.sidebarCollapsed = options.sidebarCollapsed || false;
        this.onSidebarToggle = options.onSidebarToggle || (() => {});
        this.onRouteChange = options.onRouteChange || (() => {});
        this.onOrgSwitch = options.onOrgSwitch || (() => {});
        this.onLogout = options.onLogout || (() => {});
        this.onProfileClick = options.onProfileClick || (() => {});
        this.onSettingsClick = options.onSettingsClick || (() => {});
        this.onHelpClick = options.onHelpClick || (() => {});
        this.onShortcutsClick = options.onShortcutsClick || (() => {});
        this.apiBase = options.apiBase || '/api/v1';
        
        // Child components
        this.sidebar = null;
        this.breadcrumb = null;
        this.notificationCenter = null;
        this.userProfileMenu = null;
        this.orgSelector = null;
        
        this.init();
    }
    
    init() {
        this.render();
        this.initComponents();
        this.bindEvents();
        this.handleResize();
        window.addEventListener('resize', () => this.handleResize());
    }
    
    render() {
        this.container.innerHTML = `
            <div class="main-layout" data-component="main-layout">
                <!-- Sidebar -->
                <aside id="sidebar-container" class="sidebar-container"></aside>
                
                <!-- Main Content Area -->
                <div class="main-content-wrapper">
                    <!-- Top Header -->
                    <header class="main-header" role="banner">
                        <div class="header-left">
                            <button class="header-menu-toggle" type="button" aria-label="Toggle menu" aria-expanded="false">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <line x1="3" y1="12" x2="21" y2="12"></line>
                                    <line x1="3" y1="6" x2="21" y2="6"></line>
                                    <line x1="3" y1="18" x2="21" y2="18"></line>
                                </svg>
                            </button>
                            
                            <div id="breadcrumb-container" class="breadcrumb-container"></div>
                        </div>
                        
                        <div class="header-center">
                            <h1 class="page-title">${this.escapeHtml(this.pageTitle)}</h1>
                            ${this.pageDescription ? `<p class="page-description">${this.escapeHtml(this.pageDescription)}</p>` : ''}
                        </div>
                        
                        <div class="header-right">
                            <div id="org-selector-container" class="org-selector-container"></div>
                            <div class="header-actions">
                                ${this.renderHeaderActions()}
                                <div id="notification-center-container" class="notification-center-container"></div>
                                <div id="user-profile-menu-container" class="user-profile-menu-container"></div>
                            </div>
                        </div>
                    </header>
                    
                    <!-- Page Content -->
                    <main class="main-content" role="main" id="main-content">
                        <div class="content-container">
                            ${this.actions.length > 0 ? this.renderPageActions() : ''}
                            <div class="page-content" id="page-content">
                                <!-- Page content will be injected here -->
                            </div>
                        </div>
                    </main>
                    
                    <!-- Footer -->
                    <footer class="main-footer" role="contentinfo">
                        <div class="footer-left">
                            <span class="copyright">© 2024 BusinessOS. All rights reserved.</span>
                        </div>
                        <div class="footer-right">
                            <a href="#/privacy" class="footer-link">Privacy Policy</a>
                            <a href="#/terms" class="footer-link">Terms of Service</a>
                            <a href="#/contact" class="footer-link">Contact</a>
                        </div>
                    </footer>
                </div>
                
                <!-- Mobile sidebar overlay -->
                <div class="mobile-sidebar-overlay" hidden></div>
            </div>
        `;
        
        this.layout = this.container.querySelector('.main-layout');
        this.sidebarContainer = this.container.querySelector('#sidebar-container');
        this.breadcrumbContainer = this.container.querySelector('#breadcrumb-container');
        this.orgSelectorContainer = this.container.querySelector('#org-selector-container');
        this.notificationContainer = this.container.querySelector('#notification-center-container');
        this.userMenuContainer = this.container.querySelector('#user-profile-menu-container');
        this.pageContent = this.container.querySelector('#page-content');
        this.mobileOverlay = this.container.querySelector('.mobile-sidebar-overlay');
        this.menuToggle = this.container.querySelector('.header-menu-toggle');
    }
    
    renderHeaderActions() {
        return this.actions.map(action => `
            <button class="btn ${action.variant || 'outline'} ${action.size ? `btn-${action.size}` : ''}" 
                    type="button" 
                    data-action="${action.key}"
                    ${action.disabled ? 'disabled' : ''}
                    ${action.tooltip ? `title="${action.tooltip}"` : ''}>
                ${action.icon ? `<svg class="btn-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${action.icon}</svg>` : ''}
                <span class="btn-text">${action.label}</span>
                ${action.badge ? `<span class="btn-badge">${action.badge}</span>` : ''}
            </button>
        `).join('');
    }
    
    renderPageActions() {
        return `
            <div class="page-actions">
                ${this.actions.map(action => `
                    <button class="btn ${action.variant || 'primary'} ${action.size ? `btn-${action.size}` : ''}" 
                            type="button" 
                            data-page-action="${action.key}"
                            ${action.disabled ? 'disabled' : ''}>
                        ${action.icon ? `<svg class="btn-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${action.icon}</svg>` : ''}
                        <span>${action.label}</span>
                    </button>
                `).join('')}
            </div>
        `;
    }
    
    initComponents() {
        // Initialize Sidebar
        this.sidebar = new Sidebar({
            container: this.sidebarContainer,
            currentModule: this.currentModule,
            currentRoute: this.currentRoute,
            collapsed: this.sidebarCollapsed,
            user: this.user,
            organization: this.organization,
            onModuleChange: (moduleKey, childKey) => this.handleModuleChange(moduleKey, childKey),
            onRouteChange: (route) => this.handleRouteChange(route),
            onToggle: (collapsed) => this.handleSidebarToggle(collapsed)
        });
        
        // Initialize Breadcrumb
        this.breadcrumb = new Breadcrumb({
            container: this.breadcrumbContainer,
            items: this.breadcrumbs,
            onNavigate: (route) => this.handleRouteChange(route)
        });
        
        // Initialize Org Selector
        this.orgSelector = new OrgSelector({
            container: this.orgSelectorContainer,
            organizations: this.organizations,
            currentOrg: this.organization,
            currentBranch: this.organization?.branch_id ? { id: this.organization.branch_id, name: this.organization.branch_name } : null,
            currentWarehouse: this.organization?.warehouse_id ? { id: this.organization.warehouse_id, name: this.organization.warehouse_name } : null,
            onOrgChange: (org) => this.handleOrgChange(org),
            onBranchChange: (branch) => this.handleBranchChange(branch),
            onWarehouseChange: (warehouse) => this.handleWarehouseChange(warehouse)
        });
        
        // Initialize Notification Center
        this.notificationCenter = new NotificationCenter({
            container: this.notificationContainer,
            apiBase: this.apiBase,
            onNotificationClick: (url) => this.handleRouteChange(url),
            onActionClick: (action) => this.handleNotificationAction(action)
        });
        
        // Initialize User Profile Menu
        this.userProfileMenu = new UserProfileMenu({
            container: this.userMenuContainer,
            user: this.user,
            organizations: this.organizations,
            currentOrg: this.organization,
            onProfileClick: () => this.onProfileClick(),
            onSettingsClick: () => this.onSettingsClick(),
            onOrgSwitch: (org) => this.onOrgSwitch(org),
            onLogout: () => this.onLogout(),
            onHelpClick: () => this.onHelpClick(),
            onShortcutsClick: () => this.onShortcutsClick(),
            apiBase: this.apiBase
        });
    }
    
    bindEvents() {
        // Mobile menu toggle
        this.menuToggle.addEventListener('click', () => this.toggleMobileSidebar());
        
        // Mobile overlay click
        this.mobileOverlay.addEventListener('click', () => this.closeMobileSidebar());
        
        // Page action buttons
        this.container.querySelectorAll('[data-page-action]').forEach(btn => {
            btn.addEventListener('click', () => this.handlePageAction(btn.dataset.pageAction));
        });
        
        // Header action buttons
        this.container.querySelectorAll('[data-action]').forEach(btn => {
            btn.addEventListener('click', () => this.handleHeaderAction(btn.dataset.action));
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleGlobalKeydown(e));
        
        // Listen for sidebar events
        this.sidebarContainer.addEventListener('sidebar:usermenu', (e) => {
            // User menu toggle from sidebar
        });
        
        this.sidebarContainer.addEventListener('sidebar:orgswitcher', (e) => {
            // Org switcher from sidebar - could open org selector dropdown
        });
    }
    
    handleResize() {
        const isMobile = window.innerWidth < 1024;
        this.layout.classList.toggle('mobile', isMobile);
        
        if (isMobile) {
            this.menuToggle.hidden = false;
        } else {
            this.menuToggle.hidden = true;
            this.closeMobileSidebar();
        }
    }
    
    toggleMobileSidebar() {
        const isOpen = this.sidebarContainer.classList.contains('mobile-open');
        this.sidebarContainer.classList.toggle('mobile-open', !isOpen);
        this.mobileOverlay.hidden = isOpen;
        this.menuToggle.setAttribute('aria-expanded', !isOpen);
        this.menuToggle.querySelector('svg').style.transform = isOpen ? '' : 'rotate(90deg)';
    }
    
    closeMobileSidebar() {
        this.sidebarContainer.classList.remove('mobile-open');
        this.mobileOverlay.hidden = true;
        this.menuToggle.setAttribute('aria-expanded', 'false');
        this.menuToggle.querySelector('svg').style.transform = '';
    }
    
    handleModuleChange(moduleKey, childKey) {
        this.currentModule = moduleKey;
        // Route change will be handled by router
    }
    
    handleRouteChange(route) {
        this.currentRoute = route;
        this.onRouteChange(route);
        
        // Update breadcrumb
        this.updateBreadcrumbForRoute(route);
        
        // Update sidebar active state
        this.sidebar.setCurrentRoute(route);
    }
    
    handleSidebarToggle(collapsed) {
        this.sidebarCollapsed = collapsed;
        this.onSidebarToggle(collapsed);
    }
    
    handleOrgChange(org) {
        this.organization = org;
        this.onOrgSwitch(org);
        
        // Update components
        this.sidebar.setOrganization(org);
        this.orgSelector.setCurrentOrg(org);
        this.userProfileMenu.setCurrentOrg(org);
    }
    
    handleBranchChange(branch) {
        // Update organization context with branch
        if (this.organization) {
            this.organization.branch_id = branch.id;
            this.organization.branch_name = branch.name;
            this.orgSelector.setCurrentBranch(branch);
        }
    }
    
    handleWarehouseChange(warehouse) {
        // Update organization context with warehouse
        if (this.organization) {
            this.organization.warehouse_id = warehouse.id;
            this.organization.warehouse_name = warehouse.name;
            this.orgSelector.setCurrentWarehouse(warehouse);
        }
    }
    
    handleNotificationAction(action) {
        // Handle notification actions
        console.log('Notification action:', action);
    }
    
    handlePageAction(action) {
        // Emit event for page actions
        this.container.dispatchEvent(new CustomEvent('layout:pageaction', { detail: { action } }));
    }
    
    handleHeaderAction(action) {
        // Emit event for header actions
        this.container.dispatchEvent(new CustomEvent('layout:headeraction', { detail: { action } }));
    }
    
    handleGlobalKeydown(e) {
        // Global keyboard shortcuts
        if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
            e.preventDefault();
            // Global search - focus notification center search or open command palette
            this.openCommandPalette();
        }
        
        if ((e.metaKey || e.ctrlKey) && e.key === '/') {
            e.preventDefault();
            this.onShortcutsClick();
        }
        
        if (e.key === 'F1') {
            e.preventDefault();
            this.onHelpClick();
        }
        
        // Escape to close mobile sidebar
        if (e.key === 'Escape') {
            this.closeMobileSidebar();
            this.notificationCenter?.closeDropdown();
            this.userProfileMenu?.close();
            this.orgSelector?.closeAllDropdowns();
        }
    }
    
    openCommandPalette() {
        // Dispatch event for command palette
        this.container.dispatchEvent(new CustomEvent('layout:commandpalette'));
    }
    
    updateBreadcrumbForRoute(route) {
        // Generate breadcrumbs from route
        const segments = route.split('/').filter(Boolean);
        const breadcrumbs = [{ label: 'Home', route: '/dashboard' }];
        
        let currentPath = '';
        segments.forEach((segment, index) => {
            currentPath += `/${segment}`;
            const label = segment.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
            breadcrumbs.push({ label, route: currentPath });
        });
        
        this.breadcrumbs = breadcrumbs;
        this.breadcrumb.setItems(breadcrumbs);
    }
    
    setPageContent(content) {
        if (typeof content === 'string') {
            this.pageContent.innerHTML = content;
        } else if (content instanceof HTMLElement) {
            this.pageContent.innerHTML = '';
            this.pageContent.appendChild(content);
        }
    }
    
    setPageTitle(title, description = '') {
        this.pageTitle = title;
        this.pageDescription = description;
        
        const titleEl = this.container.querySelector('.page-title');
        const descEl = this.container.querySelector('.page-description');
        
        if (titleEl) titleEl.textContent = title;
        if (descEl) {
            if (description) {
                descEl.textContent = description;
                descEl.hidden = false;
            } else {
                descEl.hidden = true;
            }
        }
        
        document.title = `${title} - BusinessOS`;
    }
    
    setActions(actions) {
        this.actions = actions;
        const headerActions = this.container.querySelector('.header-actions');
        const pageActions = this.container.querySelector('.page-actions');
        
        if (headerActions) {
            headerActions.innerHTML = this.renderHeaderActions() + headerActions.querySelector('.notification-center-container').outerHTML + headerActions.querySelector('.user-profile-menu-container').outerHTML;
            this.bindEvents();
        }
        
        if (pageActions) {
            pageActions.outerHTML = this.renderPageActions();
        } else if (actions.length > 0) {
            this.pageContent.insertAdjacentHTML('afterbegin', this.renderPageActions());
        }
    }
    
    setUser(user) {
        this.user = user;
        this.sidebar.setUser(user);
        this.userProfileMenu.setUser(user);
    }
    
    setOrganizations(orgs) {
        this.organizations = orgs;
        this.orgSelector.setOrganizations(orgs);
        this.userProfileMenu.setOrganizations(orgs, this.organization);
    }
    
    showLoading(show = true) {
        this.layout.classList.toggle('loading', show);
    }
    
    showToast(message, type = 'info', duration = 5000) {
        const toast = document.createElement('div');
        toast.className = `layout-toast ${type}`;
        toast.innerHTML = `
            <div class="toast-icon">${this.getToastIcon(type)}</div>
            <div class="toast-message">${this.escapeHtml(message)}</div>
            <button class="toast-close" type="button" aria-label="Dismiss">&times;</button>
        `;
        
        let container = document.querySelector('.layout-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'layout-toast-container';
            document.body.appendChild(container);
        }
        
        container.appendChild(toast);
        
        toast.querySelector('.toast-close').addEventListener('click', () => {
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 300);
        });
        
        setTimeout(() => {
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }
    
    getToastIcon(type) {
        const icons = {
            success: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
            error: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
            warning: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
            info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
        };
        return icons[type] || icons.info;
    }
    
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    destroy() {
        window.removeEventListener('resize', this.handleResize);
        this.sidebar?.destroy();
        this.breadcrumb?.destroy();
        this.orgSelector?.destroy();
        this.notificationCenter?.destroy();
        this.userProfileMenu?.destroy();
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = MainLayout;
}