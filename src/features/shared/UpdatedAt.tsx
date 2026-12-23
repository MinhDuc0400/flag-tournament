import { t } from '@/i18n/vi';

/** Shown while the newest read has failed, to say how old the screen is. */
export function UpdatedAt({ error, loadedAt }: { error: unknown; loadedAt: number | null }) {
  if (!error || loadedAt === null) return null;
  const time = new Date(loadedAt);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <p role="status" className="rounded-[10px] bg-pick p-2 text-sm font-semibold">
      {t.updatedAt(`${two(time.getHours())}:${two(time.getMinutes())}`)}
    </p>
  );
}
