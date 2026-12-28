import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { AppShell, type NavTab } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { VisitsPage } from './pages/VisitsPage';
import { MobileEngineerPage } from './pages/MobileEngineerPage';
import { ClientsSitesPage } from './pages/ClientsSitesPage';
import { ReportsPage } from './pages/ReportsPage';
import { AdminPage } from './pages/AdminPage';
import { ProfilePage } from './pages/ProfilePage';
import { TicketsPage } from './pages/TicketsPage';
import { ScheduleCalendarPage } from './pages/ScheduleCalendarPage';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { ProjectsAssetsPage } from './pages/ProjectsAssetsPage';
import { ImportExportPage } from './pages/ImportExportPage';

const Workspace: React.FC = () => {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role === 'engineer') {
      setActiveTab('mobile');
    } else if (user?.role === 'call_center') {
      setActiveTab('tickets');
    } else if (user) {
      setActiveTab('dashboard');
    }
  }, [user?.id, user?.role]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-medium text-slate-500 animate-pulse">Loading SmartField FSMS...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const openVisit = (visitId: string) => {
    setSelectedVisitId(visitId);
    setActiveTab('visits');
  };

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'dashboard' && <DashboardPage onOpenVisit={openVisit} onOpenTickets={() => setActiveTab('tickets')} />}
      {activeTab === 'tickets' && (user.role === 'admin' || user.role === 'manager' || user.role === 'call_center') && (
        <TicketsPage onOpenVisit={openVisit} />
      )}
      {activeTab === 'calendar' && (user.role === 'admin' || user.role === 'manager') && (
        <ScheduleCalendarPage onOpenVisit={openVisit} />
      )}
      {activeTab === 'visits' && (
        <VisitsPage
          initialVisitId={selectedVisitId}
          onClearInitialVisit={() => setSelectedVisitId(null)}
        />
      )}
      {activeTab === 'mobile' && <MobileEngineerPage />}
      {activeTab === 'clients' && (user.role === 'admin' || user.role === 'manager' || user.role === 'call_center') && (
        <ClientsSitesPage onOpenVisit={openVisit} />
      )}
      {activeTab === 'projects_assets' && (user.role === 'admin' || user.role === 'manager') && (
        <ProjectsAssetsPage />
      )}
      {activeTab === 'reports' && (user.role === 'admin' || user.role === 'manager') && <ReportsPage />}
      {activeTab === 'import_export' && (user.role === 'admin' || user.role === 'manager' || user.role === 'call_center') && (
        <ImportExportPage />
      )}
      {activeTab === 'config' && user.role === 'admin' && <ConfigurationPage />}
      {activeTab === 'admin' && (user.role === 'admin' || user.role === 'manager') && <AdminPage />}
      {activeTab === 'profile' && <ProfilePage />}
    </AppShell>
  );
};

export function App() {
  return (
    <AuthProvider>
      <Workspace />
    </AuthProvider>
  );
}

export default App;
