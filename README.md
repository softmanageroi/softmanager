# BusinessOS - UI Component Library

A comprehensive, accessible, and responsive UI component library for the BusinessOS ERP application. Built with vanilla JavaScript (ES6 modules) and modern CSS.

## Features

- **Zero Dependencies** - Pure vanilla JavaScript, no framework required
- **Accessible** - WCAG 2.1 AA compliant with proper ARIA attributes
- **Responsive** - Mobile-first design with breakpoints at 640px, 768px, 1024px
- **Themeable** - CSS custom properties for easy theming (light/dark mode)
- **Modular** - Each component is self-contained and can be used independently
- **TypeScript Ready** - JSDoc annotations for IDE support

## Components

| Component | Description |
|-----------|-------------|
| `MainLayout` | Complete application layout with sidebar, header, breadcrumb, notifications, user menu |
| `Sidebar` | Collapsible navigation sidebar with module groups, search, and responsive behavior |
| `Breadcrumb` | Hierarchical navigation with truncation and keyboard support |
| `OrgSelector` | Organization/branch/warehouse switcher with tabs |
| `NotificationCenter` | Bell icon with dropdown, real-time toasts, and priority levels |
| `DataTable` | Feature-rich table with sorting, pagination, filtering, row selection, bulk actions |
| `UserProfileMenu` | User avatar dropdown with profile, settings, org switching, logout |

## Quick Start

### 1. Include CSS

```html
<link rel="stylesheet" href="css/components.css">
```

### 2. Include JavaScript

```html
<script type="module">
  import { MainLayout, DataTable, Sidebar } from './js/components/index.js';
  
  // Initialize components
  const layout = new MainLayout({
    container: document.getElementById('app'),
    user: { name: 'John Doe', email: 'john@example.com', role: 'Admin' },
    organization: { name: 'Acme Corp', branch_name: 'Head Office' },
    currentRoute: '/dashboard',
    pageTitle: 'Dashboard'
  });
</script>
```

### 3. Or Auto-initialize from HTML

```html
<div data-component="sidebar" data-current-module="dashboard" data-current-route="/dashboard"></div>
<div data-component="breadcrumb" data-items='[{"label":"Home","route":"/dashboard"}]'></div>
<div data-component="datatable" data-columns='[{"key":"name","label":"Name"}]' data-data='[]'></div>
```

## Component Usage

### MainLayout

```javascript
import { MainLayout } from './js/components/index.js';

const layout = new MainLayout({
  container: document.getElementById('app'),
  user: {
    id: 'user-1',
    name: 'Rajesh Kumar',
    email: 'rajesh@company.com',
    role: 'Company Admin',
    avatar_url: '/avatar.jpg',
    status: 'online'
  },
  organization: {
    id: 'org-1',
    name: 'Acme Manufacturing',
    logo_url: '/logo.png',
    branch_name: 'Mumbai Office',
    branch_id: 'branch-1',
    warehouse_id: 'wh-1',
    warehouse_name: 'Main Warehouse'
  },
  organizations: [...], // Array of organizations
  currentRoute: '/sales/orders',
  currentModule: 'sales',
  pageTitle: 'Sales Orders',
  pageDescription: 'Manage your sales orders',
  breadcrumbs: [
    { label: 'Home', route: '/dashboard' },
    { label: 'Sales', route: '/sales' },
    { label: 'Orders', route: '/sales/orders' }
  ],
  actions: [
    { key: 'new-order', label: 'New Order', variant: 'primary', icon: '...' },
    { key: 'import', label: 'Import', variant: 'outline', icon: '...' }
  ],
  onRouteChange: (route) => router.navigate(route),
  onOrgSwitch: (org) => api.switchOrganization(org.id),
  onLogout: () => auth.logout(),
  onProfileClick: () => router.navigate('/profile'),
  onSettingsClick: () => router.navigate('/settings'),
  onHelpClick: () => window.open('/help'),
  onShortcutsClick: () => showShortcutsModal()
});

// Update page content
layout.setPageContent('<div>Your page content</div>');

// Show toast notifications
layout.showToast('Invoice created successfully', 'success');
layout.showToast('Low stock warning', 'warning');
layout.showToast('Failed to save', 'error');
```

### DataTable

```javascript
import { DataTable } from './js/components/index.js';

const table = new DataTable({
  container: document.getElementById('table-container'),
  columns: [
    { key: 'id', label: 'ID', sortable: true, width: '80px' },
    { key: 'name', label: 'Name', sortable: true },
    { key: 'email', label: 'Email', sortable: true },
    { key: 'status', label: 'Status', type: 'status', sortable: true },
    { key: 'amount', label: 'Amount', type: 'currency', align: 'right' },
    { key: 'date', label: 'Date', type: 'date', sortable: true }
  ],
  // Option 1: Local data
  data: [...],
  pageSize: 25,
  
  // Option 2: Server-side (API)
  apiUrl: '/api/v1/invoices',
  apiParams: { status: 'pending' },
  
  rowKey: 'id',
  actions: [
    { key: 'view', label: 'View', icon: '...' },
    { key: 'edit', label: 'Edit', icon: '...' },
    { key: 'delete', label: 'Delete', icon: '...' }
  ],
  bulkActions: [
    { key: 'bulk-delete', label: 'Delete Selected', variant: 'danger' },
    { key: 'bulk-export', label: 'Export Selected', variant: 'primary' }
  ],
  onRowClick: (row) => console.log('Row clicked', row),
  onActionClick: (action, row) => handleAction(action, row),
  onBulkAction: (action, selection) => handleBulkAction(action, selection),
  onPageChange: (page, size) => loadPage(page, size),
  onSortChange: (column, direction) => loadSorted(column, direction),
  onFilterChange: (filters) => loadFiltered(filters)
});

// Refresh data from API
table.refresh();

// Update data locally
table.setData(newData);
```

### Sidebar

```javascript
import { Sidebar } from './js/components/index.js';

const sidebar = new Sidebar({
  container: document.getElementById('sidebar-container'),
  currentModule: 'sales',
  currentRoute: '/sales/orders',
  collapsed: false,
  user: { name: 'John', role: 'Admin', avatar_url: '/avatar.jpg', status: 'online' },
  organization: { name: 'Acme Corp', branch_name: 'Head Office' },
  onModuleChange: (moduleKey, childKey) => router.navigate(getRoute(moduleKey, childKey)),
  onRouteChange: (route) => router.navigate(route),
  onToggle: (collapsed) => saveSidebarState(collapsed)
});

// Update active route
sidebar.setCurrentRoute('/sales/orders');

// Toggle collapsed state
sidebar.setCollapsed(true);

// Update user
sidebar.setUser(newUserData);

// Update organization
sidebar.setOrganization(newOrgData);

// Update badge
sidebar.updateModuleBadge('procurement', 5);
```

### NotificationCenter

```javascript
import { NotificationCenter } from './js/components/index.js';

const notifications = new NotificationCenter({
  container: document.getElementById('notification-container'),
  apiBase: '/api/v1',
  onNotificationClick: (url) => router.navigate(url),
  onActionClick: (action) => handleNotificationAction(action)
});

// Show toast notification
notifications.showToast({
  id: 'toast-1',
  type: 'success',
  title: 'Success',
  message: 'Invoice has been created',
  priority: 'normal',
  action: { label: 'View', url: '/invoices/123' }
});
```

### OrgSelector

```javascript
import { OrgSelector } from './js/components/index.js';

const orgSelector = new OrgSelector({
  container: document.getElementById('org-selector'),
  organizations: [...],
  currentOrg: { id: 'org-1', name: 'Acme Corp', logo_url: '/logo.png' },
  currentBranch: { id: 'branch-1', name: 'Mumbai Office', code: 'MUM' },
  currentWarehouse: { id: 'wh-1', name: 'Main Warehouse', code: 'WH001' },
  onOrgChange: (org) => api.switchOrganization(org.id),
  onBranchChange: (branch) => api.switchBranch(branch.id),
  onWarehouseChange: (warehouse) => api.switchWarehouse(warehouse.id)
});
```

### UserProfileMenu

```javascript
import { UserProfileMenu } from './js/components/index.js';

const userMenu = new UserProfileMenu({
  container: document.getElementById('user-menu'),
  user: { name: 'John', email: 'john@company.com', role: 'Admin', avatar_url: '/avatar.jpg' },
  organizations: [...],
  currentOrg: { id: 'org-1', name: 'Acme Corp' },
  onProfileClick: () => router.navigate('/profile'),
  onSettingsClick: () => router.navigate('/settings'),
  onOrgSwitch: (org) => api.switchOrganization(org.id),
  onLogout: () => auth.logout(),
  onHelpClick: () => window.open('/help'),
  onShortcutsClick: () => showShortcutsModal()
});
```

### Breadcrumb

```javascript
import { Breadcrumb } from './js/components/index.js';

const breadcrumb = new Breadcrumb({
  container: document.getElementById('breadcrumb'),
  items: [
    { label: 'Home', route: '/dashboard' },
    { label: 'Sales', route: '/sales' },
    { label: 'Orders', route: '/sales/orders' }
  ],
  onNavigate: (route) => router.navigate(route)
});

// Update breadcrumbs
breadcrumb.setItems(newItems);
```

## CSS Custom Properties (Theming)

```css
:root {
  /* Primary Colors */
  --color-primary: #1e40af;
  --color-primary-hover: #1e3a8a;
  --color-primary-light: #dbeafe;
  
  /* Semantic Colors */
  --color-success: #059669;
  --color-warning: #d97706;
  --color-danger: #dc2626;
  --color-info: #0891b2;
  
  /* Layout */
  --sidebar-width: 280px;
  --sidebar-collapsed-width: 72px;
  --header-height: 64px;
  
  /* Typography */
  --font-sans: 'Inter', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
  
  /* Spacing Scale */
  --space-1: 0.25rem;  /* 4px */
  --space-2: 0.5rem;   /* 8px */
  --space-3: 0.75rem;  /* 12px */
  --space-4: 1rem;     /* 16px */
  --space-6: 1.5rem;   /* 24px */
  --space-8: 2rem;     /* 32px */
}

/* Dark mode */
[data-theme="dark"] {
  --color-gray-900: #f8fafc;
  --color-gray-50: #0f172a;
  --header-bg: #1e293b;
  --content-bg: #0f172a;
  --card-bg: #1e293b;
  --card-border: #334155;
}
```

## Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

## Accessibility

All components follow WCAG 2.1 AA guidelines:
- Proper ARIA roles and attributes
- Keyboard navigation support
- Focus management
- Color contrast ratios
- Screen reader compatible
- Reduced motion support

## File Structure

```
├── css/
│   └── components.css          # All component styles
├── js/
│   └── components/
│       ├── index.js            # Main export & auto-init
│       ├── MainLayout.js       # Application layout
│       ├── Sidebar.js          # Navigation sidebar
│       ├── Breadcrumb.js       # Breadcrumb navigation
│       ├── OrgSelector.js      # Organization switcher
│       ├── NotificationCenter.js # Notifications & toasts
│       ├── DataTable.js        # Data table
│       └── UserProfileMenu.js  # User dropdown menu
├── html/
│   └── components/             # HTML templates (reference)
└── demo.html                   # Interactive demo
```

## Demo

Open `demo.html` in a browser to see all components in action.

## License

MIT License - Feel free to use in your projects.