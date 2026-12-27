export type AvatarProps = { name: string; className?: string };

export function Avatar({ name, className = "" }: AvatarProps) {
  const parts = name.trim().split(/\s+/);
  const initials = parts.filter((_, i) => i === 0 || i === parts.length - 1)
    .map(word => Array.from(word)[0]).join("").toLocaleUpperCase("vi");
  return (
    <span
      role="img" aria-label={name} title={name}
      className={`inline-grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-meta font-semibold text-brand ${className}`}
    >
      {initials}
    </span>
  );
}
