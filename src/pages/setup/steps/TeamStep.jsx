import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, BranchDot, Button, Card, CardBody, CardHeader, Input, Select, branchColorClass } from '../../../design-system';
import { getBranches } from '../../../services/branchService';
import { createStaff, getStaff } from '../../../services/staffService';
import { skipSetupStep } from '../../../services/setupService';
import { errorMessage, unwrap } from '../../stock/stockShared';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';

const EMPTY = { firstName: '', lastName: '', email: '', password: '', role: 'cashier', branchId: '' };

function validate(f, t) {
  const e = {};
  if (f.firstName.trim().length < 2) e.firstName = t('setup.team.firstNameRequired');
  if (f.lastName.trim().length < 2) e.lastName = t('setup.team.lastNameRequired');
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = t('setup.team.emailInvalid');
  if (f.password.length < 6) e.password = t('setup.team.passwordShort');
  if (!f.branchId) e.branchId = t('setup.team.chooseBranch');
  return e;
}

/** Step 5 (optional): a manager or cashier who signs in to the app for one branch. */
export default function TeamStep({ step, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['setup', 'branches'], queryFn: () => getBranches().then(unwrap) });
  const staff = useQuery({ queryKey: ['setup', 'staff'], queryFn: () => getStaff().then(unwrap) });
  const [form, setForm] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const branchList = branches.data ?? [];
  const team = (staff.data ?? []).filter((s) => s.isActive !== false);
  const branchId = form.branchId || (branchList.length === 1 ? String(branchList[0]._id) : '');
  const errors = validate({ ...form, branchId }, t);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const add = useMutation({
    mutationFn: () =>
      createStaff({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        branchId,
      }).then(unwrap),
    onSuccess: (u) => {
      toast.success(t('setup.team.added', { name: `${u?.firstName ?? form.firstName}` }));
      setForm(EMPTY);
      setTried(false);
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
  });

  const skip = useMutation({
    mutationFn: () => skipSetupStep('team'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['setup'] });
      onContinue();
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length === 0) add.mutate();
  };
  const err = (k) => (tried ? errors[k] : undefined);
  const nameOfBranch = (s) => s.branchId?.name ?? branchList.find((b) => String(b._id) === String(s.branchId))?.name ?? '';

  return (
    <div>
      <StepHeading title={t('setup.steps.team.title')} description={t('setup.steps.team.description')} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={t('setup.team.addTitle')} />
          <CardBody>
            <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
              <Input label={t('setup.team.firstName')} required value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} maxLength={50} error={err('firstName')} autoComplete="off" />
              <Input label={t('setup.team.lastName')} required value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} maxLength={50} error={err('lastName')} autoComplete="off" />
              <Input
                label={t('setup.team.email')}
                hint={t('setup.team.emailHint')}
                required
                type="email"
                dir="ltr"
                value={form.email}
                onChange={(e) => set('email')(e.target.value)}
                error={err('email')}
                autoComplete="off"
                className="sm:col-span-2"
              />
              <Input
                label={t('setup.team.password')}
                hint={t('setup.team.passwordHint')}
                required
                type="password"
                dir="ltr"
                value={form.password}
                onChange={(e) => set('password')(e.target.value)}
                error={err('password')}
                autoComplete="new-password"
                className="sm:col-span-2"
              />
              <Select
                label={t('setup.team.role')}
                value={form.role}
                onValueChange={set('role')}
                options={['cashier', 'manager'].map((r) => ({ value: r, label: t(`roles.${r}`) }))}
                hint={t(`setup.team.roleHint.${form.role}`)}
              />
              <Select
                label={t('setup.team.branch')}
                required
                value={branchId}
                onValueChange={set('branchId')}
                placeholder={t('setup.team.chooseBranch')}
                options={branchList.map((b) => ({
                  value: String(b._id),
                  label: b.name,
                  icon: <BranchDot colorClass={branchColorClass(b, branchList)} />,
                }))}
                error={err('branchId')}
              />
              <div className="sm:col-span-2">
                <Button type="submit" loading={add.isPending}>
                  {t('setup.team.add')}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('setup.team.yours', { count: team.length })} />
          <CardBody>
            {staff.isLoading ? (
              <ListSkeleton rows={2} />
            ) : team.length === 0 ? (
              <p className="text-body-sm text-muted">{t('setup.team.none')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {team.map((s) => (
                  <li key={s._id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-medium text-fg">{`${s.firstName} ${s.lastName}`}</p>
                      <p className="truncate text-caption text-muted">{nameOfBranch(s)}</p>
                    </div>
                    <Badge variant={s.role === 'manager' ? 'primary' : 'neutral'}>{t(`roles.${s.role}`)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <StepFooter
        onBack={onBack}
        onContinue={step?.done ? onContinue : undefined}
        onSkip={step?.done ? undefined : () => skip.mutate()}
        skipping={skip.isPending}
        hint={step?.done ? undefined : t('setup.team.skipHint')}
      />
    </div>
  );
}
