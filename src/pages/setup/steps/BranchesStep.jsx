import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Card, CardBody, CardHeader, Input, branchColorClass } from '../../../design-system';
import { createBranch, getBranches } from '../../../services/branchService';
import { errorMessage, unwrap } from '../../stock/stockShared';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import Notice from '../parts/Notice';

/** Step 2: the shops / godowns. Adding one past the plan limit shows the server's reason. */
export default function BranchesStep({ status, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState('');

  const branches = useQuery({ queryKey: ['setup', 'branches'], queryFn: () => getBranches().then(unwrap) });
  const list = branches.data ?? [];
  const max = status?.business?.maxBranches ?? 1;
  const full = list.length >= max;
  const nameError = name.trim().length < 2 ? t('setup.branches.nameRequired') : null;

  const add = useMutation({
    mutationFn: () => createBranch({ name: name.trim(), ...(address.trim() ? { address: address.trim() } : {}) }).then(unwrap),
    onSuccess: (b) => {
      toast.success(t('setup.branches.added', { name: b?.name ?? name.trim() }));
      setName('');
      setAddress('');
      setTried(false);
      setRefusal('');
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['home'] });
    },
    onError: (err) => {
      const msg = errorMessage(err, t('setup.saveFailed'));
      setRefusal(msg);
      toast.error(msg);
    },
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (nameError) return;
    add.mutate();
  };

  return (
    <div>
      <StepHeading title={t('setup.steps.branches.title')} description={t('setup.steps.branches.description')} />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={t('setup.branches.yours')}
            description={t('setup.branches.planUsed', { used: list.length, max })}
          />
          <CardBody>
            {branches.isLoading ? (
              <ListSkeleton rows={2} />
            ) : list.length === 0 ? (
              <p className="text-body-sm text-muted">{t('setup.branches.none')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {list.map((b) => (
                  <li key={b._id} className="flex items-start gap-3 py-3">
                    <BranchDot colorClass={branchColorClass(b, list)} className="mt-1.5" />
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-semibold text-fg">{b.name}</p>
                      <p className="truncate text-caption text-muted">{b.address || t('setup.branches.noAddress')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('setup.branches.addTitle')} />
          <CardBody>
            {full && !branches.isLoading ? (
              <Notice tone="info" title={t('setup.branches.fullTitle')}>
                {t('setup.branches.fullBody', { max })}
              </Notice>
            ) : (
              <form onSubmit={submit} noValidate className="flex flex-col gap-4">
                <Input
                  label={t('setup.branches.name')}
                  hint={t('setup.branches.nameHint')}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  error={tried && nameError ? nameError : undefined}
                />
                <Input
                  label={t('setup.branches.address')}
                  hint={t('setup.branches.addressHint')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  maxLength={300}
                />
                {refusal && <Notice tone="danger">{refusal}</Notice>}
                <Button type="submit" loading={add.isPending} className="self-start">
                  {t('setup.branches.add')}
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>

      <StepFooter
        onBack={onBack}
        onContinue={onContinue}
        continueDisabled={list.length === 0}
        hint={list.length === 0 ? t('setup.branches.needOne') : undefined}
      />
    </div>
  );
}
