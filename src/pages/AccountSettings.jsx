import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import {
  getAccountProfile,
  updateAccountProfile,
  changePassword,
  updateOrganizationSettings,
} from '../services/accountService';
import Spinner from '../components/ui/Spinner';
import { FormError } from '../design-system';
import { ChangePasswordForm, OrganizationForm, ProfileForm } from './account/AccountForms';

const CURRENCY_PRESETS = [
  { code: 'PKR', symbol: 'Rs.', label: 'Pakistani Rupee (PKR - Rs.)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD - $)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR - €)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP - £)' },
  { code: 'SAR', symbol: 'ر.س', label: 'Saudi Riyal (SAR - ر.س)' },
  { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham (AED - د.إ)' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR - ₹)' },
  { code: 'CAD', symbol: '$', label: 'Canadian Dollar (CAD - $)' },
  { code: 'AUD', symbol: '$', label: 'Australian Dollar (AUD - $)' },
];

const ROLE_BADGE_STYLES = {
  superAdmin: {
    bg: 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800',
    label: 'Super Admin',
  },
  admin: {
    bg: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    label: 'Store Owner / Admin',
  },
  manager: {
    bg: 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    label: 'Branch Manager',
  },
  cashier: {
    bg: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    label: 'Cashier / POS Operator',
  },
};

export default function AccountSettings() {
  const { t } = useTranslation();
  const { user, updateUser, permissions } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'manager';
  const isCashier = user?.role === 'cashier';

  // Tabs: 'profile', 'security', 'organization' (admin only), 'work' (manager & cashier only)
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get('tab') || 'profile';
  });

  const [loading, setLoading] = useState(true);
  const [profileData, setProfileData] = useState(null);
  // Shown inline with "Try again" when the profile could not be loaded
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Starting values for the forms (they keep their own state, errors and saving)
  const [profileValues, setProfileValues] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  });
  const [orgValues, setOrgValues] = useState({
    name: '',
    currencyCode: 'PKR',
    currencySymbol: 'Rs.',
  });

  // Fetch full account profile on mount
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setLoadFailed(false);

    getAccountProfile()
      .then((res) => {
        if (!isMounted) return;
        const data = res?.data?.data;
        if (data) {
          // Keep the "must set a new password" flag in step with the server
          const mustChange = data.user?.mustChangePassword;
          if (typeof mustChange === 'boolean' && mustChange !== Boolean(user?.mustChangePassword)) {
            updateUser({ mustChangePassword: mustChange });
          }
          setProfileData(data);
          setProfileValues({
            firstName: data.user?.firstName || '',
            lastName: data.user?.lastName || '',
            email: data.user?.email || '',
            phone: data.user?.phone || data.employee?.phone || '',
          });

          if (data.organization) {
            setOrgValues({
              name: data.organization.name || '',
              currencyCode: data.organization.currency?.code || 'PKR',
              currencySymbol: data.organization.currency?.symbol || 'Rs.',
            });
          }
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('getAccountProfile error:', err);
        // Fallback to local user info
        if (user) {
          setProfileValues({
            firstName: user.firstName || '',
            lastName: user.lastName || '',
            email: user.email || '',
            phone: user.phone || '',
          });
        }
        setLoadFailed(true);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [user, updateUser, reloadKey]);

  // Form problems show inside the forms; only success is a toast.
  const handleProfileSaved = (res) => {
    toast.success('Account profile updated successfully');
    if (res.data?.user) {
      updateUser(res.data.user);
    }
  };

  const handlePasswordSaved = (res) => {
    toast.success(res.data?.message || 'Password changed successfully');
  };

  const handleOrgSaved = (res) => {
    toast.success('Organization settings updated successfully');
    // Update user context currency
    updateUser((prev) => ({
      ...prev,
      currency: res.data?.organization?.currency || prev?.currency,
    }));
  };

  const userInitials =
    (user?.firstName ? user.firstName[0]?.toUpperCase() : 'U') +
    (user?.lastName ? user.lastName[0]?.toUpperCase() : '');

  const roleMeta = ROLE_BADGE_STYLES[user?.role] || {
    bg: 'bg-neutral-100 text-neutral-800 border-neutral-200',
    label: user?.role || 'User',
  };

  const branchDisplay =
    profileData?.branch?.name ||
    (typeof user?.branchId === 'object' && user?.branchId?.name) ||
    user?.branchName ||
    (isAdmin ? 'All Branches (Owner)' : 'Assigned Branch');

  const joinedDate = profileData?.user?.createdAt
    ? new Date(profileData.user.createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* ── Top Bar / Header Breadcrumb ─────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white">
              Account Settings
            </h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleMeta.bg}`}
            >
              {roleMeta.label}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Manage your personal profile, security credentials, and system preferences.
          </p>
        </div>

        {/* Action button: Back to POS for Cashiers/Managers */}
        {(isCashier || permissions?.sales?.create) && (
          <button
            type="button"
            onClick={() => navigate('/pos')}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-brand-800 dark:text-brand-accent bg-brand-100/70 dark:bg-brand-900/40 hover:bg-brand-200/70 dark:hover:bg-brand-900/70 border border-brand-300/80 dark:border-brand-700/60 rounded-xl transition-all shadow-xs"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <span>Back to POS Register</span>
          </button>
        )}
      </div>

      {/* ── User Overview Card ──────────────────────────────────────────────── */}
      <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-brand-900 to-brand-800 border-2 border-brand-700/60 text-brand-accent flex items-center justify-center font-bold text-xl shadow-sm shrink-0">
            {userInitials}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-neutral-900 dark:text-white truncate">
              {user?.firstName} {user?.lastName}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {user?.email}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700">
                <svg className="w-3 h-3 text-brand-600 dark:text-brand-accent shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span className="truncate max-w-[180px]">{branchDisplay}</span>
              </span>

              {profileData?.organization?.name && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700">
                  <svg className="w-3 h-3 text-brand-600 dark:text-brand-accent shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  <span className="truncate max-w-[180px]">{profileData.organization.name}</span>
                </span>
              )}

              {joinedDate && (
                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                  Member since {joinedDate}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Tab Navigation ──────────────────────────────────────────────────── */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 whitespace-nowrap ${
            activeTab === 'profile'
              ? 'border-brand-800 dark:border-brand-accent text-brand-900 dark:text-brand-accent bg-white dark:bg-neutral-900 shadow-xs'
              : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-neutral-800/40'
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          <span>Personal Profile</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 whitespace-nowrap ${
            activeTab === 'security'
              ? 'border-brand-800 dark:border-brand-accent text-brand-900 dark:text-brand-accent bg-white dark:bg-neutral-900 shadow-xs'
              : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-neutral-800/40'
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          <span>Security & Password</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('organization')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 whitespace-nowrap ${
              activeTab === 'organization'
                ? 'border-brand-800 dark:border-brand-accent text-brand-900 dark:text-brand-accent bg-white dark:bg-neutral-900 shadow-xs'
                : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-neutral-800/40'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
            <span>Organization & Business</span>
          </button>
        )}

        {(isManager || isCashier) && (
          <button
            type="button"
            onClick={() => setActiveTab('work')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 whitespace-nowrap ${
              activeTab === 'work'
                ? 'border-brand-800 dark:border-brand-accent text-brand-900 dark:text-brand-accent bg-white dark:bg-neutral-900 shadow-xs'
                : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-neutral-800/40'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            <span>Work & Employment</span>
          </button>
        )}
      </div>

      <FormError
        message={loadFailed && !loading ? t('accountForms.loadFailed') : null}
        onRetry={() => setReloadKey((n) => n + 1)}
      />

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Spinner className="w-8 h-8 text-brand-800 dark:text-brand-accent" />
          <p className="text-xs text-neutral-400">Loading settings...</p>
        </div>
      ) : (
        <>
          {/* ── TAB 1: Personal Profile ─────────────────────────────────────── */}
          {activeTab === 'profile' && (
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 p-6 shadow-xs">
              <div className="border-b border-neutral-100 dark:border-neutral-800/80 pb-4 mb-6">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Personal Information
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Update your display name, contact phone, and login email address.
                </p>
              </div>

              <ProfileForm
                initialValues={profileValues}
                onSave={updateAccountProfile}
                onSaved={handleProfileSaved}
              >
                {/* Read-only account overview chips */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200/60 dark:border-neutral-800 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Account Metadata (Managed by Administrator)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-neutral-400 block text-[11px]">System Role</span>
                      <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                        {roleMeta.label}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[11px]">Assigned Location</span>
                      <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate block">
                        {branchDisplay}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-400 block text-[11px]">Account Status</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Active
                      </span>
                    </div>
                  </div>
                </div>
              </ProfileForm>
            </div>
          )}

          {/* ── TAB 2: Security & Password ──────────────────────────────────── */}
          {activeTab === 'security' && (
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 p-6 shadow-xs">
              <div className="border-b border-neutral-100 dark:border-neutral-800/80 pb-4 mb-6">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Change Account Password
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Protect your account with a secure password. You must verify your current password.
                </p>
              </div>

              <ChangePasswordForm onSave={changePassword} onSaved={handlePasswordSaved} />
            </div>
          )}

          {/* ── TAB 3: Organization Settings (Admin Only) ────────────────────── */}
          {activeTab === 'organization' && isAdmin && (
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 p-6 shadow-xs">
              <div className="border-b border-neutral-100 dark:border-neutral-800/80 pb-4 mb-6">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Organization & Business Preferences
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Configure your company brand name and official operating currency for POS, sales, and reports.
                </p>
              </div>

              <OrganizationForm
                initialValues={orgValues}
                presets={CURRENCY_PRESETS}
                onSave={updateOrganizationSettings}
                onSaved={handleOrgSaved}
              >
                {/* Plan Information Card */}
                {profileData?.organization && (
                  <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200/60 dark:border-neutral-800">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-2">
                      Subscription Plan Status
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <span className="text-neutral-400 block text-[11px]">Active Plan</span>
                        <span className="font-bold uppercase text-brand-800 dark:text-brand-accent">
                          {profileData.organization.subscriptionPlan || 'Standard'}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[11px]">Allowed Branches</span>
                        <span className="font-bold text-neutral-800 dark:text-neutral-200">
                          {profileData.organization.maxBranches || 1}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[11px]">Billing Cycle</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 capitalize">
                          {profileData.organization.subscriptionStatus || 'Active'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </OrganizationForm>
            </div>
          )}

          {/* ── TAB 4: Work & Employment Info (Manager & Cashier Only) ───────── */}
          {activeTab === 'work' && (isManager || isCashier) && (
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 p-6 shadow-xs space-y-6">
              <div className="border-b border-neutral-100 dark:border-neutral-800/80 pb-4">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Store Employment Details
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Information regarding your branch assignment, role designation, and workstation privileges.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Branch Card */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/70 dark:border-neutral-700/60">
                  <div className="flex items-center gap-2 mb-2 text-brand-800 dark:text-brand-accent">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                    <span className="text-xs font-bold uppercase tracking-wider">Assigned Branch</span>
                  </div>
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                    {profileData?.branch?.name || branchDisplay}
                  </h4>
                  {profileData?.branch?.address && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                      {profileData.branch.address}
                      {profileData.branch.city ? `, ${profileData.branch.city}` : ''}
                    </p>
                  )}
                  {profileData?.branch?.phone && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono">
                      Branch Tel: {profileData.branch.phone}
                    </p>
                  )}
                </div>

                {/* Job Designation Card */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200/70 dark:border-neutral-700/60">
                  <div className="flex items-center gap-2 mb-2 text-brand-800 dark:text-brand-accent">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <span className="text-xs font-bold uppercase tracking-wider">Designation</span>
                  </div>
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                    {profileData?.employee?.designation || roleMeta.label}
                  </h4>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-xs text-neutral-400">Monthly Compensation:</span>
                    <span className="text-xs font-bold font-mono text-neutral-800 dark:text-neutral-200">
                      {profileData?.employee?.monthlySalary && profileData.employee.monthlySalary > 0
                        ? `${profileData?.organization?.currency?.symbol || 'Rs.'} ${profileData.employee.monthlySalary.toLocaleString()}`
                        : 'Contact Administrator'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="p-4 rounded-xl bg-brand-50/50 dark:bg-brand-950/30 border border-brand-200/60 dark:border-brand-800/60 flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-neutral-900 dark:text-white">
                    Need to return to sales counter?
                  </h4>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Your active cash register shift is open and ready.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/pos')}
                  className="px-4 py-2 text-xs font-bold text-white bg-brand-800 hover:bg-brand-900 rounded-xl transition-all shadow-xs shrink-0"
                >
                  Open POS Register →
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
