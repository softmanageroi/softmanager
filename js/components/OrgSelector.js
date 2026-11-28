/**
 * OrgSelector Component for BusinessOS
 * Handles organization, branch, and warehouse selection with persistence
 */

class OrgSelector {
    constructor(options = {}) {
        this.container = options.container || document.body;
        this.apiBase = options.apiBase || '/api/v1';
        this.onChange = options.onChange || (() => {});
        
        this.currentOrg = null;
        this.currentBranch = null;
        this.currentWarehouse = null;
        this.orgs = [];
        this.branches = [];
        this.warehouses = [];
        
        this.init();
    }
    
    async init() {
        this.loadFromStorage();
        await this.fetchOrganizations();
        this.render();
        this.bindEvents();
    }
    
    loadFromStorage() {
        try {
            const stored = localStorage.getItem('businessos_org_context');
            if (stored) {
                const ctx = JSON.parse(stored);
                this.currentOrg = ctx.orgId;
                this.currentBranch = ctx.branchId;
                this.currentWarehouse = ctx.warehouseId;
            }
        } catch (e) {
            console.warn('Failed to load org context from storage:', e);
        }
    }
    
    saveToStorage() {
        try {
            localStorage.setItem('businessos_org_context', JSON.stringify({
                orgId: this.currentOrg,
                branchId: this.currentBranch,
                warehouseId: this.currentWarehouse,
                updatedAt: new Date().toISOString()
            }));
        } catch (e) {
            console.warn('Failed to save org context:', e);
        }
    }
    
    async fetchOrganizations() {
        try {
            const response = await fetch(`${this.apiBase}/orgs/current`, {
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    this.currentOrg = data.organization.id;
                    this.orgs = [data.organization];
                    
                    // Fetch branches and warehouses for current org
                    await this.fetchBranches();
                    await this.fetchWarehouses();
                }
            }
        } catch (err) {
            console.error('Failed to fetch organizations:', err);
        }
    }
    
    async fetchBranches() {
        if (!this.currentOrg) return;
        
        try {
            const response = await fetch(`${this.apiBase}/orgs/branches?isActive=true`, {
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    this.branches = data.branches;
                    
                    // Auto-select head office if no branch selected
                    if (!this.currentBranch && this.branches.length > 0) {
                        const headOffice = this.branches.find(b => b.is_head_office);
                        this.currentBranch = headOffice ? headOffice.id : this.branches[0].id;
                    }
                }
            }
        } catch (err) {
            console.error('Failed to fetch branches:', err);
        }
    }
    
    async fetchWarehouses() {
        if (!this.currentOrg) return;
        
        try {
            const response = await fetch(`${this.apiBase}/orgs/warehouses?isActive=true`, {
                headers: this.getAuthHeaders()
            });
            
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    this.warehouses = data.warehouses;
                    
                    // Auto-select default warehouse if none selected
                    if (!this.currentWarehouse && this.warehouses.length > 0) {
                        const defaultWh = this.warehouses.find(w => w.is_default);
                        this.currentWarehouse = defaultWh ? defaultWh.id : this.warehouses[0].id;
                    }
                }
            }
        } catch (err) {
            console.error('Failed to fetch warehouses:', err);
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
        const org = this.orgs.find(o => o.id === this.currentOrg);
        const branch = this.branches.find(b => b.id === this.currentBranch);
        const warehouse = this.warehouses.find(w => w.id === this.currentWarehouse);
        
        this.container.innerHTML = `
            <div class="org-selector" data-component="org-selector">
                <button class="org-selector-trigger" type="button" aria-expanded="false" aria-haspopup="listbox">
                    <div class="org-selector-info">
                        <span class="org-selector-label">Organization</span>
                        <span class="org-selector-value">${org?.name || 'Select Organization'}</span>
                    </div>
                    <div class="org-selector-location">
                        ${branch ? `<span class="location-badge branch">${branch.name}</span>` : ''}
                        ${warehouse ? `<span class="location-badge warehouse">${warehouse.name}</span>` : ''}
                    </div>
                    <svg class="org-selector-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </button>
                
                <div class="org-selector-dropdown" role="listbox" hidden>
                    <div class="org-selector-tabs" role="tablist">
                        <button class="org-selector-tab active" role="tab" data-tab="organization" aria-selected="true">Organization</button>
                        <button class="org-selector-tab" role="tab" data-tab="branch" aria-selected="false">Branch</button>
                        <button class="org-selector-tab" role="tab" data-tab="warehouse" aria-selected="false">Warehouse</button>
                    </div>
                    
                    <div class="org-selector-panels">
                        <div class="org-selector-panel active" role="tabpanel" data-panel="organization">
                            <div class="org-selector-search">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="11" cy="11" r="8"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                </svg>
                                <input type="text" placeholder="Search organizations..." class="org-search-input">
                            </div>
                            <div class="org-selector-list" role="listbox">
                                ${this.orgs.map(o => `
                                    <button class="org-selector-item ${o.id === this.currentOrg ? 'selected' : ''}" 
                                            role="option" 
                                            data-type="organization" 
                                            data-id="${o.id}"
                                            aria-selected="${o.id === this.currentOrg}">
                                        <span class="item-name">${o.name}</span>
                                        <span class="item-code">${o.code}</span>
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                        
                        <div class="org-selector-panel" role="tabpanel" data-panel="branch">
                            <div class="org-selector-search">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="11" cy="11" r="8"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                </svg>
                                <input type="text" placeholder="Search branches..." class="org-search-input">
                            </div>
                            <div class="org-selector-list" role="listbox">
                                ${this.branches.map(b => `
                                    <button class="org-selector-item ${b.id === this.currentBranch ? 'selected' : ''}" 
                                            role="option" 
                                            data-type="branch" 
                                            data-id="${b.id}"
                                            aria-selected="${b.id === this.currentBranch}">
                                        <span class="item-name">${b.name}</span>
                                        <span class="item-code">${b.code}</span>
                                        ${b.is_head_office ? '<span class="item-badge head-office">Head Office</span>' : ''}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                        
                        <div class="org-selector-panel" role="tabpanel" data-panel="warehouse">
                            <div class="org-selector-search">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="11" cy="11" r="8"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                </svg>
                                <input type="text" placeholder="Search warehouses..." class="org-search-input">
                            </div>
                            <div class="org-selector-list" role="listbox">
                                ${this.warehouses.map(w => `
                                    <button class="org-selector-item ${w.id === this.currentWarehouse ? 'selected' : ''}" 
                                            role="option" 
                                            data-type="warehouse" 
                                            data-id="${w.id}"
                                            aria-selected="${w.id === this.currentWarehouse}">
                                        <span class="item-name">${w.name}</span>
                                        <span class="item-code">${w.code}</span>
                                        <span class="item-branch">${w.branch_name || ''}</span>
                                        ${w.is_default ? '<span class="item-badge default">Default</span>' : ''}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        this.dropdown = this.container.querySelector('.org-selector-dropdown');
        this.trigger = this.container.querySelector('.org-selector-trigger');
    }
    
    bindEvents() {
        // Toggle dropdown
        this.trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleDropdown();
        });
        
        // Tab switching
        this.container.querySelectorAll('.org-selector-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
        });
        
        // Item selection
        this.container.querySelectorAll('.org-selector-item').forEach(item => {
            item.addEventListener('click', () => this.selectItem(item.dataset.type, item.dataset.id));
        });
        
        // Search filtering
        this.container.querySelectorAll('.org-search-input').forEach(input => {
            input.addEventListener('input', (e) => this.filterList(e.target));
        });
        
        // Close on outside click
        document.addEventListener('click', (e) => {
            if (!this.container.contains(e.target)) {
                this.closeDropdown();
            }
        });
        
        // Keyboard navigation
        this.container.addEventListener('keydown', (e) => this.handleKeydown(e));
    }
    
    toggleDropdown() {
        const isOpen = !this.dropdown.hidden;
        this.dropdown.hidden = isOpen;
        this.trigger.setAttribute('aria-expanded', !isOpen);
        
        if (!isOpen) {
            // Focus first search input
            const activePanel = this.dropdown.querySelector('.org-selector-panel.active');
            const searchInput = activePanel?.querySelector('.org-search-input');
            searchInput?.focus();
        }
    }
    
    closeDropdown() {
        this.dropdown.hidden = true;
        this.trigger.setAttribute('aria-expanded', 'false');
    }
    
    switchTab(tabName) {
        // Update tabs
        this.container.querySelectorAll('.org-selector-tab').forEach(tab => {
            const isActive = tab.dataset.tab === tabName;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', isActive);
        });
        
        // Update panels
        this.container.querySelectorAll('.org-selector-panel').forEach(panel => {
            const isActive = panel.dataset.panel === tabName;
            panel.classList.toggle('active', isActive);
        });
    }
    
    async selectItem(type, id) {
        let changed = false;
        
        switch (type) {
            case 'organization':
                if (this.currentOrg !== id) {
                    this.currentOrg = id;
                    this.currentBranch = null;
                    this.currentWarehouse = null;
                    await this.fetchBranches();
                    await this.fetchWarehouses();
                    changed = true;
                }
                break;
            case 'branch':
                if (this.currentBranch !== id) {
                    this.currentBranch = id;
                    this.currentWarehouse = null;
                    await this.fetchWarehouses();
                    changed = true;
                }
                break;
            case 'warehouse':
                if (this.currentWarehouse !== id) {
                    this.currentWarehouse = id;
                    changed = true;
                }
                break;
        }
        
        if (changed) {
            this.saveToStorage();
            this.closeDropdown();
            this.render(); // Re-render to update UI
            this.bindEvents(); // Re-bind events
            this.onChange({
                orgId: this.currentOrg,
                branchId: this.currentBranch,
                warehouseId: this.currentWarehouse
            });
        }
    }
    
    filterList(input) {
        const searchTerm = input.value.toLowerCase();
        const panel = input.closest('.org-selector-panel');
        const items = panel.querySelectorAll('.org-selector-item');
        
        items.forEach(item => {
            const name = item.querySelector('.item-name').textContent.toLowerCase();
            const code = item.querySelector('.item-code').textContent.toLowerCase();
            const matches = name.includes(searchTerm) || code.includes(searchTerm);
            item.style.display = matches ? 'flex' : 'none';
        });
    }
    
    handleKeydown(e) {
        if (e.key === 'Escape') {
            this.closeDropdown();
        }
    }
    
    getContext() {
        return {
            orgId: this.currentOrg,
            branchId: this.currentBranch,
            warehouseId: this.currentWarehouse
        };
    }
    
    async refresh() {
        await this.fetchOrganizations();
        this.render();
        this.bindEvents();
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = OrgSelector;
}