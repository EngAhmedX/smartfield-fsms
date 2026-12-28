import crypto from 'node:crypto';
import * as XLSX_PKG from 'xlsx';
import { db, hashPassword } from './db.mjs';

const XLSX = XLSX_PKG.default || XLSX_PKG;

// In-memory staging cache for parsed large uploads (keyed by uploadToken)
const parsedUploadCache = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000;

function cleanupUploadCache() {
  const now = Date.now();
  for (const [k, v] of parsedUploadCache.entries()) {
    if (now - v.createdAt > CACHE_TTL_MS) parsedUploadCache.delete(k);
  }
}

export const IMPORT_MODULES = [
  {
    key: 'clients',
    label: 'Customers / Clients',
    dependencyOrder: 1,
    dependencies: [],
    uniqueIdentifierLabel: 'Customer Code or Client Name',
    allowCreateNew: true,
    description: 'Enterprise customer accounts. Import Customers first before importing Sites, Projects, or Visits.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager', 'call_center'],
    fields: [
      { key: 'customer_code', label: 'Customer Code', required: false, type: 'text', aliases: ['customer_code', 'customer code', 'client code', 'code', 'cust code', 'كود العميل'], sample: 'CUST-901', description: 'Unique customer code used for duplicate matching' },
      { key: 'name', label: 'Client Name', required: true, type: 'text', aliases: ['name', 'client name', 'customer name', 'company', 'company name', 'اسم العميل'], sample: 'Al-Noor Medical Group', description: 'Organization or client legal name (Arabic & English supported)' },
      { key: 'industry', label: 'Industry', required: false, type: 'dropdown', configCategory: 'client_industry', aliases: ['industry', 'sector', 'القطاع'], defaultValue: 'Financial Services', sample: 'Healthcare', description: 'Must match an active Client Industry option in System Config' },
      { key: 'contact_person', label: 'Contact Person', required: true, type: 'text', aliases: ['contact_person', 'contact person', 'primary contact', 'contact', 'مسؤول التواصل'], sample: 'Dr. Ahmed Mansour', description: 'Primary account contact name' },
      { key: 'phone', label: 'Phone Number', required: true, type: 'phone', aliases: ['phone', 'phone number', 'mobile', 'tel', 'رقم الهاتف'], sample: '+20-100-555-1234', description: 'Valid phone number (7+ digits)' },
      { key: 'email', label: 'Email', required: false, type: 'email', aliases: ['email', 'e-mail', 'email address', 'البريد الإلكتروني'], sample: 'support@alnoor-med.com', description: 'Valid email address' },
      { key: 'address', label: 'Address', required: false, type: 'text', aliases: ['address', 'hq address', 'location', 'العنوان'], sample: '14 Tahrir Sq, Cairo', description: 'Headquarters address' },
      { key: 'account_status', label: 'Account Status', required: false, type: 'dropdown', allowedValues: ['Active', 'Inactive', 'Suspended'], aliases: ['account_status', 'status', 'الحالة'], defaultValue: 'Active', sample: 'Active', description: 'Active, Inactive, or Suspended' },
    ],
  },
  {
    key: 'sites',
    label: 'Sites / Branches',
    dependencyOrder: 2,
    dependencies: ['clients'],
    uniqueIdentifierLabel: 'Site Code or (Client + Site Name)',
    allowCreateNew: false,
    description: 'Client sites or branches. Requires the referenced Customer (by Customer Code or Client Name) to exist first.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager', 'call_center'],
    fields: [
      { key: 'site_code', label: 'Site Code', required: false, type: 'text', aliases: ['site_code', 'site code', 'branch code', 'كود الموقع'], sample: 'SITE-CAIRO-01', description: 'Unique site code for duplicate detection' },
      { key: 'client_ref', label: 'Customer (Code or Name)', required: true, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'client name', 'customer', 'customer name', 'customer code', 'client_name', 'customer_code', 'العميل'], sample: 'CUST-901', description: 'Existing Customer Code or exact Client Name' },
      { key: 'name', label: 'Site / Branch Name', required: true, type: 'text', aliases: ['name', 'site name', 'branch', 'branch name', 'site', 'اسم الموقع'], sample: 'Cairo Main Hospital Branch', description: 'Branch or site display name' },
      { key: 'address', label: 'Site Address', required: true, type: 'text', aliases: ['address', 'site address', 'location', 'العنوان'], sample: '22 Nasr City, Cairo', description: 'Physical street address' },
      { key: 'contact_person', label: 'Contact Person', required: false, type: 'text', aliases: ['contact_person', 'contact person', 'site contact', 'مسؤول الموقع'], sample: 'Eng. Karim Adel', description: 'On-site contact person' },
      { key: 'contact_phone', label: 'Contact Phone', required: false, type: 'phone', aliases: ['contact_phone', 'contact phone', 'phone', 'هاتف الموقع'], sample: '+20-122-555-8899', description: 'On-site phone number' },
      { key: 'supported_services', label: 'Supported Services', required: false, type: 'dropdown', configCategory: 'service_type', aliases: ['supported_services', 'service type', 'services', 'supported service', 'نوع الخدمة'], defaultValue: 'SW and HW', sample: 'SW and HW', description: 'SW, HW, or SW and HW' },
      { key: 'site_type', label: 'Site Type', required: false, type: 'dropdown', configCategory: 'site_types', aliases: ['site_type', 'site type', 'نوع الموقع'], defaultValue: 'Branch Office', sample: 'Laboratory / Clinic', description: 'Configured Site Type option' },
      { key: 'site_category', label: 'Site Category', required: false, type: 'dropdown', configCategory: 'site_categories', aliases: ['site_category', 'site category', 'تصنيف الموقع'], defaultValue: 'Tier 1 — Mission Critical', sample: 'Tier 1 — Mission Critical', description: 'Configured Site Category option' },
      { key: 'gps_lat', label: 'GPS Latitude', required: false, type: 'number', aliases: ['gps_lat', 'lat', 'latitude'], sample: '30.0444', description: 'Decimal latitude (-90 to 90)' },
      { key: 'gps_lng', label: 'GPS Longitude', required: false, type: 'number', aliases: ['gps_lng', 'lng', 'lon', 'longitude'], sample: '31.2357', description: 'Decimal longitude (-180 to 180)' },
      { key: 'installed_software', label: 'Installed Software', required: false, type: 'text', aliases: ['installed_software', 'installed software', 'software'], sample: 'LabOS LIMS 8.0, PACS Gateway', description: 'Comma-separated software products' },
      { key: 'installed_hardware', label: 'Installed Hardware', required: false, type: 'text', aliases: ['installed_hardware', 'installed hardware', 'hardware'], sample: 'Dell PowerEdge R750, Zebra ZT411', description: 'Comma-separated hardware assets' },
      { key: 'notes', label: 'Notes', required: false, type: 'text', aliases: ['notes', 'note', 'remarks', 'ملاحظات'], sample: 'Badge required at reception', description: 'Access instructions or additional notes' },
    ],
  },
  {
    key: 'projects',
    label: 'Projects',
    dependencyOrder: 3,
    dependencies: ['clients'],
    uniqueIdentifierLabel: 'Project Reference Number',
    allowCreateNew: false,
    description: 'Implementation and maintenance projects linked to Customers, optional Sites, and Project Managers.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'reference_number', label: 'Project Reference Number', required: true, type: 'text', aliases: ['reference_number', 'project ref', 'project reference', 'project reference number', 'project code', 'ref', 'كود المشروع'], sample: 'PRJ-2026-101', description: 'Unique Project Reference Number' },
      { key: 'name', label: 'Project Name', required: true, type: 'text', aliases: ['name', 'project name', 'title', 'اسم المشروع'], sample: 'Cairo PACS & Lab Rollout Phase 2', description: 'Project title' },
      { key: 'client_ref', label: 'Customer (Code or Name)', required: true, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'client name', 'customer', 'customer code', 'العميل'], sample: 'CUST-901', description: 'Existing Customer Code or Client Name' },
      { key: 'site_ref', label: 'Site (Code or Name)', required: false, type: 'reference', refType: 'site', aliases: ['site_ref', 'site', 'site name', 'site code', 'branch', 'الموقع'], sample: 'SITE-CAIRO-01', description: 'Optional linked Site Code or Site Name' },
      { key: 'manager_ref', label: 'Project Manager (Emp ID/Email/Name)', required: false, type: 'reference', refType: 'user', aliases: ['manager_ref', 'project manager', 'manager', 'مدير المشروع'], sample: 'manager@fsms.io', description: 'Optional manager Employee ID, Email, or Name' },
      { key: 'service_type', label: 'Service Type', required: false, type: 'dropdown', configCategory: 'service_type', aliases: ['service_type', 'service type', 'service', 'نوع الخدمة'], defaultValue: 'SW and HW', sample: 'SW and HW', description: 'SW, HW, or SW and HW' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', allowedValues: ['Planned', 'Active', 'On Hold', 'Completed', 'Cancelled'], aliases: ['status', 'project status', 'الحالة'], defaultValue: 'Active', sample: 'Active', description: 'Planned, Active, On Hold, Completed, Cancelled' },
      { key: 'start_date', label: 'Start Date', required: false, type: 'date', aliases: ['start_date', 'start date', 'from', 'تاريخ البداية'], sample: '2026-12-01', description: 'YYYY-MM-DD' },
      { key: 'end_date', label: 'End Date', required: false, type: 'date', aliases: ['end_date', 'end date', 'to', 'تاريخ النهاية'], sample: '2027-03-31', description: 'YYYY-MM-DD' },
      { key: 'budget', label: 'Budget ($)', required: false, type: 'number', aliases: ['budget', 'amount', 'value', 'الميزانية'], defaultValue: 0, sample: '25000', description: 'Numeric project budget (>= 0)' },
      { key: 'description', label: 'Description', required: false, type: 'text', aliases: ['description', 'scope', 'notes', 'الوصف'], sample: 'Multi-site LIMS & hardware rollout', description: 'Project scope and notes' },
    ],
  },
  {
    key: 'engineers',
    label: 'Engineers / Employees',
    dependencyOrder: 4,
    dependencies: [],
    uniqueIdentifierLabel: 'Employee ID or Email',
    allowCreateNew: false,
    description: 'Field service engineers, managers, and staff accounts. Duplicate detection uses Employee ID or Email.',
    allowedRoles: ['admin'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'employee_code', label: 'Employee ID', required: false, type: 'text', aliases: ['employee_code', 'employee id', 'emp id', 'staff id', 'id', 'الرقم الوظيفي'], sample: 'EMP-201', description: 'Unique employee ID for duplicate matching' },
      { key: 'full_name', label: 'Full Name', required: true, type: 'text', aliases: ['full_name', 'full name', 'name', 'engineer name', 'employee name', 'الاسم'], sample: 'Eng. Youssef Hassan', description: 'Employee full name (Arabic & English supported)' },
      { key: 'email', label: 'Email', required: true, type: 'email', aliases: ['email', 'e-mail', 'work email', 'البريد الإلكتروني'], sample: 'youssef.hassan@smart3s.com', description: 'Unique login email address' },
      { key: 'phone', label: 'Phone / WhatsApp (E.164)', required: true, type: 'phone', aliases: ['phone', 'phone number', 'mobile', 'whatsapp', 'رقم الهاتف'], sample: '+201005559901', description: 'Phone number for calls & WhatsApp alerts' },
      { key: 'role', label: 'Role', required: false, type: 'dropdown', allowedValues: ['engineer', 'manager', 'call_center', 'admin'], aliases: ['role', 'user role', 'الدور'], defaultValue: 'engineer', sample: 'engineer', description: 'engineer, manager, call_center, or admin' },
      { key: 'specialization', label: 'Specialization', required: false, type: 'dropdown', configCategory: 'service_type', aliases: ['specialization', 'specialty', 'service_type', 'التخصص'], defaultValue: 'SW and HW', sample: 'SW and HW', description: 'SW, HW, or SW and HW' },
      { key: 'department', label: 'Department', required: false, type: 'dropdown', configCategory: 'engineer_department', aliases: ['department', 'dept', 'القسم'], defaultValue: 'Field Operations', sample: 'Hardware & Infrastructure', description: 'Configured Department option' },
      { key: 'engineer_level', label: 'Engineer Level', required: false, type: 'dropdown', configCategory: 'engineer_level', aliases: ['engineer_level', 'level', 'grade', 'المستوى'], defaultValue: 'Field Service Engineer', sample: 'Senior Field Engineer', description: 'Configured Engineer Level option' },
      { key: 'job_title', label: 'Job Title', required: false, type: 'text', aliases: ['job_title', 'job title', 'title', 'المسمى الوظيفي'], sample: 'Senior Field Systems Engineer', description: 'Staff job title' },
      { key: 'whatsapp_opt_in', label: 'WhatsApp Opt-In', required: false, type: 'boolean', aliases: ['whatsapp_opt_in', 'whatsapp opt in', 'opt in'], defaultValue: true, sample: 'true', description: 'true / false (or Yes / No)' },
      { key: 'is_active', label: 'Active Status', required: false, type: 'boolean', aliases: ['is_active', 'active', 'status'], defaultValue: true, sample: 'true', description: 'true / false' },
      { key: 'password', label: 'Initial Password', required: false, type: 'text', aliases: ['password', 'initial password'], defaultValue: 'Welcome123!', sample: 'Welcome123!', description: 'Used only when creating new user accounts' },
    ],
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    dependencyOrder: 5,
    dependencies: [],
    uniqueIdentifierLabel: 'Supplier Code or Name',
    allowCreateNew: false,
    description: 'Hardware, spare parts, and software license vendors.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'supplier_code', label: 'Supplier Code', required: false, type: 'text', aliases: ['supplier_code', 'supplier code', 'vendor code', 'code', 'كود المورد'], sample: 'SUP-101', description: 'Unique vendor/supplier code' },
      { key: 'name', label: 'Supplier Name', required: true, type: 'text', aliases: ['name', 'supplier name', 'vendor', 'vendor name', 'اسم المورد'], sample: 'Delta Tech Supply', description: 'Company name of the supplier' },
      { key: 'category', label: 'Supply Category', required: false, type: 'text', aliases: ['category', 'type', 'التصنيف'], defaultValue: 'Hardware & Peripherals', sample: 'Network & Medical Spare Parts', description: 'Hardware, Software, Power, etc.' },
      { key: 'contact_person', label: 'Contact Person', required: false, type: 'text', aliases: ['contact_person', 'contact person', 'contact'], sample: 'Heba Sami', description: 'Account manager at supplier' },
      { key: 'phone', label: 'Phone', required: false, type: 'phone', aliases: ['phone', 'phone number', 'tel'], sample: '+20-111-555-3300', description: 'Supplier contact phone' },
      { key: 'email', label: 'Email', required: false, type: 'email', aliases: ['email', 'e-mail'], sample: 'orders@deltatech.example', description: 'Valid email address' },
      { key: 'address', label: 'Address', required: false, type: 'text', aliases: ['address', 'location'], sample: 'Maadi Tech Park, Cairo', description: 'Supplier address' },
      { key: 'country', label: 'Country', required: false, type: 'text', aliases: ['country', 'الدولة'], sample: 'Egypt', description: 'Country' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', allowedValues: ['Active', 'Inactive'], aliases: ['status'], defaultValue: 'Active', sample: 'Active', description: 'Active or Inactive' },
      { key: 'notes', label: 'Notes', required: false, type: 'text', aliases: ['notes', 'remarks'], sample: 'SLA 48h delivery', description: 'Additional vendor terms' },
    ],
  },
  {
    key: 'hardware_inventory',
    label: 'Hardware Inventory',
    dependencyOrder: 6,
    dependencies: ['suppliers', 'clients', 'sites'],
    uniqueIdentifierLabel: 'Asset Tag',
    allowCreateNew: false,
    description: 'Hardware equipment inventory in stock or deployed to client sites.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'asset_tag', label: 'Asset Tag', required: true, type: 'text', aliases: ['asset_tag', 'asset tag', 'tag', 'asset id', 'كود الأصل'], sample: 'HW-AST-501', description: 'Unique hardware asset tag' },
      { key: 'serial_number', label: 'Serial Number', required: false, type: 'text', aliases: ['serial_number', 'serial number', 'serial', 'sn', 'الرقم التسلسلي'], sample: 'SN-HP-998812', description: 'Manufacturer serial number' },
      { key: 'name', label: 'Equipment Name', required: true, type: 'text', aliases: ['name', 'equipment name', 'item name', 'اسم الجهاز'], sample: 'Zebra ZT411 Industrial Printer', description: 'Asset descriptive name' },
      { key: 'equipment_type', label: 'Equipment Type', required: false, type: 'dropdown', configCategory: 'equipment_types', aliases: ['equipment_type', 'equipment type', 'type', 'نوع الجهاز'], defaultValue: 'Rack Server', sample: 'Thermal / Label Printer', description: 'Configured Equipment Types option' },
      { key: 'manufacturer', label: 'Manufacturer', required: false, type: 'text', aliases: ['manufacturer', 'brand', 'make'], sample: 'Zebra', description: 'Hardware manufacturer' },
      { key: 'model', label: 'Model', required: false, type: 'text', aliases: ['model', 'model number'], sample: 'ZT411-300dpi', description: 'Hardware model' },
      { key: 'supplier_ref', label: 'Supplier (Code or Name)', required: false, type: 'reference', refType: 'supplier', aliases: ['supplier_ref', 'supplier', 'supplier code', 'vendor'], sample: 'SUP-001', description: 'Optional existing Supplier Code or Name' },
      { key: 'client_ref', label: 'Client (Code or Name)', required: false, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'customer', 'customer code'], sample: '', description: 'Optional deployed Client Code or Name' },
      { key: 'site_ref', label: 'Site (Code or Name)', required: false, type: 'reference', refType: 'site', aliases: ['site_ref', 'site', 'site code', 'branch'], sample: '', description: 'Optional deployed Site Code or Name' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', allowedValues: ['In Stock', 'Deployed', 'Under Maintenance', 'Retired'], aliases: ['status', 'الحالة'], defaultValue: 'In Stock', sample: 'In Stock', description: 'In Stock, Deployed, Under Maintenance, Retired' },
      { key: 'purchase_date', label: 'Purchase Date', required: false, type: 'date', aliases: ['purchase_date', 'purchase date'], sample: '2026-10-01', description: 'YYYY-MM-DD' },
      { key: 'warranty_expiry', label: 'Warranty Expiry', required: false, type: 'date', aliases: ['warranty_expiry', 'warranty expiry', 'warranty end'], sample: '2029-10-01', description: 'YYYY-MM-DD' },
      { key: 'unit_cost', label: 'Unit Cost ($)', required: false, type: 'number', aliases: ['unit_cost', 'unit cost', 'cost', 'price'], defaultValue: 0, sample: '1250', description: 'Numeric cost (>= 0)' },
      { key: 'notes', label: 'Notes', required: false, type: 'text', aliases: ['notes', 'remarks'], sample: 'Includes Ethernet card', description: 'Inventory notes' },
    ],
  },
  {
    key: 'software_licenses',
    label: 'Software Licenses',
    dependencyOrder: 7,
    dependencies: ['suppliers', 'clients', 'sites'],
    uniqueIdentifierLabel: 'License Key',
    allowCreateNew: false,
    description: 'Software product licenses, seat counts, renewals, and client assignments.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'license_key', label: 'License Key', required: true, type: 'text', aliases: ['license_key', 'license key', 'key', 'serial key', 'مفتاح الترخيص'], sample: 'LIC-3S-2026-900', description: 'Unique software license identifier' },
      { key: 'product_name', label: 'Product Name', required: true, type: 'text', aliases: ['product_name', 'product name', 'product', 'software', 'اسم البرنامج'], sample: 'LabOS LIMS 8.0 Enterprise', description: 'Licensed software product' },
      { key: 'vendor', label: 'Vendor', required: false, type: 'text', aliases: ['vendor', 'publisher'], sample: 'Smart Scientific Solutions 3S', description: 'Software vendor/publisher' },
      { key: 'supplier_ref', label: 'Supplier (Code or Name)', required: false, type: 'reference', refType: 'supplier', aliases: ['supplier_ref', 'supplier', 'supplier code'], sample: 'SUP-001', description: 'Optional procuring Supplier Code or Name' },
      { key: 'client_ref', label: 'Client (Code or Name)', required: false, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'customer', 'customer code'], sample: '', description: 'Optional assigned Client Code or Name' },
      { key: 'site_ref', label: 'Site (Code or Name)', required: false, type: 'reference', refType: 'site', aliases: ['site_ref', 'site', 'site code', 'branch'], sample: '', description: 'Optional assigned Site Code or Name' },
      { key: 'license_type', label: 'License Type', required: false, type: 'dropdown', allowedValues: ['Subscription', 'Perpetual', 'OEM', 'Site License'], aliases: ['license_type', 'license type', 'type'], defaultValue: 'Subscription', sample: 'Subscription', description: 'Subscription, Perpetual, OEM, or Site License' },
      { key: 'seats_total', label: 'Total Seats', required: false, type: 'number', aliases: ['seats_total', 'seats total', 'total seats', 'seats'], defaultValue: 1, sample: '25', description: 'Integer >= 1' },
      { key: 'seats_used', label: 'Seats Used', required: false, type: 'number', aliases: ['seats_used', 'seats used', 'used seats'], defaultValue: 0, sample: '10', description: 'Integer >= 0' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', allowedValues: ['Active', 'Expiring Soon', 'Expired', 'Suspended'], aliases: ['status'], defaultValue: 'Active', sample: 'Active', description: 'Active, Expiring Soon, Expired, or Suspended' },
      { key: 'purchase_date', label: 'Purchase Date', required: false, type: 'date', aliases: ['purchase_date', 'purchase date'], sample: '2026-01-15', description: 'YYYY-MM-DD' },
      { key: 'expiry_date', label: 'Expiry Date', required: false, type: 'date', aliases: ['expiry_date', 'expiry date', 'renewal date'], sample: '2027-01-15', description: 'YYYY-MM-DD' },
      { key: 'annual_cost', label: 'Annual Cost ($)', required: false, type: 'number', aliases: ['annual_cost', 'annual cost', 'cost', 'price'], defaultValue: 0, sample: '4500', description: 'Numeric cost (>= 0)' },
      { key: 'notes', label: 'Notes', required: false, type: 'text', aliases: ['notes', 'remarks'], sample: 'Includes 24/7 SLA updates', description: 'License terms and notes' },
    ],
  },
  {
    key: 'visits',
    label: 'Field Visits',
    dependencyOrder: 8,
    dependencies: ['clients', 'sites', 'engineers', 'projects'],
    uniqueIdentifierLabel: 'Visit Reference Number',
    allowCreateNew: true,
    description: 'Field service visits linked to Client, Site, Assigned Engineer, and optional Project.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager', 'engineer'],
    fields: [
      { key: 'reference_number', label: 'Visit Reference Number', required: false, type: 'text', aliases: ['reference_number', 'visit reference number', 'visit ref', 'ref', 'ref #', 'رقم الزيارة'], sample: '', description: 'Optional (auto-generated VIS-YYYY-XXXX if blank)' },
      { key: 'client_ref', label: 'Client (Code or Name)', required: true, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'client name', 'customer', 'customer code', 'العميل'], sample: 'CUST-901', description: 'Existing Customer Code or Client Name' },
      { key: 'site_ref', label: 'Site (Code or Name)', required: true, type: 'reference', refType: 'site', aliases: ['site_ref', 'site', 'site name', 'site code', 'branch', 'الموقع'], sample: 'SITE-CAIRO-01', description: 'Existing Site Code or Site Name belonging to Client' },
      { key: 'engineer_ref', label: 'Assigned Engineer (Emp ID/Email/Name)', required: true, type: 'reference', refType: 'engineer', aliases: ['engineer_ref', 'engineer', 'assigned engineer', 'engineer email', 'employee id', 'المهندس'], sample: 'youssef.hassan@smart3s.com', description: 'Active Engineer Employee ID, Email, or Full Name' },
      { key: 'project_ref', label: 'Project Reference (Optional)', required: false, type: 'reference', refType: 'project', aliases: ['project_ref', 'project', 'project ref', 'project reference', 'المشروع'], sample: 'PRJ-2026-101', description: 'Optional existing Project Reference Number' },
      { key: 'visit_date', label: 'Visit Date', required: true, type: 'date', aliases: ['visit_date', 'visit date', 'date', 'تاريخ الزيارة'], sample: '2026-12-30', description: 'YYYY-MM-DD' },
      { key: 'scheduled_start_time', label: 'Start Time', required: true, type: 'time', aliases: ['scheduled_start_time', 'start time', 'start', 'وقت البدء'], sample: '09:30', description: 'HH:MM (24-hour format)' },
      { key: 'scheduled_end_time', label: 'End Time', required: false, type: 'time', aliases: ['scheduled_end_time', 'end time', 'end', 'وقت الانتهاء'], sample: '11:30', description: 'HH:MM (defaults to +2 hours if omitted)' },
      { key: 'service_type', label: 'Service Type', required: true, type: 'dropdown', configCategory: 'service_type', aliases: ['service_type', 'service type', 'service', 'نوع الخدمة'], defaultValue: 'SW and HW', sample: 'SW and HW', description: 'SW, HW, or SW and HW' },
      { key: 'visit_category', label: 'Visit Category', required: false, type: 'dropdown', configCategory: 'visit_category', aliases: ['visit_category', 'visit category', 'category'], defaultValue: 'Technical Issue', sample: 'New Installation', description: 'Active Visit Category option' },
      { key: 'priority', label: 'Priority', required: false, type: 'dropdown', configCategory: 'visit_priority', aliases: ['priority', 'الأولوية'], defaultValue: 'Medium', sample: 'High', description: 'Low, Medium, High, or Critical' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', configCategory: 'visit_status', aliases: ['status', 'visit status', 'الحالة'], defaultValue: 'Assigned', sample: 'Scheduled', description: 'Active Visit Status option' },
      { key: 'purpose', label: 'Visit Purpose', required: true, type: 'text', aliases: ['purpose', 'visit purpose', 'title', 'الغرض'], sample: 'Deploy LIMS Workstation & Zebra Printer', description: 'Summary purpose of visit' },
      { key: 'description', label: 'Description', required: false, type: 'text', aliases: ['description', 'details', 'notes', 'الوصف'], sample: 'Install LIMS v8.0 client and test barcode printing.', description: 'Detailed scope' },
    ],
  },
  {
    key: 'tickets',
    label: 'Support Tickets',
    dependencyOrder: 9,
    dependencies: ['clients', 'sites', 'projects'],
    uniqueIdentifierLabel: 'Ticket Reference Number',
    allowCreateNew: true,
    description: 'Call Center support tickets linked to Client and Site.',
    allowedRoles: ['admin', 'manager', 'call_center'],
    exportRoles: ['admin', 'manager', 'call_center'],
    fields: [
      { key: 'reference_number', label: 'Ticket Reference Number', required: false, type: 'text', aliases: ['reference_number', 'ticket reference number', 'ticket ref', 'ref', 'رقم التذكرة'], sample: '', description: 'Optional (auto-generated TKT-YYYY-XXXX if blank)' },
      { key: 'client_ref', label: 'Client (Code or Name)', required: true, type: 'reference', refType: 'client', aliases: ['client_ref', 'client', 'client name', 'customer', 'customer code', 'العميل'], sample: 'CUST-901', description: 'Existing Customer Code or Client Name' },
      { key: 'site_ref', label: 'Site (Code or Name)', required: true, type: 'reference', refType: 'site', aliases: ['site_ref', 'site', 'site name', 'site code', 'branch', 'الموقع'], sample: 'SITE-CAIRO-01', description: 'Existing Site Code or Site Name belonging to Client' },
      { key: 'project_ref', label: 'Project Reference (Optional)', required: false, type: 'reference', refType: 'project', aliases: ['project_ref', 'project', 'project ref'], sample: '', description: 'Optional linked Project Reference Number' },
      { key: 'contact_person', label: 'Contact Person', required: true, type: 'text', aliases: ['contact_person', 'contact person', 'contact'], sample: 'Dr. Ahmed Mansour', description: 'Requester contact name' },
      { key: 'contact_phone', label: 'Contact Phone', required: true, type: 'phone', aliases: ['contact_phone', 'contact phone', 'phone'], sample: '+20-100-555-1234', description: 'Requester phone number' },
      { key: 'service_type', label: 'Service Type', required: true, type: 'dropdown', configCategory: 'service_type', aliases: ['service_type', 'service type', 'service'], defaultValue: 'SW and HW', sample: 'SW and HW', description: 'SW, HW, or SW and HW' },
      { key: 'issue_category', label: 'Issue Category', required: true, type: 'dropdown', configCategory: 'ticket_category', aliases: ['issue_category', 'issue category', 'category'], defaultValue: 'Software Bug / Patch', sample: 'Software Bug / Patch', description: 'Active Ticket Category option' },
      { key: 'issue_description', label: 'Issue Description', required: true, type: 'text', aliases: ['issue_description', 'issue description', 'description', 'problem'], sample: 'DICOM gateway TLS handshake failing on workstation #2', description: 'Technical issue summary' },
      { key: 'priority', label: 'Priority', required: false, type: 'dropdown', configCategory: 'ticket_priority', aliases: ['priority'], defaultValue: 'Medium', sample: 'High', description: 'Low, Medium, High, or Critical' },
      { key: 'requested_visit_date', label: 'Requested Date', required: true, type: 'date', aliases: ['requested_visit_date', 'requested date', 'date'], sample: '2026-12-30', description: 'YYYY-MM-DD' },
      { key: 'preferred_visit_time', label: 'Preferred Time', required: true, type: 'time', aliases: ['preferred_visit_time', 'preferred time', 'time'], sample: '10:00', description: 'HH:MM' },
      { key: 'preferred_end_time', label: 'Preferred End Time', required: false, type: 'time', aliases: ['preferred_end_time', 'end time'], sample: '12:00', description: 'HH:MM' },
      { key: 'status', label: 'Status', required: false, type: 'dropdown', configCategory: 'ticket_status', aliases: ['status'], defaultValue: 'Waiting for Assignment', sample: 'Waiting for Assignment', description: 'Ticket Status option' },
      { key: 'additional_notes', label: 'Additional Notes', required: false, type: 'text', aliases: ['additional_notes', 'notes'], sample: 'Call upon arrival at Gate 2', description: 'Extra instructions' },
    ],
  },
  {
    key: 'system_config',
    label: 'System Configurations (Dropdowns)',
    dependencyOrder: 10,
    dependencies: [],
    uniqueIdentifierLabel: 'Category Code + Option Code',
    allowCreateNew: false,
    description: 'Bulk manage System Configuration dropdown options across categories.',
    allowedRoles: ['admin'],
    exportRoles: ['admin'],
    fields: [
      { key: 'category_code', label: 'Category Code', required: true, type: 'text', aliases: ['category_code', 'category code', 'category'], sample: 'expense_category', description: 'Existing or new category code (e.g. visit_category, expense_category)' },
      { key: 'category_name', label: 'Category Name (if new)', required: false, type: 'text', aliases: ['category_name', 'category name'], sample: 'Expense Category', description: 'Used if creating a new category automatically' },
      { key: 'group_name', label: 'Category Group', required: false, type: 'text', aliases: ['group_name', 'group'], defaultValue: 'Custom Configuration', sample: 'Finance & Expense Configuration', description: 'Group heading in System Config' },
      { key: 'option_code', label: 'Option Code', required: true, type: 'text', aliases: ['option_code', 'option code', 'code'], sample: 'TOLL_FEE', description: 'Unique uppercase code within category' },
      { key: 'option_name', label: 'Option Display Name', required: true, type: 'text', aliases: ['option_name', 'option name', 'name', 'label'], sample: 'Highway Toll Fees', description: 'Dropdown display label (Arabic & English supported)' },
      { key: 'description', label: 'Description', required: false, type: 'text', aliases: ['description'], sample: 'Inter-city highway and bridge tolls', description: 'Option description' },
      { key: 'display_order', label: 'Display Order', required: false, type: 'number', aliases: ['display_order', 'order'], defaultValue: 50, sample: '70', description: 'Sort order integer' },
      { key: 'is_default', label: 'Is Default', required: false, type: 'boolean', aliases: ['is_default', 'default'], defaultValue: false, sample: 'false', description: 'true / false' },
      { key: 'is_active', label: 'Is Active', required: false, type: 'boolean', aliases: ['is_active', 'active'], defaultValue: true, sample: 'true', description: 'true / false' },
    ],
  },
  {
    key: 'cash_custody_expenses',
    label: 'Cash Custody & Visit Expenses',
    dependencyOrder: 11,
    dependencies: ['visits'],
    uniqueIdentifierLabel: 'Visit Ref + Description + Expense Date + Amount',
    allowCreateNew: true,
    description: 'Bulk import cash received and visit expense lines linked to existing Visits.',
    allowedRoles: ['admin', 'manager'],
    exportRoles: ['admin', 'manager'],
    fields: [
      { key: 'visit_ref', label: 'Visit Reference Number', required: true, type: 'reference', refType: 'visit', aliases: ['visit_ref', 'visit ref', 'visit reference number', 'visit', 'رقم الزيارة'], sample: 'VIS-2026-1001', description: 'Existing Visit Reference Number' },
      { key: 'cash_received', label: 'Cash Received ($)', required: false, type: 'number', aliases: ['cash_received', 'cash received', 'cash custody'], sample: '200', description: 'Optional custody amount to set/update on the visit' },
      { key: 'category', label: 'Expense Category', required: true, type: 'dropdown', configCategory: 'expense_category', aliases: ['category', 'expense_category', 'expense category'], defaultValue: 'Transportation', sample: 'Fuel', description: 'Active Expense Category option' },
      { key: 'description', label: 'Expense Description', required: true, type: 'text', aliases: ['description', 'expense description'], sample: 'Highway fuel to Cairo site', description: 'Required expense description' },
      { key: 'amount', label: 'Amount ($)', required: true, type: 'number', aliases: ['amount', 'cost', 'expense amount'], sample: '45.50', description: 'Non-negative expense amount' },
      { key: 'expense_date', label: 'Expense Date', required: true, type: 'date', aliases: ['expense_date', 'expense date', 'date'], sample: '2026-12-30', description: 'YYYY-MM-DD' },
    ],
  },
];

export function getModuleDef(moduleKey) {
  return IMPORT_MODULES.find((m) => m.key === moduleKey) || null;
}

export function canUserImportModule(user, moduleDef) {
  if (!user || !moduleDef) return false;
  return moduleDef.allowedRoles.includes(user.role);
}

export function canUserExportModule(user, moduleDef) {
  if (!user || !moduleDef) return false;
  return moduleDef.exportRoles.includes(user.role);
}

export function getPublicModuleMetadata(user) {
  return IMPORT_MODULES.map((m) => ({
    key: m.key,
    label: m.label,
    dependencyOrder: m.dependencyOrder,
    dependencies: m.dependencies,
    uniqueIdentifierLabel: m.uniqueIdentifierLabel,
    allowCreateNew: m.allowCreateNew,
    description: m.description,
    canImport: canUserImportModule(user, m),
    canExport: canUserExportModule(user, m),
    fields: m.fields.map((f) => ({
      key: f.key,
      label: f.label,
      required: f.required,
      type: f.type,
      sample: f.sample,
      description: f.description,
    })),
  }));
}

// ================= TEMPLATE GENERATION =================
export function buildTemplateWorkbookBuffer(moduleKey) {
  const mod = getModuleDef(moduleKey);
  if (!mod) throw new Error('Unknown import module');

  const headerLabels = mod.fields.map((f) => f.label);
  const sampleRow = mod.fields.map((f) => f.sample ?? '');
  const dataSheet = XLSX.utils.aoa_to_sheet([headerLabels, sampleRow]);
  dataSheet['!cols'] = mod.fields.map((f) => ({ wch: Math.max(f.label.length + 6, 20) }));

  const instrRows = [
    ['Module', mod.label],
    ['Dependency Order', `Step ${mod.dependencyOrder} of ${IMPORT_MODULES.length}`],
    ['Depends On', mod.dependencies.length ? mod.dependencies.join(', ') : 'None (standalone)'],
    ['Unique Identifier (Duplicates)', mod.uniqueIdentifierLabel],
    ['Supports Arabic & English UTF-8', 'Yes — save CSV as UTF-8 or upload .xlsx / .xls directly.'],
    [],
    ['Column Header', 'Field Key', 'Mandatory?', 'Data Type', 'Sample Value', 'Validation Rules & Notes'],
    ...mod.fields.map((f) => [
      f.label,
      f.key,
      f.required ? 'REQUIRED' : 'Optional',
      f.type,
      f.sample ?? '',
      f.description,
    ]),
  ];
  const instrSheet = XLSX.utils.aoa_to_sheet(instrRows);
  instrSheet['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 26 }, { wch: 52 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, dataSheet, 'Data');
  XLSX.utils.book_append_sheet(wb, instrSheet, 'Instructions');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// ================= PARSING & AUTO-MAPPING =================
function normalizeHeaderKey(h) {
  return String(h || '')
    .replace(/\*+/g, '')
    .replace(/\(.*?\)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[_\s-]+/g, ' ');
}

export function autoMapColumns(headers, fields) {
  const mapping = {};
  for (const field of fields) {
    const targetAliases = new Set([
      normalizeHeaderKey(field.key),
      normalizeHeaderKey(field.label),
      ...(field.aliases || []).map(normalizeHeaderKey),
    ]);
    let matched = headers.find((h) => normalizeHeaderKey(h) === normalizeHeaderKey(field.key))
      || headers.find((h) => normalizeHeaderKey(h) === normalizeHeaderKey(field.label))
      || headers.find((h) => targetAliases.has(normalizeHeaderKey(h)));
    if (!matched) {
      // Partial token match fallback
      matched = headers.find((h) => {
        const nh = normalizeHeaderKey(h);
        return nh && [...targetAliases].some((a) => a && (nh.includes(a) || a.includes(nh)));
      });
    }
    mapping[field.key] = matched || '';
  }
  return mapping;
}

export function parseUploadedSpreadsheet(fileBuffer, originalName) {
  cleanupUploadCache();
  const ext = (originalName.split('.').pop() || '').toLowerCase();
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    throw new Error('Unsupported file format. Please upload .xlsx, .xls, or .csv files.');
  }

  let workbook;
  if (ext === 'csv') {
    // Decode UTF-8 (strip optional BOM) so Arabic & international text never corrupts
    const text = fileBuffer.toString('utf8').replace(/^\uFEFF/, '');
    workbook = XLSX.read(text, { type: 'string', raw: false });
  } else {
    workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: true });
  }

  const sheetName = workbook.SheetNames.find((s) => s.toLowerCase() !== 'instructions') || workbook.SheetNames[0];
  if (!sheetName) throw new Error('The uploaded spreadsheet does not contain any worksheets.');

  const sheet = workbook.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });
  if (!aoa.length) throw new Error('The uploaded worksheet is empty.');

  const rawHeaders = aoa[0].map((h, i) => String(h ?? '').trim() || `Column_${i + 1}`);
  const rows = [];
  for (let i = 1; i < aoa.length; i++) {
    const arr = aoa[i];
    const hasAnyValue = arr.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasAnyValue) continue;
    const obj = {};
    rawHeaders.forEach((h, idx) => {
      let val = arr[idx];
      if (val instanceof Date && !Number.isNaN(val.getTime())) {
        val = val.toISOString().slice(0, 10);
      }
      obj[h] = val === undefined || val === null ? '' : String(val).trim();
    });
    rows.push({ rowNumber: i + 1, raw: obj });
  }

  if (!rows.length) {
    throw new Error('No data rows were found below the header row.');
  }

  const uploadToken = `upl-${crypto.randomUUID().slice(0, 12)}`;
  parsedUploadCache.set(uploadToken, {
    createdAt: Date.now(),
    fileName: originalName,
    fileFormat: ext,
    headers: rawHeaders,
    rows,
  });

  return { uploadToken, fileName: originalName, fileFormat: ext, headers: rawHeaders, rows };
}

export function getCachedUpload(uploadToken) {
  cleanupUploadCache();
  return parsedUploadCache.get(uploadToken) || null;
}

// ================= VALUE NORMALIZERS & VALIDATORS =================
function normalizeDateValue(val) {
  const s = String(val ?? '').trim();
  if (!s) return { ok: true, value: '' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? { ok: false, error: `Invalid date "${s}". Use YYYY-MM-DD.` } : { ok: true, value: s };
  }
  // Excel serial number
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 90000) {
      const utc = new Date(Math.round((serial - 25569) * 86400 * 1000));
      if (!Number.isNaN(utc.getTime())) return { ok: true, value: utc.toISOString().slice(0, 10) };
    }
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const y = Number(dmy[3]);
    const month = p2 <= 12 ? p2 : p1;
    const day = p2 <= 12 ? p1 : p2;
    const iso = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const d = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return { ok: true, value: iso };
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return { ok: true, value: parsed.toISOString().slice(0, 10) };
  }
  return { ok: false, error: `Invalid date "${s}". Expected YYYY-MM-DD.` };
}

function normalizeTimeValue(val) {
  const s = String(val ?? '').trim();
  if (!s) return { ok: true, value: '' };
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) {
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return { ok: true, value: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
    }
  }
  // Fractional day serial (e.g. 0.375 -> 09:00)
  if (/^0\.\d+$/.test(s)) {
    const mins = Math.round(Number(s) * 24 * 60);
    const hh = Math.floor(mins / 60) % 24;
    const mm = mins % 60;
    return { ok: true, value: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
  }
  return { ok: false, error: `Invalid time "${s}". Expected HH:MM.` };
}

function normalizeBooleanValue(val, defaultValue = true) {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return { ok: true, value: defaultValue };
  if (['true', '1', 'yes', 'y', 'active', 'enabled', 'نعم'].includes(s)) return { ok: true, value: true };
  if (['false', '0', 'no', 'n', 'inactive', 'disabled', 'لا'].includes(s)) return { ok: true, value: false };
  return { ok: false, error: `Invalid boolean "${val}". Expected true/false or Yes/No.` };
}

function addTwoHours(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + 120);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function buildLookupContext() {
  const users = db.prepare('SELECT id, employee_code, full_name, email, role, is_active FROM users').all();
  const clients = db.prepare('SELECT id, customer_code, name FROM clients').all();
  const sites = db.prepare('SELECT id, site_code, client_id, name FROM sites').all();
  const projects = db.prepare('SELECT id, reference_number, name, client_id, site_id FROM projects').all();
  const suppliers = db.prepare('SELECT id, supplier_code, name FROM suppliers').all();
  const visits = db.prepare('SELECT id, reference_number, client_id, site_id, assigned_engineer_id FROM visits').all();
  const tickets = db.prepare('SELECT id, reference_number FROM tickets').all();
  const hardware = db.prepare('SELECT id, asset_tag, serial_number FROM hardware_inventory').all();
  const licenses = db.prepare('SELECT id, license_key FROM software_licenses').all();
  const cats = db.prepare('SELECT id, code, name FROM config_categories').all();
  const opts = db.prepare('SELECT id, category_id, code, name, is_active FROM config_options').all();
  const custodies = db.prepare('SELECT visit_id, settlement_status FROM visit_cash_custody').all();
  const expenses = db.prepare('SELECT id, visit_id, description, amount, expense_date FROM visit_expenses').all();

  const configByCatCode = {};
  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  for (const cat of cats) configByCatCode[cat.code] = [];
  for (const opt of opts) {
    const cat = catById[opt.category_id];
    if (cat && opt.is_active) configByCatCode[cat.code].push(opt);
  }

  return {
    users,
    clients,
    sites,
    projects,
    suppliers,
    visits,
    tickets,
    hardware,
    licenses,
    cats,
    opts,
    custodies,
    expenses,
    configByCatCode,
    seenKeys: new Set(),
  };
}

function resolveClient(val, ctx) {
  const q = String(val || '').trim().toLowerCase();
  if (!q) return null;
  return (
    ctx.clients.find((c) => c.customer_code && c.customer_code.toLowerCase() === q) ||
    ctx.clients.find((c) => c.name.toLowerCase() === q) ||
    null
  );
}

function resolveSite(val, clientId, ctx) {
  const q = String(val || '').trim().toLowerCase();
  if (!q) return null;
  const pool = clientId ? ctx.sites.filter((s) => s.client_id === clientId) : ctx.sites;
  return (
    pool.find((s) => s.site_code && s.site_code.toLowerCase() === q) ||
    pool.find((s) => s.name.toLowerCase() === q) ||
    null
  );
}

function resolveUser(val, rolesFilter, ctx) {
  const q = String(val || '').trim().toLowerCase();
  if (!q) return null;
  const pool = rolesFilter ? ctx.users.filter((u) => rolesFilter.includes(u.role)) : ctx.users;
  return (
    pool.find((u) => u.employee_code && u.employee_code.toLowerCase() === q) ||
    pool.find((u) => u.email.toLowerCase() === q) ||
    pool.find((u) => u.full_name.toLowerCase() === q) ||
    null
  );
}

function resolveSupplier(val, ctx) {
  const q = String(val || '').trim().toLowerCase();
  if (!q) return null;
  return (
    ctx.suppliers.find((s) => s.supplier_code && s.supplier_code.toLowerCase() === q) ||
    ctx.suppliers.find((s) => s.name.toLowerCase() === q) ||
    null
  );
}

function resolveProject(val, ctx) {
  const q = String(val || '').trim().toLowerCase();
  if (!q) return null;
  return (
    ctx.projects.find((p) => p.reference_number.toLowerCase() === q) ||
    ctx.projects.find((p) => p.name.toLowerCase() === q) ||
    null
  );
}

function validateAndNormalizeRow(mod, rawRow, rowNumber, mapping, duplicateMode, ctx) {
  const errors = [];
  const data = {};
  const colFor = (fieldKey) => mapping[fieldKey] || mod.fields.find((f) => f.key === fieldKey)?.label || fieldKey;

  for (const field of mod.fields) {
    const colName = mapping[field.key];
    const rawVal = colName ? String(rawRow[colName] ?? '').trim() : '';

    if (field.required && !rawVal) {
      errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Missing mandatory field "${field.label}".` });
      continue;
    }

    if (!rawVal) {
      data[field.key] = field.defaultValue !== undefined ? field.defaultValue : '';
      continue;
    }

    if (field.type === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawVal)) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Invalid email address "${rawVal}".` });
      } else {
        data[field.key] = rawVal.toLowerCase();
      }
    } else if (field.type === 'phone') {
      const digits = rawVal.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 18) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Invalid phone number "${rawVal}" (expected 7–18 digits).` });
      } else {
        data[field.key] = rawVal;
      }
    } else if (field.type === 'number') {
      const cleaned = rawVal.replace(/[$,\s]/g, '');
      const num = Number(cleaned);
      if (!Number.isFinite(num)) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Invalid numeric value "${rawVal}".` });
      } else if (['budget', 'unit_cost', 'annual_cost', 'cash_received', 'amount', 'seats_used'].includes(field.key) && num < 0) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `"${field.label}" cannot be negative.` });
      } else if (field.key === 'gps_lat' && (num < -90 || num > 90)) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Latitude must be between -90 and 90.` });
      } else if (field.key === 'gps_lng' && (num < -180 || num > 180)) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: `Longitude must be between -180 and 180.` });
      } else {
        data[field.key] = num;
      }
    } else if (field.type === 'date') {
      const norm = normalizeDateValue(rawVal);
      if (!norm.ok) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: norm.error });
      } else {
        data[field.key] = norm.value;
      }
    } else if (field.type === 'time') {
      const norm = normalizeTimeValue(rawVal);
      if (!norm.ok) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: norm.error });
      } else {
        data[field.key] = norm.value;
      }
    } else if (field.type === 'boolean') {
      const norm = normalizeBooleanValue(rawVal, field.defaultValue);
      if (!norm.ok) {
        errors.push({ row: rowNumber, column: colFor(field.key), field: field.key, message: norm.error });
      } else {
        data[field.key] = norm.value;
      }
    } else if (field.type === 'dropdown') {
      if (field.configCategory) {
        const opts = ctx.configByCatCode[field.configCategory] || [];
        const match = opts.find(
          (o) =>
            o.name.toLowerCase() === rawVal.toLowerCase() ||
            o.code.toLowerCase() === rawVal.toLowerCase() ||
            (rawVal.toLowerCase() === 'both' && o.name === 'SW and HW')
        );
        if (!match && opts.length > 0) {
          errors.push({
            row: rowNumber,
            column: colFor(field.key),
            field: field.key,
            message: `Invalid "${field.label}" value "${rawVal}". Allowed: ${opts.map((o) => o.name).join(', ')}.`,
          });
        } else {
          data[field.key] = match ? match.name : rawVal;
        }
      } else if (field.allowedValues) {
        const match = field.allowedValues.find((v) => v.toLowerCase() === rawVal.toLowerCase());
        if (!match) {
          errors.push({
            row: rowNumber,
            column: colFor(field.key),
            field: field.key,
            message: `Invalid "${field.label}" value "${rawVal}". Allowed: ${field.allowedValues.join(', ')}.`,
          });
        } else {
          data[field.key] = match;
        }
      } else {
        data[field.key] = rawVal;
      }
    } else {
      data[field.key] = rawVal;
    }
  }

  // Reference & dependency validations
  let resolvedIds = {};
  if (mod.key === 'sites' && data.client_ref) {
    const cl = resolveClient(data.client_ref, ctx);
    if (!cl) {
      errors.push({ row: rowNumber, column: colFor('client_ref'), field: 'client_ref', message: `Customer "${data.client_ref}" not found. Import Customers first.` });
    } else {
      resolvedIds.client_id = cl.id;
    }
  }

  if (mod.key === 'projects') {
    if (data.client_ref) {
      const cl = resolveClient(data.client_ref, ctx);
      if (!cl) {
        errors.push({ row: rowNumber, column: colFor('client_ref'), field: 'client_ref', message: `Customer "${data.client_ref}" not found. Import Customers first.` });
      } else {
        resolvedIds.client_id = cl.id;
        if (data.site_ref) {
          const st = resolveSite(data.site_ref, cl.id, ctx);
          if (!st) errors.push({ row: rowNumber, column: colFor('site_ref'), field: 'site_ref', message: `Site "${data.site_ref}" not found under customer "${cl.name}".` });
          else resolvedIds.site_id = st.id;
        }
      }
    }
    if (data.manager_ref) {
      const mgr = resolveUser(data.manager_ref, ['admin', 'manager'], ctx);
      if (!mgr) errors.push({ row: rowNumber, column: colFor('manager_ref'), field: 'manager_ref', message: `Project Manager "${data.manager_ref}" not found.` });
      else resolvedIds.project_manager_id = mgr.id;
    }
  }

  if (mod.key === 'hardware_inventory' || mod.key === 'software_licenses') {
    if (data.supplier_ref) {
      const sup = resolveSupplier(data.supplier_ref, ctx);
      if (!sup) errors.push({ row: rowNumber, column: colFor('supplier_ref'), field: 'supplier_ref', message: `Supplier "${data.supplier_ref}" not found. Import Suppliers first.` });
      else resolvedIds.supplier_id = sup.id;
    }
    if (data.client_ref) {
      const cl = resolveClient(data.client_ref, ctx);
      if (!cl) errors.push({ row: rowNumber, column: colFor('client_ref'), field: 'client_ref', message: `Client "${data.client_ref}" not found.` });
      else {
        resolvedIds.client_id = cl.id;
        if (data.site_ref) {
          const st = resolveSite(data.site_ref, cl.id, ctx);
          if (!st) errors.push({ row: rowNumber, column: colFor('site_ref'), field: 'site_ref', message: `Site "${data.site_ref}" not found under "${cl.name}".` });
          else resolvedIds.site_id = st.id;
        }
      }
    } else if (data.site_ref) {
      const st = resolveSite(data.site_ref, null, ctx);
      if (!st) errors.push({ row: rowNumber, column: colFor('site_ref'), field: 'site_ref', message: `Site "${data.site_ref}" not found.` });
      else {
        resolvedIds.site_id = st.id;
        resolvedIds.client_id = st.client_id;
      }
    }
  }

  if (mod.key === 'visits') {
    let cl = null;
    if (data.client_ref) {
      cl = resolveClient(data.client_ref, ctx);
      if (!cl) errors.push({ row: rowNumber, column: colFor('client_ref'), field: 'client_ref', message: `Customer "${data.client_ref}" not found. Import Customers before Visits.` });
      else resolvedIds.client_id = cl.id;
    }
    if (data.site_ref) {
      const st = resolveSite(data.site_ref, cl?.id || null, ctx);
      if (!st) {
        errors.push({
          row: rowNumber,
          column: colFor('site_ref'),
          field: 'site_ref',
          message: cl ? `Site "${data.site_ref}" not found for customer "${cl.name}". Import Sites first.` : `Site "${data.site_ref}" not found.`,
        });
      } else {
        resolvedIds.site_id = st.id;
      }
    }
    if (data.engineer_ref) {
      const eng = resolveUser(data.engineer_ref, ['engineer'], ctx) || resolveUser(data.engineer_ref, null, ctx);
      if (!eng) errors.push({ row: rowNumber, column: colFor('engineer_ref'), field: 'engineer_ref', message: `Engineer "${data.engineer_ref}" not found. Import Engineers first.` });
      else if (!eng.is_active) errors.push({ row: rowNumber, column: colFor('engineer_ref'), field: 'engineer_ref', message: `Engineer "${eng.full_name}" is inactive.` });
      else resolvedIds.assigned_engineer_id = eng.id;
    }
    if (data.project_ref) {
      const prj = resolveProject(data.project_ref, ctx);
      if (!prj) errors.push({ row: rowNumber, column: colFor('project_ref'), field: 'project_ref', message: `Project "${data.project_ref}" not found. Import Projects first.` });
      else resolvedIds.project_id = prj.id;
    }
    if (!data.scheduled_end_time && data.scheduled_start_time && /^\d{2}:\d{2}$/.test(data.scheduled_start_time)) {
      data.scheduled_end_time = addTwoHours(data.scheduled_start_time);
    }
  }

  if (mod.key === 'tickets') {
    let cl = null;
    if (data.client_ref) {
      cl = resolveClient(data.client_ref, ctx);
      if (!cl) errors.push({ row: rowNumber, column: colFor('client_ref'), field: 'client_ref', message: `Customer "${data.client_ref}" not found.` });
      else resolvedIds.client_id = cl.id;
    }
    if (data.site_ref) {
      const st = resolveSite(data.site_ref, cl?.id || null, ctx);
      if (!st) errors.push({ row: rowNumber, column: colFor('site_ref'), field: 'site_ref', message: `Site "${data.site_ref}" not found.` });
      else resolvedIds.site_id = st.id;
    }
    if (data.project_ref) {
      const prj = resolveProject(data.project_ref, ctx);
      if (!prj) errors.push({ row: rowNumber, column: colFor('project_ref'), field: 'project_ref', message: `Project "${data.project_ref}" not found.` });
      else resolvedIds.project_id = prj.id;
    }
    if (!data.preferred_end_time && data.preferred_visit_time && /^\d{2}:\d{2}$/.test(data.preferred_visit_time)) {
      data.preferred_end_time = addTwoHours(data.preferred_visit_time);
    }
  }

  if (mod.key === 'cash_custody_expenses' && data.visit_ref) {
    const v = ctx.visits.find((item) => item.reference_number.toLowerCase() === String(data.visit_ref).toLowerCase());
    if (!v) {
      errors.push({ row: rowNumber, column: colFor('visit_ref'), field: 'visit_ref', message: `Visit "${data.visit_ref}" not found.` });
    } else {
      const cust = ctx.custodies.find((c) => c.visit_id === v.id);
      if (cust && (cust.settlement_status === 'Approved' || cust.settlement_status === 'Settled')) {
        errors.push({ row: rowNumber, column: colFor('visit_ref'), field: 'visit_ref', message: `Visit "${v.reference_number}" expenses are ${cust.settlement_status} and locked.` });
      }
      resolvedIds.visit_id = v.id;
    }
  }

  // Duplicate detection (DB + earlier rows in file)
  let duplicateId = null;
  let dupKey = '';
  if (mod.key === 'engineers') {
    const byCode = data.employee_code ? ctx.users.find((u) => u.employee_code && u.employee_code.toLowerCase() === data.employee_code.toLowerCase()) : null;
    const byEmail = data.email ? ctx.users.find((u) => u.email.toLowerCase() === data.email.toLowerCase()) : null;
    duplicateId = byCode?.id || byEmail?.id || null;
    dupKey = data.email ? `eng:${data.email.toLowerCase()}` : (data.employee_code ? `engcode:${data.employee_code.toLowerCase()}` : '');
  } else if (mod.key === 'clients') {
    const byCode = data.customer_code ? ctx.clients.find((c) => c.customer_code && c.customer_code.toLowerCase() === data.customer_code.toLowerCase()) : null;
    const byName = data.name ? ctx.clients.find((c) => c.name.toLowerCase() === data.name.toLowerCase()) : null;
    duplicateId = byCode?.id || byName?.id || null;
    dupKey = data.customer_code ? `cust:${data.customer_code.toLowerCase()}` : `custname:${String(data.name || '').toLowerCase()}`;
  } else if (mod.key === 'sites') {
    const byCode = data.site_code ? ctx.sites.find((s) => s.site_code && s.site_code.toLowerCase() === data.site_code.toLowerCase()) : null;
    const byName = (resolvedIds.client_id && data.name) ? ctx.sites.find((s) => s.client_id === resolvedIds.client_id && s.name.toLowerCase() === data.name.toLowerCase()) : null;
    duplicateId = byCode?.id || byName?.id || null;
    dupKey = data.site_code ? `site:${data.site_code.toLowerCase()}` : `sitename:${resolvedIds.client_id || ''}:${String(data.name || '').toLowerCase()}`;
  } else if (mod.key === 'projects' && data.reference_number) {
    const ex = ctx.projects.find((p) => p.reference_number.toLowerCase() === data.reference_number.toLowerCase());
    duplicateId = ex?.id || null;
    dupKey = `prj:${data.reference_number.toLowerCase()}`;
  } else if (mod.key === 'suppliers') {
    const ex = (data.supplier_code ? ctx.suppliers.find((s) => s.supplier_code && s.supplier_code.toLowerCase() === data.supplier_code.toLowerCase()) : null)
      || (data.name ? ctx.suppliers.find((s) => s.name.toLowerCase() === data.name.toLowerCase()) : null);
    duplicateId = ex?.id || null;
    dupKey = data.supplier_code ? `sup:${data.supplier_code.toLowerCase()}` : `supname:${String(data.name || '').toLowerCase()}`;
  } else if (mod.key === 'hardware_inventory' && data.asset_tag) {
    const ex = ctx.hardware.find((h) => h.asset_tag.toLowerCase() === data.asset_tag.toLowerCase());
    duplicateId = ex?.id || null;
    dupKey = `hw:${data.asset_tag.toLowerCase()}`;
  } else if (mod.key === 'software_licenses' && data.license_key) {
    const ex = ctx.licenses.find((l) => l.license_key.toLowerCase() === data.license_key.toLowerCase());
    duplicateId = ex?.id || null;
    dupKey = `lic:${data.license_key.toLowerCase()}`;
  } else if (mod.key === 'visits' && data.reference_number) {
    const ex = ctx.visits.find((v) => v.reference_number.toLowerCase() === data.reference_number.toLowerCase());
    duplicateId = ex?.id || null;
    dupKey = `vis:${data.reference_number.toLowerCase()}`;
  } else if (mod.key === 'tickets' && data.reference_number) {
    const ex = ctx.tickets.find((t) => t.reference_number.toLowerCase() === data.reference_number.toLowerCase());
    duplicateId = ex?.id || null;
    dupKey = `tkt:${data.reference_number.toLowerCase()}`;
  } else if (mod.key === 'system_config' && data.category_code && data.option_code) {
    const cat = ctx.cats.find((c) => c.code.toLowerCase() === data.category_code.toLowerCase());
    const ex = cat ? ctx.opts.find((o) => o.category_id === cat.id && o.code.toLowerCase() === data.option_code.toLowerCase()) : null;
    duplicateId = ex?.id || null;
    dupKey = `cfg:${data.category_code.toLowerCase()}:${data.option_code.toLowerCase()}`;
  } else if (mod.key === 'cash_custody_expenses' && resolvedIds.visit_id && data.description) {
    const ex = ctx.expenses.find(
      (e) =>
        e.visit_id === resolvedIds.visit_id &&
        e.description.toLowerCase() === data.description.toLowerCase() &&
        e.expense_date === data.expense_date &&
        Number(e.amount) === Number(data.amount)
    );
    duplicateId = ex?.id || null;
    dupKey = `exp:${resolvedIds.visit_id}:${data.description.toLowerCase()}:${data.expense_date}:${data.amount}`;
  }

  let duplicateInFile = false;
  if (dupKey && ctx.seenKeys.has(dupKey)) {
    duplicateInFile = true;
  } else if (dupKey) {
    ctx.seenKeys.add(dupKey);
  }

  const isDuplicate = Boolean(duplicateId || duplicateInFile);
  if (isDuplicate && duplicateMode === 'create_new' && !mod.allowCreateNew) {
    errors.push({
      row: rowNumber,
      column: mod.uniqueIdentifierLabel,
      field: 'duplicate',
      message: `Duplicate identifier detected and "${mod.label}" does not allow duplicate unique keys. Choose Skip or Update Existing.`,
    });
  }

  const status = errors.length > 0 ? 'invalid' : isDuplicate ? 'duplicate' : 'valid';
  return {
    rowNumber,
    status,
    isDuplicate,
    duplicateId,
    duplicateInFile,
    errors,
    data,
    resolvedIds,
    raw: rawRow,
  };
}

export function validateImportRows(moduleKey, rows, mapping, duplicateMode = 'skip') {
  const mod = getModuleDef(moduleKey);
  if (!mod) throw new Error('Unknown import module');

  const ctx = buildLookupContext();
  const evaluated = [];
  const allErrors = [];

  for (const r of rows) {
    const item = validateAndNormalizeRow(mod, r.raw || r, r.rowNumber, mapping, duplicateMode, ctx);
    evaluated.push(item);
    for (const err of item.errors) allErrors.push(err);
  }

  const validCount = evaluated.filter((e) => e.status === 'valid').length;
  const duplicateCount = evaluated.filter((e) => e.status === 'duplicate').length;
  const invalidCount = evaluated.filter((e) => e.status === 'invalid').length;

  let readyForImportCount = validCount;
  if (duplicateMode === 'update' || (duplicateMode === 'create_new' && mod.allowCreateNew)) {
    readyForImportCount += duplicateCount;
  }

  return {
    module: {
      key: mod.key,
      label: mod.label,
      allowCreateNew: mod.allowCreateNew,
      uniqueIdentifierLabel: mod.uniqueIdentifierLabel,
      dependencies: mod.dependencies,
    },
    duplicateMode,
    summary: {
      totalRows: evaluated.length,
      validCount,
      invalidCount,
      duplicateCount,
      readyForImportCount,
    },
    validationErrors: allErrors,
    previewRows: evaluated.slice(0, 100),
    evaluatedRows: evaluated,
  };
}

// ================= BATCH EXECUTION =================
function nextRef(table, prefix, start = 1001) {
  const y = new Date().getFullYear();
  const rows = db.prepare(`SELECT reference_number FROM ${table} WHERE reference_number LIKE ?`).all(`${prefix}-${y}-%`);
  let max = start - 1;
  for (const r of rows) {
    const n = Number(String(r.reference_number).split('-').pop());
    if (!Number.isNaN(n) && n > max) max = n;
  }
  let seq = max + 1;
  while (db.prepare(`SELECT 1 FROM ${table} WHERE reference_number = ?`).get(`${prefix}-${y}-${String(seq).padStart(4, '0')}`)) {
    seq += 1;
  }
  return `${prefix}-${y}-${String(seq).padStart(4, '0')}`;
}

function upsertOneValidatedRow(modKey, item, duplicateMode, user) {
  const { data, resolvedIds, isDuplicate, duplicateId } = item;

  if (isDuplicate && duplicateMode === 'skip') {
    return 'skipped';
  }
  const doUpdate = isDuplicate && Boolean(duplicateId) && duplicateMode === 'update';

  if (modKey === 'clients') {
    if (doUpdate) {
      db.prepare(`
        UPDATE clients SET customer_code=COALESCE(NULLIF(?, ''), customer_code), name=?, industry=?, contact_person=?, phone=?, email=?, address=?, account_status=?, updated_at=datetime('now')
        WHERE id=?
      `).run(data.customer_code, data.name, data.industry, data.contact_person, data.phone, data.email, data.address, data.account_status, duplicateId);
      return 'updated';
    }
    const id = `cli-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO clients (id, customer_code, name, industry, contact_person, phone, email, address, account_status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(id, data.customer_code || `CUST-${id.slice(4).toUpperCase()}`, data.name, data.industry, data.contact_person, data.phone, data.email, data.address, data.account_status);
    return 'imported';
  }

  if (modKey === 'sites') {
    const swArr = data.installed_software ? String(data.installed_software).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const hwArr = data.installed_hardware ? String(data.installed_hardware).split(',').map((s) => s.trim()).filter(Boolean) : [];
    if (doUpdate) {
      db.prepare(`
        UPDATE sites SET site_code=COALESCE(NULLIF(?, ''), site_code), client_id=?, name=?, address=?, gps_lat=?, gps_lng=?, contact_person=?, contact_phone=?,
        supported_services=?, site_type=?, site_category=?, installed_software=?, installed_hardware=?, notes=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        data.site_code, resolvedIds.client_id, data.name, data.address,
        data.gps_lat === '' ? null : Number(data.gps_lat), data.gps_lng === '' ? null : Number(data.gps_lng),
        data.contact_person, data.contact_phone, data.supported_services, data.site_type, data.site_category,
        JSON.stringify(swArr), JSON.stringify(hwArr), data.notes, duplicateId
      );
      return 'updated';
    }
    const id = `site-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO sites (id, site_code, client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, site_type, site_category, installed_software, installed_hardware, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, data.site_code || `SITE-${id.slice(5).toUpperCase()}`, resolvedIds.client_id, data.name, data.address,
      data.gps_lat === '' ? null : Number(data.gps_lat), data.gps_lng === '' ? null : Number(data.gps_lng),
      data.contact_person, data.contact_phone, data.supported_services, data.site_type, data.site_category,
      JSON.stringify(swArr), JSON.stringify(hwArr), data.notes
    );
    return 'imported';
  }

  if (modKey === 'projects') {
    if (doUpdate) {
      db.prepare(`
        UPDATE projects SET name=?, client_id=?, site_id=?, project_manager_id=?, service_type=?, status=?, start_date=?, end_date=?, budget=?, description=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        data.name, resolvedIds.client_id, resolvedIds.site_id || null, resolvedIds.project_manager_id || null,
        data.service_type, data.status, data.start_date, data.end_date, Number(data.budget || 0), data.description, duplicateId
      );
      return 'updated';
    }
    const id = `prj-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO projects (id, reference_number, name, client_id, site_id, project_manager_id, service_type, status, start_date, end_date, budget, description, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, data.reference_number, data.name, resolvedIds.client_id, resolvedIds.site_id || null,
      resolvedIds.project_manager_id || null, data.service_type, data.status,
      data.start_date, data.end_date, Number(data.budget || 0), data.description
    );
    return 'imported';
  }

  if (modKey === 'engineers') {
    if (doUpdate) {
      db.prepare(`
        UPDATE users SET employee_code=COALESCE(NULLIF(?, ''), employee_code), full_name=?, phone=?, role=?, specialization=?, department=?, engineer_level=?, job_title=?, whatsapp_opt_in=?, is_active=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        data.employee_code, data.full_name, data.phone, data.role, data.specialization,
        data.department, data.engineer_level, data.job_title, data.whatsapp_opt_in ? 1 : 0, data.is_active ? 1 : 0, duplicateId
      );
      return 'updated';
    }
    const id = `u-${crypto.randomUUID().slice(0, 8)}`;
    const hash = hashPassword(data.password || 'Welcome123!');
    db.prepare(`
      INSERT INTO users (id, employee_code, full_name, email, password_hash, phone, whatsapp_opt_in, job_title, department, engineer_level, role, specialization, is_active, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, data.employee_code || `EMP-${id.slice(2, 6).toUpperCase()}`, data.full_name, data.email, hash,
      data.phone, data.whatsapp_opt_in ? 1 : 0, data.job_title, data.department, data.engineer_level,
      data.role, data.specialization, data.is_active ? 1 : 0
    );
    return 'imported';
  }

  if (modKey === 'suppliers') {
    if (doUpdate) {
      db.prepare(`
        UPDATE suppliers SET supplier_code=COALESCE(NULLIF(?, ''), supplier_code), name=?, category=?, contact_person=?, phone=?, email=?, address=?, country=?, status=?, notes=?, updated_at=datetime('now')
        WHERE id=?
      `).run(data.supplier_code, data.name, data.category, data.contact_person, data.phone, data.email, data.address, data.country, data.status, data.notes, duplicateId);
      return 'updated';
    }
    const id = `sup-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO suppliers (id, supplier_code, name, category, contact_person, phone, email, address, country, status, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(id, data.supplier_code || `SUP-${id.slice(4, 8).toUpperCase()}`, data.name, data.category, data.contact_person, data.phone, data.email, data.address, data.country, data.status, data.notes);
    return 'imported';
  }

  if (modKey === 'hardware_inventory') {
    if (doUpdate) {
      db.prepare(`
        UPDATE hardware_inventory SET serial_number=?, name=?, equipment_type=?, manufacturer=?, model=?, supplier_id=?, client_id=?, site_id=?, status=?, purchase_date=?, warranty_expiry=?, unit_cost=?, notes=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        data.serial_number, data.name, data.equipment_type, data.manufacturer, data.model,
        resolvedIds.supplier_id || null, resolvedIds.client_id || null, resolvedIds.site_id || null,
        data.status, data.purchase_date, data.warranty_expiry, Number(data.unit_cost || 0), data.notes, duplicateId
      );
      return 'updated';
    }
    const id = `hw-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO hardware_inventory (id, asset_tag, serial_number, name, equipment_type, manufacturer, model, supplier_id, client_id, site_id, status, purchase_date, warranty_expiry, unit_cost, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, data.asset_tag, data.serial_number, data.name, data.equipment_type, data.manufacturer, data.model,
      resolvedIds.supplier_id || null, resolvedIds.client_id || null, resolvedIds.site_id || null,
      data.status, data.purchase_date, data.warranty_expiry, Number(data.unit_cost || 0), data.notes
    );
    return 'imported';
  }

  if (modKey === 'software_licenses') {
    if (doUpdate) {
      db.prepare(`
        UPDATE software_licenses SET product_name=?, vendor=?, supplier_id=?, client_id=?, site_id=?, license_type=?, seats_total=?, seats_used=?, status=?, purchase_date=?, expiry_date=?, annual_cost=?, notes=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        data.product_name, data.vendor, resolvedIds.supplier_id || null, resolvedIds.client_id || null, resolvedIds.site_id || null,
        data.license_type, Number(data.seats_total || 1), Number(data.seats_used || 0), data.status,
        data.purchase_date, data.expiry_date, Number(data.annual_cost || 0), data.notes, duplicateId
      );
      return 'updated';
    }
    const id = `lic-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO software_licenses (id, license_key, product_name, vendor, supplier_id, client_id, site_id, license_type, seats_total, seats_used, status, purchase_date, expiry_date, annual_cost, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, data.license_key, data.product_name, data.vendor, resolvedIds.supplier_id || null,
      resolvedIds.client_id || null, resolvedIds.site_id || null, data.license_type,
      Number(data.seats_total || 1), Number(data.seats_used || 0), data.status,
      data.purchase_date, data.expiry_date, Number(data.annual_cost || 0), data.notes
    );
    return 'imported';
  }

  if (modKey === 'visits') {
    if (doUpdate) {
      db.prepare(`
        UPDATE visits SET client_id=?, site_id=?, assigned_engineer_id=?, project_id=?, visit_date=?, scheduled_start_time=?, scheduled_end_time=?,
        service_type=?, visit_category=?, priority=?, status=?, purpose=?, description=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        resolvedIds.client_id, resolvedIds.site_id, resolvedIds.assigned_engineer_id, resolvedIds.project_id || null,
        data.visit_date, data.scheduled_start_time, data.scheduled_end_time, data.service_type, data.visit_category,
        data.priority, data.status, data.purpose, data.description, duplicateId
      );
      return 'updated';
    }
    const id = `v-${crypto.randomUUID().slice(0, 8)}`;
    const ref = (!data.reference_number || (isDuplicate && duplicateMode === 'create_new'))
      ? nextRef('visits', 'VIS', 1001)
      : data.reference_number;
    db.prepare(`
      INSERT INTO visits (id, reference_number, client_id, site_id, assigned_engineer_id, project_id, created_by, visit_date, scheduled_start_time, scheduled_end_time, service_type, visit_category, priority, status, purpose, description, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, ref, resolvedIds.client_id, resolvedIds.site_id, resolvedIds.assigned_engineer_id,
      resolvedIds.project_id || null, user.id, data.visit_date, data.scheduled_start_time,
      data.scheduled_end_time, data.service_type, data.visit_category, data.priority, data.status, data.purpose, data.description
    );
    return 'imported';
  }

  if (modKey === 'tickets') {
    if (doUpdate) {
      db.prepare(`
        UPDATE tickets SET client_id=?, site_id=?, project_id=?, contact_person=?, contact_phone=?, service_type=?, issue_category=?, issue_description=?,
        priority=?, requested_visit_date=?, preferred_visit_time=?, preferred_end_time=?, status=?, additional_notes=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        resolvedIds.client_id, resolvedIds.site_id, resolvedIds.project_id || null, data.contact_person, data.contact_phone,
        data.service_type, data.issue_category, data.issue_description, data.priority, data.requested_visit_date,
        data.preferred_visit_time, data.preferred_end_time, data.status, data.additional_notes, duplicateId
      );
      return 'updated';
    }
    const id = `t-${crypto.randomUUID().slice(0, 8)}`;
    const ref = (!data.reference_number || (isDuplicate && duplicateMode === 'create_new'))
      ? nextRef('tickets', 'TKT', 2001)
      : data.reference_number;
    db.prepare(`
      INSERT INTO tickets (id, reference_number, client_id, site_id, project_id, contact_person, contact_phone, service_type, issue_category, issue_description, priority, requested_visit_date, preferred_visit_time, preferred_end_time, additional_notes, status, created_by, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      id, ref, resolvedIds.client_id, resolvedIds.site_id, resolvedIds.project_id || null,
      data.contact_person, data.contact_phone, data.service_type, data.issue_category, data.issue_description,
      data.priority, data.requested_visit_date, data.preferred_visit_time, data.preferred_end_time,
      data.additional_notes, data.status, user.id
    );
    return 'imported';
  }

  if (modKey === 'system_config') {
    let cat = db.prepare('SELECT * FROM config_categories WHERE LOWER(code) = ?').get(data.category_code.toLowerCase());
    if (!cat) {
      const catId = `cat-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(`
        INSERT INTO config_categories (id, code, name, group_name, description, is_active, created_by)
        VALUES (?, ?, ?, ?, '', 1, ?)
      `).run(catId, data.category_code.toLowerCase(), data.category_name || data.category_code, data.group_name || 'Custom Configuration', user.id);
      cat = db.prepare('SELECT * FROM config_categories WHERE id = ?').get(catId);
    }
    if (doUpdate) {
      db.prepare(`
        UPDATE config_options SET name=?, description=?, display_order=?, is_default=?, is_active=?, updated_at=datetime('now')
        WHERE id=?
      `).run(data.option_name, data.description, Number(data.display_order || 50), data.is_default ? 1 : 0, data.is_active ? 1 : 0, duplicateId);
      return 'updated';
    }
    const optId = `opt-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO config_options (id, category_id, code, name, description, display_order, is_default, is_active, created_by, created_by_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      optId, cat.id, data.option_code.toUpperCase(), data.option_name, data.description,
      Number(data.display_order || 50), data.is_default ? 1 : 0, data.is_active ? 1 : 0, user.id, user.full_name
    );
    return 'imported';
  }

  if (modKey === 'cash_custody_expenses') {
    const vid = resolvedIds.visit_id;
    let custody = db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(vid);
    if (!custody) {
      db.prepare(`
        INSERT INTO visit_cash_custody (id, visit_id, cash_received, total_expenses, remaining_balance, additional_spent, settlement_status, is_demo)
        VALUES (?, ?, ?, 0, ?, 0, 'Not Submitted', 0)
      `).run(`cust-${crypto.randomUUID().slice(0, 8)}`, vid, Number(data.cash_received || 0), Number(data.cash_received || 0));
      custody = db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(vid);
    } else if (data.cash_received !== '' && data.cash_received !== undefined) {
      db.prepare("UPDATE visit_cash_custody SET cash_received = ?, updated_at = datetime('now') WHERE visit_id = ?").run(Number(data.cash_received), vid);
    }

    if (doUpdate) {
      db.prepare("UPDATE visit_expenses SET category=?, amount=?, expense_date=?, updated_at=datetime('now') WHERE id=?")
        .run(data.category, Number(data.amount), data.expense_date, duplicateId);
    } else {
      db.prepare(`
        INSERT INTO visit_expenses (id, visit_id, category, description, amount, expense_date, created_by, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      `).run(`exp-${crypto.randomUUID().slice(0, 8)}`, vid, data.category, data.description, Number(data.amount), data.expense_date, user.id);
    }

    const latestCust = db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(vid);
    const sumRow = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM visit_expenses WHERE visit_id = ?').get(vid);
    const cash = Math.round((Number(latestCust.cash_received) || 0) * 100) / 100;
    const total = Math.round((Number(sumRow.total) || 0) * 100) / 100;
    const rem = Math.round(Math.max(0, cash - total) * 100) / 100;
    const add = Math.round(Math.max(0, total - cash) * 100) / 100;
    db.prepare(`
      UPDATE visit_cash_custody SET cash_received=?, total_expenses=?, remaining_balance=?, additional_spent=?, updated_at=datetime('now') WHERE visit_id=?
    `).run(cash, total, rem, add, vid);

    return doUpdate ? 'updated' : 'imported';
  }

  throw new Error(`Unsupported module: ${modKey}`);
}

export async function startImportJob({ moduleKey, rows, fileName, fileFormat, mapping, duplicateMode, idempotencyKey, user, onAudit }) {
  const mod = getModuleDef(moduleKey);
  if (!mod) throw new Error('Unknown import module');

  if (idempotencyKey) {
    const existing = db.prepare('SELECT * FROM import_jobs WHERE idempotency_key = ?').get(idempotencyKey);
    if (existing) {
      return {
        deduplicated: true,
        job: formatJobRow(existing),
      };
    }
  }

  const validation = validateImportRows(moduleKey, rows, mapping, duplicateMode);
  const jobId = `imp-${crypto.randomUUID().slice(0, 10)}`;
  const initialErrors = [];

  db.prepare(`
    INSERT INTO import_jobs (
      id, idempotency_key, module_key, module_label, file_name, file_format, duplicate_mode,
      status, total_rows, valid_rows, imported_count, updated_count, skipped_count, failed_count,
      progress_pct, column_mapping, error_rows, summary, created_by, created_by_name, created_by_role
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, 0, 0, 0, 0, 0, ?, '[]', '{}', ?, ?, ?)
  `).run(
    jobId,
    idempotencyKey || null,
    mod.key,
    mod.label,
    fileName || 'upload.xlsx',
    fileFormat || 'xlsx',
    duplicateMode,
    validation.summary.totalRows,
    validation.summary.readyForImportCount,
    JSON.stringify(mapping || {}),
    user.id,
    user.full_name,
    user.role
  );

  // Separate invalid rows cleanly so they are never silently imported
  for (const item of validation.evaluatedRows) {
    if (item.status === 'invalid') {
      initialErrors.push({
        rowNumber: item.rowNumber,
        raw: item.raw,
        reasons: item.errors.map((e) => `[${e.column}] ${e.message}`),
      });
    }
  }

  const processable = validation.evaluatedRows.filter((e) => e.status === 'valid' || e.status === 'duplicate');

  // Batch runner yielding between chunks of 100 rows
  const runBatches = async () => {
    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = initialErrors.length;
    const errorRows = [...initialErrors];
    const total = validation.evaluatedRows.length || 1;
    const CHUNK_SIZE = 100;

    for (let i = 0; i < processable.length; i += CHUNK_SIZE) {
      const chunk = processable.slice(i, i + CHUNK_SIZE);
      db.exec('BEGIN IMMEDIATE;');
      try {
        for (const item of chunk) {
          try {
            const outcome = upsertOneValidatedRow(mod.key, item, duplicateMode, user);
            if (outcome === 'imported') importedCount += 1;
            else if (outcome === 'updated') updatedCount += 1;
            else if (outcome === 'skipped') skippedCount += 1;
          } catch (rowErr) {
            failedCount += 1;
            errorRows.push({
              rowNumber: item.rowNumber,
              raw: item.raw,
              reasons: [rowErr.message || 'Database insert/update failed'],
            });
          }
        }
        db.exec('COMMIT;');
      } catch (txErr) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        for (const item of chunk) {
          failedCount += 1;
          errorRows.push({
            rowNumber: item.rowNumber,
            raw: item.raw,
            reasons: [`Batch transaction rolled back: ${txErr.message}`],
          });
        }
      }

      const processedSoFar = Math.min(total, initialErrors.length + i + chunk.length);
      const pct = Math.min(99, Math.round((processedSoFar / total) * 100));
      db.prepare(`
        UPDATE import_jobs SET imported_count=?, updated_count=?, skipped_count=?, failed_count=?, progress_pct=?, error_rows=? WHERE id=?
      `).run(importedCount, updatedCount, skippedCount, failedCount, pct, JSON.stringify(errorRows), jobId);

      await new Promise((resolve) => setImmediate(resolve));
    }

    const finalStatus =
      failedCount > 0 && importedCount + updatedCount === 0
        ? 'failed'
        : failedCount > 0
        ? 'partial'
        : 'completed';

    const summary = {
      totalRows: validation.summary.totalRows,
      importedCount,
      updatedCount,
      skippedCount,
      failedCount,
    };

    db.prepare(`
      UPDATE import_jobs
      SET status=?, imported_count=?, updated_count=?, skipped_count=?, failed_count=?, progress_pct=100,
          error_rows=?, summary=?, completed_at=datetime('now')
      WHERE id=?
    `).run(finalStatus, importedCount, updatedCount, skippedCount, failedCount, JSON.stringify(errorRows), JSON.stringify(summary), jobId);

    onAudit?.({
      jobId,
      module: mod.key,
      fileName,
      duplicateMode,
      ...summary,
      status: finalStatus,
    });
  };

  // Synchronous wait for <= 300 rows so UI feels instantaneous, background async for larger imports
  if (processable.length <= 300) {
    await runBatches();
  } else {
    void runBatches();
  }

  const jobRow = db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(jobId);
  return { deduplicated: false, job: formatJobRow(jobRow) };
}

export function formatJobRow(row) {
  if (!row) return null;
  return {
    ...row,
    column_mapping: row.column_mapping ? JSON.parse(row.column_mapping) : {},
    error_rows: row.error_rows ? JSON.parse(row.error_rows) : [],
    summary: row.summary ? JSON.parse(row.summary) : {},
  };
}

export function buildFailedRowsWorkbookBuffer(jobId) {
  const job = formatJobRow(db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(jobId));
  if (!job) return null;
  const rows = (job.error_rows || []).map((err) => ({
    Row_Number: err.rowNumber,
    Failure_Reasons: (err.reasons || []).join(' | '),
    ...(err.raw || {}),
  }));
  const ws = rows.length
    ? XLSX.utils.json_to_sheet(rows)
    : XLSX.utils.aoa_to_sheet([['Message'], ['No failed rows recorded for this import job.']]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Failed_Records');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// ================= EXPORT WITH FILTERS & ARABIC/ENGLISH UTF-8 =================
export function getExportRowsForModule(moduleKey, user, filters = {}) {
  const q = String(filters.search || '').trim().toLowerCase();

  if (moduleKey === 'clients') {
    const rows = db.prepare('SELECT * FROM clients ORDER BY name ASC').all().filter((r) => {
      if (q && !`${r.customer_code} ${r.name} ${r.industry} ${r.contact_person} ${r.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      columns: ['customer_code', 'name', 'industry', 'contact_person', 'phone', 'email', 'address', 'account_status'],
      rows,
    };
  }

  if (moduleKey === 'sites') {
    const rows = db.prepare(`
      SELECT s.*, c.customer_code as client_code, c.name as client_name
      FROM sites s JOIN clients c ON s.client_id = c.id
      ORDER BY c.name ASC, s.name ASC
    `).all().map((r) => ({
      site_code: r.site_code || '',
      client_ref: r.client_code || r.client_name,
      client_name: r.client_name,
      name: r.name,
      address: r.address,
      contact_person: r.contact_person,
      contact_phone: r.contact_phone,
      supported_services: r.supported_services,
      site_type: r.site_type,
      site_category: r.site_category,
      gps_lat: r.gps_lat ?? '',
      gps_lng: r.gps_lng ?? '',
      installed_software: JSON.parse(r.installed_software || '[]').join(', '),
      installed_hardware: JSON.parse(r.installed_hardware || '[]').join(', '),
      notes: r.notes || '',
    })).filter((r) => {
      if (filters.client_id) {
        const cl = db.prepare('SELECT customer_code, name FROM clients WHERE id = ?').get(filters.client_id);
        if (cl && r.client_name !== cl.name) return false;
      }
      if (q && !`${r.site_code} ${r.name} ${r.client_name} ${r.address}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      columns: ['site_code', 'client_ref', 'client_name', 'name', 'address', 'contact_person', 'contact_phone', 'supported_services', 'site_type', 'site_category', 'gps_lat', 'gps_lng', 'installed_software', 'installed_hardware', 'notes'],
      rows,
    };
  }

  if (moduleKey === 'projects') {
    const rows = db.prepare(`
      SELECT p.*, c.customer_code as client_code, c.name as client_name, s.site_code, s.name as site_name, u.full_name as manager_name
      FROM projects p
      JOIN clients c ON p.client_id = c.id
      LEFT JOIN sites s ON p.site_id = s.id
      LEFT JOIN users u ON p.project_manager_id = u.id
      ORDER BY p.created_at DESC
    `).all().filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (filters.service_type && r.service_type !== filters.service_type) return false;
      if (q && !`${r.reference_number} ${r.name} ${r.client_name}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      reference_number: r.reference_number,
      name: r.name,
      client_ref: r.client_code || r.client_name,
      site_ref: r.site_code || r.site_name || '',
      manager_ref: r.manager_name || '',
      service_type: r.service_type,
      status: r.status,
      start_date: r.start_date,
      end_date: r.end_date,
      budget: r.budget,
      description: r.description,
    }));
    return {
      columns: ['reference_number', 'name', 'client_ref', 'site_ref', 'manager_ref', 'service_type', 'status', 'start_date', 'end_date', 'budget', 'description'],
      rows,
    };
  }

  if (moduleKey === 'engineers') {
    const rows = db.prepare('SELECT * FROM users ORDER BY full_name ASC').all().filter((r) => {
      if (filters.role && r.role !== filters.role) return false;
      if (q && !`${r.employee_code} ${r.full_name} ${r.email} ${r.department}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      employee_code: r.employee_code || '',
      full_name: r.full_name,
      email: r.email,
      phone: r.phone,
      role: r.role,
      specialization: r.specialization,
      department: r.department,
      engineer_level: r.engineer_level,
      job_title: r.job_title,
      whatsapp_opt_in: r.whatsapp_opt_in ? 'true' : 'false',
      is_active: r.is_active ? 'true' : 'false',
    }));
    return {
      columns: ['employee_code', 'full_name', 'email', 'phone', 'role', 'specialization', 'department', 'engineer_level', 'job_title', 'whatsapp_opt_in', 'is_active'],
      rows,
    };
  }

  if (moduleKey === 'suppliers') {
    const rows = db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all().filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (q && !`${r.supplier_code} ${r.name} ${r.category} ${r.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      columns: ['supplier_code', 'name', 'category', 'contact_person', 'phone', 'email', 'address', 'country', 'status', 'notes'],
      rows,
    };
  }

  if (moduleKey === 'hardware_inventory') {
    const rows = db.prepare(`
      SELECT h.*, sup.supplier_code, sup.name as supplier_name, c.customer_code, c.name as client_name, s.site_code, s.name as site_name
      FROM hardware_inventory h
      LEFT JOIN suppliers sup ON h.supplier_id = sup.id
      LEFT JOIN clients c ON h.client_id = c.id
      LEFT JOIN sites s ON h.site_id = s.id
      ORDER BY h.asset_tag ASC
    `).all().filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (q && !`${r.asset_tag} ${r.serial_number} ${r.name} ${r.manufacturer} ${r.model}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      asset_tag: r.asset_tag,
      serial_number: r.serial_number,
      name: r.name,
      equipment_type: r.equipment_type,
      manufacturer: r.manufacturer,
      model: r.model,
      supplier_ref: r.supplier_code || r.supplier_name || '',
      client_ref: r.customer_code || r.client_name || '',
      site_ref: r.site_code || r.site_name || '',
      status: r.status,
      purchase_date: r.purchase_date,
      warranty_expiry: r.warranty_expiry,
      unit_cost: r.unit_cost,
      notes: r.notes,
    }));
    return {
      columns: ['asset_tag', 'serial_number', 'name', 'equipment_type', 'manufacturer', 'model', 'supplier_ref', 'client_ref', 'site_ref', 'status', 'purchase_date', 'warranty_expiry', 'unit_cost', 'notes'],
      rows,
    };
  }

  if (moduleKey === 'software_licenses') {
    const rows = db.prepare(`
      SELECT l.*, sup.supplier_code, sup.name as supplier_name, c.customer_code, c.name as client_name, s.site_code, s.name as site_name
      FROM software_licenses l
      LEFT JOIN suppliers sup ON l.supplier_id = sup.id
      LEFT JOIN clients c ON l.client_id = c.id
      LEFT JOIN sites s ON l.site_id = s.id
      ORDER BY l.product_name ASC
    `).all().filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (q && !`${r.license_key} ${r.product_name} ${r.vendor}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      license_key: r.license_key,
      product_name: r.product_name,
      vendor: r.vendor,
      supplier_ref: r.supplier_code || r.supplier_name || '',
      client_ref: r.customer_code || r.client_name || '',
      site_ref: r.site_code || r.site_name || '',
      license_type: r.license_type,
      seats_total: r.seats_total,
      seats_used: r.seats_used,
      status: r.status,
      purchase_date: r.purchase_date,
      expiry_date: r.expiry_date,
      annual_cost: r.annual_cost,
      notes: r.notes,
    }));
    return {
      columns: ['license_key', 'product_name', 'vendor', 'supplier_ref', 'client_ref', 'site_ref', 'license_type', 'seats_total', 'seats_used', 'status', 'purchase_date', 'expiry_date', 'annual_cost', 'notes'],
      rows,
    };
  }

  if (moduleKey === 'visits') {
    let sql = `
      SELECT v.*, c.customer_code, c.name as client_name, s.site_code, s.name as site_name,
             u.employee_code, u.email as engineer_email, u.full_name as engineer_name,
             p.reference_number as project_ref
      FROM visits v
      JOIN clients c ON v.client_id = c.id
      JOIN sites s ON v.site_id = s.id
      JOIN users u ON v.assigned_engineer_id = u.id
      LEFT JOIN projects p ON v.project_id = p.id
    `;
    const params = [];
    if (user.role === 'engineer') {
      sql += ' WHERE v.assigned_engineer_id = ?';
      params.push(user.id);
    }
    sql += ' ORDER BY v.visit_date DESC';
    const rows = db.prepare(sql).all(...params).filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (filters.service_type && r.service_type !== filters.service_type) return false;
      if (filters.priority && r.priority !== filters.priority) return false;
      if (q && !`${r.reference_number} ${r.client_name} ${r.site_name} ${r.engineer_name} ${r.purpose}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      reference_number: r.reference_number,
      client_ref: r.customer_code || r.client_name,
      site_ref: r.site_code || r.site_name,
      engineer_ref: r.engineer_email || r.employee_code || r.engineer_name,
      project_ref: r.project_ref || '',
      visit_date: r.visit_date,
      scheduled_start_time: r.scheduled_start_time,
      scheduled_end_time: r.scheduled_end_time,
      service_type: r.service_type,
      visit_category: r.visit_category || 'Technical Issue',
      priority: r.priority,
      status: r.status,
      purpose: r.purpose,
      description: r.description || '',
    }));
    return {
      columns: ['reference_number', 'client_ref', 'site_ref', 'engineer_ref', 'project_ref', 'visit_date', 'scheduled_start_time', 'scheduled_end_time', 'service_type', 'visit_category', 'priority', 'status', 'purpose', 'description'],
      rows,
    };
  }

  if (moduleKey === 'tickets') {
    const rows = db.prepare(`
      SELECT t.*, c.customer_code, c.name as client_name, s.site_code, s.name as site_name, p.reference_number as project_ref
      FROM tickets t
      JOIN clients c ON t.client_id = c.id
      JOIN sites s ON t.site_id = s.id
      LEFT JOIN projects p ON t.project_id = p.id
      ORDER BY t.created_at DESC
    `).all().filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (filters.service_type && r.service_type !== filters.service_type) return false;
      if (filters.priority && r.priority !== filters.priority) return false;
      if (q && !`${r.reference_number} ${r.client_name} ${r.site_name} ${r.issue_category} ${r.issue_description}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      reference_number: r.reference_number,
      client_ref: r.customer_code || r.client_name,
      site_ref: r.site_code || r.site_name,
      project_ref: r.project_ref || '',
      contact_person: r.contact_person,
      contact_phone: r.contact_phone,
      service_type: r.service_type,
      issue_category: r.issue_category,
      issue_description: r.issue_description,
      priority: r.priority,
      requested_visit_date: r.requested_visit_date,
      preferred_visit_time: r.preferred_visit_time,
      preferred_end_time: r.preferred_end_time,
      status: r.status,
      additional_notes: r.additional_notes || '',
    }));
    return {
      columns: ['reference_number', 'client_ref', 'site_ref', 'project_ref', 'contact_person', 'contact_phone', 'service_type', 'issue_category', 'issue_description', 'priority', 'requested_visit_date', 'preferred_visit_time', 'preferred_end_time', 'status', 'additional_notes'],
      rows,
    };
  }

  if (moduleKey === 'system_config') {
    const rows = db.prepare(`
      SELECT cat.code as category_code, cat.name as category_name, cat.group_name,
             o.code as option_code, o.name as option_name, o.description, o.display_order, o.is_default, o.is_active
      FROM config_options o
      JOIN config_categories cat ON o.category_id = cat.id
      ORDER BY cat.group_name ASC, cat.name ASC, o.display_order ASC
    `).all().filter((r) => {
      if (filters.category_code && r.category_code !== filters.category_code) return false;
      if (q && !`${r.category_code} ${r.category_name} ${r.option_code} ${r.option_name}`.toLowerCase().includes(q)) return false;
      return true;
    }).map((r) => ({
      category_code: r.category_code,
      category_name: r.category_name,
      group_name: r.group_name,
      option_code: r.option_code,
      option_name: r.option_name,
      description: r.description,
      display_order: r.display_order,
      is_default: r.is_default ? 'true' : 'false',
      is_active: r.is_active ? 'true' : 'false',
    }));
    return {
      columns: ['category_code', 'category_name', 'group_name', 'option_code', 'option_name', 'description', 'display_order', 'is_default', 'is_active'],
      rows,
    };
  }

  if (moduleKey === 'cash_custody_expenses') {
    const rows = db.prepare(`
      SELECT v.reference_number as visit_ref, COALESCE(cust.cash_received, 0) as cash_received,
             e.category, e.description, e.amount, e.expense_date, COALESCE(cust.settlement_status, 'Not Submitted') as settlement_status
      FROM visit_expenses e
      JOIN visits v ON e.visit_id = v.id
      LEFT JOIN visit_cash_custody cust ON cust.visit_id = v.id
      ORDER BY e.expense_date DESC
    `).all().filter((r) => {
      if (q && !`${r.visit_ref} ${r.category} ${r.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      columns: ['visit_ref', 'cash_received', 'category', 'description', 'amount', 'expense_date', 'settlement_status'],
      rows,
    };
  }

  throw new Error('Unknown export module');
}

export function buildExportFile({ moduleKey, user, filters = {}, selectedColumns = [], format = 'xlsx' }) {
  const mod = getModuleDef(moduleKey);
  if (!mod) throw new Error('Unknown export module');
  const { columns, rows } = getExportRowsForModule(moduleKey, user, filters);
  const colsToUse = selectedColumns?.length ? columns.filter((c) => selectedColumns.includes(c)) : columns;
  const activeCols = colsToUse.length ? colsToUse : columns;

  const labelMap = Object.fromEntries(mod.fields.map((f) => [f.key, f.label]));
  const headers = activeCols.map((c) => labelMap[c] || c);
  const body = rows.map((r) => activeCols.map((c) => (r[c] === undefined || r[c] === null ? '' : r[c])));

  const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(String(h).length + 4, 16) }));

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    // Prepend UTF-8 BOM so Microsoft Excel renders Arabic & English text cleanly
    return {
      buffer: Buffer.from('\uFEFF' + csv, 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      extension: 'csv',
      rowCount: rows.length,
    };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, mod.label.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Export');
  return {
    buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
    rowCount: rows.length,
  };
}
