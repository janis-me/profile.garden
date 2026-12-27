// What is in an atproto account, and which app put it there.
const KEPT = [
  { what: 'Posts, likes and follows', app: 'Bluesky' },
  { what: 'Code projects', app: 'Tangled' },
  { what: 'Blog posts', app: 'Leaflet' },
  { what: 'Your garden', app: 'profile.garden' },
] as const;

export function AccountFigure() {
  return (
    <figure className="figure figure--narrow">
      <figcaption className="figure__title">One account, many apps</figcaption>
      <dl className="kept">
        {KEPT.map(({ what, app }) => (
          <div key={app} className="kept__row">
            <dt>{what}</dt>
            <dd>from {app}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
