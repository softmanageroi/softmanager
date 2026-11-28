/**
 * BusinessOS Components - Main Export
 * Re-exports all UI components for easy importing
 */

// Core Components
export { Breadcrumb } from './Breadcrumb.js';
export { OrgSelector } from './OrgSelector.js';
export { NotificationCenter } from './NotificationCenter.js';
export { DataTable } from './DataTable.js';
export { Sidebar } from './Sidebar.js';
export { UserProfileMenu } from './UserProfileMenu.js';
export { MainLayout } from './MainLayout.js';

// Component Registry for dynamic loading
export const components = {
  Breadcrumb,
  OrgSelector,
  NotificationCenter,
  DataTable,
  Sidebar,
  UserProfileMenu,
  MainLayout
};

// Auto-initialize components with data-component attribute
export function initComponents(root = document) {
  const componentElements = root.querySelectorAll('[data-component]');
  
  componentElements.forEach(el => {
    const componentName = el.dataset.component;
    const ComponentClass = components[componentName];
    
    if (ComponentClass && !el._componentInstance) {
      try {
        // Parse options from data attributes
        const options = {};
        for (const attr of el.attributes) {
          if (attr.name.startsWith('data-') && attr.name !== 'data-component') {
            const key = attr.name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
            try {
              options[key] = JSON.parse(attr.value);
            } catch {
              options[key] = attr.value;
            }
          }
        }
        
        el._componentInstance = new ComponentClass({ container: el, ...options });
      } catch (err) {
        console.error(`Failed to initialize ${componentName}:`, err);
      }
    }
  });
}

// Auto-initialize on DOM ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initComponents());
  } else {
    initComponents();
  }
}

// Global component registry for debugging
if (typeof window !== 'undefined') {
  window.BusinessOS = window.BusinessOS || {};
  window.BusinessOS.components = components;
  window.BusinessOS.initComponents = initComponents;
}