import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';

/**
 * Admin dashboard shell.
 *
 * Responsibilities:
 * - Render sidebar navigation based on the signed-in user's role
 * - Provide nested routes for core admin pages (vehicles, gate, appointments, users)
 * - Centralize common layout (sidebar + top bar + content area)
 */

import { useAuth } from '../../auth/AuthContext';
import { canSeeNavItem } from '../../auth/permissions';
import * as profileApi from '../../api/profile';
import { OverviewDashboard } from './OverviewDashboard';
import { 
  IconMenu, 
  IconOverview, 
  IconMap, 
  IconTruck, 
  IconGate, 
  IconDock, 
  IconCalendar, 
  IconUsers, 
  IconTasks, 
  IconChart, 
  IconActivity, 
  IconSettings 
} from './components/Icons';

import { UserManagementPage } from '../UsersManagement/UserManagementPage';
import { AppointmentsPage } from '../Appointments/AppointmentsPage';
import { VehiclesPage } from '../Vehicles/VehiclesPage';
import { GateOperationsPage } from '../GateOperations/GateOperationsPage';
import { YardTasksPage } from '../YardTasks/YardTasksPage';
import { SettingsPage } from '../Settings/SettingsPage';
import { DockManagementPage } from '../DockManagement/DockManagementPage';
import { ReportsAnalyticsPage } from '../ReportsAnalytics/ReportsAnalytics';
import { YardInspectionPage } from '../YardInspection/YardInspectionPage';
import { YardMapPage } from '../YardMap/YardMap';

import './AdminDashboard.css';

type NavItem = {
  to: string;
  label: string;
  icon: ReactNode;
};

const NAV: NavItem[] = [
  { to: '', label: 'Overview', icon: <IconOverview /> },
  { to: 'yard-map', label: 'Yard Map', icon: <IconMap /> },
  { to: 'vehicles', label: 'Vehicles', icon: <IconTruck /> },
  { to: 'appointments', label: 'Appointments', icon: <IconCalendar /> },
  { to: 'gate-operations', label: 'Gate Operations', icon: <IconGate /> },
  { to: 'yard-tasks', label: 'Yard Tasks', icon: <IconTasks /> },
  { to: 'yard-inspection', label: 'Yard Inspection', icon: <IconActivity /> },
  { to: 'dock-management', label: 'Dock Management', icon: <IconDock /> },
  { to: 'reports-analytics', label: 'Reports & Analytics', icon: <IconChart /> },
  { to: 'users', label: 'User Management', icon: <IconUsers /> },
  { to: 'settings', label: 'Settings', icon: <IconSettings /> },
];

function firstAllowedRoute(role: string) {
  const first = NAV.find((i) => canSeeNavItem(role, i.to));
  return first?.to ?? '';
}

function initials(name: string) {
  const parts = name
    .split(/\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const first = parts[0]?.[0] ?? 'U';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : '';
  return (first + last).toUpperCase();
}

function UserProfileDropdown({ onClose }: { onClose: () => void }) {
  const { refreshMe } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    setSaved(false);

    try {
      const me = await profileApi.getMyProfile();
      setFullName(me.fullName ?? '');
      setEmail(me.email ?? '');
      setUsername(me.username ?? '');
      setPhone(me.phone ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const canSave = useMemo(() => {
    if (loading || saving) return false;
    if (!fullName.trim() || !email.trim() || !username.trim() || !phone.trim()) return false;

    if (newPassword.trim()) {
      if (!oldPassword.trim()) return false;
      if (newPassword.trim().length < 8) return false;
      if (confirmNewPassword !== newPassword) return false;
    }
    return true;
  }, [confirmNewPassword, email, fullName, loading, newPassword, oldPassword, phone, saving, username]);

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const payload: profileApi.UpdateMyProfileDto = {
        fullName: fullName.trim(),
        email: email.trim(),
        username: username.trim(),
        phone: phone.trim(),
      };

      if (newPassword.trim()) {
        payload.oldPassword = oldPassword;
        payload.password = newPassword;
      }

      await profileApi.updateMyProfile(payload);
      setOldPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSaved(true);
      await refreshMe();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ymsUserMenu" role="dialog" aria-label="Edit profile">
      <div className="ymsUserMenuHeader">
        <div className="ymsUserMenuTitle">Edit Profile</div>
        <button className="ymsUserMenuClose" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      {loading ? (
        <div className="ymsUserMenuLoading">Loading…</div>
      ) : (
        <div className="ymsUserMenuBody">
          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Full Name</div>
            <input className="ymsUserMenuInput" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Email</div>
            <input className="ymsUserMenuInput" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Username</div>
            <input className="ymsUserMenuInput" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Phone</div>
            <input className="ymsUserMenuInput" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Old password (required to change)</div>
            <input
              className="ymsUserMenuInput"
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              placeholder={newPassword.trim() ? 'Enter your current password' : 'Leave blank if not changing'}
            />
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">New password (optional)</div>
            <input
              className="ymsUserMenuInput"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to keep unchanged"
            />
            {newPassword.trim() && newPassword.trim().length < 8 ? <div className="ymsUserMenuHint">Minimum 8 characters</div> : null}
          </label>

          <label className="ymsUserMenuField">
            <div className="ymsUserMenuLabel">Confirm new password</div>
            <input
              className="ymsUserMenuInput"
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Re-enter new password"
            />
            {newPassword.trim() && confirmNewPassword && confirmNewPassword !== newPassword ? (
              <div className="ymsUserMenuHint">Passwords do not match</div>
            ) : null}
          </label>

          {error ? <div className="ymsError">{error}</div> : null}
          {saved ? <div className="ymsUserMenuSuccess">Saved</div> : null}

          <div className="ymsUserMenuActions">
            <button className="ymsUserMenuBtn" onClick={onClose} disabled={saving}>
              Close
            </button>
            <button className="ymsUserMenuBtn ymsUserMenuBtnPrimary" onClick={save} disabled={!canSave}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const role = user?.role ?? '';
  const fallbackTo = firstAllowedRoute(role);
  const year = new Date().getFullYear();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const userMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      const userEl = userMenuWrapRef.current;
      const sidebarEl = sidebarRef.current;
      
      // Close user menu when clicking outside
      if (userEl && e.target instanceof Node && !userEl.contains(e.target)) {
        setMenuOpen(false);
      }
      
      // Close mobile nav when clicking outside sidebar
      if (mobileNavOpen && sidebarEl && e.target instanceof Node && !sidebarEl.contains(e.target as Node)) {
        const mobileBtn = document.querySelector('.ymsMobileMenuBtn');
        if (!mobileBtn || !mobileBtn.contains(e.target as Node)) {
          setMobileNavOpen(false);
        }
      }
    }

    if (menuOpen || mobileNavOpen) {
      document.addEventListener('mousedown', onDocMouseDown);
      return () => document.removeEventListener('mousedown', onDocMouseDown);
    }

    return;
  }, [menuOpen, mobileNavOpen]);

  return (
    <div className="ymsShell">
      <aside ref={sidebarRef} className={`ymsSidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="ymsBrand">
          <div className="ymsBrandMark">Y</div>
          <div>
            <div className="ymsBrandTitle">YardManagement</div>
            <div className="ymsBrandSub">System</div>
          </div>
        </div>

        <nav className="ymsNav">
          {NAV.filter((i) => canSeeNavItem(role, i.to)).map((item) => (
            <NavLink
              key={item.label}
              to={item.to === '' ? '/app' : `/app/${item.to}`}
              end={item.to === ''}
              className={({ isActive }) => (isActive ? 'ymsNavItem active' : 'ymsNavItem')}
            >
              <span className="ymsNavIcon" aria-hidden>
                {item.icon}
              </span>
              <span className="ymsNavLabel">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="ymsSidebarFooter">
          <div className="ymsSidebarHint">© {year} Yard Management System</div>
        </div>
      </aside>

      <div className="ymsMain">
        <header className="ymsTopbar">
          <div className="ymsTopbarLeft">
            <button
              type="button"
              className="ymsMobileMenuBtn"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <IconMenu />
            </button>
            <div className="ymsTopbarTitle">Yard Management System</div>
          </div>

          <div className="ymsTopbarRight">
            <div className="ymsUserWrap" ref={userMenuWrapRef}>
              <button
                className={menuOpen ? 'ymsUser ymsUserBtn open' : 'ymsUser ymsUserBtn'}
                onClick={() => setMenuOpen((v) => !v)}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
              >
                <div className="ymsUserAvatar" aria-hidden>
                  {initials(user?.username ?? 'User')}
                </div>
                <div className="ymsUserMeta">
                  <div className="ymsUserName">{user?.username ?? 'User'}</div>
                  <div className="ymsUserRole">{user?.role ?? ''}</div>
                </div>
              </button>
              {menuOpen ? <UserProfileDropdown onClose={() => setMenuOpen(false)} /> : null}
            </div>
            <button className="ymsLogout" onClick={logout}>
              Logout
            </button>
          </div>
        </header>

        <main className="ymsContent">
          <Routes>
            <Route index element={canSeeNavItem(role, '') ? <OverviewDashboard /> : <Navigate to={fallbackTo} replace />} />
            <Route
              path="yard-map"
              element={canSeeNavItem(role, 'yard-map') ? <YardMapPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route path="vehicles" element={canSeeNavItem(role, 'vehicles') ? <VehiclesPage /> : <Navigate to={fallbackTo} replace />} />
            <Route
              path="appointments"
              element={canSeeNavItem(role, 'appointments') ? <AppointmentsPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route
              path="gate-operations"
              element={canSeeNavItem(role, 'gate-operations') ? <GateOperationsPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route
              path="yard-tasks"
              element={canSeeNavItem(role, 'yard-tasks') ? <YardTasksPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route
              path="yard-inspection"
              element={canSeeNavItem(role, 'yard-inspection') ? <YardInspectionPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route
              path="dock-management"
              element={canSeeNavItem(role, 'dock-management') ? <DockManagementPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route
              path="reports-analytics"
              element={canSeeNavItem(role, 'reports-analytics') ? <ReportsAnalyticsPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route path="users" element={canSeeNavItem(role, 'users') ? <UserManagementPage /> : <Navigate to={fallbackTo} replace />} />
            <Route
              path="settings"
              element={canSeeNavItem(role, 'settings') ? <SettingsPage /> : <Navigate to={fallbackTo} replace />}
            />
            <Route path="*" element={<Navigate to={fallbackTo} replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
