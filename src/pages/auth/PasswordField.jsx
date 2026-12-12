import PasswordInput from '../../design-system/PasswordInput';

/**
 * Moved to the design system (PasswordInput). Kept here so older imports keep
 * working; `id` and `name` still default to "password".
 */
export default function PasswordField({ id = 'password', name = 'password', ...props }) {
  return <PasswordInput id={id} name={name} {...props} />;
}
