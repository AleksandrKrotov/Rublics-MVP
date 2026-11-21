type Props = { title: string; description: string };

/** Временная заглушка раздела, пока экран не сделан. */
export function ScreenPlaceholder({ title, description }: Props) {
  return (
    <section className="space-y-3">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{description}</p>
    </section>
  );
}
