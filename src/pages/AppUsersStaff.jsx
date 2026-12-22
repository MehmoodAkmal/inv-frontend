import { useState, useEffect, useCallback, useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../utils/currency';

import {
  getStaff,
  createStaff,
  updateStaff,
  deactivateStaff,
} from '../services/staffService';
import {
  getEmployees,
  createEmployee,
  updateEmployee,
  deactivateEmployee,
} from '../services/employeeService';
import { getBranches } from '../services/branchService';
import { FormError, NativeSelect, RowActions, SearchInput } from '../design-system';
import { BranchFilter } from './filters/FilterParts';
import { EmployeeForm, StaffCreateForm, StaffEditForm } from './staff/StaffForms';

import {
  DashboardLayout,
  StatCard,
  DataTable,
  Badge,
  Modal,
  ConfirmDialog,
  Spinner,
} from '../components/ui';
import { formatDateTime as formatStamp } from '../utils/dates';

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmtNumber = (n) => Number(n ?? 0).toLocaleString();

const formatDateTime = (dateStr, never) => {
  if (!dateStr) return never;
  return formatStamp(dateStr) || never;
};

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const AVATAR_COLORS = [
  'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
];

const getAvatarColor = (str = '') => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

export default function AppUsersStaff() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currencySymbol, fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin' || user?.role === 'superAdmin';

  // Active Tab
  const [activeTab, setActiveTab] = useState('appUsers'); // 'appUsers' | 'employees'

  // Data
  const [staffList, setStaffList] = useState([]);
  const [employeeList, setEmployeeList] = useState([]);
  const [branches, setBranches] = useState([]);

  const [loadingStaff, setLoadingStaff] = useState(true);
  const [loadingEmployees, setLoadingEmployees] = useState(true);
  // Load problems, shown inline with "Try again"
  const [staffFailed, setStaffFailed] = useState(false);
  const [employeesFailed, setEmployeesFailed] = useState(false);
  const [branchesFailed, setBranchesFailed] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'active' | 'inactive'

  // Modals: the forms keep their own values, errors and saving state
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [editStaffTarget, setEditStaffTarget] = useState(null);
  const [addEmployeeOpen, setAddEmployeeOpen] = useState(false);
  const [editEmployeeTarget, setEditEmployeeTarget] = useState(null);

  // Deactivate Confirm Dialog
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null); // { type: 'staff' | 'employee', item: any }
  const [deactivating, setDeactivating] = useState(false);

  // Toggling status in-flight IDs
  const [togglingIds, setTogglingIds] = useState(new Set());
  // A failed row action (turn on, turn off) shows above the table
  const [actionError, setActionError] = useState(null);

  // ── Fetch Staff Data ───────────────────────────────────────────────────────
  const fetchStaffData = useCallback(async () => {
    setLoadingStaff(true);
    setStaffFailed(false);
    try {
      const res = await getStaff();
      if (res.data?.success) {
        setStaffList(res.data.data || []);
      }
    } catch (err) {
      console.error('getStaff error:', err);
      setStaffFailed(true);
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  // ── Fetch Employee Data ────────────────────────────────────────────────────
  const fetchEmployeeData = useCallback(async () => {
    setLoadingEmployees(true);
    setEmployeesFailed(false);
    try {
      // Fetch including inactive to allow management of all on-roll staff
      const res = await getEmployees({ includeInactive: 'true' });
      if (res.data?.success) {
        setEmployeeList(res.data.data || []);
      }
    } catch (err) {
      console.error('getEmployees error:', err);
      setEmployeesFailed(true);
    } finally {
      setLoadingEmployees(false);
    }
  }, []);

  // ── Fetch Branches ────────────────────────────────────────────────────────
  const fetchBranchesData = useCallback(async () => {
    setBranchesFailed(false);
    try {
      const res = await getBranches({ includeInactive: false });
      if (res.data?.success) {
        setBranches(res.data.data || []);
      }
    } catch (err) {
      console.error('getBranches error:', err);
      setBranchesFailed(true);
    }
  }, []);

  useEffect(() => {
    fetchStaffData();
    fetchEmployeeData();
    fetchBranchesData();
  }, [fetchStaffData, fetchEmployeeData, fetchBranchesData]);

  // ── Overall Metric Calculations ───────────────────────────────────────────
  const metrics = useMemo(() => {
    const activeStaff = staffList.filter((s) => s.isActive);
    const inactiveStaff = staffList.filter((s) => !s.isActive);
    const managers = staffList.filter((s) => s.role === 'manager');
    const cashiers = staffList.filter((s) => s.role === 'cashier');

    const activeEmployees = employeeList.filter((e) => e.isActive);
    const inactiveEmployees = employeeList.filter((e) => !e.isActive);
    const totalPayroll = activeEmployees.reduce(
      (sum, e) => sum + (Number(e.monthlySalary) || 0),
      0
    );

    return {
      totalStaff: staffList.length,
      activeStaffCount: activeStaff.length,
      inactiveStaffCount: inactiveStaff.length,
      managerCount: managers.length,
      cashierCount: cashiers.length,
      totalEmployees: employeeList.length,
      activeEmployeeCount: activeEmployees.length,
      inactiveEmployeeCount: inactiveEmployees.length,
      totalMonthlyPayroll: totalPayroll,
    };
  }, [staffList, employeeList]);

  // ── Filtered Staff List ───────────────────────────────────────────────────
  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const fullName = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase();
        const email = (s.email || '').toLowerCase();
        const branchName = (s.branchId?.name || '').toLowerCase();
        if (!fullName.includes(q) && !email.includes(q) && !branchName.includes(q)) {
          return false;
        }
      }
      // Branch filter
      if (branchFilter) {
        const sBid = String(s.branchId?._id ?? s.branchId ?? '');
        if (sBid !== branchFilter) return false;
      }
      // Role filter
      if (roleFilter && s.role !== roleFilter) {
        return false;
      }
      // Status filter
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'inactive' && s.isActive) return false;

      return true;
    });
  }, [staffList, searchQuery, branchFilter, roleFilter, statusFilter]);

  // ── Filtered Employees List ───────────────────────────────────────────────
  const filteredEmployees = useMemo(() => {
    return employeeList.filter((e) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const name = (e.name || '').toLowerCase();
        const desig = (e.designation || '').toLowerCase();
        const phone = (e.phone || '').toLowerCase();
        const branchName = (e.branchId?.name || '').toLowerCase();
        if (!name.includes(q) && !desig.includes(q) && !phone.includes(q) && !branchName.includes(q)) {
          return false;
        }
      }
      // Branch filter
      if (branchFilter) {
        const eBid = String(e.branchId?._id ?? e.branchId ?? '');
        if (eBid !== branchFilter) return false;
      }
      // Status filter
      if (statusFilter === 'active' && !e.isActive) return false;
      if (statusFilter === 'inactive' && e.isActive) return false;

      return true;
    });
  }, [employeeList, searchQuery, branchFilter, statusFilter]);

  // ── Staff Handlers ────────────────────────────────────────────────────────
  // Form problems show inside the forms; only success is a toast.
  const handleStaffCreated = (_res, body) => {
    // Guided toast: salary must be set on the Employees tab
    toast.success(t('staffPage.toast.staffCreated', { name: body.firstName }), { duration: 6000 });
    setAddStaffOpen(false);
    fetchStaffData();
    // Refresh employee list so the auto-created record is visible immediately
    fetchEmployeeData();
  };

  const handleStaffUpdated = () => {
    toast.success(t('staffPage.toast.staffUpdated'));
    setEditStaffTarget(null);
    fetchStaffData();
  };

  const handleReactivateStaff = async (staff) => {
    setActionError(null);
    try {
      const res = await updateStaff(staff._id, { isActive: true });
      if (res.data?.success) {
        toast.success(t('staffPage.toast.staffReactivated', { name: `${staff.firstName} ${staff.lastName}` }));
        fetchStaffData();
      }
    } catch (err) {
      console.error('reactivate staff error:', err);
      setActionError(err.response?.data?.message || t('staffPage.errors.reactivate'));
    }
  };

  // ── Employee Handlers ─────────────────────────────────────────────────────
  const handleEmployeeCreated = (_res, body) => {
    toast.success(t('staffPage.toast.employeeCreated', { name: body.name }));
    setAddEmployeeOpen(false);
    fetchEmployeeData();
  };

  const handleEmployeeUpdated = () => {
    toast.success(t('staffPage.toast.employeeUpdated'));
    setEditEmployeeTarget(null);
    fetchEmployeeData();
  };

  const handleToggleEmployeeActive = async (emp) => {
    const nextState = !emp.isActive;
    const empId = emp._id;
    setActionError(null);

    // Optimistic state update
    setTogglingIds((prev) => new Set(prev).add(empId));
    setEmployeeList((prev) =>
      prev.map((item) => (item._id === empId ? { ...item, isActive: nextState } : item))
    );

    try {
      let res;
      if (nextState) {
        res = await updateEmployee(empId, { isActive: true });
      } else {
        // Soft-delete
        res = await deactivateEmployee(empId);
      }

      if (res.data?.success) {
        toast.success(t(nextState ? 'staffPage.toast.employeeOn' : 'staffPage.toast.employeeOff', { name: emp.name }));
      }
    } catch (err) {
      console.error('toggle employee active error:', err);
      // Revert optimistic update
      setEmployeeList((prev) =>
        prev.map((item) => (item._id === empId ? { ...item, isActive: !nextState } : item))
      );
      setActionError(err.response?.data?.message || t('staffPage.errors.update'));
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(empId);
        return next;
      });
    }
  };

  // ── Deactivate Modal Trigger ──────────────────────────────────────────────
  const handleTriggerDeactivate = (type, item) => {
    setDeactivateTarget({ type, item });
    setDeactivateOpen(true);
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivateTarget) return;
    const { type, item } = deactivateTarget;

    setDeactivating(true);
    setActionError(null);
    try {
      if (type === 'staff') {
        const res = await deactivateStaff(item._id);
        if (res.data?.success) {
          toast.success(t('staffPage.toast.staffDeactivated', { name: `${item.firstName} ${item.lastName}` }));
          setDeactivateOpen(false);
          setDeactivateTarget(null);
          fetchStaffData();
        }
      } else if (type === 'employee') {
        const res = await deactivateEmployee(item._id);
        if (res.data?.success) {
          toast.success(t('staffPage.toast.employeeDeactivated', { name: item.name }));
          setDeactivateOpen(false);
          setDeactivateTarget(null);
          fetchEmployeeData();
        }
      }
    } catch (err) {
      console.error('deactivate error:', err);
      setDeactivateOpen(false);
      setDeactivateTarget(null);
      setActionError(err.response?.data?.message || t('staffPage.errors.deactivate'));
    } finally {
      setDeactivating(false);
    }
  };

  // ── Enforce Admin Route Guard ─────────────────────────────────────────────
  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  // ── Table Column Definitions: App Users ───────────────────────────────────
  const staffColumns = [
    {
      key: 'name',
      label: t('staffPage.cols.member'),
      sortable: true,
      render: (_, row) => {
        const fullName = `${row.firstName || ''} ${row.lastName || ''}`.trim() || t('staffPage.unnamed');
        const initials = getInitials(fullName);
        const avatarColor = getAvatarColor(fullName);

        return (
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 shadow-sm ${avatarColor}`}
            >
              {initials}
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                {fullName}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 capitalize">
                {t('staffPage.accountOf', { role: t(`roles.${row.role}`, { defaultValue: row.role }) })}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'email',
      label: t('staffPage.cols.email'),
      sortable: true,
      render: (email) => (
        <div className="flex items-center gap-1.5 font-mono text-xs text-neutral-700 dark:text-neutral-300">
          <svg className="w-3.5 h-3.5 text-neutral-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span className="truncate max-w-[220px]" dir="ltr">{email || '—'}</span>
        </div>
      ),
    },
    {
      key: 'role',
      label: t('staffPage.cols.role'),
      sortable: true,
      render: (role) => {
        if (role === 'manager') {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800 shadow-xs">
              <svg className="w-3 h-3 text-purple-600 dark:text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              {t('roles.manager')}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-cyan-50 text-cyan-700 border border-cyan-200 dark:bg-cyan-900/30 dark:text-cyan-300 dark:border-cyan-800 shadow-xs">
            <svg className="w-3 h-3 text-cyan-600 dark:text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            {t('roles.cashier')}
          </span>
        );
      },
    },
    {
      key: 'branchId',
      label: t('staffPage.cols.branch'),
      render: (_, row) => {
        const branchName = row.branchId?.name;
        if (!branchName) {
          return <span className="text-xs text-neutral-400 italic">{t('staffPage.unassigned')}</span>;
        }
        return (
          <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200">
            <svg className="w-3.5 h-3.5 text-neutral-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
            <span>{branchName}</span>
          </div>
        );
      },
    },
    {
      key: 'isActive',
      label: t('staffPage.cols.status'),
      align: 'center',
      render: (isActive) => (
        <Badge variant={isActive ? 'success' : 'neutral'} dot>
          {isActive ? t('staffPage.activeLogin') : t('staffPage.deactivated')}
        </Badge>
      ),
    },
    {
      key: 'updatedAt',
      label: t('staffPage.cols.lastActivity'),
      render: (_, row) => (
        <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
          <bdi dir="ltr">{formatDateTime(row.updatedAt || row.createdAt, t('staffPage.never'))}</bdi>
        </span>
      ),
    },
    {
      key: 'actions',
      label: t('staffPage.cols.actions'),
      align: 'right',
      render: (_, row) => (
        <div className="-my-2.5 flex justify-end">
          <RowActions
            name={`${row.firstName || ''} ${row.lastName || ''}`.trim() || row.email}
            actions={[
              { id: 'edit', label: t('rowActions.user.edit'), icon: 'edit', onSelect: () => setEditStaffTarget(row) },
              {
                // Reactivate runs at once (optimistic)
                id: 'reactivate',
                label: t('rowActions.user.reactivate'),
                icon: 'reactivate',
                hidden: row.isActive,
                onSelect: () => handleReactivateStaff(row),
              },
              {
                id: 'deactivate',
                label: t('rowActions.user.deactivate'),
                icon: 'deactivate',
                danger: true,
                hidden: !row.isActive,
                onSelect: () => handleTriggerDeactivate('staff', row),
              },
            ]}
          />
        </div>
      ),
    },
  ];

  // ── Table Column Definitions: Employees ───────────────────────────────────
  const employeeColumns = [
    {
      key: 'name',
      label: t('staffPage.cols.employee'),
      sortable: true,
      render: (_, row) => {
        const initials = getInitials(row.name);
        const avatarColor = getAvatarColor(row.name);

        return (
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 shadow-sm ${avatarColor}`}
            >
              {initials}
            </div>
            <div>
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                {row.name}
              </div>
              {row.phone ? (
                <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                  <svg className="w-3 h-3 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  <span dir="ltr">{row.phone}</span>
                </div>
              ) : (
                <div className="text-xs text-neutral-400 italic">{t('staffPage.noPhone')}</div>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'designation',
      label: t('staffPage.cols.designation'),
      sortable: true,
      render: (desig) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-neutral-100 text-neutral-800 border border-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700">
          {desig || t('staffPage.generalStaff')}
        </span>
      ),
    },
    {
      key: 'branchId',
      label: t('staffPage.cols.branchLocation'),
      render: (_, row) => {
        const branchName = row.branchId?.name;
        if (!branchName) {
          return <span className="text-xs text-neutral-400 italic">{t('staffPage.unassigned')}</span>;
        }
        return (
          <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200">
            <svg className="w-3.5 h-3.5 text-neutral-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
            <span>{branchName}</span>
          </div>
        );
      },
    },
    {
      key: 'monthlySalary',
      label: t('staffPage.cols.salary', { symbol: currencySymbol }),
      type: 'currency',
      sortable: true,
      render: (val) => (
        <div className="text-end">
          <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
            {fmtCurr(val)}
          </span>
          <span className="block text-[11px] text-neutral-400 font-normal">{t('staffPage.perMonth')}</span>
        </div>
      ),
    },
    {
      key: 'isActive',
      label: t('staffPage.cols.toggle'),
      align: 'center',
      render: (isActive, row) => {
        const isToggling = togglingIds.has(row._id);

        return (
          <div className="flex items-center justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              disabled={isToggling}
              onClick={() => handleToggleEmployeeActive(row)}
              className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-accent focus:ring-offset-2 ${
                isActive
                  ? 'bg-emerald-500 dark:bg-emerald-600'
                  : 'bg-neutral-300 dark:bg-neutral-700'
              } ${isToggling ? 'opacity-50 cursor-wait' : ''}`}
            >
              <span className="sr-only">{t('staffPage.toggleActive')}</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                  isActive ? 'translate-x-5' : 'translate-x-0'
                } dark:bg-surface-raised`}
              />
            </button>
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 w-14 text-start">
              {isToggling ? (
                <Spinner size="xs" />
              ) : isActive ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{t('common.active')}</span>
              ) : (
                <span className="text-neutral-400">{t('common.inactive')}</span>
              )}
            </span>
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: t('staffPage.cols.actions'),
      align: 'right',
      render: (_, row) => (
        <div className="-my-2.5 flex justify-end">
          <RowActions
            name={row.name}
            actions={[
              { id: 'edit', label: t('rowActions.employee.edit'), icon: 'edit', onSelect: () => setEditEmployeeTarget(row) },
              {
                id: 'reactivate',
                label: t('rowActions.employee.reactivate'),
                icon: 'reactivate',
                hidden: row.isActive,
                onSelect: () => handleToggleEmployeeActive(row),
              },
              {
                id: 'deactivate',
                label: t('rowActions.employee.deactivate'),
                icon: 'deactivate',
                danger: true,
                hidden: !row.isActive,
                onSelect: () => handleTriggerDeactivate('employee', row),
              },
            ]}
          />
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* ── Page Header ────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80 dark:border-neutral-800">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-accent flex items-center justify-center shadow-xs">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-50 tracking-tight">
                {t('staffPage.title')}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/50 uppercase tracking-wide">
                {t('staffPage.adminOnly')}
              </span>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-2xl">
              {t('staffPage.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'appUsers' ? (
              <button
                type="button"
                onClick={() => setAddStaffOpen(true)}
                className="btn-primary flex items-center gap-2 shadow-sm px-4 py-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                <span>{t('staffPage.addStaff')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAddEmployeeOpen(true)}
                className="btn-primary flex items-center gap-2 shadow-sm px-4 py-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                <span>{t('staffPage.addEmployee')}</span>
              </button>
            )}
          </div>
        </div>

        {/* ── Summary StatCards ────────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title={t('staffPage.stats.portalUsers')}
            value={fmtNumber(metrics.totalStaff)}
            subtitle={t('staffPage.stats.activeInactive', { active: metrics.activeStaffCount, inactive: metrics.inactiveStaffCount })}
            icon={
              <svg className="w-5 h-5 text-brand-800 dark:text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            }
          />

          <StatCard
            title={t('staffPage.stats.managersCashiers')}
            value={<bdi dir="ltr">{`${metrics.managerCount} / ${metrics.cashierCount}`}</bdi>}
            subtitle={t('staffPage.stats.credentials')}
            icon={
              <svg className="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
              </svg>
            }
          />

          <StatCard
            title={t('staffPage.stats.salaried')}
            value={fmtNumber(metrics.activeEmployeeCount)}
            subtitle={t('staffPage.stats.totalOnRoll', { total: metrics.totalEmployees })}
            icon={
              <svg className="w-5 h-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            }
          />

          <StatCard
            title={t('staffPage.stats.payroll')}
            value={<bdi dir="ltr">{fmtCurr(metrics.totalMonthlyPayroll)}</bdi>}
            subtitle={t('staffPage.stats.activeWorkforce')}
            icon={
              <svg className="w-5 h-5 text-sky-600 dark:text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
          />
        </div>

        {/* ── Tabs Navigation ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('appUsers')}
              className={`flex items-center gap-2 py-3 px-4 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'appUsers'
                  ? 'border-brand-800 text-brand-800 dark:border-brand-accent dark:text-brand-accent'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>{t('staffPage.tabs.users')}</span>
              <span className="ms-1 px-2 py-0.5 text-xs rounded-full bg-brand-100 text-brand-800 dark:bg-brand-900/60 dark:text-brand-accent">
                {staffList.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('employees')}
              className={`flex items-center gap-2 py-3 px-4 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'employees'
                  ? 'border-brand-800 text-brand-800 dark:border-brand-accent dark:text-brand-accent'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>{t('staffPage.tabs.employees')}</span>
              <span className="ms-1 px-2 py-0.5 text-xs rounded-full bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                {employeeList.length}
              </span>
            </button>
          </div>

          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            {activeTab === 'appUsers'
              ? t('staffPage.tabs.usersHint')
              : t('staffPage.tabs.employeesHint')}
          </div>
        </div>

        {actionError && <FormError message={actionError} />}

        {/* ── Load problems (with "Try again") ───────────────────────── */}
        <FormError
          message={branchesFailed ? t('staffForms.loadBranchesFailed') : null}
          onRetry={fetchBranchesData}
        />
        {activeTab === 'appUsers' && (
          <FormError
            message={staffFailed ? t('staffForms.loadStaffFailed') : null}
            onRetry={fetchStaffData}
          />
        )}
        {activeTab === 'employees' && (
          <FormError
            message={employeesFailed ? t('staffForms.loadEmployeesFailed') : null}
            onRetry={fetchEmployeeData}
          />
        )}

        {/* ── Filters Bar ─────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row items-center gap-3 bg-white dark:bg-neutral-900 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="flex-1 w-full">
            <SearchInput
              label={t('filters.search')}
              placeholder={activeTab === 'appUsers' ? t('filters.staffPlaceholder') : t('filters.employeesPlaceholder')}
              value={searchQuery}
              onChange={setSearchQuery}
            />
          </div>

          <BranchFilter
            value={branchFilter}
            onChange={setBranchFilter}
            branches={branches}
            labelHidden
            className="w-full sm:w-48 shrink-0"
          />

          {activeTab === 'appUsers' && (
            <NativeSelect
              label={t('filters.role')}
              labelHidden
              className="w-full sm:w-36 shrink-0"
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { value: '', label: t('filters.allRoles') },
                { value: 'manager', label: t('roles.manager') },
                { value: 'cashier', label: t('roles.cashier') },
              ]}
            />
          )}

          <NativeSelect
            label={t('filters.status')}
            labelHidden
            className="w-full sm:w-36 shrink-0"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: '', label: t('filters.allStatuses') },
              { value: 'active', label: t('filters.activeOnly') },
              { value: 'inactive', label: t('filters.inactiveOnly') },
            ]}
          />

          {(searchQuery || branchFilter || roleFilter || statusFilter) && (
            <button
              onClick={() => {
                setSearchQuery('');
                setBranchFilter('');
                setRoleFilter('');
                setStatusFilter('');
              }}
              className="px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 font-medium whitespace-nowrap"
            >
              {t('filters.reset')}
            </button>
          )}
        </div>

        {/* ── Tab Content: App Users ───────────────────────────────────── */}
        {activeTab === 'appUsers' && (
          <div className="space-y-4">
            <DataTable
              columns={staffColumns}
              data={filteredStaff}
              loading={loadingStaff}
              emptyMessage={t('staffPage.empty.usersTitle')}
              emptySubMessage={
                searchQuery || branchFilter || roleFilter || statusFilter
                  ? t('staffPage.empty.usersFiltered')
                  : t('staffPage.empty.usersFirst')
              }
            />
          </div>
        )}

        {/* ── Tab Content: Employees ──────────────────────────────────── */}
        {activeTab === 'employees' && (
          <div className="space-y-4">
            <DataTable
              columns={employeeColumns}
              data={filteredEmployees}
              loading={loadingEmployees}
              emptyMessage={t('staffPage.empty.employeesTitle')}
              emptySubMessage={
                searchQuery || branchFilter || statusFilter
                  ? t('staffPage.empty.employeesFiltered')
                  : t('staffPage.empty.employeesFirst')
              }
            />
          </div>
        )}

        {/* ── Modal: Add Staff ────────────────────────────────────────── */}
        <Modal
          isOpen={addStaffOpen}
          onClose={() => setAddStaffOpen(false)}
          title={t('staffPage.modal.addStaff')}
          maxWidth="max-w-lg"
        >
          <StaffCreateForm
            branches={branches}
            intro={t('staffPage.modal.addStaffIntro')}
            onSave={createStaff}
            onSaved={handleStaffCreated}
            onCancel={() => setAddStaffOpen(false)}
          />
        </Modal>

        {/* ── Modal: Edit Staff ───────────────────────────────────────── */}
        <Modal
          isOpen={Boolean(editStaffTarget)}
          onClose={() => setEditStaffTarget(null)}
          title={t('staffPage.modal.editStaff')}
          maxWidth="max-w-lg"
        >
          <StaffEditForm
            staff={editStaffTarget}
            branches={branches}
            onSave={(body) => updateStaff(editStaffTarget._id, body)}
            onSaved={handleStaffUpdated}
            onCancel={() => setEditStaffTarget(null)}
          />
        </Modal>

        {/* ── Modal: Add Employee ─────────────────────────────────────── */}
        <Modal
          isOpen={addEmployeeOpen}
          onClose={() => setAddEmployeeOpen(false)}
          title={t('staffPage.modal.addEmployee')}
          maxWidth="max-w-lg"
        >
          <EmployeeForm
            mode="create"
            branches={branches}
            intro={t('staffPage.modal.addEmployeeIntro')}
            submitLabel={t('staffPage.modal.registerEmployee')}
            onSave={createEmployee}
            onSaved={handleEmployeeCreated}
            onCancel={() => setAddEmployeeOpen(false)}
          />
        </Modal>

        {/* ── Modal: Edit Employee ────────────────────────────────────── */}
        <Modal
          isOpen={Boolean(editEmployeeTarget)}
          onClose={() => setEditEmployeeTarget(null)}
          title={t('staffPage.modal.editEmployee')}
          maxWidth="max-w-lg"
        >
          <EmployeeForm
            mode="edit"
            employee={editEmployeeTarget}
            branches={branches}
            activeLabel={t('staffPage.modal.activeEmployee')}
            onSave={(body) => updateEmployee(editEmployeeTarget._id, body)}
            onSaved={handleEmployeeUpdated}
            onCancel={() => setEditEmployeeTarget(null)}
          />
        </Modal>

        {/* ── ConfirmDialog: Deactivate ───────────────────────────────── */}
        <ConfirmDialog
          isOpen={deactivateOpen}
          onClose={() => !deactivating && setDeactivateOpen(false)}
          onConfirm={handleConfirmDeactivate}
          loading={deactivating}
          title={
            deactivateTarget?.type === 'staff'
              ? t('staffPage.confirm.staffTitle')
              : t('staffPage.confirm.employeeTitle')
          }
          message={
            deactivateTarget?.type === 'staff'
              ? t('staffPage.confirm.staffBody', { name: `${deactivateTarget?.item?.firstName} ${deactivateTarget?.item?.lastName}` })
              : t('staffPage.confirm.employeeBody', { name: deactivateTarget?.item?.name })
          }
        />
      </div>
    </DashboardLayout>
  );
}
