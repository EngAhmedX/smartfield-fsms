export type UserRole = 'admin' | 'manager' | 'engineer' | 'call_center';
export type Language = 'en' | 'ar';
export type ServiceType = 'SW' | 'HW' | 'SW and HW' | 'Both';
export type VisitPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type VisitStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Assigned'
  | 'On the Way'
  | 'In Progress'
  | 'Completed'
  | 'Pending'
  | 'Cancelled';
export type TicketStatus =
  | 'New'
  | 'Waiting for Assignment'
  | 'Assigned'
  | 'Scheduled'
  | 'On the Way'
  | 'In Progress'
  | 'Resolved'
  | 'Pending'
  | 'Cancelled';

export type SettlementStatus =
  | 'Not Submitted'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Settled';

export interface VisitExpense {
  id: string;
  visit_id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  receipt_file_name: string | null;
  receipt_file_type: string | null;
  receipt_file_size: number | null;
  receipt_storage_path: string | null;
  created_by?: string | null;
  created_at?: string;
}

export interface VisitCashCustody {
  id: string | null;
  visit_id: string;
  cash_received: number;
  total_expenses: number;
  remaining_balance: number;
  additional_spent: number;
  settlement_status: SettlementStatus;
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  manager_comment: string;
  doc_request_note: string;
  reopened_by: string | null;
  reopened_at: string | null;
  reopen_reason: string;
  settled_by: string | null;
  settled_at: string | null;
}

export interface VisitExpenseHistory {
  id: string;
  visit_id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  cash_received: number | null;
  total_expenses: number | null;
  remaining_balance: number | null;
  additional_spent: number | null;
  comment: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  whatsapp_opt_in?: boolean;
  job_title?: string;
  department?: string;
  engineer_level?: string;
  avatar_url?: string;
  preferred_language?: Language;
  role: UserRole;
  specialization: ServiceType;
  is_active: boolean | number;
  is_demo?: boolean | number;
  created_at?: string;
}

export interface WhatsAppConfig {
  enabled: boolean;
  provider: 'meta_cloud';
  graph_version: string;
  phone_number_id: string;
  access_token: string;
  has_access_token?: boolean;
  language_code: string;
  template_assigned: string;
  template_rescheduled: string;
  template_cancelled: string;
  notify_on_assigned: boolean;
  notify_on_rescheduled: boolean;
  notify_on_cancelled: boolean;
}

export interface WhatsAppLog {
  id: string;
  visit_id: string | null;
  recipient_user_id: string | null;
  recipient_name: string;
  recipient_phone: string;
  event_type: 'assigned' | 'rescheduled' | 'cancelled' | 'test';
  template_name: string;
  message_body: string;
  provider: string;
  status: 'sent' | 'simulated' | 'failed' | 'skipped';
  provider_message_id: string | null;
  error_message: string | null;
  created_at: string;
}

export interface TicketAttachment {
  id: string;
  ticket_id: string;
  file_name: string;
  file_type: string;
  file_size: number;
  storage_path: string;
  created_at?: string;
}

export interface TicketAssignmentHistory {
  id: string;
  ticket_id: string;
  visit_id: string | null;
  engineer_id: string | null;
  engineer_name: string;
  assigned_by: string | null;
  assigned_by_name: string;
  action: string;
  notes: string;
  had_conflict: boolean;
  override_reason: string;
  estimated_travel_minutes: number | null;
  distance_km: number | null;
  created_at: string;
}

export interface Ticket {
  id: string;
  reference_number: string;
  client_id: string;
  client_name: string;
  site_id: string;
  site_name: string;
  site_address: string;
  gps_lat: number | null;
  gps_lng: number | null;
  contact_person: string;
  contact_phone: string;
  service_type: ServiceType;
  issue_category: string;
  issue_type?: string;
  issue_source?: string;
  resolution_type?: string;
  issue_description: string;
  priority: VisitPriority;
  requested_visit_date: string;
  preferred_visit_time: string;
  preferred_end_time: string;
  additional_notes: string;
  status: TicketStatus;
  linked_visit_id: string | null;
  linked_visit: {
    id: string;
    reference_number: string;
    assigned_engineer_id: string;
    engineer_name: string;
    visit_date: string;
    scheduled_start_time: string;
    scheduled_end_time: string;
    status: VisitStatus;
  } | null;
  created_by: string | null;
  created_by_name: string | null;
  assigned_by: string | null;
  assigned_by_name: string | null;
  assigned_at: string | null;
  is_demo: boolean;
  attachments: TicketAttachment[];
  assignment_history: TicketAssignmentHistory[];
  created_at: string;
}

export type AvailabilityColor = 'GREEN' | 'BLUE' | 'YELLOW' | 'RED';

export interface EngineerDayVisitSummary {
  id: string;
  reference_number: string;
  client_name: string;
  site_name: string;
  site_address: string;
  scheduled_start_time: string;
  scheduled_end_time: string;
  status: VisitStatus;
  service_type: ServiceType;
  visit_category?: string;
  visit_type?: string;
  visit_outcome?: string;
  visit_reason?: string;
  cancellation_reason?: string;
  feedback_category?: string;
  purpose: string;
}

export interface EngineerAvailability {
  engineer: User;
  availability_color: AvailabilityColor;
  availability_label: string;
  has_overlap: boolean;
  is_currently_handling: boolean;
  overlapping_visits: EngineerDayVisitSummary[];
  day_visits: EngineerDayVisitSummary[];
  assigned_count_today: number;
  next_available_time: string;
  anchor_site_name: string | null;
  distance_km: number | null;
  estimated_travel_minutes: number | null;
  can_reach_on_time: boolean;
  travel_warning: string;
  is_nearby_candidate: boolean;
  expertise_match: boolean;
  recommendation_score: number;
  recommendation_reasons: string[];
}

export interface AvailabilityResponse {
  date: string;
  requested_start_time: string;
  requested_end_time: string;
  target_site: { id: string; name: string; address: string; gps_lat: number | null; gps_lng: number | null } | null;
  engineers: EngineerAvailability[];
}

export interface Site {
  id: string;
  client_id: string;
  name: string;
  address: string;
  gps_lat: number | null;
  gps_lng: number | null;
  contact_person: string;
  contact_phone: string;
  supported_services: ServiceType;
  site_type?: string;
  site_category?: string;
  installed_software: string[];
  installed_hardware: string[];
  notes: string;
  is_demo?: boolean | number;
}

export interface Client {
  id: string;
  name: string;
  industry: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  account_status: 'Active' | 'Inactive' | 'Suspended';
  is_demo?: boolean | number;
  sites: Site[];
  visit_count?: number;
}

export interface VisitReport {
  id: string;
  visit_id: string;
  work_performed: string;
  software_activities: string;
  hardware_activities: string;
  issues_identified: string;
  actions_taken: string;
  pending_requirements: string;
  recommendations: string;
  additional_notes: string;
  issues_resolved_count: number;
  follow_up_needed: boolean | number;
  submitted_by?: string;
  submitted_at: string;
}

export interface VisitAttachment {
  id: string;
  visit_id: string;
  file_name: string;
  file_type: string;
  file_size: number;
  storage_path: string;
  created_at?: string;
}

export interface Visit {
  id: string;
  reference_number: string;
  client_id: string;
  client_name: string;
  site_id: string;
  site_name: string;
  site_address: string;
  contact_person: string;
  contact_phone: string;
  assigned_engineer_id: string;
  engineer_name: string;
  engineer_specialization: ServiceType;
  visit_date: string;
  scheduled_start_time: string;
  scheduled_end_time: string;
  service_type: ServiceType;
  visit_category?: string;
  visit_type?: string;
  visit_outcome?: string;
  visit_reason?: string;
  cancellation_reason?: string;
  feedback_category?: string;
  purpose: string;
  description: string;
  priority: VisitPriority;
  status: VisitStatus;
  check_in_at: string | null;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_out_at: string | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  actual_duration_minutes: number | null;
  pending_reason: string | null;
  follow_up_required: string | null;
  manager_approved: boolean;
  approved_by: string | null;
  approved_at: string | null;
  csat_rating: number | null;
  is_demo: boolean;
  is_overdue: boolean;
  report: VisitReport | null;
  attachments: VisitAttachment[];
  cash_custody?: VisitCashCustody;
  expenses?: VisitExpense[];
  expense_history?: VisitExpenseHistory[];
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  visit_id: string | null;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ConfigOption {
  id: string;
  category_id: string;
  code: string;
  name: string;
  description: string;
  display_order: number;
  is_default: boolean;
  is_active: boolean;
  created_by?: string;
  created_by_name?: string;
  created_at: string;
  updated_at?: string;
}

export interface ConfigCategory {
  id: string;
  code: string;
  name: string;
  group_name: string;
  description: string;
  is_active: boolean;
  options: ConfigOption[];
  created_at?: string;
}

export interface BrandConfig {
  company_name?: string;
  platform_name: string;
  tagline: string;
  logo_url: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
}

export interface LeaderboardWeights {
  completion_rate: number;
  csat: number;
  resolved_issues: number;
  on_time_speed: number;
}

export interface Supplier {
  id: string;
  supplier_code: string;
  name: string;
  category: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  country: string;
  status: 'Active' | 'Inactive';
  notes: string;
  is_demo?: boolean;
  created_at?: string;
}

export interface Project {
  id: string;
  reference_number: string;
  name: string;
  client_id: string;
  client_name?: string;
  site_id: string | null;
  site_name?: string | null;
  project_manager_id: string | null;
  manager_name?: string | null;
  service_type: ServiceType;
  status: 'Planned' | 'Active' | 'On Hold' | 'Completed' | 'Cancelled';
  start_date: string;
  end_date: string;
  budget: number;
  description: string;
  is_demo?: boolean;
  created_at?: string;
}

export interface HardwareAsset {
  id: string;
  asset_tag: string;
  serial_number: string;
  name: string;
  equipment_type: string;
  manufacturer: string;
  model: string;
  supplier_id: string | null;
  supplier_name?: string | null;
  client_id: string | null;
  client_name?: string | null;
  site_id: string | null;
  site_name?: string | null;
  status: 'In Stock' | 'Deployed' | 'Under Maintenance' | 'Retired';
  purchase_date: string;
  warranty_expiry: string;
  unit_cost: number;
  notes: string;
  is_demo?: boolean;
}

export interface SoftwareLicense {
  id: string;
  license_key: string;
  product_name: string;
  vendor: string;
  supplier_id: string | null;
  supplier_name?: string | null;
  client_id: string | null;
  client_name?: string | null;
  site_id: string | null;
  site_name?: string | null;
  license_type: 'Subscription' | 'Perpetual' | 'OEM' | 'Site License';
  seats_total: number;
  seats_used: number;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Suspended';
  purchase_date: string;
  expiry_date: string;
  annual_cost: number;
  notes: string;
  is_demo?: boolean;
}

export interface ImportFieldSpec {
  key: string;
  label: string;
  required: boolean;
  type: string;
  sample: string;
  description: string;
}

export interface ImportModuleMeta {
  key: string;
  label: string;
  dependencyOrder: number;
  dependencies: string[];
  uniqueIdentifierLabel: string;
  allowCreateNew: boolean;
  description: string;
  canImport: boolean;
  canExport: boolean;
  fields: ImportFieldSpec[];
}

export interface ImportJob {
  id: string;
  idempotency_key: string | null;
  module_key: string;
  module_label: string;
  file_name: string;
  file_format: string;
  duplicate_mode: 'skip' | 'update' | 'create_new';
  status: 'processing' | 'completed' | 'partial' | 'failed';
  total_rows: number;
  valid_rows: number;
  imported_count: number;
  updated_count: number;
  skipped_count: number;
  failed_count: number;
  progress_pct: number;
  error_count?: number;
  error_rows?: { rowNumber: number; raw: Record<string, any>; reasons: string[] }[];
  created_by_name: string;
  created_by_role: string;
  created_at: string;
  completed_at: string | null;
}
