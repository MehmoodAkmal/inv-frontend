import LandingIcon from './LandingIcon';

/** Icon, short title and one line of text (feature grid, shop types). */
export default function IconTile({ icon, title, desc }) {
  return (
    <div className="h-full rounded-lg border border-border bg-surface-raised p-5 shadow-sm">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <LandingIcon name={icon} />
      </span>
      <h3 className="mt-4 text-body font-semibold text-fg">{title}</h3>
      <p className="mt-1 text-body-sm text-muted">{desc}</p>
    </div>
  );
}
