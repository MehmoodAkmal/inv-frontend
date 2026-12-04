/** Title and a one-line explanation at the top of a step. */
export default function StepHeading({ title, description, children }) {
  return (
    <header className="mb-6">
      <h1 className="text-title font-bold tracking-tight text-fg rtl:leading-relaxed rtl:tracking-normal">{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-body-sm text-muted rtl:leading-loose">{description}</p>}
      {children}
    </header>
  );
}
