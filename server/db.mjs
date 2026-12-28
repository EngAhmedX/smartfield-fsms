import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedConfigMasterData } from './configSeed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

export const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = path.join(dataDir, 'fsms.sqlite');
export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      whatsapp_opt_in INTEGER NOT NULL DEFAULT 1,
      job_title TEXT DEFAULT '',
      department TEXT DEFAULT 'Field Operations',
      role TEXT NOT NULL CHECK(role IN ('admin','manager','engineer','call_center')),
      specialization TEXT DEFAULT 'SW and HW',
      avatar_url TEXT DEFAULT '',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      industry TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      account_status TEXT NOT NULL DEFAULT 'Active' CHECK(account_status IN ('Active','Inactive','Suspended')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      gps_lat REAL,
      gps_lng REAL,
      contact_person TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      supported_services TEXT NOT NULL DEFAULT 'SW and HW',
      installed_software TEXT NOT NULL DEFAULT '[]',
      installed_hardware TEXT NOT NULL DEFAULT '[]',
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY,
      reference_number TEXT UNIQUE NOT NULL,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      assigned_engineer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_by TEXT REFERENCES users(id),
      visit_date TEXT NOT NULL,
      scheduled_start_time TEXT NOT NULL,
      scheduled_end_time TEXT NOT NULL,
      service_type TEXT NOT NULL,
      purpose TEXT NOT NULL,
      description TEXT DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK(priority IN ('Low','Medium','High','Critical')),
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Draft','Scheduled','Assigned','On the Way','In Progress','Completed','Pending','Cancelled')),
      check_in_at TEXT,
      check_in_lat REAL,
      check_in_lng REAL,
      check_out_at TEXT,
      check_out_lat REAL,
      check_out_lng REAL,
      actual_duration_minutes INTEGER,
      pending_reason TEXT,
      follow_up_required TEXT,
      manager_approved INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT REFERENCES users(id),
      approved_at TEXT,
      csat_rating INTEGER,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visit_reports (
      id TEXT PRIMARY KEY,
      visit_id TEXT UNIQUE NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      work_performed TEXT NOT NULL,
      software_activities TEXT DEFAULT '',
      hardware_activities TEXT DEFAULT '',
      issues_identified TEXT DEFAULT '',
      actions_taken TEXT NOT NULL,
      pending_requirements TEXT DEFAULT '',
      recommendations TEXT DEFAULT '',
      additional_notes TEXT DEFAULT '',
      issues_resolved_count INTEGER NOT NULL DEFAULT 0,
      follow_up_needed INTEGER NOT NULL DEFAULT 0,
      submitted_by TEXT REFERENCES users(id),
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visit_attachments (
      id TEXT PRIMARY KEY,
      visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      uploaded_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      visit_id TEXT REFERENCES visits(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id),
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id TEXT PRIMARY KEY,
      visit_id TEXT REFERENCES visits(id) ON DELETE SET NULL,
      recipient_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      recipient_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      event_type TEXT NOT NULL,
      template_name TEXT NOT NULL,
      message_body TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'meta_cloud',
      status TEXT NOT NULL CHECK(status IN ('sent','simulated','failed','skipped')),
      provider_message_id TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      reference_number TEXT UNIQUE NOT NULL,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      contact_person TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      service_type TEXT NOT NULL,
      issue_category TEXT NOT NULL,
      issue_description TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK(priority IN ('Low','Medium','High','Critical')),
      requested_visit_date TEXT NOT NULL,
      preferred_visit_time TEXT NOT NULL,
      preferred_end_time TEXT NOT NULL,
      additional_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Waiting for Assignment' CHECK(status IN ('New','Waiting for Assignment','Assigned','Scheduled','On the Way','In Progress','Resolved','Pending','Cancelled')),
      linked_visit_id TEXT REFERENCES visits(id) ON DELETE SET NULL,
      created_by TEXT REFERENCES users(id),
      assigned_by TEXT REFERENCES users(id),
      assigned_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ticket_attachments (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      uploaded_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ticket_assignment_history (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      visit_id TEXT REFERENCES visits(id) ON DELETE SET NULL,
      engineer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      engineer_name TEXT NOT NULL,
      assigned_by TEXT REFERENCES users(id),
      assigned_by_name TEXT NOT NULL,
      action TEXT NOT NULL,
      notes TEXT DEFAULT '',
      had_conflict INTEGER NOT NULL DEFAULT 0,
      override_reason TEXT DEFAULT '',
      estimated_travel_minutes INTEGER,
      distance_km REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS config_categories (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      group_name TEXT NOT NULL DEFAULT 'General Configuration',
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS config_options (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES config_categories(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 10,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES users(id),
      created_by_name TEXT DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(category_id, code)
    );

    CREATE TABLE IF NOT EXISTS visit_cash_custody (
      id TEXT PRIMARY KEY,
      visit_id TEXT NOT NULL UNIQUE REFERENCES visits(id) ON DELETE CASCADE,
      cash_received REAL NOT NULL DEFAULT 0,
      total_expenses REAL NOT NULL DEFAULT 0,
      remaining_balance REAL NOT NULL DEFAULT 0,
      additional_spent REAL NOT NULL DEFAULT 0,
      settlement_status TEXT NOT NULL DEFAULT 'Not Submitted',
      submitted_by TEXT REFERENCES users(id),
      submitted_at TEXT,
      reviewed_by TEXT REFERENCES users(id),
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      manager_comment TEXT DEFAULT '',
      doc_request_note TEXT DEFAULT '',
      reopened_by TEXT REFERENCES users(id),
      reopened_at TEXT,
      reopen_reason TEXT DEFAULT '',
      settled_by TEXT REFERENCES users(id),
      settled_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visit_expenses (
      id TEXT PRIMARY KEY,
      visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      expense_date TEXT NOT NULL,
      receipt_file_name TEXT,
      receipt_file_type TEXT,
      receipt_file_size INTEGER,
      receipt_storage_path TEXT,
      created_by TEXT REFERENCES users(id),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visit_expense_history (
      id TEXT PRIMARY KEY,
      visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES users(id),
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      cash_received REAL,
      total_expenses REAL,
      remaining_balance REAL,
      additional_spent REAL,
      comment TEXT DEFAULT '',
      details TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      supplier_code TEXT UNIQUE,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'Hardware & Peripherals',
      contact_person TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      country TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      reference_number TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      site_id TEXT REFERENCES sites(id) ON DELETE SET NULL,
      project_manager_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      service_type TEXT NOT NULL DEFAULT 'SW and HW',
      status TEXT NOT NULL DEFAULT 'Active',
      start_date TEXT DEFAULT '',
      end_date TEXT DEFAULT '',
      budget REAL NOT NULL DEFAULT 0,
      description TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hardware_inventory (
      id TEXT PRIMARY KEY,
      asset_tag TEXT UNIQUE NOT NULL,
      serial_number TEXT DEFAULT '',
      name TEXT NOT NULL,
      equipment_type TEXT DEFAULT 'Rack Server',
      manufacturer TEXT DEFAULT '',
      model TEXT DEFAULT '',
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
      site_id TEXT REFERENCES sites(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'In Stock',
      purchase_date TEXT DEFAULT '',
      warranty_expiry TEXT DEFAULT '',
      unit_cost REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS software_licenses (
      id TEXT PRIMARY KEY,
      license_key TEXT UNIQUE NOT NULL,
      product_name TEXT NOT NULL,
      vendor TEXT DEFAULT '',
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
      site_id TEXT REFERENCES sites(id) ON DELETE SET NULL,
      license_type TEXT NOT NULL DEFAULT 'Subscription',
      seats_total INTEGER NOT NULL DEFAULT 1,
      seats_used INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      purchase_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      annual_cost REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS import_jobs (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE,
      module_key TEXT NOT NULL,
      module_label TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_format TEXT NOT NULL,
      duplicate_mode TEXT NOT NULL DEFAULT 'skip',
      status TEXT NOT NULL DEFAULT 'processing',
      total_rows INTEGER NOT NULL DEFAULT 0,
      valid_rows INTEGER NOT NULL DEFAULT 0,
      imported_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      column_mapping TEXT DEFAULT '{}',
      error_rows TEXT DEFAULT '[]',
      summary TEXT DEFAULT '{}',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
  `);

  // Relax rigid CHECK constraints on visits & tickets so dynamic admin options work
  const visitsTableDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='visits'").get();
  if (visitsTableDef && visitsTableDef.sql.includes("CHECK(priority")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE visits_new (
        id TEXT PRIMARY KEY,
        reference_number TEXT UNIQUE NOT NULL,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
        assigned_engineer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_by TEXT REFERENCES users(id),
        visit_date TEXT NOT NULL,
        scheduled_start_time TEXT NOT NULL,
        scheduled_end_time TEXT NOT NULL,
        service_type TEXT NOT NULL,
        visit_category TEXT DEFAULT 'Technical Issue',
        visit_type TEXT DEFAULT 'On-Site Visit',
        visit_outcome TEXT DEFAULT '',
        visit_reason TEXT DEFAULT 'Customer Support Request',
        cancellation_reason TEXT DEFAULT '',
        feedback_category TEXT DEFAULT 'Overall Service Quality',
        purpose TEXT NOT NULL,
        description TEXT DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'Medium',
        status TEXT NOT NULL DEFAULT 'Scheduled',
        check_in_at TEXT,
        check_in_lat REAL,
        check_in_lng REAL,
        check_out_at TEXT,
        check_out_lat REAL,
        check_out_lng REAL,
        actual_duration_minutes INTEGER,
        pending_reason TEXT,
        follow_up_required TEXT,
        manager_approved INTEGER NOT NULL DEFAULT 0,
        approved_by TEXT REFERENCES users(id),
        approved_at TEXT,
        csat_rating INTEGER,
        ticket_id TEXT REFERENCES tickets(id) ON DELETE SET NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO visits_new (
        id, reference_number, client_id, site_id, assigned_engineer_id, created_by,
        visit_date, scheduled_start_time, scheduled_end_time, service_type,
        purpose, description, priority, status, check_in_at, check_in_lat, check_in_lng,
        check_out_at, check_out_lat, check_out_lng, actual_duration_minutes, pending_reason,
        follow_up_required, manager_approved, approved_by, approved_at, csat_rating, ticket_id, is_demo, created_at, updated_at
      )
      SELECT
        id, reference_number, client_id, site_id, assigned_engineer_id, created_by,
        visit_date, scheduled_start_time, scheduled_end_time, service_type,
        purpose, description, priority, status, check_in_at, check_in_lat, check_in_lng,
        check_out_at, check_out_lat, check_out_lng, actual_duration_minutes, pending_reason,
        follow_up_required, manager_approved, approved_by, approved_at, csat_rating, ticket_id, is_demo, created_at, updated_at
      FROM visits;
      DROP TABLE visits;
      ALTER TABLE visits_new RENAME TO visits;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const ticketsTableDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='tickets'").get();
  if (ticketsTableDef && ticketsTableDef.sql.includes("CHECK(priority")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE tickets_new (
        id TEXT PRIMARY KEY,
        reference_number TEXT UNIQUE NOT NULL,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
        contact_person TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        service_type TEXT NOT NULL,
        issue_category TEXT NOT NULL,
        issue_type TEXT DEFAULT 'Incident',
        issue_source TEXT DEFAULT 'Phone Call',
        resolution_type TEXT DEFAULT '',
        issue_description TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'Medium',
        requested_visit_date TEXT NOT NULL,
        preferred_visit_time TEXT NOT NULL,
        preferred_end_time TEXT NOT NULL,
        additional_notes TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Waiting for Assignment',
        linked_visit_id TEXT REFERENCES visits(id) ON DELETE SET NULL,
        created_by TEXT REFERENCES users(id),
        assigned_by TEXT REFERENCES users(id),
        assigned_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO tickets_new (
        id, reference_number, client_id, site_id, contact_person, contact_phone,
        service_type, issue_category, issue_description, priority,
        requested_visit_date, preferred_visit_time, preferred_end_time,
        additional_notes, status, linked_visit_id, created_by, assigned_by, assigned_at, is_demo, created_at, updated_at
      )
      SELECT
        id, reference_number, client_id, site_id, contact_person, contact_phone,
        service_type, issue_category, issue_description, priority,
        requested_visit_date, preferred_visit_time, preferred_end_time,
        additional_notes, status, linked_visit_id, created_by, assigned_by, assigned_at, is_demo, created_at, updated_at
      FROM tickets;
      DROP TABLE tickets;
      ALTER TABLE tickets_new RENAME TO tickets;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // Safe migrations for existing SQLite database files
  const usersTableDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (usersTableDef && (!usersTableDef.sql.includes('call_center') || usersTableDef.sql.includes("CHECK(specialization"))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        phone TEXT DEFAULT '',
        whatsapp_opt_in INTEGER NOT NULL DEFAULT 1,
        job_title TEXT DEFAULT '',
        department TEXT DEFAULT 'Field Operations',
        engineer_level TEXT DEFAULT 'Field Service Engineer',
        role TEXT NOT NULL CHECK(role IN ('admin','manager','engineer','call_center')),
        specialization TEXT DEFAULT 'SW and HW',
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_new (id, full_name, email, password_hash, phone, whatsapp_opt_in, job_title, department, engineer_level, role, specialization, is_active, is_demo, created_at, updated_at)
      SELECT id, full_name, email, password_hash, phone,
        COALESCE(whatsapp_opt_in, 1), COALESCE(job_title, ''), COALESCE(department, 'Field Operations'), COALESCE(engineer_level, 'Field Service Engineer'),
        role, CASE WHEN specialization = 'Both' THEN 'SW and HW' ELSE specialization END, is_active, is_demo, created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const sitesTableDef = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='sites'").get();
  if (sitesTableDef && sitesTableDef.sql.includes("CHECK(supported_services")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE sites_new (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        gps_lat REAL,
        gps_lng REAL,
        contact_person TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        supported_services TEXT NOT NULL DEFAULT 'SW and HW',
        site_type TEXT DEFAULT 'Branch Office',
        site_category TEXT DEFAULT 'Tier 1 — Mission Critical',
        installed_software TEXT NOT NULL DEFAULT '[]',
        installed_hardware TEXT NOT NULL DEFAULT '[]',
        notes TEXT DEFAULT '',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO sites_new (id, client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, site_type, site_category, installed_software, installed_hardware, notes, is_demo, created_at, updated_at)
      SELECT id, client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone,
        CASE WHEN supported_services = 'Both' THEN 'SW and HW' ELSE supported_services END,
        COALESCE(site_type, 'Branch Office'), COALESCE(site_category, 'Tier 1 — Mission Critical'),
        installed_software, installed_hardware, notes, is_demo, created_at, updated_at
      FROM sites;
      DROP TABLE sites;
      ALTER TABLE sites_new RENAME TO sites;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const visitCols = db.prepare('PRAGMA table_info(visits)').all().map((c) => c.name);
  if (!visitCols.includes('ticket_id')) {
    db.exec('ALTER TABLE visits ADD COLUMN ticket_id TEXT REFERENCES tickets(id) ON DELETE SET NULL;');
  }
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('whatsapp_opt_in')) {
    db.exec('ALTER TABLE users ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 1;');
  }
  if (!userCols.includes('job_title')) {
    db.exec("ALTER TABLE users ADD COLUMN job_title TEXT DEFAULT '';");
  }
  if (!userCols.includes('department')) {
    db.exec("ALTER TABLE users ADD COLUMN department TEXT DEFAULT 'Field Operations';");
  }

  const siteCols = db.prepare('PRAGMA table_info(sites)').all().map((c) => c.name);
  if (!siteCols.includes('site_type')) {
    db.exec("ALTER TABLE sites ADD COLUMN site_type TEXT DEFAULT 'Branch Office';");
  }
  if (!siteCols.includes('site_category')) {
    db.exec("ALTER TABLE sites ADD COLUMN site_category TEXT DEFAULT 'Tier 1 — Mission Critical';");
  }
  if (!userCols.includes('engineer_level')) {
    db.exec("ALTER TABLE users ADD COLUMN engineer_level TEXT DEFAULT 'Field Service Engineer';");
  }
  if (!userCols.includes('avatar_url')) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT DEFAULT '';");
  }
  if (!userCols.includes('employee_code')) {
    db.exec("ALTER TABLE users ADD COLUMN employee_code TEXT DEFAULT '';");
  }
  if (!userCols.includes('preferred_language')) {
    db.exec("ALTER TABLE users ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'en';");
  }
  const clientCols = db.prepare('PRAGMA table_info(clients)').all().map((c) => c.name);
  if (!clientCols.includes('customer_code')) {
    db.exec("ALTER TABLE clients ADD COLUMN customer_code TEXT DEFAULT '';");
  }
  if (!siteCols.includes('site_code')) {
    db.exec("ALTER TABLE sites ADD COLUMN site_code TEXT DEFAULT '';");
  }
  if (!visitCols.includes('project_id')) {
    db.exec('ALTER TABLE visits ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;');
  }
  const ticketCols = db.prepare('PRAGMA table_info(tickets)').all().map((c) => c.name);
  if (!ticketCols.includes('project_id')) {
    db.exec('ALTER TABLE tickets ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;');
  }

  seedConfigMasterData();

  // Migrate any legacy 'Both' labels/values to 'SW and HW'
  db.exec(`
    UPDATE users SET specialization = 'SW and HW' WHERE specialization = 'Both';
    UPDATE sites SET supported_services = 'SW and HW' WHERE supported_services = 'Both';
    UPDATE visits SET service_type = 'SW and HW' WHERE service_type = 'Both';
    UPDATE tickets SET service_type = 'SW and HW' WHERE service_type = 'Both';
    UPDATE config_options SET name = 'SW and HW', code = 'SW_AND_HW' WHERE name = 'Both';
  `);

  const existingWeight = db.prepare("SELECT key FROM system_settings WHERE key = 'leaderboard_weights'").get();
  if (!existingWeight) {
    db.prepare("INSERT INTO system_settings (key, value) VALUES (?, ?)").run(
      'leaderboard_weights',
      JSON.stringify({ completion_rate: 30, csat: 30, resolved_issues: 20, on_time_speed: 20 })
    );
  }

  const existingWa = db.prepare("SELECT key FROM system_settings WHERE key = 'whatsapp_config'").get();
  if (!existingWa) {
    db.prepare("INSERT INTO system_settings (key, value) VALUES (?, ?)").run(
      'whatsapp_config',
      JSON.stringify({
        enabled: true,
        provider: 'meta_cloud',
        graph_version: process.env.WHATSAPP_GRAPH_VERSION || 'v21.0',
        phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
        access_token: process.env.WHATSAPP_ACCESS_TOKEN || '',
        language_code: process.env.WHATSAPP_LANGUAGE_CODE || 'en_US',
        template_assigned: process.env.WHATSAPP_TEMPLATE_ASSIGNED || 'fsms_visit_assigned',
        template_rescheduled: process.env.WHATSAPP_TEMPLATE_RESCHEDULED || 'fsms_visit_rescheduled',
        template_cancelled: process.env.WHATSAPP_TEMPLATE_CANCELLED || 'fsms_visit_cancelled',
        notify_on_assigned: true,
        notify_on_rescheduled: true,
        notify_on_cancelled: true,
      })
    );
  }

  const existingBrand = db.prepare("SELECT key, value FROM system_settings WHERE key = 'brand_config'").get();
  const threeSBrand = {
    company_name: 'Smart Scientific Solutions 3S',
    platform_name: 'SmartField',
    tagline: 'Smart Scientific Solutions (3S) • Field Service Operations',
    logo_url: '/3s-logo.jpg',
    primary_color: '#0F94A4',
    secondary_color: '#0E2430',
    accent_color: '#EC5A29',
  };
  if (!existingBrand) {
    db.prepare("INSERT INTO system_settings (key, value) VALUES (?, ?)").run(
      'brand_config',
      JSON.stringify(threeSBrand)
    );
  } else {
    const parsedBrand = JSON.parse(existingBrand.value);
    if (!parsedBrand.logo_url) {
      db.prepare("UPDATE system_settings SET value = ?, updated_at = datetime('now') WHERE key = 'brand_config'").run(
        JSON.stringify(threeSBrand)
      );
    }
  }
}

function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoOffset(days, hour = 9, min = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
}

function isDemoCleared() {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'demo_cleared'").get();
  if (!row) return false;
  try {
    return JSON.parse(row.value) === true;
  } catch {
    return row.value === 'true';
  }
}

export function seedDemoData() {
  if (isDemoCleared()) return;
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, email, password_hash, phone, role, specialization, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)
  `);

  const adminHash = hashPassword('Admin123!');
  const mgrHash = hashPassword('Manager123!');
  const engHash = hashPassword('Engineer123!');

  const users = [
    ['u-admin-1', 'Victoria Vance', 'admin@fsms.io', adminHash, '+1-555-0100', 'admin', 'Both'],
    ['u-mgr-1', 'Daniel Mercer', 'manager@fsms.io', mgrHash, '+1-555-0101', 'manager', 'Both'],
    ['u-mgr-2', 'Sarah Mitchell', 'sarah.m@fsms.io', mgrHash, '+1-555-0102', 'manager', 'Both'],
    ['u-eng-1', 'Alex Rivera', 'alex.r@fsms.io', engHash, '+1-555-0201', 'engineer', 'Both'],
    ['u-eng-2', 'Priya Kapoor', 'priya.k@fsms.io', engHash, '+1-555-0202', 'engineer', 'SW'],
    ['u-eng-3', 'Marcus Thorne', 'marcus.t@fsms.io', engHash, '+1-555-0203', 'engineer', 'HW'],
    ['u-eng-4', 'Elena Volkov', 'elena.v@fsms.io', engHash, '+1-555-0204', 'engineer', 'Both'],
    ['u-eng-5', 'David Lin', 'david.l@fsms.io', engHash, '+1-555-0205', 'engineer', 'HW'],
  ];
  for (const u of users) insertUser.run(...u);

  const insertClient = db.prepare(`
    INSERT INTO clients (id, name, industry, contact_person, phone, email, address, account_status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const clients = [
    ['c-1', 'Apex Banking Corp', 'Financial Services', 'Jonathan Sterling', '+1-555-1001', 'j.sterling@apexbank.com', '400 Wall St, New York, NY', 'Active'],
    ['c-2', 'MedCore Diagnostics', 'Healthcare', 'Dr. Clara Chen', '+1-555-1002', 'cchen@medcore.org', '820 Medical Center Pkwy, Boston, MA', 'Active'],
    ['c-3', 'Horizon Logistics', 'Supply Chain & Freight', 'Robert Alvarez', '+1-555-1003', 'ralvarez@horizonlog.com', '1500 Harbor Blvd, Newark, NJ', 'Active'],
    ['c-4', 'Nova Retail Group', 'Retail & E-Commerce', 'Hannah Brooks', '+1-555-1004', 'hbrooks@novaretail.com', '2300 Market St, Philadelphia, PA', 'Active'],
    ['c-5', 'Helios Energy Grid', 'Utilities & Energy', 'omar.hassan@helios.io', '+1-555-1005', 'ohassan@heliosenergy.com', '950 Powerhouse Rd, Pittsburgh, PA', 'Active'],
  ];
  // Fix contact person for c-5
  clients[4][3] = 'Omar Hassan';
  for (const c of clients) insertClient.run(...c);

  const insertSite = db.prepare(`
    INSERT INTO sites (id, client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, installed_software, installed_hardware, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const sites = [
    ['s-1', 'c-1', 'Apex HQ Trading Floor', '400 Wall St, Floor 12, New York, NY', 40.7061, -74.0088, 'Kevin Park', '+1-555-1101', 'Both', JSON.stringify(['CoreLedger v4.2', 'RiskEngine Pro', 'SIEM Agent']), JSON.stringify(['Cisco Nexus 9300', 'Dell PowerEdge R750', 'Biometric Gate Terminals']), 'High-security badge access required at lobby.'],
    ['s-2', 'c-1', 'Apex Midtown Branch', '550 Madison Ave, New York, NY', 40.7614, -73.9733, 'Lisa Grant', '+1-555-1102', 'HW', JSON.stringify(['BranchPOS 2.1']), JSON.stringify(['NCR SelfServ ATM x4', 'FortiGate 100F']), 'ATM vault maintenance requires dual custody.'],
    ['s-3', 'c-2', 'MedCore Central Lab', '820 Medical Center Pkwy, Boston, MA', 42.3398, -71.1055, 'Dr. Clara Chen', '+1-555-1201', 'Both', JSON.stringify(['LabOS LIMS 8.0', 'HL7 Interface Engine']), JSON.stringify(['Beckman Analyzer Nodes', 'HP ProLiant DL380', 'Zebra Thermal Printers']), 'Sterile lab PPE required for hardware bay.'],
    ['s-4', 'c-2', 'MedCore Imaging West', '1400 Boylston St, Boston, MA', 42.3456, -71.0972, 'nurse.kelly@medcore.org', '+1-555-1202', 'SW', JSON.stringify(['PACS DICOM Gateway', 'RadiologyWorkstation v5']), JSON.stringify(['Workstation Nodes']), 'DICOM TLS certificates renew quarterly.'],
    ['s-5', 'c-3', 'Horizon Port Terminal A', '1500 Harbor Blvd, Newark, NJ', 40.6895, -74.1502, 'Miguel Santos', '+1-555-1301', 'Both', JSON.stringify(['WMS TrackFlow 6.4', 'RFID Middleware']), JSON.stringify(['Impinj RFID Portals', 'Honeywell Rugged Scanners', 'Ubiquiti Mesh APs']), 'Loading dock Wi-Fi deadzones near Bay 14.'],
    ['s-6', 'c-3', 'Horizon Cold Storage Hub', '2100 Turnpike Rd, Secaucus, NJ', 40.7895, -74.0565, 'Tina Novak', '+1-555-1302', 'HW', JSON.stringify(['TempGuard Monitor']), JSON.stringify(['IoT LoRaWAN Gateways', 'Industrial UPS 10kVA']), 'Sub-zero zone; bring thermal gear.'],
    ['s-7', 'c-4', 'Nova Flagship Store #101', '2300 Market St, Philadelphia, PA', 39.9541, -75.1785, 'Jason Cole', '+1-555-1401', 'Both', JSON.stringify(['OmniPOS 3.8', 'InventorySync']), JSON.stringify(['Elo Touch Terminals x12', 'Meraki MX84', 'Star Receipt Printers']), 'Peak retail hours 11am-3pm; schedule noisy work early.'],
    ['s-8', 'c-5', 'Helios Substation North', '950 Powerhouse Rd, Pittsburgh, PA', 40.4406, -79.9959, 'Omar Hassan', '+1-555-1501', 'Both', JSON.stringify(['SCADA Telemetry v9', 'GridWatch Patcher']), JSON.stringify(['Ruggedized PLC Controllers', 'Cisco IE-4000 Switches']), 'Escort by site safety officer mandatory.'],
  ];
  sites[3][6] = 'Kelly Vance';
  for (const s of sites) insertSite.run(...s);

  const insertVisit = db.prepare(`
    INSERT INTO visits (
      id, reference_number, client_id, site_id, assigned_engineer_id, created_by,
      visit_date, scheduled_start_time, scheduled_end_time, service_type,
      purpose, description, priority, status,
      check_in_at, check_in_lat, check_in_lng, check_out_at, check_out_lat, check_out_lng,
      actual_duration_minutes, pending_reason, follow_up_required,
      manager_approved, approved_by, approved_at, csat_rating, is_demo
    ) VALUES (?, ?, ?, ?, ?, 'u-mgr-1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const insertReport = db.prepare(`
    INSERT INTO visit_reports (
      id, visit_id, work_performed, software_activities, hardware_activities,
      issues_identified, actions_taken, pending_requirements, recommendations,
      additional_notes, issues_resolved_count, follow_up_needed, submitted_by, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const visitsData = [
    // Completed historical visits
    {
      id: 'v-1001', ref: 'VIS-2026-1001', c: 'c-1', s: 's-1', eng: 'u-eng-1', d: -25, st: '09:00', et: '11:30',
      type: 'Both', purpose: 'CoreLedger v4.2 Patch & Switch Firmware Upgrade',
      desc: 'Apply security patch 4.2.8 on CoreLedger nodes and upgrade Cisco Nexus 9300 firmware.',
      prio: 'High', status: 'Completed', dur: 135, approved: 1, csat: 5,
      report: {
        work: 'Completed CoreLedger cluster rolling patch and upgraded 2x Nexus 9300 switches.',
        sw: 'Applied CoreLedger 4.2.8 hotfix, verified DB schema migration, restarted SIEM agent.',
        hw: 'Flashed NX-OS 10.3(4) on primary/secondary switches, verified SFP+ optical levels.',
        issues: 'Secondary PSU fan warning on Switch-B.',
        actions: 'Reseated PSU module and cleared environmental alarm.',
        pending: '', rec: 'Schedule preventive PSU swap during Q2 window.',
        notes: 'Signed off by Kevin Park.', resolved: 2, followup: 0
      }
    },
    {
      id: 'v-1002', ref: 'VIS-2026-1002', c: 'c-2', s: 's-3', eng: 'u-eng-2', d: -20, st: '10:00', et: '12:00',
      type: 'SW', purpose: 'LabOS LIMS 8.0 HL7 Interface Tuning',
      desc: 'Resolve intermittent HL7 message queueing delays between LabOS and analyzer middleware.',
      prio: 'Critical', status: 'Completed', dur: 110, approved: 1, csat: 5,
      report: {
        work: 'Tuned HL7 listener thread pool and cleared dead-letter queue.',
        sw: 'Increased worker threads from 4 to 16, re-indexed hl7_inbound table, validated 500 test messages.',
        hw: '',
        issues: 'Connection pool exhaustion during morning peak.',
        actions: 'Updated connection string pooling limits and enabled health-check watchdog.',
        pending: '', rec: 'Monitor queue depth for 7 days.',
        notes: 'Zero dropped messages post-fix.', resolved: 3, followup: 0
      }
    },
    {
      id: 'v-1003', ref: 'VIS-2026-1003', c: 'c-3', s: 's-5', eng: 'u-eng-3', d: -16, st: '08:30', et: '11:00',
      type: 'HW', purpose: 'Bay 14 Mesh AP & RFID Portal Calibration',
      desc: 'Install new Ubiquiti Mesh AP at Bay 14 and recalibrate Impinj RFID portal antennas.',
      prio: 'Medium', status: 'Completed', dur: 145, approved: 1, csat: 4,
      report: {
        work: 'Mounted directional AP and aligned 4x RFID portal antennas.',
        sw: '',
        hw: 'Ran Cat6A shielded drop, mounted U6-Mesh-Pro, tuned antenna RSSI threshold to -62dBm.',
        issues: 'Corroded RJ45 jack on existing Bay 14 drop.',
        actions: 'Re-terminated Cat6A keystone and weatherproofed junction box.',
        pending: '', rec: 'Replace remaining outdoor boots in Q3.',
        notes: 'Read rate improved from 78% to 99.4%.', resolved: 2, followup: 0
      }
    },
    {
      id: 'v-1004', ref: 'VIS-2026-1004', c: 'c-4', s: 's-7', eng: 'u-eng-4', d: -12, st: '07:00', et: '09:30',
      type: 'Both', purpose: 'OmniPOS 3.8 Rollout & Elo Terminal Replacement',
      desc: 'Replace 2 faulty touch terminals and upgrade OmniPOS across all 12 lanes.',
      prio: 'High', status: 'Completed', dur: 150, approved: 1, csat: 5,
      report: {
        work: 'Replaced Lanes 4 & 9 terminals and deployed OmniPOS 3.8.',
        sw: 'Pushed OmniPOS 3.8.2 build, synced tax tables, tested EMV payment gateway.',
        hw: 'Swapped 2x Elo 15" touchscreens and replaced worn Star printer cutter assemblies.',
        issues: 'Lane 9 USB-C hub intermittent.',
        actions: 'Replaced powered USB-C hub.',
        pending: '', rec: 'Keep 2 spare hubs on-site.',
        notes: 'Store opened on time at 09:30.', resolved: 3, followup: 0
      }
    },
    {
      id: 'v-1005', ref: 'VIS-2026-1005', c: 'c-5', s: 's-8', eng: 'u-eng-1', d: -9, st: '13:00', et: '16:00',
      type: 'Both', purpose: 'SCADA Telemetry Patch & PLC Failover Test',
      desc: 'Apply critical telemetry security update and test redundant PLC failover.',
      prio: 'Critical', status: 'Completed', dur: 170, approved: 0, csat: 5,
      report: {
        work: 'Patched SCADA master and executed controlled PLC failover drill.',
        sw: 'Applied GridWatch KB-2026-04, verified OPC-UA TLS handshake.',
        hw: 'Tested primary-to-standby PLC cutover (<120ms), inspected Cisco IE-4000 DIN rail.',
        issues: 'Standby PLC NTP drift of 4 seconds.',
        actions: 'Pointed standby PLC to local Stratum-1 NTP server.',
        pending: '', rec: 'Automate monthly NTP drift check.',
        notes: 'Awaiting manager sign-off.', resolved: 2, followup: 0
      }
    },
    {
      id: 'v-1006', ref: 'VIS-2026-1006', c: 'c-1', s: 's-2', eng: 'u-eng-5', d: -6, st: '09:30', et: '11:30',
      type: 'HW', purpose: 'NCR SelfServ ATM #2 Cash Dispenser Jam',
      desc: 'Inspect bill transport belt and clean optical sensors on ATM #2.',
      prio: 'High', status: 'Completed', dur: 95, approved: 1, csat: 4,
      report: {
        work: 'Cleared jam and replaced worn pick roller.',
        sw: '',
        hw: 'Disassembled dispenser module, replaced pick roller kit, ran 50-note test cycle.',
        issues: 'Worn rubber pick roller causing double-feeds.',
        actions: 'Installed OEM roller kit and recalibrated thickness sensor.',
        pending: '', rec: 'Replace rollers on ATM #1 & #3 next month.',
        notes: 'Branch manager verified.', resolved: 1, followup: 0
      }
    },
    {
      id: 'v-1007', ref: 'VIS-2026-1007', c: 'c-2', s: 's-4', eng: 'u-eng-2', d: -4, st: '14:00', et: '16:00',
      type: 'SW', purpose: 'PACS DICOM Gateway Certificate Renewal',
      desc: 'Renew TLS certificates and verify modality worklist sync.',
      prio: 'Medium', status: 'Completed', dur: 85, approved: 0, csat: 5,
      report: {
        work: 'Renewed wildcard TLS cert and tested CT/MRI DICOM push.',
        sw: 'Imported new PFX cert into PACS Gateway, updated AE Title trust store, ran echo tests.',
        hw: '',
        issues: 'Legacy CT modality required SHA-256 cipher enablement.',
        actions: 'Enabled compatible TLS 1.2 cipher suite on gateway.',
        pending: '', rec: 'Upgrade CT console OS in H2.',
        notes: 'Pending manager review.', resolved: 1, followup: 0
      }
    },
    // Overdue visit (scheduled 2 days ago, still Assigned!)
    {
      id: 'v-1008', ref: 'VIS-2026-1008', c: 'c-3', s: 's-6', eng: 'u-eng-3', d: -2, st: '10:00', et: '12:30',
      type: 'HW', purpose: 'Industrial UPS 10kVA Battery Bank Inspection',
      desc: 'Load-test UPS battery strings and replace swollen cell #4.',
      prio: 'High', status: 'Assigned', dur: null, approved: 0, csat: null
    },
    // Pending visit with reason & follow-up
    {
      id: 'v-1009', ref: 'VIS-2026-1009', c: 'c-1', s: 's-1', eng: 'u-eng-4', d: -1, st: '11:00', et: '13:00',
      type: 'Both', purpose: 'Biometric Gate Terminal #3 Firmware & Controller',
      desc: 'Diagnose intermittent badge reader timeout at North turnstile.',
      prio: 'Medium', status: 'Pending', dur: 75, approved: 0, csat: 4,
      pending_reason: 'Replacement Wiegand controller board backordered from vendor (ETA 3 days).',
      follow_up: 'Return with replacement Wiegand board and re-flash firmware.',
      report: {
        work: 'Isolated fault to corroded Wiegand controller PCB; updated reader firmware on gates 1 & 2.',
        sw: 'Updated BioAccess SDK daemon to v3.4.1 on host server.',
        hw: 'Tested power rails (12.1V OK), identified burnt optocoupler on Gate #3 controller.',
        issues: 'Hardware failure on Gate #3 Wiegand board.',
        actions: 'Bypassed Gate #3 to fail-safe card-only mode temporarily.',
        pending: 'Awaiting RMA Wiegand controller board.',
        rec: 'Add surge suppressor on turnstile RS-485 bus.',
        notes: 'Follow-up scheduled once part arrives.', resolved: 1, followup: 1
      }
    },
    // Today's visits for mobile & live operations
    {
      id: 'v-1010', ref: 'VIS-2026-1010', c: 'c-2', s: 's-3', eng: 'u-eng-1', d: 0, st: '09:00', et: '11:30',
      type: 'Both', purpose: 'LIMS Database Backup & Printer Head Replacement',
      desc: 'Verify automated LIMS DB snapshot integrity and replace Zebra thermal printheads.',
      prio: 'High', status: 'In Progress', dur: null, approved: 0, csat: null,
      checkedIn: true
    },
    {
      id: 'v-1011', ref: 'VIS-2026-1011', c: 'c-4', s: 's-7', eng: 'u-eng-1', d: 0, st: '13:30', et: '15:30',
      type: 'SW', purpose: 'InventorySync API Webhook Latency Fix',
      desc: 'Debug slow SKU sync between OmniPOS and cloud ERP.',
      prio: 'Medium', status: 'Assigned', dur: null, approved: 0, csat: null
    },
    {
      id: 'v-1012', ref: 'VIS-2026-1012', c: 'c-3', s: 's-5', eng: 'u-eng-3', d: 0, st: '10:30', et: '13:00',
      type: 'HW', purpose: 'Honeywell Rugged Scanner Dock Replacement',
      desc: 'Replace 3 damaged charging cradles at Dock B.',
      prio: 'Low', status: 'On the Way', dur: null, approved: 0, csat: null
    },
    {
      id: 'v-1013', ref: 'VIS-2026-1013', c: 'c-5', s: 's-8', eng: 'u-eng-2', d: 0, st: '14:00', et: '16:30',
      type: 'SW', purpose: 'SCADA Telemetry Historical Archiver Tuning',
      desc: 'Optimize time-series compression and retention policy.',
      prio: 'High', status: 'Scheduled', dur: null, approved: 0, csat: null
    },
    // Upcoming visits
    {
      id: 'v-1014', ref: 'VIS-2026-1014', c: 'c-1', s: 's-1', eng: 'u-eng-1', d: 2, st: '09:00', et: '12:00',
      type: 'Both', purpose: 'Q1 DR Failover & Server Rack Audit',
      desc: 'Full disaster recovery failover test and Dell PowerEdge iDRAC firmware check.',
      prio: 'Critical', status: 'Assigned', dur: null, approved: 0, csat: null
    },
    {
      id: 'v-1015', ref: 'VIS-2026-1015', c: 'c-2', s: 's-4', eng: 'u-eng-4', d: 3, st: '10:00', et: '12:00',
      type: 'SW', purpose: 'RadiologyWorkstation v5.2 Upgrade',
      desc: 'Roll out workstation client v5.2 to 6 reading rooms.',
      prio: 'Medium', status: 'Scheduled', dur: null, approved: 0, csat: null
    },
    {
      id: 'v-1016', ref: 'VIS-2026-1016', c: 'c-4', s: 's-7', eng: 'u-eng-5', d: 5, st: '08:00', et: '10:00',
      type: 'HW', purpose: 'Meraki MX84 Dual-WAN Failover Test',
      desc: 'Test LTE cellular backup cutover before weekend sale.',
      prio: 'Medium', status: 'Draft', dur: null, approved: 0, csat: null
    },
    // Cancelled visit
    {
      id: 'v-1017', ref: 'VIS-2026-1017', c: 'c-3', s: 's-6', eng: 'u-eng-5', d: -5, st: '15:00', et: '17:00',
      type: 'HW', purpose: 'LoRaWAN Gateway Antenna Relocation',
      desc: 'Cancelled by client due to warehouse inventory freeze.',
      prio: 'Low', status: 'Cancelled', dur: null, approved: 0, csat: null
    },
  ];

  for (const v of visitsData) {
    const vDate = dateOffset(v.d);
    const checkIn = v.status === 'Completed' || v.status === 'Pending' || v.checkedIn ? isoOffset(v.d, 9, 5) : null;
    const checkOut = v.status === 'Completed' || v.status === 'Pending' ? isoOffset(v.d, 11, 20) : null;

    insertVisit.run(
      v.id, v.ref, v.c, v.s, v.eng, vDate, v.st, v.et, v.type,
      v.purpose, v.desc, v.prio, v.status,
      checkIn, checkIn ? 40.7128 : null, checkIn ? -74.006 : null,
      checkOut, checkOut ? 40.7128 : null, checkOut ? -74.006 : null,
      v.dur, v.pending_reason || null, v.follow_up || null,
      v.approved, v.approved ? 'u-mgr-1' : null, v.approved ? isoOffset(v.d, 17, 0) : null,
      v.csat
    );

    if (v.report) {
      insertReport.run(
        `rep-${v.id}`, v.id, v.report.work, v.report.sw, v.report.hw,
        v.report.issues, v.report.actions, v.report.pending, v.report.rec,
        v.report.notes, v.report.resolved, v.report.followup, v.eng, isoOffset(v.d, 11, 25)
      );
    }
  }

  // Seed realistic demo cash custody & visit expenses
  const insertCustody = db.prepare(`
    INSERT INTO visit_cash_custody (
      id, visit_id, cash_received, total_expenses, remaining_balance, additional_spent,
      settlement_status, submitted_by, submitted_at, reviewed_by, reviewed_by_name, reviewed_at,
      manager_comment, doc_request_note, settled_by, settled_at, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const insertExpenseLine = db.prepare(`
    INSERT INTO visit_expenses (
      id, visit_id, category, description, amount, expense_date, created_by, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const insertExpenseHist = db.prepare(`
    INSERT INTO visit_expense_history (
      id, visit_id, actor_id, actor_name, actor_role, action, previous_status, new_status,
      cash_received, total_expenses, remaining_balance, additional_spent, comment, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const demoCustodies = [
    {
      vid: 'v-1001', eng: 'u-eng-1', engName: 'Alex Rivera', d: -25, cash: 250,
      status: 'Settled', comment: 'All receipts verified; remaining $35 returned to petty cash.',
      lines: [
        { cat: 'Fuel', desc: 'Round-trip highway fuel to Boston HQ', amt: 65 },
        { cat: 'Parking', desc: 'Tower downtown garage full-day pass', amt: 42 },
        { cat: 'Meals', desc: 'Technician working lunch & dinner during patch window', amt: 108 },
      ],
    },
    {
      vid: 'v-1003', eng: 'u-eng-2', engName: 'Sarah Jenkins', d: -18, cash: 150,
      status: 'Approved', comment: 'Overrun of $68 approved for emergency hardware courier.',
      lines: [
        { cat: 'Transportation', desc: 'Express rail + cab transfer to MedTech Lab', amt: 88 },
        { cat: 'Other', desc: 'Same-day courier for thermal printhead spare', amt: 95 },
        { cat: 'Meals', desc: 'On-site lunch allowance', amt: 35 },
      ],
    },
    {
      vid: 'v-1005', eng: 'u-eng-3', engName: 'Marcus Chen', d: -8, cash: 400,
      status: 'Submitted', comment: '',
      lines: [
        { cat: 'Fuel', desc: 'Diesel fuel for 220km regional substation trip', amt: 92 },
        { cat: 'Accommodation', desc: '1-night hotel stay near Helios West Substation', amt: 185 },
        { cat: 'Meals', desc: 'Overnight dinner & breakfast allowance', amt: 54 },
      ],
    },
    {
      vid: 'v-1009', eng: 'u-eng-4', engName: 'Elena Rostova', d: -1, cash: 100,
      status: 'Under Review', comment: '', docNote: 'Please attach parking garage receipt for Gate #3 visit.',
      lines: [
        { cat: 'Fuel', desc: 'City commute fuel', amt: 38 },
        { cat: 'Parking', desc: 'Aegis Security Complex visitor parking', amt: 28 },
      ],
    },
  ];

  for (const c of demoCustodies) {
    const total = Number(c.lines.reduce((s, l) => s + l.amt, 0).toFixed(2));
    const rem = Number(Math.max(0, c.cash - total).toFixed(2));
    const add = Number(Math.max(0, total - c.cash).toFixed(2));
    const subAt = isoOffset(c.d, 16, 0);
    const revAt = ['Approved', 'Settled', 'Under Review'].includes(c.status) ? isoOffset(c.d, 17, 15) : null;
    insertCustody.run(
      `cust-${c.vid}`, c.vid, c.cash, total, rem, add,
      c.status, c.eng, subAt,
      revAt ? 'u-mgr-1' : null, revAt ? 'Daniel Mercer' : null, revAt,
      c.comment || '', c.docNote || '',
      c.status === 'Settled' ? 'u-mgr-1' : null, c.status === 'Settled' ? isoOffset(c.d + 1, 10, 0) : null
    );
    c.lines.forEach((l, idx) => {
      insertExpenseLine.run(`exp-${c.vid}-${idx + 1}`, c.vid, l.cat, l.desc, l.amt, dateOffset(c.d), c.eng);
    });
    insertExpenseHist.run(
      `exph-${c.vid}-1`, c.vid, c.eng, c.engName, 'engineer', 'EXPENSE_SUBMITTED',
      'Not Submitted', 'Submitted', c.cash, total, rem, add,
      `Submitted ${c.lines.length} expense lines totaling $${total.toFixed(2)}.`, subAt
    );
    if (c.status === 'Approved' || c.status === 'Settled') {
      insertExpenseHist.run(
        `exph-${c.vid}-2`, c.vid, 'u-mgr-1', 'Daniel Mercer', 'manager', 'EXPENSE_APPROVED',
        'Submitted', 'Approved', c.cash, total, rem, add, c.comment || 'Approved.', revAt
      );
    }
    if (c.status === 'Settled') {
      insertExpenseHist.run(
        `exph-${c.vid}-3`, c.vid, 'u-mgr-1', 'Daniel Mercer', 'manager', 'EXPENSE_SETTLED',
        'Approved', 'Settled', c.cash, total, rem, add, 'Reconciled and settled.', isoOffset(c.d + 1, 10, 0)
      );
    }
    if (c.status === 'Under Review') {
      insertExpenseHist.run(
        `exph-${c.vid}-2`, c.vid, 'u-mgr-1', 'Daniel Mercer', 'manager', 'DOCS_REQUESTED',
        'Submitted', 'Under Review', c.cash, total, rem, add, c.docNote || 'Under review.', revAt
      );
    }
  }

  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, visit_id, type, title, message, is_read)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run('n-1', 'u-mgr-1', 'v-1005', 'approval_required', 'Visit Approval Required', 'VIS-2026-1005 (Helios Energy Grid) is completed and awaiting manager approval.', 0);
  insertNotif.run('n-2', 'u-mgr-1', 'v-1008', 'overdue', 'Visit Overdue', 'VIS-2026-1008 (Horizon Cold Storage Hub) is overdue and still in Assigned status.', 0);
  insertNotif.run('n-3', 'u-eng-1', 'v-1011', 'assigned', 'New Visit Assigned', 'You have been assigned to VIS-2026-1011 at Nova Flagship Store #101 today at 13:30.', 0);
  insertNotif.run('n-4', 'u-admin-1', 'v-1009', 'pending', 'Visit Marked Pending', 'VIS-2026-1009 requires follow-up: Replacement Wiegand controller board backordered.', 0);

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run('a-1', 'u-mgr-1', 'Daniel Mercer', 'manager', 'VISIT_APPROVED', 'visit', 'v-1001', JSON.stringify({ reference: 'VIS-2026-1001' }));
  insertAudit.run('a-2', 'u-eng-1', 'Alex Rivera', 'engineer', 'VISIT_CHECK_IN', 'visit', 'v-1010', JSON.stringify({ reference: 'VIS-2026-1010', gps: '42.3398, -71.1055' }));
  insertAudit.run('a-3', 'u-eng-4', 'Elena Volkov', 'engineer', 'VISIT_MARKED_PENDING', 'visit', 'v-1009', JSON.stringify({ reason: 'Backordered Wiegand board' }));
}

export function seedTicketDemoData() {
  if (isDemoCleared()) return;
  // Ensure default demo admin exists if primary admin email was customized
  const demoAdminExists = db.prepare("SELECT id FROM users WHERE LOWER(email) = 'admin@fsms.io'").get();
  if (!demoAdminExists) {
    const adminHash = hashPassword('Admin123!');
    db.prepare(`
      INSERT INTO users (id, full_name, email, password_hash, phone, whatsapp_opt_in, job_title, department, role, specialization, is_active, is_demo)
      VALUES ('u-admin-demo', 'Victoria Vance', 'admin@fsms.io', ?, '+15550100', 1, 'System Administrator', 'IT & Operations', 'admin', 'SW and HW', 1, 1)
    `).run(adminHash);
  }

  // Ensure Call Center Manager user exists even on previously seeded DBs
  const ccExists = db.prepare("SELECT id FROM users WHERE role = 'call_center'").get();
  if (!ccExists) {
    const ccHash = hashPassword('CallCenter123!');
    db.prepare(`
      INSERT INTO users (id, full_name, email, password_hash, phone, whatsapp_opt_in, job_title, department, role, specialization, is_active, is_demo)
      VALUES ('u-cc-1', 'Maya Patel', 'callcenter@fsms.io', ?, '+15550150', 1, 'Call Center Manager', 'Customer Support Desk', 'call_center', 'SW and HW', 1, 1)
    `).run(ccHash);
  }

  const ticketCount = db.prepare('SELECT COUNT(*) as c FROM tickets').get().c;
  if (ticketCount > 0) return;

  const insertTicket = db.prepare(`
    INSERT INTO tickets (
      id, reference_number, client_id, site_id, contact_person, contact_phone,
      service_type, issue_category, issue_description, priority,
      requested_visit_date, preferred_visit_time, preferred_end_time,
      additional_notes, status, linked_visit_id, created_by, assigned_by, assigned_at, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'u-cc-1', ?, ?, 1)
  `);

  const today = dateOffset(0);
  const tomorrow = dateOffset(1);

  insertTicket.run(
    't-2001', 'TKT-2026-2001', 'c-2', 's-4', 'Kelly Vance', '+1-555-1202',
    'Both', 'PACS Gateway & Workstation Hardware',
    'Radiology reading station #3 showing intermittent DICOM TLS timeout and dual-monitor DisplayPort flicker.',
    'High', today, '14:00', '16:00',
    'Client prefers afternoon slot after morning scan rush.',
    'Waiting for Assignment', null, null, null
  );

  insertTicket.run(
    't-2002', 'TKT-2026-2002', 'c-1', 's-2', 'Lisa Grant', '+1-555-1102',
    'HW', 'ATM / Branch Security Hardware',
    'ATM #4 thermal receipt printer cutter jamming and FortiGate WAN2 link flapping.',
    'Critical', tomorrow, '10:00', '12:00',
    'Dual custody vault access arranged for 10:00 AM sharp.',
    'Waiting for Assignment', null, null, null
  );

  insertTicket.run(
    't-2003', 'TKT-2026-2003', 'c-2', 's-3', 'Dr. Clara Chen', '+1-555-1201',
    'Both', 'Database & Lab Hardware',
    'Verify automated LIMS DB snapshot integrity and replace Zebra thermal printheads.',
    'High', today, '09:00', '11:30',
    'Sterile lab PPE required.',
    'In Progress', 'v-1010', 'u-mgr-1', isoOffset(0, 8, 15)
  );
  db.prepare("UPDATE visits SET ticket_id = 't-2003' WHERE id = 'v-1010'").run();

  insertTicket.run(
    't-2004', 'TKT-2026-2004', 'c-1', 's-1', 'Kevin Park', '+1-555-1101',
    'Both', 'Core Banking Patch & Network Switch',
    'Apply security patch 4.2.8 on CoreLedger nodes and upgrade Cisco Nexus 9300 firmware.',
    'High', dateOffset(-25), '09:00', '11:30',
    'Lobby security badge required.',
    'Resolved', 'v-1001', 'u-mgr-1', isoOffset(-26, 15, 0)
  );
  db.prepare("UPDATE visits SET ticket_id = 't-2004' WHERE id = 'v-1001'").run();

  db.prepare(`
    INSERT INTO ticket_assignment_history (
      id, ticket_id, visit_id, engineer_id, engineer_name, assigned_by, assigned_by_name,
      action, notes, had_conflict, override_reason, estimated_travel_minutes, distance_km
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'tah-1', 't-2003', 'v-1010', 'u-eng-1', 'Alex Rivera', 'u-mgr-1', 'Daniel Mercer',
    'ASSIGNED', 'Matched Both (SW+HW) specialty and Boston availability.', 0, '', 12, 2.4
  );
  db.prepare(`
    INSERT INTO ticket_assignment_history (
      id, ticket_id, visit_id, engineer_id, engineer_name, assigned_by, assigned_by_name,
      action, notes, had_conflict, override_reason, estimated_travel_minutes, distance_km
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'tah-2', 't-2004', 'v-1001', 'u-eng-1', 'Alex Rivera', 'u-mgr-1', 'Daniel Mercer',
    'ASSIGNED', 'Assigned for CoreLedger cluster & Nexus firmware.', 0, '', 15, 4.1
  );
}

export function seedMasterOpsDemoData() {
  if (isDemoCleared()) return;
  const supCount = db.prepare('SELECT COUNT(*) as c FROM suppliers').get().c;
  if (supCount === 0) {
    const insertSup = db.prepare(`
      INSERT INTO suppliers (id, supplier_code, name, category, contact_person, phone, email, address, country, status, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, 1)
    `);
    insertSup.run('sup-1', 'SUP-001', 'Dell Technologies Enterprise', 'Server & Storage Hardware', 'Rachel Lin', '+1-555-7001', 'enterprise@dell-partner.io', '1 Dell Way, Round Rock, TX', 'USA', 'Primary PowerEdge & networking supplier');
    insertSup.run('sup-2', 'SUP-002', 'Cisco Systems Distribution', 'Network & Security Appliances', 'Mark Davis', '+1-555-7002', 'orders@cisco-dist.io', '170 West Tasman Dr, San Jose, CA', 'USA', 'Nexus switches & FortiGate firewalls');
    insertSup.run('sup-3', 'SUP-003', 'Schneider Electric Power', 'UPS & Industrial Power', 'Omar Farouk', '+20-100-555-7003', 'power@schneider-partner.io', 'Smart Village, Giza', 'Egypt', 'Industrial UPS & rack PDU batteries');
  }

  const projCount = db.prepare('SELECT COUNT(*) as c FROM projects').get().c;
  const hasC1 = db.prepare("SELECT id FROM clients WHERE id = 'c-1'").get();
  if (projCount === 0 && hasC1) {
    const insertProj = db.prepare(`
      INSERT INTO projects (id, reference_number, name, client_id, site_id, project_manager_id, service_type, status, start_date, end_date, budget, description, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insertProj.run('proj-1', 'PRJ-2026-001', 'CoreLedger High-Availability Rollout', 'c-1', 's-1', 'u-mgr-1', 'SW and HW', 'Active', dateOffset(-45), dateOffset(45), 48000, 'Annual core banking server & cluster upgrade across HQ and branches.');
    insertProj.run('proj-2', 'PRJ-2026-002', 'Hospital LIMS & PACS Expansion', 'c-2', 's-3', 'u-mgr-1', 'SW and HW', 'Active', dateOffset(-30), dateOffset(60), 32500, 'Radiology DICOM gateway & lab thermal printer fleet deployment.');
    db.prepare("UPDATE visits SET project_id = 'proj-1' WHERE id IN ('v-1001', 'v-1014')").run();
    db.prepare("UPDATE visits SET project_id = 'proj-2' WHERE id IN ('v-1003', 'v-1010')").run();
  }

  const hwCount = db.prepare('SELECT COUNT(*) as c FROM hardware_inventory').get().c;
  if (hwCount === 0) {
    const insertHw = db.prepare(`
      INSERT INTO hardware_inventory (id, asset_tag, serial_number, name, equipment_type, manufacturer, model, supplier_id, client_id, site_id, status, purchase_date, warranty_expiry, unit_cost, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insertHw.run('hw-1', 'HW-AST-001', 'SN-DEL-99102', 'Dell PowerEdge R750 Node', 'Rack Server', 'Dell', 'R750xs', 'sup-1', hasC1 ? 'c-1' : null, hasC1 ? 's-1' : null, 'Deployed', dateOffset(-120), dateOffset(900), 6400, 'Production banking node #1');
    insertHw.run('hw-2', 'HW-AST-002', 'SN-CSC-44821', 'Cisco Nexus 93180YC Switch', 'Network Switch / Firewall', 'Cisco', 'N9K-C93180YC', 'sup-2', hasC1 ? 'c-1' : null, hasC1 ? 's-1' : null, 'Deployed', dateOffset(-90), dateOffset(800), 4200, 'Core switch TOR');
    insertHw.run('hw-3', 'HW-AST-003', 'SN-APC-30119', 'APC Smart-UPS 10kVA Online', 'Industrial UPS', 'Schneider Electric', 'SRT10KXLI', 'sup-3', null, null, 'In Stock', dateOffset(-20), dateOffset(1050), 3150, 'Ready at SmartField central warehouse');
  }

  const licCount = db.prepare('SELECT COUNT(*) as c FROM software_licenses').get().c;
  if (licCount === 0) {
    const insertLic = db.prepare(`
      INSERT INTO software_licenses (id, license_key, product_name, vendor, supplier_id, client_id, site_id, license_type, seats_total, seats_used, status, purchase_date, expiry_date, annual_cost, notes, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insertLic.run('lic-1', 'LIC-CORE-2026-001', 'CoreLedger v4 Enterprise', 'Smart Scientific Solutions 3S', 'sup-1', hasC1 ? 'c-1' : null, hasC1 ? 's-1' : null, 'Subscription', 50, 42, 'Active', dateOffset(-90), dateOffset(275), 12000, 'Annual support & failover cluster license');
    insertLic.run('lic-2', 'LIC-LAB-2026-002', 'LabOS LIMS 8.0 Suite', 'MedSoft Systems', 'sup-2', null, null, 'Site License', 25, 18, 'Active', dateOffset(-60), dateOffset(305), 8500, 'Standard laboratory suite pool');
  }

  // Ensure demo users/clients/sites have unique codes for duplicate detection examples
  db.exec(`
    UPDATE users SET employee_code = COALESCE(NULLIF(employee_code, ''), 'EMP-' || SUBSTR(id, 3)) WHERE is_demo = 1 AND (employee_code IS NULL OR employee_code = '');
    UPDATE clients SET customer_code = COALESCE(NULLIF(customer_code, ''), 'CUST-' || UPPER(id)) WHERE is_demo = 1 AND (customer_code IS NULL OR customer_code = '');
    UPDATE sites SET site_code = COALESCE(NULLIF(site_code, ''), 'SITE-' || UPPER(id)) WHERE is_demo = 1 AND (site_code IS NULL OR site_code = '');
  `);
}
