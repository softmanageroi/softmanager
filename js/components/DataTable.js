/**
 * DataTable Component for BusinessOS
 * Reusable data table with pagination, sorting, filtering, and column management
 */

class DataTable {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.columns = options.columns || [];
        this.data = options.data || [];
        this.apiUrl = options.apiUrl || null;
        this.apiParams = options.apiParams || {};
        this.pageSize = options.pageSize || 25;
        this.currentPage = 1;
        this.totalRecords = 0;
        this.totalPages = 0;
        this.sortColumn = options.defaultSort?.column || null;
        this.sortDirection = options.defaultSort?.direction || 'asc';
        this.filters = options.filters || {};
        this.selection = new Set();
        this.selectAllPages = false;
        this.loading = false;
        this.rowKey = options.rowKey || 'id';
        this.actions = options.actions || [];
        this.bulkActions = options.bulkActions || [];
        this.onRowClick = options.onRowClick || (() => {});
        this.onActionClick = options.onActionClick || (() => {});
        this.onBulkAction = options.onBulkAction || (() => {});
        this.onPageChange = options.onPageChange || (() => {});
        this.onSortChange = options.onSortChange || (() => {});
        this.onFilterChange = options.onFilterChange || (() => {});
        
        this.init();
    }
    
    init() {
        this.render();
        this.bindEvents();
        if (this.apiUrl) {
            this.loadData();
        } else {
            this.updatePagination();
            this.renderRows();
        }
    }
    
    async loadData() {
        this.loading = true;
        this.renderLoading();
        
        try {
            const params = new URLSearchParams({
                page: this.currentPage,
                limit: this.pageSize,
                ...this.apiParams
            });
            
            if (this.sortColumn) {
                params.append('sortBy', this.sortColumn);
                params.append('sortOrder', this.sortDirection.toUpperCase());
            }
            
            Object.entries(this.filters).forEach(([key, value]) => {
                if (value !== '' && value !== null && value !== undefined) {
                    params.append(key, value);
                }
            });
            
            const response = await fetch(`${this.apiUrl}?${params}`, {
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                const result = await response.json();
                if (result.success) {
                    this.data = result.data || result.records || result.items || [];
                    this.totalRecords = result.pagination?.total || result.total || this.data.length;
                    this.totalPages = result.pagination?.totalPages || Math.ceil(this.totalRecords / this.pageSize);
                    this.currentPage = result.pagination?.page || this.currentPage;
                }
            }
        } catch (err) {
            console.error('Failed to load data:', err);
            this.data = [];
            this.totalRecords = 0;
            this.totalPages = 0;
        } finally {
            this.loading = false;
            this.updatePagination();
            this.renderRows();
        }
    }
    
    getAuthHeaders() {
        const token = localStorage.getItem('businessos_access_token');
        return {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` })
        };
    }
    
    render() {
        this.container.innerHTML = `
            <div class="datatable" data-component="datatable">
                ${this.renderToolbar()}
                <div class="datatable-wrapper">
                    <table class="datatable-table" role="grid">
                        <thead class="datatable-head">
                            <tr role="row">
                                ${this.renderHeaderRow()}
                            </tr>
                            ${this.renderFilterRow()}
                        </thead>
                        <tbody class="datatable-body" role="rowgroup">
                            ${this.loading ? this.renderLoadingRow() : this.renderRows()}
                        </tbody>
                    </table>
                </div>
                ${this.renderPagination()}
                ${this.renderSelectionBar()}
            </div>
        `;
        
        this.table = this.container.querySelector('.datatable-table');
        this.body = this.container.querySelector('.datatable-body');
        this.pagination = this.container.querySelector('.datatable-pagination');
        this.selectionBar = this.container.querySelector('.datatable-selection-bar');
    }
    
    renderToolbar() {
        const hasFilters = this.columns.some(c => c.filterable);
        const hasColumns = this.columns.length > 5;
        
        return `
            <div class="datatable-toolbar">
                <div class="datatable-toolbar-left">
                    <div class="datatable-search">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"></circle>
                            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                        </svg>
                        <input type="text" class="datatable-search-input" placeholder="Search..." aria-label="Search table">
                    </div>
                    ${hasFilters ? `
                        <button class="btn btn-outline btn-sm datatable-filter-toggle" type="button" aria-expanded="false">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                            </svg>
                            Filters
                        </button>
                    ` : ''}
                </div>
                <div class="datatable-toolbar-right">
                    ${hasColumns ? `
                        <button class="btn btn-outline btn-sm datatable-columns-toggle" type="button" aria-expanded="false">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="3" y="3" width="7" height="7"></rect>
                                <rect x="14" y="3" width="7" height="7"></rect>
                                <rect x="14" y="14" width="7" height="7"></rect>
                                <rect x="3" y="14" width="7" height="7"></rect>
                            </svg>
                            Columns
                        </button>
                    ` : ''}
                    <div class="datatable-page-size">
                        <label for="page-size-select">Rows per page:</label>
                        <select id="page-size-select" class="datatable-page-size-select">
                            <option value="10" ${this.pageSize === 10 ? 'selected' : ''}>10</option>
                            <option value="25" ${this.pageSize === 25 ? 'selected' : ''}>25</option>
                            <option value="50" ${this.pageSize === 50 ? 'selected' : ''}>50</option>
                            <option value="100" ${this.pageSize === 100 ? 'selected' : ''}>100</option>
                        </select>
                    </div>
                    ${this.bulkActions.length > 0 ? `
                        <div class="datatable-bulk-actions" hidden>
                            <span class="selection-count">0 selected</span>
                            <div class="dropdown">
                                <button class="btn btn-primary btn-sm dropdown-toggle" type="button">Bulk Actions</button>
                                <div class="dropdown-menu" role="menu">
                                    ${this.bulkActions.map(action => `
                                        <button class="dropdown-item" role="menuitem" data-action="${action.key}">${action.label}</button>
                                    `).join('')}
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    renderHeaderRow() {
        return this.columns.map(col => `
            <th class="datatable-header ${col.sortable ? 'sortable' : ''} ${col.align ? `align-${col.align}` : ''}" 
                data-column="${col.key}"
                scope="col"
                style="${col.width ? `width: ${col.width};` : ''}"
                aria-sort="${this.getAriaSort(col.key)}">
                <div class="header-content">
                    <span class="header-label">${col.label}</span>
                    ${col.sortable ? `
                        <svg class="header-sort-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="18 15 12 9 6 15"></polyline>
                        </svg>
                    ` : ''}
                </div>
            </th>
        `).join('') + (this.actions.length > 0 ? `
            <th class="datatable-header actions-header" scope="col" style="width: 80px;">
                <span class="header-label">Actions</span>
            </th>
        ` : '');
    }
    
    getAriaSort(columnKey) {
        if (this.sortColumn !== columnKey) return 'none';
        return this.sortDirection === 'asc' ? 'ascending' : 'descending';
    }
    
    renderFilterRow() {
        const filterableColumns = this.columns.filter(c => c.filterable);
        if (filterableColumns.length === 0) return '';
        
        return `
            <tr class="datatable-filter-row" role="row">
                ${this.columns.map(col => `
                    <td class="datatable-filter-cell ${col.align ? `align-${col.align}` : ''}" style="${col.width ? `width: ${col.width};` : ''}">
                        ${col.filterable ? this.renderFilterInput(col) : ''}
                    </td>
                `).join('')}
                ${this.actions.length > 0 ? '<td></td>' : ''}
            </tr>
        `;
    }
    
    renderFilterInput(col) {
        switch (col.filterType) {
            case 'select':
                return `
                    <select class="datatable-filter-input" data-column="${col.key}" aria-label="Filter by ${col.label}">
                        <option value="">All</option>
                        ${(col.filterOptions || []).map(opt => `
                            <option value="${opt.value}" ${this.filters[col.key] === opt.value ? 'selected' : ''}>${opt.label}</option>
                        `).join('')}
                    </select>
                `;
            case 'date':
                return `
                    <input type="date" class="datatable-filter-input" data-column="${col.key}" 
                           value="${this.filters[col.key] || ''}" aria-label="Filter by ${col.label}">
                `;
            case 'daterange':
                return `
                    <div class="datatable-filter-range">
                        <input type="date" class="datatable-filter-input" data-column="${col.key}_from" 
                               value="${this.filters[`${col.key}_from`] || ''}" placeholder="From" aria-label="From date">
                        <span>to</span>
                        <input type="date" class="datatable-filter-input" data-column="${col.key}_to" 
                               value="${this.filters[`${col.key}_to`] || ''}" placeholder="To" aria-label="To date">
                    </div>
                `;
            case 'number':
                return `
                    <input type="number" class="datatable-filter-input" data-column="${col.key}" 
                           value="${this.filters[col.key] || ''}" placeholder="Value" aria-label="Filter by ${col.label}">
                `;
            default:
                return `
                    <input type="text" class="datatable-filter-input" data-column="${col.key}" 
                           value="${this.filters[col.key] || ''}" placeholder="Filter..." aria-label="Filter by ${col.label}">
                `;
        }
    }
    
    renderRows() {
        if (this.data.length === 0) {
            return this.renderEmptyRow();
        }
        
        return this.data.map((row, index) => this.renderRow(row, index)).join('');
    }
    
    renderRow(row, index) {
        const rowId = row[this.rowKey];
        const isSelected = this.selection.has(rowId);
        
        return `
            <tr class="datatable-row ${isSelected ? 'selected' : ''}" 
                data-row-id="${rowId}" 
                role="row"
                tabindex="0">
                ${this.columns.map(col => this.renderCell(row, col)).join('')}
                ${this.actions.length > 0 ? this.renderActionsCell(row) : ''}
            </tr>
        `;
    }
    
    renderCell(row, col) {
        const value = this.getNestedValue(row, col.key);
        const formattedValue = this.formatValue(value, col);
        const align = col.align ? `align-${col.align}` : '';
        
        return `
            <td class="datatable-cell ${align}" data-column="${col.key}" role="gridcell">
                ${formattedValue}
            </td>
        `;
    }
    
    getNestedValue(obj, path) {
        return path.split('.').reduce((current, key) => current?.[key], obj);
    }
    
    formatValue(value, col) {
        if (value === null || value === undefined || value === '') {
            return col.emptyText || '<span class="text-muted">—</span>';
        }
        
        switch (col.type) {
            case 'currency':
                return `<span class="currency">${this.formatCurrency(value, col.currency)}</span>`;
            case 'number':
                return `<span class="number">${this.formatNumber(value)}</span>`;
            case 'date':
                return `<time class="date">${this.formatDate(value)}</time>`;
            case 'datetime':
                return `<time class="datetime">${this.formatDateTime(value)}</time>`;
            case 'boolean':
                return `<span class="badge ${value ? 'badge-success' : 'badge-secondary'}">${value ? 'Yes' : 'No'}</span>`;
            case 'status':
                return `<span class="badge badge-${this.getStatusVariant(value)}">${this.getStatusLabel(value)}</span>`;
            case 'avatar':
                return `
                    <div class="cell-avatar">
                        ${value.avatar_url ? 
                            `<img src="${value.avatar_url}" alt="${value.name || ''}" class="avatar-img">` :
                            `<div class="avatar-placeholder">${this.getInitials(value.name || '')}</div>`
                        }
                        <span class="avatar-name">${value.name || ''}</span>
                    </div>
                `;
            case 'link':
                return `<a href="${value.url}" class="cell-link" target="${value.target || '_self'}">${value.label || value.url}</a>`;
            case 'template':
                return col.template ? col.template(value, row) : value;
            default:
                return this.escapeHtml(String(value));
        }
    }
    
    formatCurrency(value, currency = 'INR') {
        const num = Number(value);
        if (isNaN(num)) return value;
        
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(num);
    }
    
    formatNumber(value) {
        const num = Number(value);
        if (isNaN(num)) return value;
        return new Intl.NumberFormat('en-IN').format(num);
    }
    
    formatDate(value) {
        const date = new Date(value);
        if (isNaN(date.getTime())) return value;
        return date.toLocaleDateString('en-IN');
    }
    
    formatDateTime(value) {
        const date = new Date(value);
        if (isNaN(date.getTime())) return value;
        return date.toLocaleString('en-IN');
    }
    
    getStatusVariant(status) {
        const variants = {
            active: 'success',
            inactive: 'secondary',
            pending: 'warning',
            approved: 'success',
            rejected: 'danger',
            draft: 'secondary',
            submitted: 'info',
            cancelled: 'danger',
            completed: 'success',
            in_progress: 'info',
            on_hold: 'warning'
        };
        return variants[status?.toLowerCase()] || 'secondary';
    }
    
    getStatusLabel(status) {
        if (!status) return '—';
        return status.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }
    
    getInitials(name) {
        return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    }
    
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    
    renderActionsCell(row) {
        return `
            <td class="datatable-cell actions-cell">
                <div class="datatable-actions">
                    ${this.actions.map(action => `
                        <button class="datatable-action-btn" 
                                data-action="${action.key}" 
                                data-row-id="${row[this.rowKey]}"
                                title="${action.label}"
                                aria-label="${action.label}">
                            ${action.icon || this.getActionIcon(action.key)}
                        </button>
                    `).join('')}
                    ${this.actions.length > 3 ? `
                        <div class="datatable-action-more">
                            <button class="datatable-action-btn more-trigger" type="button" aria-label="More actions">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="12" cy="12" r="1"></circle>
                                    <circle cx="19" cy="12" r="1"></circle>
                                    <circle cx="5" cy="12" r="1"></circle>
                                </svg>
                            </button>
                            <div class="datatable-action-dropdown" role="menu">
                                ${this.actions.slice(3).map(action => `
                                    <button class="datatable-action-dropdown-item" role="menuitem" 
                                            data-action="${action.key}" 
                                            data-row-id="${row[this.rowKey]}">
                                        ${action.icon || this.getActionIcon(action.key)}
                                        <span>${action.label}</span>
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    ` : ''}
                </div>
            </td>
        `;
    }
    
    getActionIcon(key) {
        const icons = {
            view: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>',
            edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>',
            delete: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>',
            approve: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
            reject: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
            print: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>',
            download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>',
            duplicate: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>'
        };
        return icons[key] || icons.view;
    }
    
    renderEmptyRow() {
        const colCount = this.columns.length + (this.actions.length > 0 ? 1 : 0);
        return `
            <tr class="datatable-empty-row">
                <td colspan="${colCount}" class="datatable-empty-cell">
                    <div class="datatable-empty">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
                        </svg>
                        <p>No data available</p>
                    </div>
                </td>
            </tr>
        `;
    }
    
    renderLoadingRow() {
        const colCount = this.columns.length + (this.actions.length > 0 ? 1 : 0);
        return `
            <tr class="datatable-loading-row">
                <td colspan="${colCount}" class="datatable-loading-cell">
                    <div class="datatable-loading">
                        <div class="spinner"></div>
                        <p>Loading...</p>
                    </div>
                </td>
            </tr>
        `;
    }
    
    renderLoading() {
        if (this.body) {
            this.body.innerHTML = this.renderLoadingRow();
        }
    }
    
    renderPagination() {
        if (this.totalPages <= 1) return '';
        
        const pages = this.getPaginationPages();
        
        return `
            <div class="datatable-pagination" role="navigation" aria-label="Pagination">
                <div class="pagination-info">
                    Showing ${((this.currentPage - 1) * this.pageSize) + 1} to ${Math.min(this.currentPage * this.pageSize, this.totalRecords)} of ${this.totalRecords} records
                </div>
                <div class="pagination-controls">
                    <button class="btn btn-outline btn-sm pagination-btn" data-page="first" ${this.currentPage === 1 ? 'disabled' : ''} aria-label="First page">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="11 17 6 12 11 7"></polyline>
                            <polyline points="18 17 13 12 18 7"></polyline>
                        </svg>
                    </button>
                    <button class="btn btn-outline btn-sm pagination-btn" data-page="prev" ${this.currentPage === 1 ? 'disabled' : ''} aria-label="Previous page">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="15 18 9 12 15 6"></polyline>
                        </svg>
                    </button>
                    <div class="pagination-pages" role="group" aria-label="Page numbers">
                        ${pages.map(page => page === '...' ? `
                            <span class="pagination-ellipsis">...</span>
                        ` : `
                            <button class="btn btn-sm pagination-page ${page === this.currentPage ? 'active' : ''}" 
                                    data-page="${page}" 
                                    ${page === this.currentPage ? 'aria-current="page"' : ''}>
                                ${page}
                            </button>
                        `).join('')}
                    </div>
                    <button class="btn btn-outline btn-sm pagination-btn" data-page="next" ${this.currentPage === this.totalPages ? 'disabled' : ''} aria-label="Next page">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="9 18 15 12 9 6"></polyline>
                        </svg>
                    </button>
                    <button class="btn btn-outline btn-sm pagination-btn" data-page="last" ${this.currentPage === this.totalPages ? 'disabled' : ''} aria-label="Last page">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="13 17 18 12 13 7"></polyline>
                            <polyline points="6 17 11 12 6 7"></polyline>
                        </svg>
                    </button>
                </div>
            </div>
        `;
    }
    
    getPaginationPages() {
        const pages = [];
        const maxVisible = 5;
        let start = Math.max(1, this.currentPage - Math.floor(maxVisible / 2));
        let end = Math.min(this.totalPages, start + maxVisible - 1);
        
        if (end - start + 1 < maxVisible) {
            start = Math.max(1, end - maxVisible + 1);
        }
        
        if (start > 1) {
            pages.push(1);
            if (start > 2) pages.push('...');
        }
        
        for (let i = start; i <= end; i++) {
            pages.push(i);
        }
        
        if (end < this.totalPages) {
            if (end < this.totalPages - 1) pages.push('...');
            pages.push(this.totalPages);
        }
        
        return pages;
    }
    
    renderSelectionBar() {
        if (this.bulkActions.length === 0) return '';
        
        const selectedCount = this.selectAllPages ? this.totalRecords : this.selection.size;
        
        return `
            <div class="datatable-selection-bar" ${selectedCount === 0 ? 'hidden' : ''}>
                <span class="selection-info">${selectedCount} record${selectedCount !== 1 ? 's' : ''} selected</span>
                <div class="selection-actions">
                    ${this.bulkActions.map(action => `
                        <button class="btn btn-sm ${action.variant || 'outline'}" 
                                data-bulk-action="${action.key}"
                                type="button">
                            ${action.icon || ''}
                            ${action.label}
                        </button>
                    `).join('')}
                    <button class="btn btn-text btn-sm selection-clear" type="button">Clear selection</button>
                </div>
            </div>
        `;
    }
    
    updatePagination() {
        if (this.pagination) {
            this.pagination.outerHTML = this.renderPagination();
            this.pagination = this.container.querySelector('.datatable-pagination');
            this.bindPaginationEvents();
        }
        
        if (this.selectionBar) {
            this.selectionBar.outerHTML = this.renderSelectionBar();
            this.selectionBar = this.container.querySelector('.datatable-selection-bar');
            this.bindSelectionBarEvents();
        }
    }
    
    bindEvents() {
        // Sort
        this.container.querySelectorAll('.datatable-header.sortable').forEach(th => {
            th.addEventListener('click', () => this.handleSort(th.dataset.column));
        });
        
        // Search
        const searchInput = this.container.querySelector('.datatable-search-input');
        if (searchInput) {
            let searchTimeout;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    this.handleSearch(e.target.value);
                }, 300);
            });
        }
        
        // Filters
        this.container.querySelectorAll('.datatable-filter-input').forEach(input => {
            input.addEventListener('change', (e) => this.handleFilterChange(e.target));
            if (input.tagName === 'INPUT') {
                let filterTimeout;
                input.addEventListener('input', (e) => {
                    clearTimeout(filterTimeout);
                    filterTimeout = setTimeout(() => {
                        this.handleFilterChange(e.target);
                    }, 500);
                });
            }
        });
        
        // Page size
        const pageSizeSelect = this.container.querySelector('.datatable-page-size-select');
        if (pageSizeSelect) {
            pageSizeSelect.addEventListener('change', (e) => this.handlePageSizeChange(parseInt(e.target.value)));
        }
        
        // Row selection
        this.container.querySelectorAll('.datatable-row').forEach(row => {
            row.addEventListener('click', (e) => {
                if (!e.target.closest('.datatable-action-btn, .datatable-action-dropdown-item, a, button')) {
                    this.toggleRowSelection(row.dataset.rowId);
                }
            });
            
            row.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    this.toggleRowSelection(row.dataset.rowId);
                }
            });
        });
        
        // Action buttons
        this.container.querySelectorAll('.datatable-action-btn[data-action]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handleActionClick(btn.dataset.action, btn.dataset.rowId);
            });
        });
        
        this.container.querySelectorAll('.datatable-action-dropdown-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handleActionClick(item.dataset.action, item.dataset.rowId);
            });
        });
        
        // Dropdown toggles
        this.bindDropdownToggles();
        
        // Pagination
        this.bindPaginationEvents();
        
        // Selection bar
        this.bindSelectionBarEvents();
    }
    
    bindDropdownToggles() {
        // Filter toggle
        const filterToggle = this.container.querySelector('.datatable-filter-toggle');
        if (filterToggle) {
            filterToggle.addEventListener('click', () => {
                const filterRow = this.container.querySelector('.datatable-filter-row');
                const isHidden = filterRow.hidden;
                filterRow.hidden = !isHidden;
                filterToggle.setAttribute('aria-expanded', !isHidden);
            });
        }
        
        // Columns toggle
        const columnsToggle = this.container.querySelector('.datatable-columns-toggle');
        if (columnsToggle) {
            columnsToggle.addEventListener('click', () => this.showColumnsDropdown(columnsToggle));
        }
        
        // Action more dropdowns
        this.container.querySelectorAll('.more-trigger').forEach(trigger => {
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const dropdown = trigger.nextElementSibling;
                dropdown.hidden = !dropdown.hidden;
            });
        });
        
        // Bulk actions dropdown
        this.container.querySelectorAll('.dropdown-toggle').forEach(toggle => {
            toggle.addEventListener('click', (e) => {
                e.stopPropagation();
                const menu = toggle.nextElementSibling;
                menu.hidden = !menu.hidden;
            });
        });
        
        // Close dropdowns on outside click
        document.addEventListener('click', () => {
            this.container.querySelectorAll('.datatable-action-dropdown, .dropdown-menu').forEach(d => d.hidden = true);
        });
    }
    
    showColumnsDropdown(trigger) {
        // Create columns dropdown if not exists
        let dropdown = this.container.querySelector('.datatable-columns-dropdown');
        if (!dropdown) {
            dropdown = document.createElement('div');
            dropdown.className = 'datatable-columns-dropdown dropdown-menu';
            dropdown.innerHTML = this.columns.map(col => `
                <label class="dropdown-item checkbox-item">
                    <input type="checkbox" data-column="${col.key}" ${col.hidden ? '' : 'checked'}>
                    <span>${col.label}</span>
                </label>
            `).join('');
            document.body.appendChild(dropdown);
            
            dropdown.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.addEventListener('change', (e) => this.toggleColumn(e.target.dataset.column, e.target.checked));
            });
        }
        
        // Position dropdown
        const rect = trigger.getBoundingClientRect();
        dropdown.style.top = `${rect.bottom + window.scrollY}px`;
        dropdown.style.left = `${rect.right - dropdown.offsetWidth + window.scrollX}px`;
        dropdown.hidden = false;
        
        // Close on outside click
        const closeHandler = (e) => {
            if (!dropdown.contains(e.target) && e.target !== trigger) {
                dropdown.hidden = true;
                document.removeEventListener('click', closeHandler);
            }
        };
        document.addEventListener('click', closeHandler);
    }
    
    bindPaginationEvents() {
        this.container.querySelectorAll('.pagination-btn, .pagination-page').forEach(btn => {
            btn.addEventListener('click', () => {
                const page = btn.dataset.page;
                this.goToPage(page);
            });
        });
    }
    
    bindSelectionBarEvents() {
        this.container.querySelectorAll('[data-bulk-action]').forEach(btn => {
            btn.addEventListener('click', () => this.handleBulkAction(btn.dataset.bulkAction));
        });
        
        const clearBtn = this.container.querySelector('.selection-clear');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => this.clearSelection());
        }
    }
    
    handleSort(column) {
        if (this.sortColumn === column) {
            this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            this.sortColumn = column;
            this.sortDirection = 'asc';
        }
        
        this.currentPage = 1;
        this.onSortChange(this.sortColumn, this.sortDirection);
        
        if (this.apiUrl) {
            this.loadData();
        } else {
            this.sortData();
            this.renderRows();
        }
        
        this.updateHeaderSortIndicators();
    }
    
    updateHeaderSortIndicators() {
        this.container.querySelectorAll('.datatable-header.sortable').forEach(th => {
            const col = th.dataset.column;
            const isActive = this.sortColumn === col;
            th.setAttribute('aria-sort', this.getAriaSort(col));
            th.classList.toggle('sorted', isActive);
            th.classList.toggle('asc', isActive && this.sortDirection === 'asc');
            th.classList.toggle('desc', isActive && this.sortDirection === 'desc');
        });
    }
    
    sortData() {
        this.data.sort((a, b) => {
            const aVal = this.getNestedValue(a, this.sortColumn);
            const bVal = this.getNestedValue(b, this.sortColumn);
            
            if (aVal === null || aVal === undefined) return 1;
            if (bVal === null || bVal === undefined) return -1;
            
            let comparison = 0;
            if (aVal > bVal) comparison = 1;
            else if (aVal < bVal) comparison = -1;
            
            return this.sortDirection === 'asc' ? comparison : -comparison;
        });
    }
    
    handleSearch(query) {
        this.filters._search = query;
        this.currentPage = 1;
        this.onFilterChange(this.filters);
        
        if (this.apiUrl) {
            this.loadData();
        } else {
            this.filterData();
            this.renderRows();
        }
    }
    
    handleFilterChange(input) {
        const column = input.dataset.column;
        const value = input.value;
        
        if (value === '' || value === null) {
            delete this.filters[column];
        } else {
            this.filters[column] = value;
        }
        
        this.currentPage = 1;
        this.onFilterChange(this.filters);
        
        if (this.apiUrl) {
            this.loadData();
        } else {
            this.filterData();
            this.renderRows();
        }
    }
    
    filterData() {
        // Client-side filtering for non-API tables
        // This is a simplified version - in practice, you'd want more sophisticated filtering
    }
    
    handlePageSizeChange(size) {
        this.pageSize = size;
        this.currentPage = 1;
        this.onPageChange(this.currentPage, this.pageSize);
        
        if (this.apiUrl) {
            this.loadData();
        } else {
            this.updatePagination();
            this.renderRows();
        }
    }
    
    goToPage(page) {
        if (page === 'first') page = 1;
        else if (page === 'last') page = this.totalPages;
        else if (page === 'prev') page = Math.max(1, this.currentPage - 1);
        else if (page === 'next') page = Math.min(this.totalPages, this.currentPage + 1);
        else page = parseInt(page);
        
        if (page !== this.currentPage && page >= 1 && page <= this.totalPages) {
            this.currentPage = page;
            this.onPageChange(this.currentPage, this.pageSize);
            
            if (this.apiUrl) {
                this.loadData();
            } else {
                this.renderRows();
                this.updatePagination();
            }
        }
    }
    
    toggleRowSelection(rowId) {
        if (this.selection.has(rowId)) {
            this.selection.delete(rowId);
        } else {
            this.selection.add(rowId);
        }
        
        this.updateRowSelection(rowId);
        this.updateSelectionBar();
    }
    
    updateRowSelection(rowId) {
        const row = this.container.querySelector(`.datatable-row[data-row-id="${rowId}"]`);
        if (row) {
            row.classList.toggle('selected', this.selection.has(rowId));
        }
    }
    
    updateSelectionBar() {
        const selectedCount = this.selectAllPages ? this.totalRecords : this.selection.size;
        const selectionBar = this.container.querySelector('.datatable-selection-bar');
        
        if (selectionBar) {
            if (selectedCount > 0) {
                selectionBar.hidden = false;
                selectionBar.querySelector('.selection-info').textContent = 
                    `${selectedCount} record${selectedCount !== 1 ? 's' : ''} selected`;
            } else {
                selectionBar.hidden = true;
            }
        }
    }
    
    clearSelection() {
        this.selection.clear();
        this.selectAllPages = false;
        
        this.container.querySelectorAll('.datatable-row.selected').forEach(row => {
            row.classList.remove('selected');
        });
        
        this.updateSelectionBar();
    }
    
    selectAll() {
        if (this.apiUrl) {
            this.selectAllPages = true;
            this.selection.clear();
        } else {
            this.data.forEach(row => this.selection.add(row[this.rowKey]));
            this.container.querySelectorAll('.datatable-row').forEach(row => {
                row.classList.add('selected');
            });
        }
        this.updateSelectionBar();
    }
    
    getSelectedRows() {
        if (this.selectAllPages) {
            return { all: true, ids: Array.from(this.selection) };
        }
        return { all: false, ids: Array.from(this.selection) };
    }
    
    handleActionClick(action, rowId) {
        const row = this.data.find(r => r[this.rowKey] === rowId);
        this.onActionClick(action, row, rowId);
    }
    
    handleBulkAction(action) {
        const selected = this.getSelectedRows();
        this.onBulkAction(action, selected);
    }
    
    toggleColumn(columnKey, visible) {
        const col = this.columns.find(c => c.key === columnKey);
        if (col) {
            col.hidden = !visible;
            this.render();
            this.bindEvents();
        }
    }
    
    setData(data) {
        this.data = data;
        this.totalRecords = data.length;
        this.totalPages = Math.ceil(this.totalRecords / this.pageSize);
        this.currentPage = 1;
        this.selection.clear();
        this.selectAllPages = false;
        this.updatePagination();
        this.renderRows();
    }
    
    refresh() {
        if (this.apiUrl) {
            this.loadData();
        }
    }
    
    destroy() {
        // Clean up event listeners if needed
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = DataTable;
}