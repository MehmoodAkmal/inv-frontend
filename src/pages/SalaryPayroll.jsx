import { useState, useEffect, useMemo, useCallback, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../utils/currency';
import { exportToCsv } from '../utils/exportCsv';
import { recordSalaryPayment, getSalaryPayments } from '../services/salaryService';
import {
  getEmployees,
  createEmployee,
  updateEmployee,
  deactivateEmployee,
} from '../services/employeeService';
import { getBranches } from '../services/branchService';
import { Button, DateInput, FormError, NativeSelect, RowActions, todayKarachi } from '../design-system';
import { BranchFilter, SearchFilter } from './filters/FilterParts';
import { EmployeeForm, SalaryPaymentForm } from './salary/SalaryForms';
import { isOwnEmployee } from './salary/salaryFormRules';
import { refreshHome } from '../utils/refreshHome';
import { loadAllPages } from '../utils/loadAllPages';
import { useServerList } from '../utils/useServerList';
import CorrectPaymentDialog from './salary/CorrectPaymentDialog';

import {
  StatCard,
  DataTable,
  DashboardLayout,
  Modal,
  ConfirmDialog,
} from '../components/ui';
import { formatDate, formatMonthYear } from '../utils/dates';

// ── Helpers ─────────────────────────────────────────────────────────────────

// "YYYY-MM" in Pakistan
const currentMonth = () => todayKarachi().slice(0, 7);

const formatMonthName = (m) => {
  if (!m || !/^\d{4}-\d{2}$/.test(m)) return m || '—';
  const [year, month] = m.split('-');
  return formatMonthYear(`${year}-${month}`, undefined, { long: true });
};

// ── Status Badges ───────────────────────────────────────────────────────────
function PaymentStatusBadge({ status }) {
  const { t } = useTranslation();
  const s = String(status || 'pending').toLowerCase();
  if (s === 'paid') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/25">
        <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
        {t('salaryPage.status.paid')}
      </span>
    );
  }
  if (s === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/25">
        <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" />
        {t('salaryPage.status.partial')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/25">
      <span className="w-1.5 h-1.5 rounded-full bg-danger shrink-0" />
      {t('salaryPage.status.pending')}
    </span>
  );
}

function ActiveBadge({ active }) {
  const { t } = useTranslation();
  return active ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-success/10 text-success border border-success/25">
      <span className="w-1.5 h-1.5 rounded-full bg-success" />
      {t('common.active')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-fg/5 text-muted border border-border">
      <span className="w-1.5 h-1.5 rounded-full bg-muted/40" />
      {t('common.inactive')}
    </span>
  );
}

const paymentsKey = (month, branchId) => `${month}|${branchId}`;

const EMPTY_PAYMENT_FORM = {
  employeeId: '',
  month: currentMonth(),
  amount: '',
  note: '',
};

export default function SalaryPayroll() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'manager';

  // Active view tab: 'payroll' | 'employees'
  const [activeTab, setActiveTab] = useState('payroll');

  // Common State
  const [branches, setBranches] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paymentsFailed, setPaymentsFailed] = useState(false);
  const { startRequest } = useServerList();
  const { startRequest: startEmployeesRequest } = useServerList();
  // Which month and branch `payments` belongs to: nobody is called unpaid before all of it is loaded
  const [paymentsFor, setPaymentsFor] = useState(null);
  const [employeesFailed, setEmployeesFailed] = useState(false);
  // A failed row action (deactivate / reactivate), shown above the table
  const [actionError, setActionError] = useState(null);

  // Filters (Header)
  const [selectedMonth, setSelectedMonth] = useState(currentMonth());
  const [selectedBranch, setSelectedBranch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'partial' | 'pending'
  const [searchEmployee, setSearchEmployee] = useState('');

  // Record Payment Modal (the form's starting values while open)
  const [recordInitial, setRecordInitial] = useState(null);
  // Correct payment dialog: the row whose payouts are shown
  const [correctRow, setCorrectRow] = useState(null);

  // Employee Add/Edit Modal (Admin Only)
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empModalMode, setEmpModalMode] = useState('create'); // 'create' | 'edit'
  const [empTarget, setEmpTarget] = useState(null);

  // Employee Deactivate Dialog
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  // ── 1. Fetch Branches ─────────────────────────────────────────────────────
  useEffect(() => {
    getBranches()
      .then((res) => {
        if (res.data?.success) {
          setBranches(res.data.data || []);
        }
      })
      .catch(() => {});
  }, []);

  // Manager's locked branch name
  const managerBranchId = user?.branchId;
  const userBranchName = useMemo(() => {
    if (!managerBranchId) return t('salaryPage.assignedBranch');
    const b = branches.find((item) => item._id === managerBranchId);
    return b?.name || t('salaryPage.assignedBranch');
  }, [managerBranchId, branches, t]);

  // ── 2. Fetch Employees (including inactive for admin management) ───────────
  const fetchEmployeesData = useCallback(async () => {
    const isCurrent = startEmployeesRequest();
    setEmployeesFailed(false);
    try {
      const params = { includeInactive: 'true' };
      if (isAdmin && selectedBranch) {
        params.branchId = selectedBranch;
      }
      const res = await getEmployees(params);
      if (!isCurrent()) return;
      if (res.data?.success) {
        setEmployees(res.data.data || []);
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error('getEmployees error:', err);
      setEmployeesFailed(true);
    }
  }, [isAdmin, selectedBranch, startEmployeesRequest]);

  // ── 3. Fetch Salary Payments for selected month ───────────────────────────
  // Every page: someone whose payment is on a later page must not look unpaid.
  const fetchPaymentsData = useCallback(async () => {
    const isCurrent = startRequest();
    setLoading(true);
    setPaymentsFailed(false);
    try {
      const params = {
        month: selectedMonth,
      };
      if (isAdmin && selectedBranch) {
        params.branchId = selectedBranch;
      }
      const all = await loadAllPages((page) => getSalaryPayments({ ...params, ...page }));
      if (!isCurrent()) return;
      setPayments(all);
      setPaymentsFor(paymentsKey(selectedMonth, selectedBranch));
    } catch (err) {
      if (!isCurrent()) return;
      console.error('getSalaryPayments error:', err);
      // Shown above the table, with "Try again"
      setPaymentsFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [isAdmin, selectedBranch, selectedMonth, startRequest]);

  const paymentsKnown = !paymentsFailed && paymentsFor === paymentsKey(selectedMonth, selectedBranch);

  // Trigger loads on filter change
  useEffect(() => {
    fetchEmployeesData();
  }, [fetchEmployeesData]);

  useEffect(() => {
    fetchPaymentsData();
  }, [fetchPaymentsData]);

  // ── 4. Compute Merged Payroll Table Rows ───────────────────────────────────
  // Each active employee is linked to any existing payment record for the selected month.
  const payrollRows = useMemo(() => {
    if (!paymentsKnown) return [];
    // Filter active employees based on manager / admin branch scope
    const branchScopeId = isManager ? managerBranchId : selectedBranch;
    const scopedEmployees = employees.filter((emp) => {
      if (!emp.isActive) return false;
      if (branchScopeId) {
        const bId = emp.branchId?._id ?? emp.branchId;
        if (String(bId) !== String(branchScopeId)) return false;
      }
      return true;
    });

    // Map by employee ID for fast lookup
    const paymentMap = new Map();
    payments.forEach((p) => {
      const empId = p.employeeId?._id ?? p.employeeId;
      if (empId) {
        paymentMap.set(String(empId), p);
      }
    });

    // Generate merged rows
    let rows = scopedEmployees.map((emp) => {
      const p = paymentMap.get(String(emp._id));
      const monthlySalary = emp.monthlySalary || 0;
      const amountPaid = p ? p.amount || 0 : 0;
      // The server works out Paid / Partial from the agreed salary; nothing paid yet = Pending
      let status = p?.status || 'pending';
      if (!p || amountPaid <= 0) status = 'pending';

      // Branch name resolution
      let branchName = '—';
      if (emp.branchId?.name) {
        branchName = emp.branchId.name;
      } else {
        const bId = emp.branchId?._id ?? emp.branchId;
        const b = branches.find((item) => item._id === bId);
        if (b) branchName = b.name;
      }

      return {
        employeeId: emp._id,
        employeeName: emp.name,
        designation: emp.designation || t('salaryPage.staff'),
        phone: emp.phone,
        branchId: emp.branchId?._id ?? emp.branchId,
        branchName,
        monthlySalary,
        amountPaid,
        balanceRemaining: Math.max(0, monthlySalary - amountPaid),
        status,
        paymentRecord: p || null,
        isOwn: isOwnEmployee(emp, user),
      };
    });

    // Apply status filter
    if (statusFilter !== 'all') {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    // Apply text search
    if (searchEmployee.trim()) {
      const q = searchEmployee.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.employeeName.toLowerCase().includes(q) ||
          r.designation.toLowerCase().includes(q) ||
          r.branchName.toLowerCase().includes(q)
      );
    }

    // Sort by status (pending first, then partial, then paid) and name
    const statusOrder = { pending: 0, partial: 1, paid: 2 };
    rows.sort((a, b) => {
      const diff = (statusOrder[a.status] ?? 3) - (statusOrder[b.status] ?? 3);
      if (diff !== 0) return diff;
      return a.employeeName.localeCompare(b.employeeName);
    });

    return rows;
  }, [paymentsKnown, employees, payments, isManager, managerBranchId, selectedBranch, branches, statusFilter, searchEmployee, t, user]);

  const handleExportPayroll = () => {
    // The button is disabled when there is nothing to export
    if (!payrollRows || payrollRows.length === 0) return;
    const headers = [
      t('salaryPage.csv.employeeName'),
      t('salaryPage.csv.designation'),
      t('salaryPage.csv.branch'),
      t('salaryPage.csv.baseSalary'),
      t('salaryPage.csv.amountPaid'),
      t('salaryPage.csv.balance'),
      t('salaryPage.csv.status'),
      t('salaryPage.csv.method'),
      t('salaryPage.csv.date'),
    ];
    const rows = payrollRows.map((r) => [
      r.employeeName,
      r.designation || t('salaryPage.staff'),
      r.branchName || '—',
      r.monthlySalary || 0,
      r.amountPaid || 0,
      r.balanceRemaining || 0,
      i18n.language === 'ur'
        ? t(`salaryPage.status.${r.status || 'pending'}`)
        : r.status ? r.status.toUpperCase() : 'PENDING',
      r.paymentRecord?.paymentMethod || '—',
      r.paymentRecord?.paymentDate ? formatDate(r.paymentRecord.paymentDate) : '—',
    ]);
    exportToCsv(`payroll-${selectedMonth || 'period'}.csv`, { headers, rows });
    toast.success(t('salaryPage.toast.exported'));
  };

  // ── 5. Derived StatCards Calculations ─────────────────────────────────────
  const statMetrics = useMemo(() => {
    // Branch scope for active employees
    const branchScopeId = isManager ? managerBranchId : selectedBranch;
    const scopedActiveEmps = employees.filter((emp) => {
      if (!emp.isActive) return false;
      if (branchScopeId) {
        const bId = emp.branchId?._id ?? emp.branchId;
        if (String(bId) !== String(branchScopeId)) return false;
      }
      return true;
    });

    const paymentMap = new Map();
    payments.forEach((p) => {
      const empId = p.employeeId?._id ?? p.employeeId;
      if (empId) paymentMap.set(String(empId), p);
    });

    let totalPayrollPaid = 0;
    let totalAgreedBudget = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let partialCount = 0;

    scopedActiveEmps.forEach((emp) => {
      const monthly = emp.monthlySalary || 0;
      totalAgreedBudget += monthly;

      const p = paymentMap.get(String(emp._id));
      if (!p || p.amount === 0) {
        pendingCount++;
      } else if (p.amount >= monthly && monthly > 0) {
        paidCount++;
        totalPayrollPaid += p.amount;
      } else {
        partialCount++;
        totalPayrollPaid += p.amount;
      }
    });

    const coveragePct =
      totalAgreedBudget > 0
        ? Math.min(100, (totalPayrollPaid / totalAgreedBudget) * 100).toFixed(1)
        : '0.0';

    return {
      totalPayrollPaid,
      totalAgreedBudget,
      coveragePct,
      totalEmployees: scopedActiveEmps.length,
      paidCount,
      pendingCount,
      partialCount,
    };
  }, [employees, payments, isManager, managerBranchId, selectedBranch]);

  const known = (value) => (paymentsKnown ? value : loading ? '…' : '—');

  // ── 6. Record Payment Modal ───────────────────────────────────────────────
  // The forms (salary/SalaryForms.jsx) show their own errors; here only success.
  const openRecordModal = (preselectedEmp = null) => {
    if (preselectedEmp) {
      const monthly = preselectedEmp.monthlySalary || 0;
      const alreadyPaid = preselectedEmp.amountPaid || 0;
      const remaining = Math.max(0, monthly - alreadyPaid);
      const suggestedAmount = remaining > 0 ? remaining : monthly;

      setRecordInitial({
        employeeId: preselectedEmp.employeeId,
        month: selectedMonth,
        amount: suggestedAmount > 0 ? String(suggestedAmount) : '',
        note: '',
      });
    } else {
      setRecordInitial({ ...EMPTY_PAYMENT_FORM, month: selectedMonth });
    }
  };

  // What an employee was already paid for the month on screen (null for another month: not loaded)
  const paidSoFar = (employeeId, month) => {
    if (month !== selectedMonth || !paymentsKnown) return null;
    const p = payments.find((x) => String(x.employeeId?._id ?? x.employeeId) === String(employeeId));
    return p ? Number(p.amount) || 0 : 0;
  };

  const qc = useContext(QueryClientContext);
  const refreshPayments = () => {
    fetchPaymentsData();
    refreshHome(qc);
  };
  const afterRecord = (res) => {
    // A repeat of a save that had worked is a normal success too
    const message = res?.data?.replayed ? null : res?.data?.message;
    toast.success(message || t('salaryPage.toast.recorded'));
    setRecordInitial(null);
    refreshPayments();
  };

  // Active employees this person can pay (managers: their own branch, never themselves)
  const payableEmployees = employees.filter((e) => {
    if (!e.isActive || isOwnEmployee(e, user)) return false;
    if (isManager && managerBranchId) {
      const bid = e.branchId?._id ?? e.branchId;
      return String(bid) === String(managerBranchId);
    }
    return true;
  });

  // ── 7. Employee Management (Admin Only) ───────────────────────────────────
  const openAddEmployeeModal = () => {
    setEmpModalMode('create');
    setEmpTarget(null);
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp) => {
    setEmpModalMode('edit');
    setEmpTarget(emp);
    setEmpModalOpen(true);
  };

  const saveEmployee = (body) =>
    empModalMode === 'create' ? createEmployee(body) : updateEmployee(empTarget._id, body);

  const afterEmployeeSaved = () => {
    toast.success(empModalMode === 'create' ? t('salaryPage.toast.employeeCreated') : t('salaryPage.toast.employeeUpdated'));
    setEmpModalOpen(false);
    fetchEmployeesData();
  };

  const handleToggleActive = async (emp) => {
    setActionError(null);
    try {
      const newActive = !emp.isActive;
      if (!newActive) {
        // Soft deactivate
        const res = await deactivateEmployee(emp._id);
        if (res.data?.success) {
          toast.success(t('salaryPage.toast.deactivated', { name: emp.name }));
          fetchEmployeesData();
        }
      } else {
        // Reactivate
        const res = await updateEmployee(emp._id, { isActive: true });
        if (res.data?.success) {
          toast.success(t('salaryPage.toast.reactivated', { name: emp.name }));
          fetchEmployeesData();
        }
      }
    } catch (err) {
      console.error('handleToggleActive error:', err);
      // Row action (one click, no fields): the problem shows above the table.
      setActionError(err.response?.data?.message || t('salaryPage.toast.toggleFailed'));
    }
  };

  // ── 8. DataTable Definitions ──────────────────────────────────────────────
  // Tab 1: Payroll Columns
  const payrollColumns = [
    {
      key: 'employeeName',
      label: t('salaryPage.cols.employee'),
      render: (val, row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0 border border-primary/25">
            {val.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-fg block truncate">
              {val}
            </span>
            {row.phone && (
              <span className="text-[11px] text-muted block truncate">
                <bdi dir="ltr">{row.phone}</bdi>
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'designation',
      label: t('salaryPage.cols.designation'),
      render: (val) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-fg/5 text-fg">
          {val}
        </span>
      ),
    },
    {
      key: 'branchName',
      label: t('salaryPage.cols.branch'),
      render: (val) => (
        <span className="text-xs text-fg font-medium">
          {val}
        </span>
      ),
    },
    {
      key: 'monthlySalary',
      label: t('salaryPage.cols.monthlySalary'),
      type: 'currency',
      align: 'right',
      render: (val) => (
        <span dir="ltr" className="money text-xs font-semibold text-fg">
          {fmtCurr(val)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      label: t('salaryPage.cols.paidThisMonth'),
      type: 'currency',
      align: 'right',
      render: (val, row) => {
        const isPaid = row.status === 'paid';
        const isPartial = row.status === 'partial';
        return (
          <div className="text-end">
            <span
              dir="ltr"
              className={`money text-xs font-bold ${
                isPaid
                  ? 'text-success'
                  : isPartial
                  ? 'text-warning'
                  : 'text-muted'
              }`}
            >
              {fmtCurr(val)}
            </span>
            {isPartial && (
              <span className="text-[10px] block text-muted money">
                {t('salaryPage.due')} <bdi dir="ltr">{fmtCurr(row.balanceRemaining)}</bdi>
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      label: t('salaryPage.cols.status'),
      align: 'center',
      render: (val) => <PaymentStatusBadge status={val} />,
    },
    {
      key: 'actions',
      label: t('salaryPage.cols.action'),
      align: 'right',
      render: (_, row) => row.isOwn ? (
        <span className="block min-w-[9rem] text-end text-caption text-muted">{t('salaryForms.own.row')}</span>
      ) : (
        <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
          <Button variant="secondary"
            type="button"
            onClick={() => (row.amountPaid > 0 ? setCorrectRow(row) : openRecordModal(row))}
          >
            <span>{row.amountPaid > 0 ? t('salaryForms.correct.button') : t('salaryForms.record')}</span>
          </Button>
        </div>
      ),
    },
  ];

  // Tab 2: Employees Directory Columns
  const employeeColumns = [
    {
      key: 'name',
      label: t('salaryPage.cols.employeeName'),
      render: (val, row) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-fg/5 text-fg flex items-center justify-center font-bold text-xs shrink-0 border border-border">
            {val.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className="text-xs font-semibold text-fg block">
              {val}
            </span>
            {row.phone && (
              <span className="text-[11px] text-muted block">
                <bdi dir="ltr">{row.phone}</bdi>
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'designation',
      label: t('salaryPage.cols.designation'),
      render: (val) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-fg/5 text-fg">
          {val || '—'}
        </span>
      ),
    },
    {
      key: 'branchId',
      label: t('salaryPage.cols.branch'),
      render: (val, row) => {
        let name = '—';
        if (row.branchId?.name) name = row.branchId.name;
        else {
          const bid = val?._id ?? val;
          const b = branches.find((item) => item._id === bid);
          if (b) name = b.name;
        }
        return <span className="text-xs text-fg">{name}</span>;
      },
    },
    {
      key: 'monthlySalary',
      label: t('salaryPage.cols.monthlySalary'),
      type: 'currency',
      align: 'right',
      render: (val) => (
        <span dir="ltr" className="money text-xs font-bold text-fg">
          {fmtCurr(val)}
        </span>
      ),
    },
    {
      key: 'isActive',
      label: t('salaryPage.cols.status'),
      align: 'center',
      render: (val) => <ActiveBadge active={val} />,
    },
    {
      key: 'actions',
      label: t('salaryPage.cols.actions'),
      align: 'right',
      render: (_, row) => (
        // Admin only: no ⋮ at all for everyone else
        <div className="-my-2.5 flex justify-end">
          <RowActions
            name={row.name}
            actions={[
              {
                id: 'edit',
                label: t('rowActions.employee.edit'),
                icon: 'edit',
                hidden: !isAdmin,
                onSelect: () => openEditEmployeeModal(row),
              },
              {
                // Reactivate stays one step
                id: 'reactivate',
                label: t('rowActions.employee.reactivate'),
                icon: 'reactivate',
                hidden: !isAdmin || row.isActive,
                onSelect: () => handleToggleActive(row),
              },
              {
                // Deactivate asks first
                id: 'deactivate',
                label: t('rowActions.employee.deactivate'),
                icon: 'deactivate',
                danger: true,
                hidden: !isAdmin || !row.isActive,
                onSelect: () => {
                  setDeactivateTarget(row);
                  setDeactivateOpen(true);
                },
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-fg">
                {t('salaryPage.title')}
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary border border-primary/25">
                {t('salaryPage.badge')}
              </span>
            </div>
            <p className="text-xs text-muted mt-1">
              {t('salaryPage.subtitle')}
            </p>
          </div>

          {/* Quick Header Actions */}
          <div className="flex items-center gap-2.5">
            {activeTab === 'payroll' && (
              <Button variant="secondary"
                type="button"
                onClick={handleExportPayroll}
                disabled={loading || payrollRows.length === 0}
                title={t('salaryPage.exportTitle')}
              >
                <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                <span>{t('salaryPage.export')}</span>
              </Button>
            )}

            {isAdmin && activeTab === 'employees' && (
              <Button variant="primary"
                type="button"
                onClick={openAddEmployeeModal}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
                <span>{t('salaryPage.addEmployee')}</span>
              </Button>
            )}

            <Button variant={isAdmin && activeTab === 'employees' ? 'secondary' : 'primary'}
              type="button"
              onClick={() => openRecordModal()}
            >
              <span>{t('salaryPage.record')}</span>
            </Button>
          </div>
        </div>

        {/* ── Tab Switcher ───────────────────────────────────────────── */}
        <div className="flex items-center gap-2 border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab('payroll')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'payroll'
                ? 'border-primary text-fg'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            <span>{t('salaryPage.tabs.payroll')}</span>
            <span className="ms-1 px-1.5 py-0.5 rounded-full text-[10px] bg-fg/5 text-muted">
              {payrollRows.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('employees')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'employees'
                ? 'border-primary text-fg'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span>{t('salaryPage.tabs.employees')}</span>
            <span className="ms-1 px-1.5 py-0.5 rounded-full text-[10px] bg-fg/5 text-muted">
              {employees.length}
            </span>
          </button>
        </div>

        {actionError && <FormError message={actionError} />}

        {/* ── Load problems (with "Try again") ───────────────────────── */}
        <FormError
          message={paymentsFailed ? t('salaryForms.loadPaymentsFailed') : null}
          onRetry={fetchPaymentsData}
        />
        <FormError
          message={employeesFailed ? t('salaryForms.loadEmployeesFailed') : null}
          onRetry={fetchEmployeesData}
        />

        {/* ── Tab 1: Payroll Register ─────────────────────────────────── */}
        {activeTab === 'payroll' && (
          <div className="space-y-6">
            {/* ── Summary StatCards ─────────────────────────────────── */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label={t('salaryPage.stats.totalPayroll')}
                value={known(fmtCurr(statMetrics.totalPayrollPaid))}
                accentColor="brand"
                icon={
                  <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                }
                secondaryStats={[
                  {
                    label: t('salaryPage.stats.agreedBase'),
                    value: fmtCurr(statMetrics.totalAgreedBudget),
                  },
                  {
                    label: t('salaryPage.stats.fulfillment'),
                    value: known(<bdi dir="ltr">{`${statMetrics.coveragePct}%`}</bdi>),
                  },
                ]}
              />

              <StatCard
                label={t('salaryPage.stats.employeesPaid')}
                value={known(t('salaryPage.stats.ofTotal', { paid: statMetrics.paidCount, total: statMetrics.totalEmployees }))}
                accentColor="success"
                icon={
                  <svg className="w-5 h-5 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                }
                secondaryStats={[
                  {
                    label: t('salaryPage.stats.fullyPaid'),
                    value: known(statMetrics.paidCount),
                  },
                  {
                    label: t('salaryPage.stats.partialPayments'),
                    value: known(statMetrics.partialCount),
                  },
                ]}
              />

              <StatCard
                label={t('salaryPage.stats.employeesPending')}
                value={known(statMetrics.pendingCount)}
                accentColor={paymentsKnown && statMetrics.pendingCount > 0 ? 'danger' : 'neutral'}
                icon={
                  <svg className="w-5 h-5 text-danger" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                }
                secondaryStats={[
                  {
                    label: t('salaryPage.stats.targetMonth'),
                    value: formatMonthName(selectedMonth),
                  },
                  {
                    label: t('salaryPage.stats.pendingPayout'),
                    value: known(fmtCurr(Math.max(0, statMetrics.totalAgreedBudget - statMetrics.totalPayrollPaid))),
                  },
                ]}
              />
            </div>

            {/* ── Filters Bar ───────────────────────────────────────── */}
            <div className="bg-surface-raised border border-border rounded-card p-4 shadow-card">
              <div className="flex flex-wrap items-end gap-3 justify-between">
                <div className="flex flex-wrap items-end gap-3 flex-1">
                  {/* Month Selector */}
                  <DateInput
                    type="month"
                    label={t('filters.payrollMonth')}
                    className="w-44"
                    required
                    value={selectedMonth}
                    onChange={setSelectedMonth}
                  />

                  {/* Branch Filter (Selectable for admin, locked for manager) */}
                  {isAdmin ? (
                    <BranchFilter
                      value={selectedBranch}
                      onChange={setSelectedBranch}
                      branches={branches.filter((b) => b.isActive)}
                    />
                  ) : (
                    <div className="w-48">
                      <span className="mb-1.5 block text-body-sm font-medium text-fg">{t('filters.branch')}</span>
                      <div className="flex h-11 items-center gap-1.5 px-2.5 rounded-md bg-fg/5 border border-border text-xs text-muted">
                        <svg className="w-3.5 h-3.5 text-muted shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                        <span className="truncate max-w-[140px] font-medium" title={userBranchName}>
                          {userBranchName}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Payment Status Filter */}
                  <NativeSelect
                    label={t('filters.status')}
                    className="w-40"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={[
                      { value: 'all', label: t('filters.allStatuses') },
                      { value: 'pending', label: t('filters.payStatus.pending') },
                      { value: 'partial', label: t('filters.payStatus.partial') },
                      { value: 'paid', label: t('filters.payStatus.paid') },
                    ]}
                  />

                  {/* Search by Name */}
                  <SearchFilter
                    className="w-48"
                    label={t('filters.searchEmployee')}
                    placeholder={t('filters.employeePlaceholder')}
                    value={searchEmployee}
                    onChange={setSearchEmployee}
                  />

                  {/* Reset Filters */}
                  {(selectedBranch || statusFilter !== 'all' || searchEmployee) && (
                    <Button variant="secondary"
                      type="button"
                      onClick={() => {
                        setSelectedBranch('');
                        setStatusFilter('all');
                        setSearchEmployee('');
                      }}
                    >
                      {t('filters.reset')}
                    </Button>
                  )}
                </div>

                <div className="text-xs text-muted money self-center">
                  <bdi dir="ltr">{payrollRows.length}</bdi> {payrollRows.length === 1 ? t('salaryPage.employee') : t('salaryPage.employees')}
                </div>
              </div>
            </div>

            {/* ── DataTable ─────────────────────────────────────────── */}
            {!paymentsFailed && (
              <DataTable
                columns={payrollColumns}
                data={payrollRows}
                loading={loading}
                emptyMessage={t('salaryPage.empty')}
                emptySubMessage={t('salaryPage.emptySub')}
              />
            )}
          </div>
        )}

        {/* ── Tab 2: Employees Management ─────────────────────────────── */}
        {activeTab === 'employees' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-surface-raised border border-border rounded-card shadow-card">
              <div>
                <h2 className="text-sm font-bold text-fg">
                  {t('salaryPage.dir.title')}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {t('salaryPage.dir.subtitle')}
                </p>
              </div>

              {!isAdmin && (
                <div className="text-xs text-muted bg-surface px-3 py-1.5 rounded-md border border-border">
                  {t('salaryPage.dir.managerNote')}
                </div>
              )}
            </div>

            <DataTable
              columns={employeeColumns}
              data={employees}
              loading={loading}
              emptyMessage={t('salaryPage.dir.empty')}
              emptySubMessage={t('salaryPage.dir.emptySub')}
            />
          </div>
        )}

        {/* ── Record Payment Modal ────────────────────────────────────── */}
        <Modal
          isOpen={Boolean(recordInitial)}
          onClose={() => setRecordInitial(null)}
          title={t('salaryPage.modal.record')}
        >
          <SalaryPaymentForm
            employees={payableEmployees}
            initialValues={recordInitial}
            paidSoFar={paidSoFar}
            onSave={recordSalaryPayment}
            onSaved={afterRecord}
            onRefresh={refreshPayments}
            onCancel={() => setRecordInitial(null)}
          />
        </Modal>

        <CorrectPaymentDialog
          record={correctRow?.paymentRecord ?? null}
          employeeName={correctRow?.employeeName}
          onOpenChange={(o) => !o && setCorrectRow(null)}
          onRecordNew={() => {
            const row = correctRow;
            setCorrectRow(null);
            openRecordModal(row);
          }}
          onChanged={() => {
            setCorrectRow(null);
            refreshPayments();
          }}
        />

        {/* ── Employee Create / Edit Modal (Admin Only) ───────────────── */}
        <Modal
          isOpen={empModalOpen}
          onClose={() => setEmpModalOpen(false)}
          title={empModalMode === 'create' ? t('salaryPage.modal.add') : t('salaryPage.modal.edit')}
        >
          <EmployeeForm
            mode={empModalMode}
            employee={empTarget}
            branches={branches}
            onSave={saveEmployee}
            onSaved={afterEmployeeSaved}
            onCancel={() => setEmpModalOpen(false)}
          />
        </Modal>

        {/* ── Deactivate Employee Confirmation ────────────────────────── */}
        <ConfirmDialog
          isOpen={deactivateOpen}
          onClose={() => !deactivating && setDeactivateOpen(false)}
          onConfirm={async () => {
            if (!deactivateTarget) return;
            setDeactivating(true);
            try {
              await handleToggleActive(deactivateTarget);
              setDeactivateOpen(false);
              setDeactivateTarget(null);
            } finally {
              setDeactivating(false);
            }
          }}
          loading={deactivating}
          title={deactivateTarget?.isActive ? t('salaryPage.confirm.deactivateTitle') : t('salaryPage.confirm.reactivateTitle')}
          message={t(
            deactivateTarget?.isActive ? 'salaryPage.confirm.deactivateMessage' : 'salaryPage.confirm.reactivateMessage',
            { name: deactivateTarget?.name ?? '' }
          )}
        />
      </div>
    </DashboardLayout>
  );
}
