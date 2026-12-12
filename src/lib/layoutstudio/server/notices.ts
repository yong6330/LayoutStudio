import type { DatabaseSync } from 'node:sqlite';
import { LAYOUTSTUDIO_NOTICES, type NoticeArticle } from '../notices';

/** Return all public notices ordered newest-first. */
export function listPublicNotices(
  notices: readonly NoticeArticle[] = LAYOUTSTUDIO_NOTICES
): NoticeArticle[] {
  return [...notices];
}

/**
 * Return popup notices the account has not permanently dismissed for the current revision.
 * Mirrors LearnStudio's `pending_all`: filters `popup === true` and sorts oldest-first by
 * `(publishedAt ASC, originalIndex DESC)` so foundational announcements appear before newer ones.
 */
export function getPendingPopupNotices(
  db: DatabaseSync,
  userId: string,
  notices: readonly NoticeArticle[] = LAYOUTSTUDIO_NOTICES
): NoticeArticle[] {
  const rows = db
    .prepare('SELECT notice_id, revision FROM notice_dismissals WHERE user_id = ?')
    .all(userId) as Array<{ notice_id: string; revision: string }>;
  const dismissed = new Set(rows.map((row) => `${row.notice_id}\u0000${row.revision}`));

  return notices
    .map((article, index) => ({ article, index }))
    .filter(({ article }) => article.popup)
    .sort((a, b) => {
      const timeA = Date.parse(a.article.publishedAt);
      const timeB = Date.parse(b.article.publishedAt);
      if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
        return timeA - timeB;
      }
      const lexical = a.article.publishedAt.localeCompare(b.article.publishedAt);
      if (lexical !== 0) return lexical;
      return b.index - a.index;
    })
    .map(({ article }) => article)
    .filter((article) => !dismissed.has(`${article.id}\u0000${article.revision}`));
}

/**
 * Persist an account-scoped dismissal for `(userId, noticeId, revision)`.
 * Returns `false` if `noticeId` does not correspond to a known notice.
 */
export function dismissPopupNotice(
  db: DatabaseSync,
  userId: string,
  noticeId: string,
  notices: readonly NoticeArticle[] = LAYOUTSTUDIO_NOTICES
): boolean {
  const article = notices.find((item) => item.id === noticeId);
  if (!article) return false;

  db.prepare(
    `INSERT OR IGNORE INTO notice_dismissals (user_id, notice_id, revision, dismissed_at)
     VALUES (?, ?, ?, ?)`
  ).run(userId, article.id, article.revision, new Date().toISOString());
  return true;
}
