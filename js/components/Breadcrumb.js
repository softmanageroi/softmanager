/**
 * Breadcrumb Component for BusinessOS
 * Dynamic breadcrumb navigation with route awareness
 */

class Breadcrumb {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.routes = options.routes || this.getDefaultRoutes();
        this.currentPath = options.currentPath || window.location.hash.slice(1) || '/';
        this.onNavigate = options.onNavigate || (() => {});
        
        this.init();
    }
    
    getDefaultRoutes() {
        return {
            '/': { label: 'Dashboard', icon: 'home' },
            '/dashboard': { label: 'Dashboard', icon: 'home' },
            '/analytics': { label: 'Analytics', icon: 'bar-chart' },
            
            // Procurement
            '/procurement': { label: 'Procurement', icon: 'shopping-cart' },
            '/procurement/indent': { label: 'Purchase Indent', parent: '/procurement' },
            '/procurement/rfq': { label: 'RFQ', parent: '/procurement' },
            '/procurement/quotation': { label: 'Vendor Quotations', parent: '/procurement' },
            '/procurement/order': { label: 'Purchase Orders', parent: '/procurement' },
            '/procurement/approval': { label: 'Purchase Approvals', parent: '/procurement' },
            
            // Inventory
            '/inventory': { label: 'Inventory', icon: 'package' },
            '/inventory/stock': { label: 'Stock Management', parent: '/inventory' },
            '/inventory/warehouse': { label: 'Warehouse Management', parent: '/inventory' },
            '/inventory/grn': { label: 'GRN', parent: '/inventory' },
            '/inventory/mrn': { label: 'MRN', parent: '/inventory' },
            '/inventory/issue': { label: 'Material Issue', parent: '/inventory' },
            '/inventory/transfer': { label: 'Stock Transfer', parent: '/inventory' },
            '/inventory/ledger': { label: 'Stock Ledger', parent: '/inventory' },
            
            // Finance
            '/finance': { label: 'Finance', icon: 'dollar-sign' },
            '/finance/purchase-billing': { label: 'Purchase Billing', parent: '/finance' },
            '/finance/sales-billing': { label: 'Sales Billing', parent: '/finance' },
            '/finance/expenses': { label: 'Expenses', parent: '/finance' },
            '/finance/payments': { label: 'Payments', parent: '/finance' },
            '/finance/receivables': { label: 'Receivables', parent: '/finance' },
            '/finance/payables': { label: 'Payables', parent: '/finance' },
            '/finance/vendor-ledger': { label: 'Vendor Ledger', parent: '/finance' },
            
            // Sales
            '/sales': { label: 'Sales', icon: 'users' },
            '/sales/customers': { label: 'Customer Management', parent: '/sales' },
            '/sales/orders': { label: 'Sales Orders', parent: '/sales' },
            '/sales/crm': { label: 'CRM', parent: '/sales' },
            
            // Manufacturing
            '/manufacturing': { label: 'Manufacturing', icon: 'tool' },
            '/manufacturing/bom': { label: 'BOM', parent: '/manufacturing' },
            '/manufacturing/production': { label: 'Production', parent: '/manufacturing' },
            '/manufacturing/quality': { label: 'Quality Control', parent: '/manufacturing' },
            '/manufacturing/job-work': { label: 'Job Work', parent: '/manufacturing' },
            
            // Operations
            '/operations': { label: 'Operations', icon: 'briefcase' },
            '/operations/projects': { label: 'Projects', parent: '/operations' },
            '/operations/service': { label: 'Service Management', parent: '/operations' },
            '/operations/amc': { label: 'AMC', parent: '/operations' },
            
            // Administration
            '/admin': { label: 'Administration', icon: 'settings' },
            '/admin/employees': { label: 'Employee Directory', parent: '/admin' },
            '/admin/monitoring': { label: 'Live Monitoring', parent: '/admin' },
            '/admin/users': { label: 'User Management', parent: '/admin' },
            '/admin/roles': { label: 'Roles & Permissions', parent: '/admin' },
            '/admin/audit': { label: 'Audit Logs', parent: '/admin' },
            '/admin/branches': { label: 'Branch Management', parent: '/admin' },
            
            // Communication
            '/communication': { label: 'Communication', icon: 'message-square' },
            '/communication/whatsapp': { label: 'WhatsApp Integration', parent: '/communication' },
            '/communication/notifications': { label: 'Notifications', parent: '/communication' },
            
            // Intelligence
            '/intelligence': { label: 'Intelligence', icon: 'cpu' },
            '/intelligence/ai': { label: 'AI Assistant', parent: '/intelligence' },
            '/intelligence/reports': { label: 'Reports', parent: '/intelligence' },
            '/intelligence/analytics': { label: 'Business Analytics', parent: '/intelligence' },
            
            // Vendor Portal
            '/vendor': { label: 'Vendor Portal', icon: 'truck' },
            '/vendor/dashboard': { label: 'Dashboard', parent: '/vendor' },
            '/vendor/orders': { label: 'Purchase Orders', parent: '/vendor' },
            '/vendor/invoices': { label: 'Invoices', parent: '/vendor' },
            '/vendor/payments': { label: 'Payment Status', parent: '/vendor' },
            '/vendor/ledger': { label: 'Vendor Ledger', parent: '/vendor' },
            '/vendor/employees': { label: 'Employee Management', parent: '/vendor' },
            '/vendor/import-export': { label: 'Excel Import/Export', parent: '/vendor' }
        };
    }
    
    init() {
        this.render();
        this.bindEvents();
    }
    
    getIconSvg(iconName) {
        const icons = {
            home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
            'shopping-cart': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>',
            package: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>',
            'dollar-sign': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>',
            users: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
            tool: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>',
            briefcase: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
            settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
            'message-square': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
            cpu: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"></rect><path d="M9 9h6v6H9z"></path></svg>',
            truck: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"></path><circle cx="7" cy="17" r="2"></circle><circle cx="17" cy="17" r="2"></circle></svg>',
            'bar-chart': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>'
        };
        return icons[iconName] || icons.home;
    }
    
    buildBreadcrumbPath(path) {
        // Normalize path
        const normalizedPath = path.startsWith('/') ? path : '/' + path;
        const parts = normalizedPath.split('/').filter(p => p);
        
        const breadcrumbs = [{ path: '/', label: 'Dashboard', icon: 'home' }];
        let currentPath = '';
        
        for (let i = 0; i < parts.length; i++) {
            currentPath += '/' + parts[i];
            const route = this.routes[currentPath];
            
            if (route) {
                breadcrumbs.push({
                    path: currentPath,
                    label: route.label,
                    icon: route.icon
                });
            } else {
                // Fallback: capitalize the path segment
                breadcrumbs.push({
                    path: currentPath,
                    label: parts[i].charAt(0).toUpperCase() + parts[i].slice(1).replace(/-/g, ' '),
                    icon: null
                });
            }
        }
        
        return breadcrumbs;
    }
    
    render() {
        const breadcrumbs = this.buildBreadcrumbPath(this.currentPath);
        
        this.container.innerHTML = `
            <nav class="breadcrumb" aria-label="Breadcrumb">
                <ol class="breadcrumb-list">
                    ${breadcrumbs.map((crumb, index) => `
                        <li class="breadcrumb-item ${index === breadcrumbs.length - 1 ? 'active' : ''}">
                            ${index > 0 ? `
                                <svg class="breadcrumb-separator" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="9 18 15 12 9 6"></polyline>
                                </svg>
                            ` : ''}
                            ${index === breadcrumbs.length - 1 ? `
                                <span class="breadcrumb-current">
                                    ${crumb.icon ? this.getIconSvg(crumb.icon) : ''}
                                    <span class="breadcrumb-label">${crumb.label}</span>
                                </span>
                            ` : `
                                <a href="#${crumb.path}" class="breadcrumb-link" data-path="${crumb.path}">
                                    ${crumb.icon ? this.getIconSvg(crumb.icon) : ''}
                                    <span class="breadcrumb-label">${crumb.label}</span>
                                </a>
                            `}
                        </li>
                    `).join('')}
                </ol>
            </nav>
        `;
    }
    
    bindEvents() {
        this.container.querySelectorAll('.breadcrumb-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const path = link.dataset.path;
                this.navigate(path);
            });
        });
    }
    
    navigate(path) {
        this.currentPath = path;
        this.onNavigate(path);
        this.render();
        this.bindEvents();
    }
    
    setPath(path) {
        this.currentPath = path;
        this.render();
        this.bindEvents();
    }
    
    addRoute(path, config) {
        this.routes[path] = config;
    }
    
    updateRoute(path, config) {
        if (this.routes[path]) {
            this.routes[path] = { ...this.routes[path], ...config };
        }
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Breadcrumb;
}