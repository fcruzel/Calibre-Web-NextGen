import { useState, type ReactNode } from 'react';
import { Library, X } from 'lucide-react';
import { useT, type TFunction } from '../lib/i18n';
import { prioritizeAnnouncements } from '../lib/announcementQueue';
import { useDismissMyLibraryIntro, useMe } from '../lib/queries';
import type { Me } from '../lib/api';
import styles from './HelpBanner.module.css';

const DISMISS_KEY_PREFIX = 'cwng_banner_dismissed:';

type AnnouncementVariant = 'help';

interface Announcement {
  id: string;
  priority: number;
  channel?: string;
  content: (t: TFunction, me?: Me | null) => ReactNode;
  variant: AnnouncementVariant;
  dismissLabel: string;
  legacyDismissKey?: string;
  eligible?: (me?: Me | null) => boolean;
  serverDismiss?: boolean;
  surfaceClass?: string;
}

/** Add future top-slot announcements here.
 *
 * The queue shows the highest-priority eligible entry. Channel-less entries all
 * remain eligible exactly as declared. For a recurring series, set `channel` and
 * APPEND its new entry after every older entry in that channel: the last-declared
 * entry is deterministically the only one allowed into the queue, regardless of
 * whether an older entry was dismissed. Do not replace or reuse its `id`.
 * Dismissal remains per-id, so dismissing `example-v1` will NOT pre-dismiss a
 * later `example-v2`; the new ID gets its own fresh showing and queues at its
 * own priority. */
const ANNOUNCEMENTS: readonly Announcement[] = [
  {
    id: 'library-intro-v1',
    priority: 300,
    variant: 'help',
    dismissLabel: 'Dismiss library introduction',
    serverDismiss: true,
    surfaceClass: styles.introSurface,
    eligible: (me) => !!me?.id && !me.role?.anonymous
      && me.library_mode === 'personal_library' && me.show_my_library_intro === true,
    content: (t, me) => (
      <>
        <span className={styles.iconChip} aria-hidden="true"><Library size={16} focusable={false} /></span>
        <span className={styles.introText}>
          <strong className={styles.introTitle}>{t('New: My Library')}</strong>
          <span className={styles.introBody}>
            {me?.role?.browse_global
              ? t('The shared library holds every book once — My Library is your own selection. Nothing is gone: every book, new arrivals included, is under Global Library in the menu.')
              : t('The shared library holds every book once — My Library is your own selection. Nothing is gone: your administrator manages what enters it.')}
          </span>
        </span>
      </>
    ),
  },
];

const PRIORITIZED_ANNOUNCEMENTS = prioritizeAnnouncements(ANNOUNCEMENTS);

function dismissalKey(id: string) {
  return `${DISMISS_KEY_PREFIX}${id}`;
}

function persistDismissal(id: string) {
  try { localStorage.setItem(dismissalKey(id), '1'); } catch { /* private mode */ }
}

function initialDismissals() {
  const dismissed = new Set<string>();

  for (const announcement of ANNOUNCEMENTS) {
    // Server-backed announcements deliberately ignore browser storage. The
    // account preference is the single source of truth across every device.
    if (announcement.serverDismiss) continue;
    try {
      const currentKeyDismissed = localStorage.getItem(dismissalKey(announcement.id)) === '1';
      const legacyKeyDismissed = announcement.legacyDismissKey
        ? localStorage.getItem(announcement.legacyDismissKey) === '1'
        : false;

      if (currentKeyDismissed || legacyKeyDismissed) {
        dismissed.add(announcement.id);
        if (!currentKeyDismissed && legacyKeyDismissed) persistDismissal(announcement.id);
      }
    } catch {
      // Storage can be unavailable in private mode; keep the in-memory queue usable.
    }
  }

  return dismissed;
}

export function AnnouncementBanner() {
  const t = useT();
  const me = useMe().data;
  const dismissIntro = useDismissMyLibraryIntro();
  const [dismissedIds, setDismissedIds] = useState(initialDismissals);
  const eligible = PRIORITIZED_ANNOUNCEMENTS.filter((item) => item.eligible?.(me) !== false);
  const announcement = eligible.find(({ id }) => !dismissedIds.has(id));

  if (!announcement) return null;

  const dismiss = (restoreKeyboardFocus = false) => {
    const hasNextAnnouncement = eligible.some(
      ({ id }) => id !== announcement.id && !dismissedIds.has(id),
    );
    const finish = () => {
      if (!announcement.serverDismiss) persistDismissal(announcement.id);
      setDismissedIds((current) => new Set(current).add(announcement.id));
      if (restoreKeyboardFocus && !hasNextAnnouncement) {
        requestAnimationFrame(() => document.getElementById('main')?.focus());
      }
    };
    if (announcement.serverDismiss) {
      dismissIntro.mutate(undefined, { onSuccess: finish });
      return;
    }
    finish();
  };


  const content = announcement.content(t, me);
  const surfaceClass = announcement.surfaceClass ? ` ${announcement.surfaceClass}` : '';

  return (
    <div
      className={styles.banner}
      role="status"
      data-announcement-id={announcement.id}
    >
      <div className={`${styles.bannerSurface}${surfaceClass}`}>{content}</div>
      <button
        type="button"
        className={styles.close}
        onClick={(event) => dismiss(event.detail === 0)}
        disabled={announcement.serverDismiss && dismissIntro.isPending}
        aria-label={t(announcement.dismissLabel)}
      >
        <X size={16} aria-hidden="true" focusable={false} />
      </button>
    </div>
  );
}
