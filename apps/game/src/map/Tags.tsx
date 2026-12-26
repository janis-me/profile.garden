/** What the people of a place have in common. */
export function Tags({ tags }: { tags: readonly string[] }) {
  return tags.length === 0 ? null : (
    <ul className="tags">
      {tags.map(t => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}
