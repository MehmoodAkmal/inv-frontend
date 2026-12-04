import NavIcon from '../../../navigation/navIcons';

/** Report icons reuse the menu's outline icons. */
export default function ReportIcon({ name, className = 'h-6 w-6' }) {
  return <NavIcon name={name} className={className} />;
}
