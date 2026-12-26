/** Stands where a text or picture will be while it loads: a bar of paper pixels with a light patch stepping over it. */
export function Skeleton({ width, className }: { width?: string; className?: string }) {
  return (
    <span className={className ? `ui-skeleton ${className}` : 'ui-skeleton'} style={{ width }} aria-hidden="true" />
  );
}
