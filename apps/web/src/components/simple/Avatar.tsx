/**
 * The round avatar in the hero (Simple View amendment §D2): a picture when there is one, otherwise
 * initials worked out from the name.
 *
 * The fallback needs no script: the initials are always drawn, and the picture lies on top of them.
 * With `alt=""` a picture that fails to load draws nothing, so the initials show through. The whole
 * avatar is decoration (the name is written right below it), hence `aria-hidden`.
 */

/** First letter of the first and last words: "Ada King Lovelace" -> "AL", "Ada" -> "A". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  // `Array.from` takes a whole character, even one JavaScript stores as two code units.
  return picked.map((word) => Array.from(word)[0]!.toLocaleUpperCase('en')).join('');
}

export function Avatar({ name, imageUrl }: { name: string; imageUrl?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      data-testid="avatar"
      className="relative inline-grid size-52 place-items-center overflow-hidden rounded-full border border-line bg-page text-6xl font-light text-muted md:size-56 lg:size-[18.75rem] lg:text-8xl"
    >
      {initialsOf(name)}
      {/* Plain <img>: one small file, and it must fail quietly. */}
      {imageUrl && (
        <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      )}
    </span>
  );
}
