export function Skeleton({ className = "h-5 w-full" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-ui bg-line ${className}`} />;
}
