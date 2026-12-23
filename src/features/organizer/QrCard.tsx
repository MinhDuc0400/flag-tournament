/** A link as a QR code and as text. */
import { create } from 'qrcode';
import { useId, useMemo, useState } from 'react';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';

/** Blank modules around the code, which scanners need. */
const QUIET = 4;

function QrCode({ text, name }: { text: string; name: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = create(text, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
      }
    }
    return { size: modules.size + 2 * QUIET, path: d };
  }, [text]);
  return (
    <svg
      role="img"
      aria-label={t.qr.alt(name)}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="mx-auto w-full max-w-[300px] bg-white"
    >
      <path d={path} fill="#000" />
    </svg>
  );
}

export function QrCard({
  link,
  title,
  name,
  detail,
  onRenew,
  busy,
}: {
  link: string;
  title: string;
  /** What the code is for, such as the match. */
  name: string;
  detail: string;
  /** Offers to replace the link. */
  onRenew?: () => void;
  busy?: boolean;
}) {
  const titleId = useId();
  const [copy, setCopy] = useState<{ link: string; ok: boolean } | null>(null);
  const [asking, setAsking] = useState(false);

  const copyLink = async () => {
    try {
      // Missing outside secure contexts and in some in-app browsers; that throws too.
      await navigator.clipboard.writeText(link);
      setCopy({ link, ok: true });
    } catch (err) {
      console.warn('could not copy the link', err);
      setCopy({ link, ok: false });
    }
  };

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-[10px] border border-ink/20 p-3"
    >
      <h2 id={titleId} className="font-display text-2xl font-bold">
        {title}
      </h2>
      <p className="break-words text-center font-semibold">
        {name}
        <span className="block text-sm font-medium">{detail}</span>
      </p>
      <QrCode text={link} name={name} />
      <input
        readOnly
        aria-label={t.qr.link}
        value={link}
        onFocus={(e) => e.target.select()}
        className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-soft px-2 text-base"
      />
      {copy?.link === link && (
        <p role="status" className="text-sm font-semibold">
          {copy.ok ? t.qr.copied : t.qr.copyByHand}
        </p>
      )}
      <div className={onRenew ? 'grid grid-cols-2 gap-2' : 'grid'}>
        <Button variant="primary" onClick={() => void copyLink()}>
          {t.qr.copy}
        </Button>
        {onRenew && (
          <Button disabled={busy} onClick={() => setAsking(true)}>
            {t.qr.renew}
          </Button>
        )}
      </div>
      {asking && onRenew && (
        <ConfirmSheet
          title={t.qr.renew}
          question={t.qr.renewAsk}
          onConfirm={() => {
            setAsking(false);
            onRenew();
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}
