/** A link as a QR code and as text. */
import { create } from 'qrcode';
import { useId, useMemo, useState } from 'react';
import { t } from '@/i18n/vi';
import { canShare, copyText, shareLink } from '@/lib/share';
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
  shareText = `${name}: ${detail}`,
  onRenew,
  busy,
}: {
  link: string;
  title: string;
  /** What the code is for, such as the match. */
  name: string;
  detail: string;
  /** The message sent along with the link. */
  shareText?: string;
  /** Offers to replace the link. */
  onRenew?: () => void;
  busy?: boolean;
}) {
  const titleId = useId();
  const [copy, setCopy] = useState<{ link: string; ok: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [unsent, setUnsent] = useState<string | null>(null);
  const sharing = canShare();

  const copyLink = async () => setCopy({ link, ok: await copyText(link) });
  const share = async () => {
    const result = await shareLink({ title: name, text: shareText, url: link });
    setUnsent(result === 'failed' ? link : null);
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
      {unsent === link && (
        <p role="status" className="text-sm font-semibold">
          {t.qr.shareFailed}
        </p>
      )}
      <div className={onRenew || sharing ? 'grid grid-cols-2 gap-2' : 'grid'}>
        {sharing && (
          // Three buttons: the one most used takes the first row.
          <Button variant="primary" className={onRenew ? 'col-span-2' : ''} onClick={() => void share()}>
            {t.qr.share}
          </Button>
        )}
        <Button variant={sharing ? 'soft' : 'primary'} onClick={() => void copyLink()}>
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
