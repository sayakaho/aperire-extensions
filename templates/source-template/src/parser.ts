import {
  host,
  type ClickableTag,
  type ExtensionAuthStatus,
  type ExtraDetailSection,
  type PagedResult,
  type RemoteAuthorProfile,
  type RemoteChapterContent,
  type RemoteTocNode,
  type RemoteWorkDetail,
  type RemoteWorkSummary,
  type SemanticBadge,
  type SemanticMetric,
  type WorkSerialStatus,
  type WritingModeHint,
} from "../../../sdk/src/index";

export const ORIGIN = "https://example.com";
const DEFAULT_LANGUAGE = "en";
const DEFAULT_WRITING_MODE: WritingModeHint = "horizontal-tb";

function resolveUrl(href: string): string {
  if (/^https?:\/\//i.test(href)) return href;
  if (href.startsWith("//")) return `https:${href}`;
  return `${ORIGIN}${href.startsWith("/") ? href : `/${href}`}`;
}

function mapStatus(raw: string | undefined): WorkSerialStatus {
  const normalized = (raw ?? "").trim().toLowerCase();
  if (normalized === "ongoing" || normalized === "running") return "ongoing";
  if (normalized === "completed" || normalized === "complete") return "completed";
  if (normalized === "short" || normalized === "oneshot") return "short";
  if (normalized === "hiatus") return "hiatus";
  return "unknown";
}

function parseIntText(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return undefined;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseWorkListPage(html: string, page: number): PagedResult<RemoteWorkSummary> {
  const cards = host.htmlSelectAll(html, "article.work-card");
  const items: RemoteWorkSummary[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const titleLink = host.htmlSelectFirst(card.outerHtml, "a.work-title[href]");
    const href = titleLink?.attrs.href ?? "";
    const workId = card.attrs["data-work-id"] ?? href.match(/\/works\/([^/?#]+)/)?.[1];
    const title = titleLink?.text.trim();
    if (!workId || !title || seen.has(workId)) continue;
    seen.add(workId);

    const authorLink = host.htmlSelectFirst(card.outerHtml, "a.work-author[href]");
    const authorName = authorLink?.text.trim() || "Unknown Author";
    const authorId = authorLink?.attrs.href?.match(/\/authors\/([^/?#]+)/)?.[1];
    const subtitle = host.htmlSelectFirst(card.outerHtml, ".work-subtitle")?.text.trim() || undefined;
    const synopsis = host.htmlSelectFirst(card.outerHtml, ".work-synopsis")?.text.trim() || undefined;
    const genre = host.htmlSelectFirst(card.outerHtml, ".work-genre")?.text.trim() || undefined;
    const coverSrc = host.htmlSelectFirst(card.outerHtml, "img.work-cover")?.attrs.src;
    const statusText = host.htmlSelectFirst(card.outerHtml, ".work-status")?.text.trim();
    const rating = host.htmlSelectFirst(card.outerHtml, ".work-rating")?.text.trim();
    const chapters = host.htmlSelectFirst(card.outerHtml, ".work-chapters")?.text.trim();
    const updatedAt = host.htmlSelectFirst(card.outerHtml, "time[datetime]")?.attrs.datetime;

    const metrics: SemanticMetric[] = [];
    if (rating) metrics.push({ icon: "star", label: "Rating", value: rating });
    if (chapters) metrics.push({ icon: "chapters", label: "Chapters", value: chapters });

    const badges: SemanticBadge[] = [];
    const badgeEl = host.htmlSelectFirst(card.outerHtml, ".work-badge");
    if (badgeEl?.text.trim()) {
      badges.push({ text: badgeEl.text.trim(), tone: "accent" });
    }

    const tags = host
      .htmlSelectAll(card.outerHtml, ".work-tags a")
      .map((el) => el.text.trim())
      .filter((tag) => tag.length > 0);

    items.push({
      workId,
      title,
      authorName,
      authorId,
      subtitle,
      synopsis,
      genre,
      coverUrl: coverSrc ? resolveUrl(coverSrc) : undefined,
      status: mapStatus(statusText),
      metrics,
      badges,
      tags,
      updatedAt,
      webUrl: `${ORIGIN}/works/${encodeURIComponent(workId)}`,
    });
  }

  const hasNextPage = host.htmlSelectFirst(html, "a[rel='next']") !== null;
  return { items, page, hasNextPage };
}

export function parseWorkDetail(html: string, workId: string): RemoteWorkDetail {
  const title = host.htmlSelectFirst(html, "h1.work-title")?.text.trim() || `Work ${workId}`;
  const authorLink = host.htmlSelectFirst(html, "a.work-author[href]");
  const authorName = authorLink?.text.trim() || "Unknown Author";
  const authorId = authorLink?.attrs.href?.match(/\/authors\/([^/?#]+)/)?.[1];
  const subtitle = host.htmlSelectFirst(html, ".work-subtitle")?.text.trim() || undefined;
  const description = host.htmlSelectFirst(html, ".work-description")?.text.trim() || "";
  const genre = host.htmlSelectFirst(html, ".work-genre")?.text.trim() || undefined;
  const coverSrc = host.htmlSelectFirst(html, "img.work-cover")?.attrs.src;
  const statusText = host.htmlSelectFirst(html, ".work-status")?.text.trim();
  const updatedAt = host.htmlSelectFirst(html, "time.work-updated[datetime]")?.attrs.datetime;

  const metrics: SemanticMetric[] = [];
  const rating = host.htmlSelectFirst(html, ".work-rating")?.text.trim();
  if (rating) metrics.push({ icon: "star", label: "Rating", value: rating });
  const words = host.htmlSelectFirst(html, ".work-words")?.text.trim();
  if (words) metrics.push({ icon: "words", label: "Words", value: words });

  const badges: SemanticBadge[] = [];
  for (const el of host.htmlSelectAll(html, ".work-warning")) {
    const text = el.text.trim();
    if (text) badges.push({ text, tone: "warning" });
  }

  const tags: ClickableTag[] = host
    .htmlSelectAll(html, ".work-tags a")
    .map((el) => el.text.trim())
    .filter((tag) => tag.length > 0)
    .map((tag) => ({ label: tag, filterKey: "tag", filterValue: tag }));

  const extraSections: ExtraDetailSection[] = [];
  const notes = host.htmlSelectFirst(html, ".work-author-note")?.text.trim();
  if (notes) {
    extraSections.push({ title: "Author Note", body: notes });
  }

  return {
    workId,
    title,
    authorName,
    authorId,
    subtitle,
    description,
    genre,
    coverUrl: coverSrc ? resolveUrl(coverSrc) : undefined,
    language: DEFAULT_LANGUAGE,
    writingMode: DEFAULT_WRITING_MODE,
    status: mapStatus(statusText),
    metrics,
    badges,
    tags,
    extraSections,
    updatedAt,
    webUrl: `${ORIGIN}/works/${encodeURIComponent(workId)}`,
  };
}

export function parseToc(html: string, workId: string): RemoteTocNode[] {
  const nodes: RemoteTocNode[] = [];
  const seenChapters = new Set<string>();
  const volumes = host.htmlSelectAll(html, ".toc-volume");

  if (volumes.length > 0) {
    for (const volume of volumes) {
      const groupId = volume.attrs["data-volume-id"]?.trim();
      const groupTitle = host.htmlSelectFirst(volume.outerHtml, ".toc-volume-title")?.text.trim();
      if (groupId && groupTitle) {
        nodes.push({
          id: `group:${groupId}`,
          title: groupTitle,
          isGroup: true,
          groupId,
          groupTitle,
        });
      }
      for (const link of host.htmlSelectAll(volume.outerHtml, "a.toc-chapter[href]")) {
        const node = buildChapterNode(link.outerHtml, link.attrs.href ?? "", link.text, workId, groupId, groupTitle);
        if (!node || seenChapters.has(node.id)) continue;
        seenChapters.add(node.id);
        nodes.push(node);
      }
    }
    return nodes;
  }

  for (const link of host.htmlSelectAll(html, "a.toc-chapter[href]")) {
    const node = buildChapterNode(link.outerHtml, link.attrs.href ?? "", link.text, workId);
    if (!node || seenChapters.has(node.id)) continue;
    seenChapters.add(node.id);
    nodes.push(node);
  }
  return nodes;
}

function buildChapterNode(
  linkOuterHtml: string,
  href: string,
  rawTitle: string,
  workId: string,
  groupId?: string,
  groupTitle?: string,
): RemoteTocNode | null {
  const match = href.match(/\/works\/([^/?#]+)\/chapters\/([^/?#]+)/);
  if (!match || match[1] !== workId) return null;
  const chapterId = match[2];
  const title = rawTitle.trim();
  if (!title) return null;
  const linkEl = host.htmlSelectFirst(linkOuterHtml, "a");
  const publishedAt = linkEl?.attrs["data-published-at"];
  const wordCount = parseIntText(linkEl?.attrs["data-words"]);
  const requiresAuth = linkEl?.attrs["data-locked"] === "true";

  return {
    id: chapterId,
    title,
    isGroup: false,
    groupId,
    groupTitle,
    publishedAt,
    updatedAt: publishedAt,
    wordCount,
    webUrl: `${ORIGIN}/works/${encodeURIComponent(workId)}/chapters/${encodeURIComponent(chapterId)}`,
    requiresAuth,
  };
}

export function parseChapterContent(
  html: string,
  workId: string,
  chapterId: string,
): RemoteChapterContent {
  const title =
    host.htmlSelectFirst(html, "h1.chapter-title")?.text.trim() || `Chapter ${chapterId}`;
  const groupTitle = host.htmlSelectFirst(html, ".chapter-volume")?.text.trim() || undefined;
  const bodyEl = host.htmlSelectFirst(html, ".chapter-body");
  const rawBodyHtml = bodyEl?.html ?? "";
  if (!rawBodyHtml.trim()) {
    throw new Error(`Chapter body not found for ${workId}/${chapterId}`);
  }

  // Always pass untrusted chapter HTML through the host Jsoup sanitizer.
  const bodyHtml = host.htmlCleanChapter(rawBodyHtml);

  const imageUrls: string[] = [];
  for (const img of host.htmlSelectAll(rawBodyHtml, "img")) {
    const src = img.attrs.src ?? img.attrs["data-src"];
    if (!src) continue;
    const resolved = resolveUrl(src);
    if (!imageUrls.includes(resolved)) {
      imageUrls.push(resolved);
    }
  }

  const authorNoteBefore = host.htmlSelectFirst(html, ".author-note-before")?.text.trim() || undefined;
  const authorNoteAfter = host.htmlSelectFirst(html, ".author-note-after")?.text.trim() || undefined;
  const publishedAt = host.htmlSelectFirst(html, "time.chapter-date[datetime]")?.attrs.datetime;

  return {
    chapterId,
    title,
    groupTitle,
    bodyHtml,
    authorNoteBefore,
    authorNoteAfter,
    publishedAt,
    updatedAt: publishedAt,
    imageUrls,
  };
}

export function parseAuthorProfile(
  html: string,
  authorId: string,
  page: number,
): RemoteAuthorProfile {
  const name = host.htmlSelectFirst(html, "h1.author-name")?.text.trim() || authorId;
  const bio = host.htmlSelectFirst(html, ".author-bio")?.text.trim() || undefined;
  const list = parseWorkListPage(html, page);

  return {
    authorId,
    name,
    bio,
    webUrl: `${ORIGIN}/authors/${encodeURIComponent(authorId)}`,
    works: list.items,
    hasNextPage: list.hasNextPage,
  };
}

const LOGIN_PATH_REGEX = /\/(?:auth\/)?(?:login|signin|sign_in)(?:[/?#]|$)/i;

export function parseAuthStatus(
  html: string,
  finalUrl: string,
  status: number,
): ExtensionAuthStatus {
  if (status < 200 || status >= 400 || LOGIN_PATH_REGEX.test(finalUrl)) {
    return { isLoggedIn: false };
  }
  const accountEl = host.htmlSelectFirst(html, "[data-user-id]");
  const userId = accountEl?.attrs["data-user-id"]?.trim();
  if (!userId) {
    return { isLoggedIn: false };
  }
  const displayName =
    accountEl?.attrs["data-display-name"]?.trim() ||
    accountEl?.text.trim() ||
    userId;
  return {
    isLoggedIn: true,
    userId,
    displayName,
  };
}
