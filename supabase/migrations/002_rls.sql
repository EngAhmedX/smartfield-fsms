-- Field Service Management System (FSMS)
-- Row Level Security (RLS) & Storage Policies

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to get current user role
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Profiles: Everyone authenticated can view active profiles; only Admin can insert/update/delete others
CREATE POLICY "Profiles viewable by authenticated users" ON public.profiles
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid());

CREATE POLICY "Admins manage all profiles" ON public.profiles
  FOR ALL TO authenticated USING (public.current_user_role() = 'admin');

-- Clients & Sites: Viewable by all authenticated; Admin & Manager can write
CREATE POLICY "Clients viewable by authenticated" ON public.clients
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Admin/Manager manage clients" ON public.clients
  FOR ALL TO authenticated USING (public.current_user_role() IN ('admin', 'manager'));

CREATE POLICY "Sites viewable by authenticated" ON public.sites
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Admin/Manager manage sites" ON public.sites
  FOR ALL TO authenticated USING (public.current_user_role() IN ('admin', 'manager'));

-- Visits: Admin & Manager see all; Engineer sees assigned visits
CREATE POLICY "Visits select policy" ON public.visits
  FOR SELECT TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager')
    OR assigned_engineer_id = auth.uid()
  );

CREATE POLICY "Admin/Manager insert/delete visits" ON public.visits
  FOR INSERT TO authenticated WITH CHECK (public.current_user_role() IN ('admin', 'manager'));

CREATE POLICY "Admin/Manager/Assigned Engineer update visits" ON public.visits
  FOR UPDATE TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager')
    OR assigned_engineer_id = auth.uid()
  );

CREATE POLICY "Admin delete visits" ON public.visits
  FOR DELETE TO authenticated USING (public.current_user_role() = 'admin');

-- Visit Reports & Attachments: Accessible to Admin, Manager, or Assigned Engineer
CREATE POLICY "Reports select/insert/update" ON public.visit_reports
  FOR ALL TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager')
    OR EXISTS (SELECT 1 FROM public.visits v WHERE v.id = visit_id AND v.assigned_engineer_id = auth.uid())
  );

CREATE POLICY "Attachments select/insert/delete" ON public.visit_attachments
  FOR ALL TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager')
    OR EXISTS (SELECT 1 FROM public.visits v WHERE v.id = visit_id AND v.assigned_engineer_id = auth.uid())
  );

-- Notifications: Users see and update their own notifications
CREATE POLICY "Users manage own notifications" ON public.notifications
  FOR ALL TO authenticated USING (user_id = auth.uid());

-- Audit Logs: Viewable by Admin & Manager; insertable by any authenticated action
CREATE POLICY "Audit logs viewable by Admin/Manager" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.current_user_role() IN ('admin', 'manager'));

CREATE POLICY "Audit logs insertable by authenticated" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (TRUE);

-- System Settings: Viewable by all, editable by Admin
CREATE POLICY "Settings viewable by all" ON public.system_settings
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Settings editable by Admin" ON public.system_settings
  FOR ALL TO authenticated USING (public.current_user_role() = 'admin');

-- WhatsApp Logs: Viewable by Admin & Manager, or recipient
CREATE POLICY "WhatsApp logs select" ON public.whatsapp_logs
  FOR SELECT TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager') OR recipient_user_id = auth.uid()
  );

CREATE POLICY "WhatsApp logs insert" ON public.whatsapp_logs
  FOR INSERT TO authenticated WITH CHECK (TRUE);

-- Tickets, Attachments & Assignment History
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_assignment_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tickets select" ON public.tickets
  FOR SELECT TO authenticated USING (
    public.current_user_role() IN ('admin', 'manager', 'call_center')
    OR EXISTS (SELECT 1 FROM public.visits v WHERE v.id = linked_visit_id AND v.assigned_engineer_id = auth.uid())
  );

CREATE POLICY "Tickets insert" ON public.tickets
  FOR INSERT TO authenticated WITH CHECK (public.current_user_role() IN ('admin', 'manager', 'call_center'));

CREATE POLICY "Tickets update" ON public.tickets
  FOR UPDATE TO authenticated USING (public.current_user_role() IN ('admin', 'manager', 'call_center'));

CREATE POLICY "Ticket attachments all" ON public.ticket_attachments
  FOR ALL TO authenticated USING (public.current_user_role() IN ('admin', 'manager', 'call_center', 'engineer'));

CREATE POLICY "Ticket history select/insert" ON public.ticket_assignment_history
  FOR ALL TO authenticated USING (public.current_user_role() IN ('admin', 'manager', 'call_center'));

-- System Configuration Categories & Options
ALTER TABLE public.config_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config_options ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Config categories readable by authenticated" ON public.config_categories
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Config categories manageable by Admin" ON public.config_categories
  FOR ALL TO authenticated USING (public.current_user_role() = 'admin');

CREATE POLICY "Config options readable by authenticated" ON public.config_options
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Config options manageable by Admin" ON public.config_options
  FOR ALL TO authenticated USING (public.current_user_role() = 'admin');

-- Storage bucket for visit attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('visit-attachments', 'visit-attachments', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can upload visit attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'visit-attachments');

CREATE POLICY "Authenticated users can read visit attachments"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'visit-attachments');
