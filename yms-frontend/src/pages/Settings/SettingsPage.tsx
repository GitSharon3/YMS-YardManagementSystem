import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import * as profileApi from '../../api/profile';
import * as authApi from '../../api/auth';
import { ChatbotSupport } from './ChatbotSupport';
import './SettingsPage.css';

type SettingsTab = 'profile' | 'security' | 'notifications' | 'appearance' | 'support';

function initials(name: string) {
  const parts = name
    .split(/\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const first = parts[0]?.[0] ?? 'U';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : '';
  return (first + last).toUpperCase();
}

export function SettingsPage() {
  const { user, logout, refreshMe } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Profile state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');

  // Security state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState({
    emailAlerts: true,
    pushNotifications: true,
    appointmentReminders: true,
    gateActivityAlerts: false,
    weeklyReports: true,
  });

  // Appearance state
  const [darkMode, setDarkMode] = useState(false);
  const [language, setLanguage] = useState('en');

  // Support modal state
  const [showAiModal, setShowAiModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);

  async function loadProfile() {
    setLoading(true);
    setError(null);
    setSaved(false);
    try {
      const me = await profileApi.getMyProfile();
      setFullName(me.fullName ?? '');
      setEmail(me.email ?? '');
      setUsername(me.username ?? '');
      setPhone(me.phone ?? '');
      
      // Load 2FA status
      const twoFaStatus = await authApi.getTwoFactorStatus();
      setTwoFactorEnabled(twoFaStatus.isEnabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(false), 2000);
    return () => window.clearTimeout(t);
  }, [saved]);

  // Handle 2FA toggle click
  async function handleTwoFactorToggle() {
    if (twoFactorEnabled) {
      // Disabling 2FA - no verification needed, just disable
      setSaving(true);
      try {
        await authApi.disableTwoFactor();
        setTwoFactorEnabled(false);
        setSaved(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to disable 2FA');
      } finally {
        setSaving(false);
      }
    } else {
      // Enabling 2FA - show verification modal
      setTwoFactorCode('');
      setShowTwoFactorModal(true);
      // Send verification code
      try {
        await authApi.sendTwoFactorCode();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to send verification code');
      }
    }
  }

  // Confirm 2FA enable with verification code
  async function confirmEnableTwoFactor() {
    if (!twoFactorCode.trim()) {
      setError('Please enter the verification code');
      return;
    }
    
    setSaving(true);
    try {
      await authApi.enableTwoFactor({ code: twoFactorCode });
      setTwoFactorEnabled(true);
      setShowTwoFactorModal(false);
      setTwoFactorCode('');
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid verification code');
    } finally {
      setSaving(false);
    }
  }

  const canSaveProfile = useMemo(() => {
    if (loading || saving) return false;
    if (!fullName.trim() || !email.trim() || !username.trim()) return false;
    return true;
  }, [email, fullName, loading, saving, username]);

  const canChangePassword = useMemo(() => {
    if (loading || saving) return false;
    if (!currentPassword.trim() || !newPassword.trim()) return false;
    if (newPassword.trim().length < 8) return false;
    if (confirmNewPassword !== newPassword) return false;
    return true;
  }, [confirmNewPassword, currentPassword, loading, newPassword, saving]);

  async function saveProfile() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await profileApi.updateMyProfile({
        fullName: fullName.trim(),
        email: email.trim(),
        username: username.trim(),
        phone: phone.trim(),
      });
      await refreshMe();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  }

  async function changePassword() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await profileApi.updateMyProfile({
        oldPassword: currentPassword.trim(),
        password: newPassword.trim(),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to change password');
    } finally {
      setSaving(false);
    }
  }

  const displayName = fullName || user?.username || 'User';
  const roleLabel = (user?.role ?? 'Admin').toUpperCase();

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'profile',
      label: 'Profile',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
    },
    {
      id: 'security',
      label: 'Security',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      ),
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      ),
    },
    {
      id: 'appearance',
      label: 'Appearance',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="5" />
          <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
        </svg>
      ),
    },
    {
      id: 'support',
      label: 'Support',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      ),
    },
  ];

  return (
    <div className="settingsPage">
      <div className="settingsContainer">
        {/* Sidebar */}
        <aside className="settingsSidebar">
          <div className="settingsSidebarHeader">
            <div className="settingsSidebarTitle">Settings</div>
            <div className="settingsSidebarSub">Manage your preferences</div>
          </div>

          <div className="settingsUserCard">
            <div className="settingsUserAvatar">{initials(displayName)}</div>
            <div className="settingsUserInfo">
              <div className="settingsUserName">{displayName}</div>
              <div className="settingsUserRole">{roleLabel}</div>
            </div>
          </div>
          <button className="settingsLogoutBtn" onClick={logout} disabled={saving}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Sign out
          </button>

          <nav className="settingsNav">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                className={`settingsNavItem ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
                disabled={loading}
              >
                <span className="settingsNavIcon">{tab.icon}</span>
                <span className="settingsNavLabel">{tab.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="settingsMain">
          {error && <div className="settingsError">{error}</div>}
          {saved && <div className="settingsSuccess">Changes saved successfully</div>}

          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className="settingsPanel">
              <div className="settingsPanelHeader">
                <h2 className="settingsPanelTitle">Profile</h2>
                <p className="settingsPanelDesc">Manage your personal information and contact details</p>
              </div>

              <div className="settingsPanelBody">
                <div className="settingsAvatarSection">
                  <div className="settingsAvatarLarge">{initials(displayName)}</div>
                  <div className="settingsAvatarInfo">
                    <div className="settingsAvatarName">{displayName}</div>
                    <div className="settingsAvatarEmail">{email || 'No email set'}</div>
                  </div>
                </div>

                <div className="settingsForm">
                  <div className="settingsFormRow">
                    <label className="settingsField">
                      <span className="settingsLabel">Full Name</span>
                      <input
                        className="settingsInput"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your full name"
                      />
                    </label>
                    <label className="settingsField">
                      <span className="settingsLabel">Username</span>
                      <input
                        className="settingsInput"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Enter username"
                      />
                    </label>
                  </div>

                  <div className="settingsFormRow">
                    <label className="settingsField">
                      <span className="settingsLabel">Email Address</span>
                      <input
                        className="settingsInput"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter email address"
                      />
                    </label>
                    <label className="settingsField">
                      <span className="settingsLabel">Phone Number</span>
                      <input
                        className="settingsInput"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Enter phone number"
                      />
                    </label>
                  </div>
                </div>

                <div className="settingsFormActions">
                  <button
                    className="settingsBtn primary"
                    onClick={saveProfile}
                    disabled={!canSaveProfile}
                  >
                    {saving ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Security Tab */}
          {activeTab === 'security' && (
            <div className="settingsPanel">
              <div className="settingsPanelHeader">
                <h2 className="settingsPanelTitle">Security</h2>
                <p className="settingsPanelDesc">Update your password and security settings</p>
              </div>

              <div className="settingsPanelBody">
                <div className="settingsForm">
                  <div className="settingsHintBox">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                    <span>Password must be at least 8 characters long</span>
                  </div>

                  <label className="settingsField">
                    <span className="settingsLabel">Current Password</span>
                    <input
                      className="settingsInput"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                    />
                  </label>

                  <label className="settingsField">
                    <span className="settingsLabel">New Password</span>
                    <input
                      className="settingsInput"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                    />
                    {newPassword.trim() && newPassword.trim().length < 8 && (
                      <div className="settingsFieldError">Password must be at least 8 characters</div>
                    )}
                  </label>

                  <label className="settingsField">
                    <span className="settingsLabel">Confirm New Password</span>
                    <input
                      className="settingsInput"
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new password"
                    />
                    {confirmNewPassword && confirmNewPassword !== newPassword && (
                      <div className="settingsFieldError">Passwords do not match</div>
                    )}
                  </label>
                </div>

                <div className="settingsDivider" />

                {/* Two-Factor Authentication Toggle */}
                <div className="settingsToggleRow">
                  <div className="settingsToggleInfo">
                    <div className="settingsToggleTitle">Two-Factor Authentication</div>
                    <div className="settingsToggleDesc">
                      {twoFactorEnabled 
                        ? '2FA is enabled. An additional verification step will be required when signing in.'
                        : 'Add an extra layer of security by requiring a verification code in addition to your password.'}
                    </div>
                  </div>
                  <button
                    className={`settingsToggle ${twoFactorEnabled ? 'active' : ''}`}
                    onClick={handleTwoFactorToggle}
                    type="button"
                    aria-label="Toggle two-factor authentication"
                  >
                    <span className="settingsToggleKnob" />
                  </button>
                </div>

                <div className="settingsDivider" />

                <div className="settingsFormActions">
                  <button
                    className="settingsBtn primary"
                    onClick={changePassword}
                    disabled={!canChangePassword}
                  >
                    {saving ? 'Updating...' : 'Update password'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Notifications Tab */}
          {activeTab === 'notifications' && (
            <div className="settingsPanel">
              <div className="settingsPanelHeader">
                <h2 className="settingsPanelTitle">Notifications</h2>
                <p className="settingsPanelDesc">Choose how you want to be notified</p>
              </div>

              <div className="settingsPanelBody">
                <div className="settingsToggleList">
                  {Object.entries(notifications).map(([key, value]) => (
                    <div key={key} className="settingsToggleRow">
                      <div className="settingsToggleInfo">
                        <div className="settingsToggleTitle">
                          {key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase())}
                        </div>
                        <div className="settingsToggleDesc">
                          {key === 'emailAlerts' && 'Receive important system alerts via email'}
                          {key === 'pushNotifications' && 'Get real-time push notifications in your browser'}
                          {key === 'appointmentReminders' && 'Reminders for upcoming vehicle appointments'}
                          {key === 'gateActivityAlerts' && 'Notifications for gate check-ins and check-outs'}
                          {key === 'weeklyReports' && 'Weekly summary reports of yard activity'}
                        </div>
                      </div>
                      <button
                        className={`settingsToggle ${value ? 'active' : ''}`}
                        onClick={() => setNotifications((prev) => ({ ...prev, [key]: !value }))}
                        type="button"
                        aria-label={`Toggle ${key}`}
                      >
                        <span className="settingsToggleKnob" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="settingsFormActions">
                  <button
                    className="settingsBtn primary"
                    onClick={() => setSaved(true)}
                  >
                    Save preferences
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Appearance Tab */}
          {activeTab === 'appearance' && (
            <div className="settingsPanel">
              <div className="settingsPanelHeader">
                <h2 className="settingsPanelTitle">Appearance</h2>
                <p className="settingsPanelDesc">Customize how the application looks</p>
              </div>

              <div className="settingsPanelBody">
                <div className="settingsToggleRow">
                  <div className="settingsToggleInfo">
                    <div className="settingsToggleTitle">Dark Mode</div>
                    <div className="settingsToggleDesc">Switch between light and dark themes</div>
                  </div>
                  <button
                    className={`settingsToggle ${darkMode ? 'active' : ''}`}
                    onClick={() => setDarkMode(!darkMode)}
                    type="button"
                    aria-label="Toggle dark mode"
                  >
                    <span className="settingsToggleKnob" />
                  </button>
                </div>

                <div className="settingsSelectRow">
                  <label className="settingsField full">
                    <span className="settingsLabel">Language</span>
                    <select
                      className="settingsSelect"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      <option value="en">English (US)</option>
                      <option value="ar">Nepali</option>
                      <option value="es">Spanish</option>
                      <option value="fr">French</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Support Tab */}
          {activeTab === 'support' && (
            <div className="settingsPanel">
              <div className="settingsPanelHeader">
                <h2 className="settingsPanelTitle">Support & Legal</h2>
                <p className="settingsPanelDesc">Get help and view legal information</p>
              </div>

              <div className="settingsPanelBody">
                <div className="settingsSupportGrid">
                  <button className="settingsSupportCard" onClick={() => setShowAiModal(true)}>
                    <div className="settingsSupportIcon ai">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-1a7 7 0 0 1-7 7h-1v1a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-1H9a7 7 0 0 1-7-7H1a2 2 0 0 1-2-2 2 2 0 0 1 2-2h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2Z" />
                      </svg>
                    </div>
                    <div className="settingsSupportContent">
                      <div className="settingsSupportTitle">AI Assistant</div>
                      <div className="settingsSupportDesc">Get help with workflows and troubleshooting</div>
                    </div>
                    <span className="settingsBadgeNew">New</span>
                  </button>

                  <button className="settingsSupportCard" onClick={() => setShowPrivacyModal(true)}>
                    <div className="settingsSupportIcon">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      </svg>
                    </div>
                    <div className="settingsSupportContent">
                      <div className="settingsSupportTitle">Privacy Policy</div>
                      <div className="settingsSupportDesc">How we handle and protect your data</div>
                    </div>
                  </button>

                  <button className="settingsSupportCard" onClick={() => setShowTermsModal(true)}>
                    <div className="settingsSupportIcon">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                        <polyline points="10 9 9 9 8 9" />
                      </svg>
                    </div>
                    <div className="settingsSupportContent">
                      <div className="settingsSupportTitle">Terms of Service</div>
                      <div className="settingsSupportDesc">Usage terms and conditions</div>
                    </div>
                  </button>

                  <button className="settingsSupportCard" onClick={() => setShowAboutModal(true)}>
                    <div className="settingsSupportIcon">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="16" x2="12" y2="12" />
                        <line x1="12" y1="8" x2="12.01" y2="8" />
                      </svg>
                    </div>
                    <div className="settingsSupportContent">
                      <div className="settingsSupportTitle">About</div>
                      <div className="settingsSupportDesc">Version info and system details</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* AI Modal */}
      {showAiModal && (
        <div className="settingsModalOverlay" onClick={() => setShowAiModal(false)}>
          <div className="settingsModal settingsModalWide" onClick={(e) => e.stopPropagation()}>
            <div className="settingsModalHeader">
              <div className="settingsModalTitle">AI Support Assistant</div>
              <button className="settingsModalClose" onClick={() => setShowAiModal(false)}>✕</button>
            </div>
            <div className="settingsModalBody">
              <ChatbotSupport />
            </div>
          </div>
        </div>
      )}

      {/* Privacy Modal */}
      {showPrivacyModal && (
        <div className="settingsModalOverlay" onClick={() => setShowPrivacyModal(false)}>
          <div className="settingsModal" onClick={(e) => e.stopPropagation()}>
            <div className="settingsModalHeader">
              <div className="settingsModalTitle">Privacy Policy</div>
              <button className="settingsModalClose" onClick={() => setShowPrivacyModal(false)}>✕</button>
            </div>
            <div className="settingsModalBody">
              <div className="settingsText">
                <h3 className="settingsTextTitle">Privacy Policy</h3>
                <p className="settingsTextContent">
                  Your privacy is important to us. This policy explains how Yard Management System collects, uses, and protects your personal information.
                </p>
                <h4 className="settingsTextSubtitle">Data Collection</h4>
                <p className="settingsTextContent">
                  We collect information necessary for yard operations including user profiles, vehicle data, appointment schedules, and operational logs. All data is stored securely.
                </p>
                <h4 className="settingsTextSubtitle">Data Usage</h4>
                <p className="settingsTextContent">
                  Your data is used solely for managing yard operations, generating reports, and improving system functionality. We do not sell or share your data with third parties.
                </p>
                <h4 className="settingsTextSubtitle">Data Security</h4>
                <p className="settingsTextContent">
                  We implement industry-standard security measures including encryption, access controls, and regular security audits to protect your information.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Terms Modal */}
      {showTermsModal && (
        <div className="settingsModalOverlay" onClick={() => setShowTermsModal(false)}>
          <div className="settingsModal" onClick={(e) => e.stopPropagation()}>
            <div className="settingsModalHeader">
              <div className="settingsModalTitle">Terms of Service</div>
              <button className="settingsModalClose" onClick={() => setShowTermsModal(false)}>✕</button>
            </div>
            <div className="settingsModalBody">
              <div className="settingsText">
                <h3 className="settingsTextTitle">Terms of Service</h3>
                <p className="settingsTextContent">
                  By using the Yard Management System, you agree to these terms and conditions. Please read them carefully.
                </p>
                <h4 className="settingsTextSubtitle">Acceptable Use</h4>
                <p className="settingsTextContent">
                  Users must use the system for legitimate yard management purposes only. Any misuse, unauthorized access, or data manipulation is strictly prohibited.
                </p>
                <h4 className="settingsTextSubtitle">User Responsibilities</h4>
                <p className="settingsTextContent">
                  Users are responsible for maintaining the confidentiality of their account credentials and for all activities that occur under their account.
                </p>
                <h4 className="settingsTextSubtitle">System Availability</h4>
                <p className="settingsTextContent">
                  We strive to maintain 99.9% system uptime. Scheduled maintenance windows will be communicated in advance via email notifications.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* About Modal */}
      {showAboutModal && (
        <div className="settingsModalOverlay" onClick={() => setShowAboutModal(false)}>
          <div className="settingsModal" onClick={(e) => e.stopPropagation()}>
            <div className="settingsModalHeader">
              <div className="settingsModalTitle">About</div>
              <button className="settingsModalClose" onClick={() => setShowAboutModal(false)}>✕</button>
            </div>
            <div className="settingsModalBody">
              <div className="settingsAbout">
                <div className="settingsAboutLogo">
                  <div className="settingsAboutIcon">YMS</div>
                  <div className="settingsAboutVersion">Version 1.0.0</div>
                </div>
                <div className="settingsAboutInfo">
                  <div className="settingsAboutRow">
                    <span className="settingsAboutLabel">Environment</span>
                    <span className="settingsAboutValue production">Production</span>
                  </div>
                  <div className="settingsAboutRow">
                    <span className="settingsAboutLabel">Last Updated</span>
                    <span className="settingsAboutValue">February 2026</span>
                  </div>
                  <div className="settingsAboutRow">
                    <span className="settingsAboutLabel">Support</span>
                    <span className="settingsAboutValue">support@yms.com</span>
                  </div>
                </div>
                <p className="settingsAboutCopy">© 2026 Yard Management System. All rights reserved.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2FA Verification Modal */}
      {showTwoFactorModal && (
        <div className="settingsModalOverlay" onClick={() => setShowTwoFactorModal(false)}>
          <div className="settingsModal" onClick={(e) => e.stopPropagation()}>
            <div className="settingsModalHeader">
              <div className="settingsModalTitle">Enable Two-Factor Authentication</div>
              <button className="settingsModalClose" onClick={() => setShowTwoFactorModal(false)}>✕</button>
            </div>
            <div className="settingsModalBody">
              <div className="settingsText">
                <p className="settingsTextContent">
                  A 6-digit verification code has been sent to your email address. 
                  Please enter the code below to enable two-factor authentication.
                </p>
                <label className="settingsField">
                  <span className="settingsLabel">Verification Code</span>
                  <input
                    className="settingsInput"
                    type="text"
                    maxLength={6}
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit code"
                    autoFocus
                  />
                </label>
                <div className="settingsFormActions" style={{ marginTop: '20px' }}>
                  <button
                    className="settingsBtn primary"
                    onClick={confirmEnableTwoFactor}
                    disabled={twoFactorCode.length !== 6 || saving}
                  >
                    {saving ? 'Verifying...' : 'Verify & Enable 2FA'}
                  </button>
                  <button
                    className="settingsBtn secondary"
                    onClick={() => setShowTwoFactorModal(false)}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
