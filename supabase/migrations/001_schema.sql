-- Field Service Management System (FSMS)
-- PostgreSQL / Supabase Initial Schema Migration

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Enum Types
CREATE TYPE user_role AS ENUM ('admin', 'manager', 'engineer', 'call_center');
CREATE TYPE service_type AS ENUM ('SW', 'HW', 'SW and HW');
CREATE TYPE visit_priority AS ENUM ('Low', 'Medium', 'High', 'Critical');
CREATE TYPE visit_status AS ENUM (
  'Draft',
  'Scheduled',
  'Assigned',
  'On the Way',
  'In Progress',
  'Completed',
  'Pending',
  'Cancelled'
);
CREATE TYPE ticket_status AS ENUM (
  'New',
  'Waiting for Assignment',
  'Assigned',
  'Scheduled',
  'On the Way',
  'In Progress',
  'Resolved',
  'Pending',
  'Cancelled'
);
CREATE TYPE account_status AS ENUM ('Active', 'Inactive', 'Suspended');

-- 2. Profiles (extends Supabase auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  job_title TEXT DEFAULT '',
  department TEXT DEFAULT 'Field Operations',
  role user_role NOT NULL DEFAULT 'engineer',
  specialization service_type DEFAULT 'SW and HW',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  avatar_url TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Clients
CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  account_status account_status NOT NULL DEFAULT 'Active',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Sites / Branches (belongs to Client)
CREATE TABLE public.sites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  gps_lat DOUBLE PRECISION,
  gps_lng DOUBLE PRECISION,
  contact_person TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  supported_services service_type NOT NULL DEFAULT 'SW and HW',
  installed_software TEXT[] DEFAULT '{}',
  installed_hardware TEXT[] DEFAULT '{}',
  notes TEXT DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Sequence for Visit Reference Numbers
CREATE SEQUENCE IF NOT EXISTS visit_ref_seq START 1001;

-- 6. Visits
CREATE TABLE public.visits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number TEXT UNIQUE NOT NULL DEFAULT ('VIS-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(NEXTVAL('visit_ref_seq')::TEXT, 4, '0')),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  site_id UUID NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  assigned_engineer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.profiles(id),
  visit_date DATE NOT NULL,
  scheduled_start_time TIME NOT NULL,
  scheduled_end_time TIME NOT NULL,
  service_type service_type NOT NULL,
  purpose TEXT NOT NULL,
  description TEXT DEFAULT '',
  priority visit_priority NOT NULL DEFAULT 'Medium',
  status visit_status NOT NULL DEFAULT 'Scheduled',
  check_in_at TIMESTAMPTZ,
  check_in_lat DOUBLE PRECISION,
  check_in_lng DOUBLE PRECISION,
  check_out_at TIMESTAMPTZ,
  check_out_lat DOUBLE PRECISION,
  check_out_lng DOUBLE PRECISION,
  actual_duration_minutes INTEGER,
  pending_reason TEXT,
  follow_up_required TEXT,
  manager_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  csat_rating SMALLINT CHECK (csat_rating BETWEEN 1 AND 5),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Visit Reports (1-to-1 with Visits, required before completion)
CREATE TABLE public.visit_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_id UUID UNIQUE NOT NULL REFERENCES public.visits(id) ON DELETE CASCADE,
  work_performed TEXT NOT NULL,
  software_activities TEXT DEFAULT '',
  hardware_activities TEXT DEFAULT '',
  issues_identified TEXT DEFAULT '',
  actions_taken TEXT NOT NULL,
  pending_requirements TEXT DEFAULT '',
  recommendations TEXT DEFAULT '',
  additional_notes TEXT DEFAULT '',
  issues_resolved_count INTEGER NOT NULL DEFAULT 0,
  follow_up_needed BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by UUID REFERENCES public.profiles(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Visit Attachments (Images, PDFs, Supporting Docs)
CREATE TABLE public.visit_attachments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_id UUID NOT NULL REFERENCES public.visits(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Notifications
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  visit_id UUID REFERENCES public.visits(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Audit Logs
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES public.profiles(id),
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. System Settings (Leaderboard weights & global config)
CREATE TABLE public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Default leaderboard criteria weights & Meta WhatsApp config
INSERT INTO public.system_settings (key, value) VALUES
('leaderboard_weights', '{"completion_rate": 30, "csat": 30, "resolved_issues": 20, "on_time_speed": 20}'::JSONB),
('whatsapp_config', '{"enabled": true, "provider": "meta_cloud", "graph_version": "v21.0", "phone_number_id": "", "access_token": "", "language_code": "en_US", "template_assigned": "fsms_visit_assigned", "template_rescheduled": "fsms_visit_rescheduled", "template_cancelled": "fsms_visit_cancelled", "notify_on_assigned": true, "notify_on_rescheduled": true, "notify_on_cancelled": true}'::JSONB)
ON CONFLICT (key) DO NOTHING;

-- 12. WhatsApp Delivery Logs
CREATE TABLE public.whatsapp_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_id UUID REFERENCES public.visits(id) ON DELETE SET NULL,
  recipient_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  event_type TEXT NOT NULL,
  template_name TEXT NOT NULL,
  message_body TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'meta_cloud',
  status TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'failed', 'skipped')),
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_visits_date ON public.visits(visit_date);
CREATE INDEX idx_visits_engineer ON public.visits(assigned_engineer_id);
CREATE INDEX idx_visits_client_site ON public.visits(client_id, site_id);
CREATE INDEX idx_visits_status ON public.visits(status);
CREATE INDEX idx_visits_service_type ON public.visits(service_type);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read);
-- 13. Support Tickets (Call Center -> Field Service Head -> Visit)
CREATE SEQUENCE IF NOT EXISTS ticket_ref_seq START 2001;

CREATE TABLE public.tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number TEXT UNIQUE NOT NULL DEFAULT ('TKT-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(NEXTVAL('ticket_ref_seq')::TEXT, 4, '0')),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  site_id UUID NOT NULL REFERENCES public.sites(id) ON DELETE RESTRICT,
  contact_person TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  service_type service_type NOT NULL,
  issue_category TEXT NOT NULL,
  issue_description TEXT NOT NULL,
  priority visit_priority NOT NULL DEFAULT 'Medium',
  requested_visit_date DATE NOT NULL,
  preferred_visit_time TIME NOT NULL,
  preferred_end_time TIME NOT NULL,
  additional_notes TEXT DEFAULT '',
  status ticket_status NOT NULL DEFAULT 'Waiting for Assignment',
  linked_visit_id UUID REFERENCES public.visits(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id),
  assigned_by UUID REFERENCES public.profiles(id),
  assigned_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ticket_attachments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ticket_assignment_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  visit_id UUID REFERENCES public.visits(id) ON DELETE SET NULL,
  engineer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  engineer_name TEXT NOT NULL,
  assigned_by UUID REFERENCES public.profiles(id),
  assigned_by_name TEXT NOT NULL,
  action TEXT NOT NULL,
  notes TEXT DEFAULT '',
  had_conflict BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason TEXT DEFAULT '',
  estimated_travel_minutes INTEGER,
  distance_km DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tickets_status ON public.tickets(status);
CREATE INDEX idx_tickets_requested_date ON public.tickets(requested_visit_date);
CREATE INDEX idx_ticket_history_ticket ON public.ticket_assignment_history(ticket_id);

-- 14. Centralized System Configuration & Dynamic Dropdown Master Data
CREATE TABLE public.config_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT 'General Configuration',
  description TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.config_options (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category_id UUID NOT NULL REFERENCES public.config_categories(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 10,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id),
  created_by_name TEXT DEFAULT 'System',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(category_id, code)
);

CREATE INDEX idx_config_options_cat ON public.config_options(category_id, display_order);
CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Business Rule Trigger: Cannot complete a visit without a visit report
CREATE OR REPLACE FUNCTION enforce_visit_completion_rules()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'Completed' AND OLD.status <> 'Completed' THEN
    IF NOT EXISTS (SELECT 1 FROM public.visit_reports WHERE visit_id = NEW.id) THEN
      RAISE EXCEPTION 'Cannot mark visit as Completed without submitting a visit report.';
    END IF;
    IF NEW.check_out_at IS NULL THEN
      NEW.check_out_at := NOW();
    END IF;
    IF NEW.check_in_at IS NOT NULL AND NEW.actual_duration_minutes IS NULL THEN
      NEW.actual_duration_minutes := GREATEST(1, EXTRACT(EPOCH FROM (NEW.check_out_at - NEW.check_in_at)) / 60)::INTEGER;
    END IF;
  END IF;
  IF NEW.status = 'Pending' AND (NEW.pending_reason IS NULL OR LENGTH(TRIM(NEW.pending_reason)) = 0) THEN
    RAISE EXCEPTION 'Pending visits must include a pending reason.';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_enforce_visit_completion
BEFORE UPDATE ON public.visits
FOR EACH ROW EXECUTE FUNCTION enforce_visit_completion_rules();
