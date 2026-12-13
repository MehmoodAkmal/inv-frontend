import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Badge,
  BranchDot,
  Button,
  Card,
  CardBody,
  CardHeader,
  FormError,
  Input,
  PasswordInput,
  Select,
  branchColorClass,
} from '../../../design-system';
import { messageText, parseServerError, useFocusOnError, useForm } from '../../../forms';
import { getBranches } from '../../../services/branchService';
import { createStaff, getStaff } from '../../../services/staffService';
import { skipSetupStep } from '../../../services/setupService';
import { unwrap } from '../../stock/stockShared';
import { assertOk } from '../../customers/customerFormRules';
import { STAFF_ROLES, staffCreateBody, staffCreateSchema } from '../../staff/staffFormRules';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import LoadError from '../parts/LoadError';
import { selectField } from '../parts/selectField';

/**
 * Add a manager or cashier (same rules and body as the Staff page). Problems
 * show under the field (an email already used → errors.email) or above the button.
 */
function TeamForm({ branchList }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // One branch: it is chosen for you.
  const empty = {
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    role: 'cashier',
    branchId: branchList.length === 1 ? String(branchList[0]._id) : '',
  };
  const { values, field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: empty,
    validate: staffCreateSchema,
    onSubmit: async (vals, { reset }) => {
      const u = unwrap(assertOk(await createStaff(staffCreateBody(vals))));
      toast.success(t('setup.team.added', { name: `${u?.firstName ?? vals.firstName.trim()}` }));
      reset(empty);
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Input label={t('setup.team.firstName')} required maxLength={50} autoComplete="off" {...field('firstName')} />
      <Input label={t('setup.team.lastName')} required maxLength={50} autoComplete="off" {...field('lastName')} />
      <Input
        label={t('setup.team.email')}
        hint={t('setup.team.emailHint')}
        required
        type="email"
        inputMode="email"
        dir="ltr"
        autoComplete="off"
        className="sm:col-span-2"
        {...field('email')}
      />
      <PasswordInput
        label={t('setup.team.password')}
        hint={t('setup.team.passwordHint')}
        required
        autoComplete="new-password"
        className="sm:col-span-2"
        {...field('password')}
      />
      <Select
        label={t('setup.team.role')}
        options={STAFF_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))}
        hint={t(`setup.team.roleHint.${values.role}`)}
        {...selectField(field('role'))}
      />
      <Select
        label={t('setup.team.branch')}
        required
        placeholder={t('setup.team.chooseBranch')}
        options={branchList.map((b) => ({
          value: String(b._id),
          label: b.name,
          icon: <BranchDot colorClass={branchColorClass(b, branchList)} />,
        }))}
        {...selectField(field('branchId'))}
      />
      <FormError ref={formErrorRef} message={formError} className="sm:col-span-2" />
      <div className="sm:col-span-2">
        <Button type="submit" loading={submitting}>
          {t('setup.team.add')}
        </Button>
      </div>
    </form>
  );
}

/** Step 5 (optional): a manager or cashier who signs in to the app for one branch. */
export default function TeamStep({ step, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['setup', 'branches'], queryFn: () => getBranches().then(unwrap) });
  const staff = useQuery({ queryKey: ['setup', 'staff'], queryFn: () => getStaff().then(unwrap) });
  const branchList = branches.data ?? [];
  const team = (staff.data ?? []).filter((s) => s.isActive !== false);
  const [skipError, setSkipError] = useState(null);
  const { formErrorRef: skipErrorRef, focusError } = useFocusOnError();

  const skip = useMutation({
    mutationFn: () => skipSetupStep('team'),
    onMutate: () => setSkipError(null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['setup'] });
      onContinue();
    },
    onError: (err) => {
      setSkipError(parseServerError(err).formError);
      focusError();
    },
  });
  const nameOfBranch = (s) => s.branchId?.name ?? branchList.find((b) => String(b._id) === String(s.branchId))?.name ?? '';

  return (
    <div>
      <StepHeading title={t('setup.steps.team.title')} description={t('setup.steps.team.description')} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={t('setup.team.addTitle')} />
          <CardBody>
            {branches.isLoading ? (
              <ListSkeleton rows={3} />
            ) : branches.isError ? (
              <LoadError onRetry={() => branches.refetch()} />
            ) : (
              <TeamForm branchList={branchList} />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('setup.team.yours', { count: team.length })} />
          <CardBody>
            {staff.isLoading ? (
              <ListSkeleton rows={2} />
            ) : staff.isError ? (
              <LoadError onRetry={() => staff.refetch()} />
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

      <FormError ref={skipErrorRef} message={messageText(t, skipError)} className="mt-6" />
      <StepFooter
        onBack={onBack}
        onContinue={step?.done ? onContinue : undefined}
        onSkip={step?.done ? undefined : () => !skip.isPending && skip.mutate()}
        skipping={skip.isPending}
        hint={step?.done ? undefined : t('setup.team.skipHint')}
      />
    </div>
  );
}
