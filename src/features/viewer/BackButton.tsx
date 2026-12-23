import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { t } from '@/i18n/vi';

/** To where the reader came from, tab and all; to the schedule when the page was opened directly. */
export function BackButton() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  // The first entry of a visit has this key: there is nothing of ours behind it.
  const direct = useLocation().key === 'default';
  return (
    <button
      type="button"
      onClick={() => (direct ? navigate(`/v/${slug}`) : navigate(-1))}
      className="inline-flex min-h-[46px] items-center self-start font-semibold text-turf"
    >
      ‹ {t.view.back}
    </button>
  );
}
