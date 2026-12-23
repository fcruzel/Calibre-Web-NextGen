import { resourceUrl } from '../lib/api';
import styles from './BookCover.module.css';

interface BookCoverProps {
  coverUrl?: string | null;
  title: string;
  authors?: string[];
  /** Thumbnail beside the book's title: too small for the placeholder's words. */
  thumbnail?: boolean;
  /** Fill the parent box instead of drawing a fixed 2:3 frame. The parent sizes
   *  the box (the book grid shapes it to the cover's natural ratio). */
  fill?: boolean;
  /** Called with the image's natural width / height once it has loaded. */
  onAspectRatio?: (ratio: number) => void;
}

export function BookCover({ coverUrl, title, authors, thumbnail = false, fill = false, onAspectRatio }: BookCoverProps) {
  const wrapClass = fill ? `${styles.wrap} ${styles.wrapFill}` : styles.wrap;

  if (coverUrl) {
    const report = (img: HTMLImageElement | null) => {
      if (onAspectRatio && img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        onAspectRatio(img.naturalWidth / img.naturalHeight);
      }
    };
    return (
      <div className={wrapClass}>
        <img
          // The ref covers an image the browser already had cached and finished
          // before React attached onLoad; onLoad covers the rest.
          ref={report}
          onLoad={(e) => report(e.currentTarget)}
          src={resourceUrl(coverUrl)}
          alt={title}
          loading="lazy"
          className={styles.img}
        />
      </div>
    );
  }

  if (thumbnail) {
    return <div className={wrapClass}><div className={styles.fallback} aria-hidden="true" /></div>;
  }

  return (
    <div className={wrapClass}>
      <div className={styles.fallback} aria-label={title}>
        <span className={styles.fallbackTitle}>{title}</span>
        {authors?.[0] && <span className={styles.fallbackAuthor}>{authors[0]}</span>}
        <span className={styles.fallbackMark} aria-hidden="true">NextGen</span>
      </div>
    </div>
  );
}
