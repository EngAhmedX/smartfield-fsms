import { db } from './db.mjs';

export const INITIAL_CONFIG_CATEGORIES = [
  // A. Visit Configuration
  {
    id: 'cat-visit-category',
    code: 'visit_category',
    name: 'Visit Category',
    group_name: 'Visit Configuration',
    description: 'Primary classification of field service visits',
    options: [
      { code: 'TECHNICAL_ISSUE', name: 'Technical Issue', description: 'Troubleshooting reported technical faults', is_default: true },
      { code: 'NEW_INSTALLATION', name: 'New Installation', description: 'Initial deployment of software or hardware at client site' },
      { code: 'CUSTOMER_COMPLAINT', name: 'Customer Complaint', description: 'Escalated customer issue requiring urgent site attention' },
      { code: 'PREVENTIVE_MAINTENANCE', name: 'Preventive Maintenance', description: 'Scheduled health check and preventive servicing' },
      { code: 'SYSTEM_UPGRADE', name: 'System Upgrade', description: 'Planned software version or hardware component upgrade' },
      { code: 'TRAINING', name: 'Training', description: 'On-site client operator or IT staff training' },
      { code: 'SITE_INSPECTION', name: 'Site Inspection', description: 'Pre-deployment or compliance site survey' },
      { code: 'OTHER', name: 'Other', description: 'Other field service activities' },
    ],
  },
  {
    id: 'cat-visit-type',
    code: 'visit_type',
    name: 'Visit Type',
    group_name: 'Visit Configuration',
    description: 'Operational execution mode for field visits',
    options: [
      { code: 'ON_SITE', name: 'On-Site Visit', description: 'Standard physical dispatch to client premises', is_default: true },
      { code: 'EMERGENCY_DISPATCH', name: 'Emergency Dispatch', description: 'Immediate SLA response dispatch' },
      { code: 'SCHEDULED_MAINT', name: 'Scheduled Maintenance', description: 'Planned recurring maintenance window' },
      { code: 'FOLLOW_UP', name: 'Follow-Up Visit', description: 'Continuation of a previously pending visit' },
      { code: 'HYBRID_REMOTE', name: 'Remote + On-Site', description: 'Combined remote prep and physical site execution' },
    ],
  },
  {
    id: 'cat-visit-priority',
    code: 'visit_priority',
    name: 'Visit Priority',
    group_name: 'Visit Configuration',
    description: 'Urgency levels for field visits',
    options: [
      { code: 'Low', name: 'Low', description: 'Routine non-urgent schedule' },
      { code: 'Medium', name: 'Medium', description: 'Standard operational priority', is_default: true },
      { code: 'High', name: 'High', description: 'Time-sensitive client impact' },
      { code: 'Critical', name: 'Critical', description: 'Production outage or severe SLA breach risk' },
    ],
  },
  {
    id: 'cat-visit-status',
    code: 'visit_status',
    name: 'Visit Status',
    group_name: 'Visit Configuration',
    description: 'Lifecycle statuses for field service visits',
    options: [
      { code: 'Draft', name: 'Draft', description: 'Visit prepared but not yet scheduled' },
      { code: 'Scheduled', name: 'Scheduled', description: 'Scheduled on calendar' },
      { code: 'Assigned', name: 'Assigned', description: 'Assigned to field engineer', is_default: true },
      { code: 'On the Way', name: 'On the Way', description: 'Engineer en route to client site' },
      { code: 'In Progress', name: 'In Progress', description: 'Engineer checked in and working on site' },
      { code: 'Completed', name: 'Completed', description: 'Work finished and visit report submitted' },
      { code: 'Pending', name: 'Pending', description: 'Paused awaiting parts, access, or follow-up' },
      { code: 'Cancelled', name: 'Cancelled', description: 'Visit cancelled' },
    ],
  },
  {
    id: 'cat-visit-outcome',
    code: 'visit_outcome',
    name: 'Visit Outcome',
    group_name: 'Visit Configuration',
    description: 'Resolution outcome recorded after visit completion',
    options: [
      { code: 'FULLY_RESOLVED', name: 'Fully Resolved', description: 'All reported issues resolved on site', is_default: true },
      { code: 'PARTIALLY_RESOLVED', name: 'Partially Resolved', description: 'Temporary fix applied; follow-up required' },
      { code: 'AWAITING_PARTS', name: 'Awaiting Parts / RMA', description: 'Blocked waiting for spare parts delivery' },
      { code: 'ESCALATED', name: 'Escalated to Tier 3', description: 'Escalated to vendor or senior engineering' },
      { code: 'SITE_UNAVAILABLE', name: 'Client Site Unavailable', description: 'Could not access site during window' },
    ],
  },
  {
    id: 'cat-visit-reason',
    code: 'visit_reason',
    name: 'Visit Reason',
    group_name: 'Visit Configuration',
    description: 'Business reason initiating the field visit',
    options: [
      { code: 'SUPPORT_REQUEST', name: 'Customer Support Request', description: 'Initiated from client support ticket', is_default: true },
      { code: 'SLA_PREVENTIVE', name: 'Contractual SLA Maintenance', description: 'Scheduled under annual maintenance contract' },
      { code: 'WARRANTY_REPAIR', name: 'Warranty Hardware Repair', description: 'Covered OEM hardware warranty replacement' },
      { code: 'PROJECT_ROLLOUT', name: 'Project Rollout', description: 'Planned multi-site rollout milestone' },
    ],
  },

  // B. Service Configuration
  {
    id: 'cat-service-type',
    code: 'service_type',
    name: 'Service Type',
    group_name: 'Service Configuration',
    description: 'Core service disciplines supported by SmartField',
    options: [
      { code: 'SW', name: 'SW', description: 'Software support, patching, and configuration' },
      { code: 'HW', name: 'HW', description: 'Hardware diagnostics, repair, and installation' },
      { code: 'SW_AND_HW', name: 'SW and HW', description: 'Combined Software and Hardware support', is_default: true },
    ],
  },
  {
    id: 'cat-sw-service',
    code: 'sw_service_category',
    name: 'Software Service Categories',
    group_name: 'Service Configuration',
    description: 'Specializations within Software field visits',
    options: [
      { code: 'APP_PATCH', name: 'Application Patch & Hotfix', description: 'Applying software releases and patches', is_default: true },
      { code: 'DB_TUNING', name: 'Database Tuning & Backup', description: 'SQL optimization, indexing, and snapshot checks' },
      { code: 'OS_SECURITY', name: 'OS & Security Hardening', description: 'TLS certificates, firewall rules, and SIEM agents' },
      { code: 'API_INTEGRATION', name: 'Interface & API Integration', description: 'HL7, DICOM, ERP, and webhook troubleshooting' },
    ],
  },
  {
    id: 'cat-hw-service',
    code: 'hw_service_category',
    name: 'Hardware Service Categories',
    group_name: 'Service Configuration',
    description: 'Specializations within Hardware field visits',
    options: [
      { code: 'SERVER_SWITCH', name: 'Server & Network Hardware', description: 'Switches, routers, servers, and optics', is_default: true },
      { code: 'PRINTER_SCANNER', name: 'Printer & Scanner Repair', description: 'Thermal printers, barcode/RFID scanners' },
      { code: 'UPS_POWER', name: 'UPS & Power Systems', description: 'Battery banks, industrial UPS load tests' },
      { code: 'TERMINAL_KIOSK', name: 'POS / ATM / Biometric Terminals', description: 'Touch terminals, ATM dispensers, turnstiles' },
    ],
  },
  {
    id: 'cat-supported-products',
    code: 'supported_products',
    name: 'Supported Products',
    group_name: 'Service Configuration',
    description: 'Software products maintained across client sites',
    options: [
      { code: 'CORELEDGER', name: 'CoreLedger v4', description: 'Enterprise banking ledger platform' },
      { code: 'LABOS_LIMS', name: 'LabOS LIMS 8.0', description: 'Clinical laboratory information system' },
      { code: 'OMNIPOS', name: 'OmniPOS 3.8', description: 'Retail point-of-sale suite' },
      { code: 'SCADA_TELEMETRY', name: 'SCADA Telemetry v9', description: 'Grid industrial telemetry suite' },
      { code: 'PACS_DICOM', name: 'PACS DICOM Gateway', description: 'Medical imaging routing gateway' },
    ],
  },
  {
    id: 'cat-equipment-types',
    code: 'equipment_types',
    name: 'Equipment Types',
    group_name: 'Service Configuration',
    description: 'Hardware asset classes installed at client branches',
    options: [
      { code: 'RACK_SERVER', name: 'Rack Server', description: 'Enterprise compute server nodes' },
      { code: 'NET_SWITCH', name: 'Network Switch / Firewall', description: 'Core & edge networking appliances' },
      { code: 'THERMAL_PRINTER', name: 'Thermal / Label Printer', description: 'Industrial and POS thermal printers' },
      { code: 'POS_ATM', name: 'POS / ATM Terminal', description: 'Customer-facing payment & self-service terminals' },
      { code: 'INDUSTRIAL_UPS', name: 'Industrial UPS', description: 'Uninterruptible power supply systems' },
    ],
  },

  // C. Ticket Configuration
  {
    id: 'cat-ticket-category',
    code: 'ticket_category',
    name: 'Ticket Category',
    group_name: 'Ticket Configuration',
    description: 'Categories selected by Call Center Managers during ticket intake',
    options: [
      { code: 'SW_BUG_PATCH', name: 'Software Bug / Patch', description: 'Application defect, crash, or patch request', is_default: true },
      { code: 'HW_FAILURE', name: 'Hardware Failure', description: 'Physical device or component malfunction' },
      { code: 'NETWORK_CONN', name: 'Network & Connectivity', description: 'LAN/WAN, Wi-Fi, or firewall outage' },
      { code: 'DB_INTERFACE', name: 'Database & Interface', description: 'Database sync or HL7/API integration delay' },
      { code: 'POS_ATM_HW', name: 'POS / ATM / Terminal Hardware', description: 'Retail or banking terminal issue' },
      { code: 'PACS_IMAGING', name: 'PACS / Imaging Workstation', description: 'Medical imaging workstation or DICOM gateway' },
      { code: 'SEC_FIRMWARE', name: 'Security / Firmware Upgrade', description: 'Scheduled firmware or security update' },
      { code: 'PREV_MAINT', name: 'Preventive Maintenance', description: 'Routine inspection or calibration' },
      { code: 'OTHER', name: 'Other', description: 'Miscellaneous technical support request' },
    ],
  },
  {
    id: 'cat-ticket-priority',
    code: 'ticket_priority',
    name: 'Ticket Priority',
    group_name: 'Ticket Configuration',
    description: 'Priority levels for incoming support tickets',
    options: [
      { code: 'Low', name: 'Low', description: 'Low urgency request' },
      { code: 'Medium', name: 'Medium', description: 'Standard SLA ticket', is_default: true },
      { code: 'High', name: 'High', description: 'High-impact issue' },
      { code: 'Critical', name: 'Critical', description: 'Critical outage requiring immediate dispatch' },
    ],
  },
  {
    id: 'cat-ticket-status',
    code: 'ticket_status',
    name: 'Ticket Status',
    group_name: 'Ticket Configuration',
    description: 'Lifecycle states for support tickets',
    options: [
      { code: 'New', name: 'New', description: 'Newly logged draft ticket' },
      { code: 'Waiting for Assignment', name: 'Waiting for Assignment', description: 'Queued for Field Service Head dispatch', is_default: true },
      { code: 'Assigned', name: 'Assigned', description: 'Engineer assigned and visit created' },
      { code: 'Scheduled', name: 'Scheduled', description: 'Visit scheduled on calendar' },
      { code: 'On the Way', name: 'On the Way', description: 'Engineer travelling to site' },
      { code: 'In Progress', name: 'In Progress', description: 'Engineer working on site' },
      { code: 'Resolved', name: 'Resolved', description: 'Ticket resolved following completed visit' },
      { code: 'Pending', name: 'Pending', description: 'Awaiting follow-up or external parts' },
      { code: 'Cancelled', name: 'Cancelled', description: 'Ticket cancelled' },
    ],
  },
  {
    id: 'cat-issue-type',
    code: 'issue_type',
    name: 'Issue Type',
    group_name: 'Ticket Configuration',
    description: 'ITSM classification of incoming ticket issues',
    options: [
      { code: 'INCIDENT', name: 'Incident', description: 'Unplanned interruption or degradation of service', is_default: true },
      { code: 'SERVICE_REQUEST', name: 'Service Request', description: 'Standard installation, move, or configuration request' },
      { code: 'CHANGE_UPGRADE', name: 'Change / Upgrade', description: 'Planned software or hardware change' },
      { code: 'PROBLEM', name: 'Problem Investigation', description: 'Root-cause analysis of recurring incidents' },
    ],
  },
  {
    id: 'cat-issue-source',
    code: 'issue_source',
    name: 'Issue Source',
    group_name: 'Ticket Configuration',
    description: 'Channel through which the customer reported the issue',
    options: [
      { code: 'PHONE_CALL', name: 'Phone Call', description: 'Inbound call to support desk', is_default: true },
      { code: 'EMAIL', name: 'Email', description: 'Support email request' },
      { code: 'WHATSAPP', name: 'WhatsApp', description: 'Customer WhatsApp message' },
      { code: 'MONITORING', name: 'Proactive Monitoring', description: 'Automated health alert' },
    ],
  },
  {
    id: 'cat-resolution-type',
    code: 'resolution_type',
    name: 'Resolution Type',
    group_name: 'Ticket Configuration',
    description: 'How the ticket was resolved',
    options: [
      { code: 'PERMANENT_FIX', name: 'Permanent Fix', description: 'Root cause permanently resolved', is_default: true },
      { code: 'WORKAROUND', name: 'Workaround Applied', description: 'Service restored via temporary workaround' },
      { code: 'HW_REPLACED', name: 'Hardware Replaced', description: 'Faulty component swapped' },
      { code: 'SW_PATCHED', name: 'Software Patched', description: 'Hotfix or version update deployed' },
    ],
  },

  // D. Engineer Configuration
  {
    id: 'cat-eng-dept',
    code: 'engineer_department',
    name: 'Engineer Departments',
    group_name: 'Engineer Configuration',
    description: 'Organizational departments for employees and field engineers',
    options: [
      { code: 'FIELD_OPS', name: 'Field Operations', description: 'Core field service dispatch team', is_default: true },
      { code: 'SW_SUPPORT', name: 'Enterprise Software Support', description: 'Application & database engineering' },
      { code: 'HW_INFRA', name: 'Hardware & Infrastructure', description: 'Servers, networking, and physical equipment' },
      { code: 'CUSTOMER_DESK', name: 'Customer Support Desk', description: 'Call center intake & coordination' },
      { code: 'IT_OPS', name: 'IT & Operations', description: 'System administration and governance' },
    ],
  },
  {
    id: 'cat-tech-spec',
    code: 'technical_specialization',
    name: 'Technical Specializations',
    group_name: 'Engineer Configuration',
    description: 'Primary technical discipline assigned to each engineer',
    options: [
      { code: 'SW', name: 'SW', description: 'Software-only specialist' },
      { code: 'HW', name: 'HW', description: 'Hardware-only specialist' },
      { code: 'SW_AND_HW', name: 'SW and HW', description: 'Cross-trained in Software and Hardware', is_default: true },
    ],
  },
  {
    id: 'cat-eng-skills',
    code: 'engineer_skills',
    name: 'Skills',
    group_name: 'Engineer Configuration',
    description: 'Granular technical competencies for field engineers',
    options: [
      { code: 'SQL_DB', name: 'SQL & Databases', description: 'PostgreSQL, SQL Server, LIMS tuning' },
      { code: 'CISCO_NET', name: 'Cisco & Switching', description: 'Nexus, Meraki, FortiGate configuration' },
      { code: 'POS_ATM', name: 'POS & ATM Servicing', description: 'Self-service banking & retail kiosks' },
      { code: 'DICOM_MED', name: 'Medical Imaging / DICOM', description: 'PACS gateways & lab analyzers' },
      { code: 'SCADA_PLC', name: 'SCADA & Industrial PLCs', description: 'Energy & industrial telemetry' },
    ],
  },
  {
    id: 'cat-eng-levels',
    code: 'engineer_level',
    name: 'Engineer Levels',
    group_name: 'Engineer Configuration',
    description: 'Seniority and escalation tiers for field engineers',
    options: [
      { code: 'JUNIOR', name: 'Junior Field Engineer', description: 'Standard Level 1 site support' },
      { code: 'ENGINEER', name: 'Field Service Engineer', description: 'Independent Level 2 engineer', is_default: true },
      { code: 'SENIOR', name: 'Senior Field Engineer', description: 'Complex multi-system deployments' },
      { code: 'LEAD', name: 'Lead Technical Specialist', description: 'Escalation & critical outage lead' },
    ],
  },

  // E. Client & Site Configuration
  {
    id: 'cat-client-industry',
    code: 'client_industry',
    name: 'Client Industry',
    group_name: 'Client & Site Configuration',
    description: 'Industry verticals for client accounts',
    options: [
      { code: 'FINANCIAL', name: 'Financial Services', description: 'Banks, trading floors, fintech', is_default: true },
      { code: 'HEALTHCARE', name: 'Healthcare', description: 'Hospitals, diagnostic labs, imaging centers' },
      { code: 'LOGISTICS', name: 'Supply Chain & Freight', description: 'Ports, warehouses, cold storage' },
      { code: 'RETAIL', name: 'Retail & E-Commerce', description: 'Flagship stores and distribution centers' },
      { code: 'ENERGY', name: 'Utilities & Energy', description: 'Substations, grid telemetry, power plants' },
      { code: 'TELECOM', name: 'Telecommunications', description: 'Data centers and network hubs' },
      { code: 'SCIENTIFIC', name: 'Scientific & Research Labs', description: 'Analytical instrumentation & LIMS facilities' },
    ],
  },
  {
    id: 'cat-site-types',
    code: 'site_types',
    name: 'Site Types',
    group_name: 'Client & Site Configuration',
    description: 'Physical facility types for client branches',
    options: [
      { code: 'BRANCH', name: 'Branch Office', description: 'Standard regional branch', is_default: true },
      { code: 'HQ', name: 'Headquarters / Data Center', description: 'Primary corporate or core server site' },
      { code: 'LAB_CLINIC', name: 'Laboratory / Clinic', description: 'Medical or scientific lab environment' },
      { code: 'WAREHOUSE', name: 'Warehouse / Logistics Hub', description: 'Industrial port or storage hub' },
      { code: 'RETAIL_STORE', name: 'Retail Store', description: 'Customer-facing retail branch' },
      { code: 'SUBSTATION', name: 'Substation / Plant', description: 'Utility or industrial plant' },
    ],
  },
  {
    id: 'cat-site-categories',
    code: 'site_categories',
    name: 'Site Categories',
    group_name: 'Client & Site Configuration',
    description: 'SLA criticality tiers for client sites',
    options: [
      { code: 'TIER_1', name: 'Tier 1 — Mission Critical', description: '24/7 priority SLA site', is_default: true },
      { code: 'TIER_2', name: 'Tier 2 — Standard Enterprise', description: 'Business-hours SLA site' },
      { code: 'TIER_3', name: 'Tier 3 — Remote / Edge', description: 'Standard scheduled support site' },
    ],
  },

  // F. General Configuration
  {
    id: 'cat-priority-levels',
    code: 'priority_levels',
    name: 'Priority Levels',
    group_name: 'General Configuration',
    description: 'Global SLA priority definitions',
    options: [
      { code: 'Low', name: 'Low', description: '72-hour target SLA' },
      { code: 'Medium', name: 'Medium', description: '24-hour target SLA', is_default: true },
      { code: 'High', name: 'High', description: '4-hour target SLA' },
      { code: 'Critical', name: 'Critical', description: '1-hour emergency SLA' },
    ],
  },
  {
    id: 'cat-pending-reasons',
    code: 'pending_reasons',
    name: 'Reasons for Pending Visits',
    group_name: 'General Configuration',
    description: 'Standardized reasons when pausing a visit in Pending status',
    options: [
      { code: 'AWAITING_RMA', name: 'Replacement hardware part backordered / RMA', description: 'Waiting on vendor spare part', is_default: true },
      { code: 'ACCESS_DENIED', name: 'Site security / escort access unavailable', description: 'Client escort or badge unavailable' },
      { code: 'MAINT_WINDOW', name: 'Requires off-hours maintenance window', description: 'Cannot reboot production during business hours' },
      { code: 'CLIENT_IT_DEP', name: 'Waiting on client IT / network team', description: 'External dependency on client firewall/AD' },
    ],
  },
  {
    id: 'cat-cancel-reasons',
    code: 'cancellation_reasons',
    name: 'Cancellation Reasons',
    group_name: 'General Configuration',
    description: 'Reasons recorded when cancelling a visit or ticket',
    options: [
      { code: 'CLIENT_CANCEL', name: 'Cancelled by client request', description: 'Client requested cancellation', is_default: true },
      { code: 'RESOLVED_REMOTELY', name: 'Issue resolved remotely', description: 'No on-site visit required anymore' },
      { code: 'DUPLICATE', name: 'Duplicate ticket / visit', description: 'Merged with another active record' },
      { code: 'RESCHEDULED_NEW', name: 'Replaced by rescheduled visit', description: 'Superseded by a new schedule' },
    ],
  },
  {
    id: 'cat-followup-reasons',
    code: 'follow_up_reasons',
    name: 'Follow-up Reasons',
    group_name: 'General Configuration',
    description: 'Reasons requiring a follow-up visit after initial attendance',
    options: [
      { code: 'INSTALL_PART', name: 'Install replacement RMA hardware', description: 'Swap spare part upon delivery', is_default: true },
      { code: 'POST_PATCH_CHECK', name: 'Post-upgrade verification', description: 'Confirm stability after patch' },
      { code: 'CLIENT_TRAINING', name: 'Client sign-off & handover training', description: 'Complete operator sign-off' },
    ],
  },
  {
    id: 'cat-feedback-cats',
    code: 'feedback_categories',
    name: 'Customer Feedback Categories',
    group_name: 'General Configuration',
    description: 'Categories for client CSAT and post-visit feedback',
    options: [
      { code: 'SERVICE_QUALITY', name: 'Overall Service Quality', description: 'Thoroughness and workmanship', is_default: true },
      { code: 'RESPONSE_SPEED', name: 'Response & Arrival Speed', description: 'Punctuality and SLA adherence' },
      { code: 'TECH_EXPERTISE', name: 'Technical Expertise', description: 'Engineer problem-solving capability' },
      { code: 'COMMUNICATION', name: 'Communication & Professionalism', description: 'Clarity of updates and handover' },
    ],
  },

  // G. Finance & Expense Configuration
  {
    id: 'cat-expense-category',
    code: 'expense_category',
    name: 'Expense Category',
    group_name: 'Finance & Expense Configuration',
    description: 'Configurable expense categories for engineer cash custody and visit expenses',
    options: [
      { code: 'TRANSPORTATION', name: 'Transportation', description: 'Taxi, train, bus, flight, or transit fare', is_default: true },
      { code: 'FUEL', name: 'Fuel', description: 'Vehicle fuel and mileage expenses' },
      { code: 'ACCOMMODATION', name: 'Accommodation', description: 'Hotel or overnight lodging for multi-day site visits' },
      { code: 'MEALS', name: 'Meals', description: 'Field travel meals and subsistence' },
      { code: 'PARKING', name: 'Parking', description: 'Site parking, garage, and toll fees' },
      { code: 'OTHER', name: 'Other', description: 'Miscellaneous approved field expenses' },
    ],
  },
  {
    id: 'cat-expense-settlement-status',
    code: 'expense_settlement_status',
    name: 'Expense Settlement Status',
    group_name: 'Finance & Expense Configuration',
    description: 'Settlement and manager approval lifecycle statuses for visit cash custody',
    options: [
      { code: 'NOT_SUBMITTED', name: 'Not Submitted', description: 'Expense lines drafted, not yet submitted for review', is_default: true },
      { code: 'SUBMITTED', name: 'Submitted', description: 'Submitted by engineer for manager review' },
      { code: 'UNDER_REVIEW', name: 'Under Review', description: 'Currently under manager review or awaiting additional documentation' },
      { code: 'APPROVED', name: 'Approved', description: 'Approved by authorized manager and locked from engineer edits' },
      { code: 'REJECTED', name: 'Rejected', description: 'Rejected or returned to engineer for correction' },
      { code: 'SETTLED', name: 'Settled', description: 'Financially reconciled and settled' },
    ],
  },
];

export function seedConfigMasterData() {
  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO config_categories (id, code, name, group_name, description, is_active, created_by)
    VALUES (?, ?, ?, ?, ?, 1, 'u-admin-1')
  `);
  const insertOpt = db.prepare(`
    INSERT OR IGNORE INTO config_options (id, category_id, code, name, description, display_order, is_default, is_active, created_by, created_by_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'u-admin-1', 'System Seed')
  `);

  for (const cat of INITIAL_CONFIG_CATEGORIES) {
    insertCat.run(cat.id, cat.code, cat.name, cat.group_name, cat.description);
    cat.options.forEach((opt, idx) => {
      const optId = `opt-${cat.code}-${idx + 1}`;
      insertOpt.run(
        optId,
        cat.id,
        opt.code,
        opt.name,
        opt.description || '',
        (idx + 1) * 10,
        opt.is_default ? 1 : 0
      );
    });
  }
}
