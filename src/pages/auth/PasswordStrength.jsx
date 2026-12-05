import { useTranslation } from 'react-i18next';
import { cn } from '../../design-system';
import { passwordScore } from './passwordScore';

const LEVELS = {
  1: { key: 'weak', bar: 'bg-danger', text: 'text-danger' },
  2: { key: 'medium', bar: 'bg-warning', text: 'text-warning' },
  3: { key: 'strong', bar: 'bg-success', text: 'text-success' },
};

/** Three bars and a word, shown once something is typed. */
export default function PasswordStrength({ password }) {
  const { t } = useTranslation();
  const score = passwordScore(password);
  if (!score) return null;
  const level = LEVELS[score];
  return (
    <div className="flex items-center gap-3" data-testid="password-strength">
      <div className="flex flex-1 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full', i <= score ? level.bar : 'bg-border')} />
        ))}
      </div>
      <p className={cn('text-caption font-semibold', level.text)} aria-live="polite">
        <span className="sr-only">{t('auth.signup.strengthLabel')}: </span>
        {t(`auth.signup.${level.key}`)}
      </p>
    </div>
  );
}
