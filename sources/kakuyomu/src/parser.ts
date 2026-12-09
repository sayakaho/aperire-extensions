import {
  host,
  type ClickableTag,
  type ExtensionAuthStatus,
  type ExtraDetailSection,
  type FilterOption,
  type FilterOptionGroup,
  type PagedResult,
  type RemoteAuthorProfile,
  type RemoteChapterContent,
  type RemoteTocNode,
  type RemoteWorkDetail,
  type RemoteWorkSummary,
  type SemanticBadge,
  type SemanticMetric,
  type WorkSerialStatus,
} from "../../../sdk/src/index";

const KAKUYOMU_ORIGIN = "https://kakuyomu.jp";

export const GENRE_LABEL_MAP: Record<string, string> = {
  ALL: "総合",
  FANTASY: "異世界ファンタジー",
  ACTION: "現代ファンタジー",
  SF: "SF",
  LOVE_STORY: "恋愛",
  ROMANCE: "ラブコメ",
  DRAMA: "現代ドラマ",
  HORROR: "ホラー",
  MYSTERY: "ミステリー",
  NONFICTION: "エッセイ・ノンフィクション",
  HISTORY: "歴史・時代・伝奇",
  CRITICISM: "創作論・評論",
  OTHERS: "詩・童話・その他",
  MAHO: "魔法のiらんど",
  FAN_FICTION: "二次創作",
  all: "総合",
  fantasy: "異世界ファンタジー",
  action: "現代ファンタジー",
  sci_fi: "SF",
  love_story: "恋愛",
  romance: "ラブコメ",
  drama: "現代ドラマ",
  horror: "ホラー",
  mystery: "ミステリー",
  nonfiction: "エッセイ・ノンフィクション",
  history: "歴史・時代・伝奇",
  criticism: "創作論・評論",
  others: "詩・童話・その他",
  maho: "魔法のiらんど",
  fan_fiction: "二次創作",
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function formatCompactCount(count: number): string {
  if (count >= 10_000) {
    const man = count / 10_000;
    return `${man >= 100 ? Math.round(man) : man.toFixed(1).replace(/\.0$/, "")}万`;
  }
  return count.toLocaleString("ja-JP");
}

function resolveRef(apollo: JsonRecord, node: unknown): JsonRecord | null {
  const rec = asRecord(node);
  if (!rec) return null;
  const ref = asString(rec.__ref);
  if (ref) {
    return asRecord(apollo[ref]);
  }
  return rec;
}

export function extractNextData(html: string): JsonRecord | null {
  const scriptEl = host.htmlSelectFirst(html, "script#__NEXT_DATA__");
  const raw = (scriptEl?.text || scriptEl?.html)?.trim();
  if (!raw) return null;
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    host.log("warn", "Kakuyomu: failed to parse __NEXT_DATA__ JSON");
    return null;
  }
}

function extractApolloState(nextData: JsonRecord | null): JsonRecord | null {
  if (!nextData) return null;
  const props = asRecord(nextData.props);
  const pageProps = asRecord(props?.pageProps);
  return asRecord(pageProps?.__APOLLO_STATE__);
}

function mapSerialStatus(rawStatus: unknown, episodeCount?: number): WorkSerialStatus {
  const normalized = String(rawStatus ?? "").toUpperCase();
  if (normalized === "COMPLETED" || normalized === "COMPLETE") {
    return episodeCount === 1 ? "short" : "completed";
  }
  if (normalized === "RUNNING" || normalized === "ONGOING") return "ongoing";
  if (normalized === "SHORT" || normalized === "SHORT_STORY") return "short";
  if (normalized.includes("完結")) return "completed";
  if (normalized.includes("連載")) return "ongoing";
  if (normalized.includes("短編")) return "short";
  return "unknown";
}

function extractWarningBadges(work: JsonRecord): SemanticBadge[] {
  const badges: SemanticBadge[] = [];
  if (asBoolean(work.isCruel)) badges.push({ text: "残酷描写有り", tone: "warning" });
  if (asBoolean(work.isViolent)) badges.push({ text: "暴力描写有り", tone: "warning" });
  if (asBoolean(work.isSexual)) badges.push({ text: "性描写有り", tone: "warning" });
  return badges;
}

function buildMetrics(work: JsonRecord): SemanticMetric[] {
  const metrics: SemanticMetric[] = [];
  const reviewPoints = asNumber(work.totalReviewPoint);
  if (reviewPoints !== undefined) {
    metrics.push({ icon: "star", label: "★", value: formatCompactCount(reviewPoints) });
  }
  const followers = asNumber(work.totalFollowers);
  if (followers !== undefined) {
    metrics.push({ icon: "favorite", label: "フォロー", value: formatCompactCount(followers) });
  }
  const episodeCount = asNumber(work.publicEpisodeCount) ?? asNumber(work.episodeCount);
  if (episodeCount !== undefined) {
    metrics.push({ icon: "chapters", label: "話数", value: `${episodeCount}話` });
  }
  const charCount = asNumber(work.totalCharacterCount);
  if (charCount !== undefined) {
    metrics.push({ icon: "words", label: "文字数", value: `${formatCompactCount(charCount)}字` });
  }
  return metrics;
}

function resolveAuthorFromApollo(
  apollo: JsonRecord,
  work: JsonRecord,
): { name: string; id?: string } {
  const authorNode = resolveRef(apollo, work.author);
  if (authorNode) {
    const name =
      asString(authorNode.activityName) ??
      asString(authorNode.name) ??
      asString(authorNode.screenName) ??
      "不明な作者";
    const id = asString(authorNode.name) ?? asString(authorNode.id);
    return { name, id };
  }
  return { name: asString(work.authorName) ?? "不明な作者" };
}

function parseGenreLabel(rawGenre: unknown): string | undefined {
  const key = asString(rawGenre);
  if (!key) return undefined;
  return GENRE_LABEL_MAP[key] ?? key;
}

function extractTags(work: JsonRecord): string[] {
  const rawTags = asArray(work.tagLabels ?? work.tags);
  const tags: string[] = [];
  for (const entry of rawTags) {
    if (typeof entry === "string" && entry.trim()) {
      tags.push(entry.trim());
    } else {
      const rec = asRecord(entry);
      const name = asString(rec?.name) ?? asString(rec?.label);
      if (name) tags.push(name);
    }
  }
  return tags;
}

function asHttpUrl(value: unknown): string | undefined {
  const url = asString(value);
  if (!url) return undefined;
  return /^https?:\/\//i.test(url) ? url : undefined;
}

function resolveFranchisedWorkThumbnail(
  apollo: JsonRecord,
  node: JsonRecord | null,
): string | undefined {
  if (!node) return undefined;
  const thumb = resolveRef(apollo, node.thumbnail);
  return asHttpUrl(thumb?.src);
}

function isNovelFranchisedWork(node: JsonRecord): boolean {
  return asString(node.kind)?.toUpperCase() === "NOVEL";
}

/**
 * Extracts a portrait novel cover URL from Kakuyomu's publication metadata.
 * Deliberately ignores `ogImageUrl` (1200x630 landscape SNS share card) and comic covers.
 */
function extractPublishedNovelCoverUrl(
  apollo: JsonRecord,
  work: JsonRecord,
): string | undefined {
  const franchisedConn = resolveRef(apollo, work.publicMediaFranchisedWorks);
  const rawNodes = [
    ...asArray(franchisedConn?.nodes),
    ...asArray(franchisedConn?.edges).map((edge) => asRecord(edge)?.node),
  ];

  // Kakuyomu returns media-franchised volumes newest-first; pick the earliest NOVEL release (Vol. 1).
  let earliestNovelUrl: string | undefined;
  let earliestReleaseMs = Number.POSITIVE_INFINITY;
  let fallbackLastNovelUrl: string | undefined;

  for (const rawNode of rawNodes) {
    const node = resolveRef(apollo, rawNode);
    if (!node || !isNovelFranchisedWork(node)) continue;
    const thumbUrl = resolveFranchisedWorkThumbnail(apollo, node);
    if (!thumbUrl) continue;

    fallbackLastNovelUrl = thumbUrl;
    const releasedAt = asString(node.releasedAt);
    const releaseMs = releasedAt ? Date.parse(releasedAt) : Number.NaN;
    if (Number.isFinite(releaseMs) && releaseMs <= earliestReleaseMs) {
      earliestReleaseMs = releaseMs;
      earliestNovelUrl = thumbUrl;
    }
  }
  if (earliestNovelUrl) return earliestNovelUrl;
  if (fallbackLastNovelUrl) return fallbackLastNovelUrl;

  const newest = resolveRef(apollo, work.newestMediaFranchisedWork);
  if (newest) {
    if (!isNovelFranchisedWork(newest)) return undefined;
    return resolveFranchisedWorkThumbnail(apollo, newest) ?? asHttpUrl(work.adminCoverImageUrl);
  }

  return asHttpUrl(work.adminCoverImageUrl);
}

function workNodeToSummary(apollo: JsonRecord, work: JsonRecord): RemoteWorkSummary | null {
  const workId = asString(work.id);
  const title = asString(work.title);
  if (!workId || !title) return null;

  const author = resolveAuthorFromApollo(apollo, work);
  const episodeCount = asNumber(work.publicEpisodeCount);
  const badges = extractWarningBadges(work);
  const genre = parseGenreLabel(work.genre);

  const awardNode = resolveRef(apollo, work.award) ?? asRecord(work.award);
  const awardTitle = asString(awardNode?.title) ?? asString(work.awardTitle);
  if (awardTitle) {
    badges.unshift({ text: awardTitle, tone: "award" });
  }

  return {
    workId,
    title,
    authorName: author.name,
    authorId: author.id,
    subtitle: asString(work.catchphrase),
    synopsis: asString(work.introduction),
    genre,
    coverUrl: extractPublishedNovelCoverUrl(apollo, work),
    status: mapSerialStatus(work.serialStatus, episodeCount),
    metrics: buildMetrics(work),
    badges,
    tags: extractTags(work),
    updatedAt: asString(work.lastEpisodePublishedAt) ?? asString(work.editedAt),
    webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}`,
  };
}

export function parseWorkDetail(html: string, workId: string): RemoteWorkDetail {
  const nextData = extractNextData(html);
  const apollo = extractApolloState(nextData);
  const work = apollo ? asRecord(apollo[`Work:${workId}`]) : null;

  if (apollo && work) {
    const author = resolveAuthorFromApollo(apollo, work);
    const episodeCount = asNumber(work.publicEpisodeCount);
    const badges = extractWarningBadges(work);
    const extraSections: ExtraDetailSection[] = [];

    const contestNodes = asArray(work.enteredContests)
      .map((item) => resolveRef(apollo, item))
      .filter((item): item is JsonRecord => item !== null);
    const contestTitles = contestNodes
      .map((item) => asString(item.title))
      .filter((item): item is string => Boolean(item));
    if (contestTitles.length > 0) {
      badges.unshift({ text: contestTitles[0], tone: "award" });
      extraSections.push({ title: "参加イベント・コンテスト", items: contestTitles });
    }

    const tags: ClickableTag[] = extractTags(work).map((tag) => ({
      label: tag,
      filterKey: "tag",
      filterValue: tag,
    }));

    const publishedAt = asString(work.publishedAt);
    const updatedAt = asString(work.lastEpisodePublishedAt) ?? asString(work.editedAt);
    const scheduleItems: string[] = [];
    if (publishedAt) scheduleItems.push(`公開日: ${publishedAt.slice(0, 10)}`);
    if (updatedAt) scheduleItems.push(`最終更新: ${updatedAt.slice(0, 10)}`);
    if (scheduleItems.length > 0) {
      extraSections.push({ title: "作品情報", items: scheduleItems });
    }

    return {
      workId,
      title: asString(work.title) ?? `Work ${workId}`,
      authorName: author.name,
      authorId: author.id,
      subtitle: asString(work.catchphrase),
      description: asString(work.introduction) ?? "",
      genre: parseGenreLabel(work.genre),
      coverUrl: extractPublishedNovelCoverUrl(apollo, work),
      language: "ja",
      writingMode: "vertical-rl",
      status: mapSerialStatus(work.serialStatus, episodeCount),
      metrics: buildMetrics(work),
      badges,
      tags,
      extraSections,
      updatedAt,
      webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}`,
    };
  }

  // Fallback to DOM extraction if __NEXT_DATA__ is absent.
  const title =
    host.htmlSelectFirst(html, "h1#workTitle")?.text?.trim() ??
    host.htmlSelectFirst(html, "h1")?.text?.trim() ??
    `Work ${workId}`;
  const authorEl = host.htmlSelectFirst(html, "#workAuthor-activityName a, a[href^='/users/']");
  const authorName = authorEl?.text?.trim() ?? "不明な作者";
  const authorHref = authorEl?.attrs?.href;
  const authorId = authorHref?.match(/\/users\/([^/?#]+)/)?.[1];
  const subtitle = host.htmlSelectFirst(html, "#catchphrase-body")?.text?.trim();
  const description = host.htmlSelectFirst(html, "#introduction")?.text?.trim() ?? "";

  return {
    workId,
    title,
    authorName,
    authorId,
    subtitle,
    description,
    language: "ja",
    writingMode: "vertical-rl",
    status: "unknown",
    metrics: [],
    badges: [],
    tags: [],
    extraSections: [],
    webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}`,
  };
}

export function parseToc(html: string, workId: string): RemoteTocNode[] {
  const nextData = extractNextData(html);
  const apollo = extractApolloState(nextData);
  const work = apollo ? asRecord(apollo[`Work:${workId}`]) : null;

  if (apollo && work) {
    const tocRefs = asArray(work.tableOfContentsV2 ?? work.tableOfContents);
    const nodes: RemoteTocNode[] = [];

    for (const tocRef of tocRefs) {
      const tocChapter = resolveRef(apollo, tocRef);
      if (!tocChapter) continue;

      const chapterObj = resolveRef(apollo, tocChapter.chapter);
      const groupId = asString(chapterObj?.id);
      const groupTitle = asString(chapterObj?.title);

      if (groupId && groupTitle) {
        nodes.push({
          id: `group:${groupId}`,
          title: groupTitle,
          isGroup: true,
          groupId,
          groupTitle,
        });
      }

      const episodeRefs = asArray(tocChapter.episodeUnions ?? tocChapter.episodes);
      for (const epRef of episodeRefs) {
        const ep = resolveRef(apollo, epRef);
        if (!ep) continue;
        const epId = asString(ep.id);
        const epTitle = asString(ep.title);
        if (!epId || !epTitle) continue;
        const typeName = asString(ep.__typename);
        const requiresAuth =
          typeName === "LimitedEpisode" ||
          asBoolean(ep.isLimited) ||
          asBoolean(ep.requiresSubscription);

        nodes.push({
          id: epId,
          title: epTitle,
          isGroup: false,
          groupId,
          groupTitle,
          publishedAt: asString(ep.publishedAt),
          updatedAt: asString(ep.editedAt) ?? asString(ep.publishedAt),
          wordCount: asNumber(ep.totalCharacterCount),
          webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}/episodes/${epId}`,
          requiresAuth,
        });
      }
    }

    if (nodes.length > 0) {
      return nodes;
    }
  }

  // Fallback to DOM TOC links.
  const links = host.htmlSelectAll(html, "a[href*='/episodes/']");
  const seen = new Set<string>();
  const fallback: RemoteTocNode[] = [];
  for (const link of links) {
    const href = link.attrs.href ?? "";
    const match = href.match(/\/works\/(\d+)\/episodes\/(\d+)/);
    if (!match || match[1] !== workId) continue;
    const epId = match[2];
    if (seen.has(epId)) continue;
    seen.add(epId);
    const title = link.text.trim();
    if (!title) continue;
    fallback.push({
      id: epId,
      title,
      isGroup: false,
      webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}/episodes/${epId}`,
    });
  }
  return fallback;
}

export function parseChapterContent(
  html: string,
  workId: string,
  chapterId: string,
): RemoteChapterContent {
  const title =
    host.htmlSelectFirst(html, ".widget-episodeTitle")?.text?.trim() ??
    host.htmlSelectFirst(html, "h1")?.text?.trim() ??
    `Episode ${chapterId}`;
  const groupTitle = host.htmlSelectFirst(html, ".chapterTitle")?.text?.trim();
  const bodyEl =
    host.htmlSelectFirst(html, ".widget-episodeBody") ??
    host.htmlSelectFirst(html, ".js-episode-body");

  const rawBodyHtml = bodyEl?.html ?? "";
  if (!rawBodyHtml.trim()) {
    throw new Error(`Kakuyomu episode body not found for ${workId}/${chapterId}`);
  }

  const cleanedHtml = host.htmlCleanChapter(rawBodyHtml);

  const imageUrls: string[] = [];
  const imgNodes = host.htmlSelectAll(rawBodyHtml, "img");
  for (const img of imgNodes) {
    const src = img.attrs.src ?? img.attrs["data-src"];
    if (!src) continue;
    const resolved = src.startsWith("http")
      ? src
      : src.startsWith("//")
        ? `https:${src}`
        : `${KAKUYOMU_ORIGIN}${src.startsWith("/") ? src : `/${src}`}`;
    if (!imageUrls.includes(resolved)) {
      imageUrls.push(resolved);
    }
  }

  const timeEl = host.htmlSelectFirst(html, "time.widget-episode-datePublished, time[datetime]");
  const publishedAt = timeEl?.attrs?.datetime ?? timeEl?.text?.trim();

  return {
    chapterId,
    title,
    groupTitle: groupTitle && groupTitle.length > 0 ? groupTitle : undefined,
    bodyHtml: cleanedHtml,
    publishedAt,
    updatedAt: publishedAt,
    imageUrls,
  };
}

function extractWorkRefsFromRootQuery(apollo: JsonRecord): unknown[] {
  const rootQuery = asRecord(apollo.ROOT_QUERY);
  if (!rootQuery) return [];
  for (const [key, value] of Object.entries(rootQuery)) {
    if (!key.startsWith("rankedWorks") && !key.startsWith("searchWorks")) continue;
    const connection = asRecord(value);
    if (!connection) continue;
    const nodes = asArray(connection.nodes);
    if (nodes.length > 0) return nodes;
    const edges = asArray(connection.edges)
      .map((edge) => asRecord(edge)?.node)
      .filter((node) => node !== undefined);
    if (edges.length > 0) return edges;
  }
  return [];
}

function parseWorkListFromApollo(apollo: JsonRecord): RemoteWorkSummary[] {
  const works: RemoteWorkSummary[] = [];
  const seen = new Set<string>();

  const appendWork = (rawWork: unknown) => {
    const work = resolveRef(apollo, rawWork);
    if (!work) return;
    const summary = workNodeToSummary(apollo, work);
    if (!summary || seen.has(summary.workId)) return;
    seen.add(summary.workId);
    works.push(summary);
  };

  const orderedRefs = extractWorkRefsFromRootQuery(apollo);
  if (orderedRefs.length > 0) {
    for (const ref of orderedRefs) {
      appendWork(ref);
    }
    if (works.length > 0) return works;
  }

  for (const [key, rawValue] of Object.entries(apollo)) {
    if (!key.startsWith("Work:")) continue;
    appendWork(rawValue);
  }
  return works;
}

const WORK_CARD_SELECTOR = [
  ".widget-antennaList-item",
  ".js-antenna-work-list-item",
  ".js-reading-history",
  "#historyList .history",
  ".widget-work",
  ".widget-workCard",
  ".widget-antennaWork",
  "article",
].join(", ");

const WORK_ID_FROM_HREF_REGEX = /(?:^|\/\/[^/]+)\/works\/(\d+)(?:$|[/?#])/;

function extractWorkIdFromCard(scopeHtml: string, fullCardHtml: string): string | undefined {
  const linkCandidates = [
    host.htmlSelectFirst(scopeHtml, "a.widget-antennaList-workInfo[href*='/works/']"),
    host.htmlSelectFirst(scopeHtml, "a.history-workLink[href*='/works/']"),
    host.htmlSelectFirst(scopeHtml, "a.history-episodeLink[href*='/works/']"),
    host.htmlSelectFirst(scopeHtml, "a.widget-workCard-titleLabel[href*='/works/']"),
    host.htmlSelectFirst(scopeHtml, "a[href*='/works/']"),
  ];
  for (const link of linkCandidates) {
    const href = link?.attrs?.href ?? "";
    const match = href.match(WORK_ID_FROM_HREF_REGEX);
    if (match) return match[1];
  }
  const dataIdEl = host.htmlSelectFirst(fullCardHtml, "[data-antenna-work-id]");
  const dataWorkId = dataIdEl?.attrs?.["data-antenna-work-id"]?.trim();
  if (dataWorkId && /^\d+$/.test(dataWorkId)) {
    return dataWorkId;
  }
  return undefined;
}

function extractTitleFromCard(scopeHtml: string): string | undefined {
  const dedicatedTitle =
    host.htmlSelectFirst(scopeHtml, ".widget-antennaList-title")?.text?.trim() ??
    host.htmlSelectFirst(scopeHtml, ".historyList-workTitle")?.text?.trim() ??
    host.htmlSelectFirst(scopeHtml, "a.widget-workCard-titleLabel")?.text?.trim();
  if (dedicatedTitle) return dedicatedTitle;

  const fallbackLink = host.htmlSelectFirst(scopeHtml, "a[href*='/works/']");
  const linkClass = fallbackLink?.attrs?.class ?? "";
  // Container links wrap title, author, and metadata together; only use text from dedicated title links.
  if (
    fallbackLink &&
    !linkClass.includes("widget-antennaList-workInfo") &&
    !linkClass.includes("widget-antennaList-continueReading") &&
    !linkClass.includes("history-episodeLink")
  ) {
    const text = fallbackLink.text.trim();
    if (text) return text;
  }
  return undefined;
}

function parseWorkListFromDom(html: string): RemoteWorkSummary[] {
  const cards = host.htmlSelectAll(html, WORK_CARD_SELECTOR);
  const results: RemoteWorkSummary[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    // Antenna items embed both default and hidden edit layers; scope extraction to the default layer.
    const scopeHtml =
      host.htmlSelectFirst(card.outerHtml, ".widget-antennaList-itemDefault")?.outerHtml ??
      card.outerHtml;

    const workId = extractWorkIdFromCard(scopeHtml, card.outerHtml);
    if (!workId || seen.has(workId)) continue;

    const title = extractTitleFromCard(scopeHtml);
    if (!title) continue;
    seen.add(workId);

    const authorLink = host.htmlSelectFirst(
      scopeHtml,
      "a.widget-workCard-authorLabel, .widget-antennaList-author a, a[href^='/users/']",
    );
    const authorName =
      authorLink?.text?.trim() ||
      host.htmlSelectFirst(scopeHtml, ".widget-antennaList-author")?.text?.trim() ||
      "不明な作者";
    const authorId = authorLink?.attrs?.href?.match(/\/users\/([^/?#]+)/)?.[1];
    const genre = host.htmlSelectFirst(scopeHtml, ".widget-workCard-genre")?.text?.trim();
    const synopsis =
      host.htmlSelectFirst(scopeHtml, ".widget-workCard-introduction")?.text?.trim() ??
      host.htmlSelectFirst(scopeHtml, ".widget-work-introduction")?.text?.trim();
    const reviewText = host
      .htmlSelectFirst(scopeHtml, ".widget-workCard-reviewPoints")
      ?.text?.trim();
    const statusText = host
      .htmlSelectFirst(scopeHtml, ".widget-workCard-statusLabel")
      ?.text?.trim();

    const metrics: SemanticMetric[] = [];
    if (reviewText) {
      metrics.push({ icon: "star", label: "★", value: reviewText.replace(/^★\s*/, "") });
    }

    const badges: SemanticBadge[] = [];
    const unreadText = host
      .htmlSelectFirst(scopeHtml, ".widget-antennaList-unreadEpisodeCount")
      ?.text?.trim();
    if (unreadText) {
      badges.push({ text: unreadText, tone: "accent" });
    }

    const eventParts = host
      .htmlSelectAll(scopeHtml, ".widget-antennaList-event li")
      .filter((el) => !(el.attrs.class ?? "").includes("widget-antennaList-unreadEpisodeCount"))
      .map((el) => el.text.trim())
      .filter((text) => text.length > 0);
    const historyEpisodeTitle = host
      .htmlSelectFirst(scopeHtml, ".historyList-episodeTitle")
      ?.text?.trim();
    const subtitle =
      historyEpisodeTitle || (eventParts.length > 0 ? eventParts.join(" · ") : undefined);

    const timeEl = host.htmlSelectFirst(scopeHtml, "time[datetime]");
    const updatedAt =
      timeEl?.attrs?.datetime?.trim() ||
      host.htmlSelectFirst(scopeHtml, ".historyList-workShownDate")?.text?.trim() ||
      undefined;

    const tags: string[] = [];
    const seenTags = new Set<string>();
    for (const el of host.htmlSelectAll(
      scopeHtml,
      ".widget-workCard-tags a, a[href^='/tags/'], .widget-antennaList-followingLabels li",
    )) {
      const tag = el.text.trim();
      if (tag && !seenTags.has(tag)) {
        seenTags.add(tag);
        tags.push(tag);
      }
    }

    results.push({
      workId,
      title,
      authorName,
      authorId,
      subtitle,
      synopsis,
      genre,
      status: mapSerialStatus(statusText),
      metrics,
      badges,
      tags,
      updatedAt,
      webUrl: `${KAKUYOMU_ORIGIN}/works/${workId}`,
    });
  }

  return results;
}

function detectHasNextPage(html: string, page: number): boolean {
  if (host.htmlSelectFirst(html, "a[rel='next']")) return true;
  const nextPattern = new RegExp(`(?:[?&])page=${page + 1}(?:[&#]|$)`);
  const pagerNext = host.htmlSelectFirst(
    html,
    ".widget-pagerNext a[href], .widget-pagerOlder a[href]",
  );
  if (pagerNext?.attrs?.href && nextPattern.test(pagerNext.attrs.href)) {
    return true;
  }
  const nextPageLink = host.htmlSelectFirst(html, `a[href*='page=${page + 1}']`);
  return nextPageLink?.attrs?.href ? nextPattern.test(nextPageLink.attrs.href) : false;
}

export function parseWorkListPage(html: string, page: number): PagedResult<RemoteWorkSummary> {
  const domItems = parseWorkListFromDom(html);
  const nextData = extractNextData(html);
  const apollo = extractApolloState(nextData);
  const apolloItems = apollo ? parseWorkListFromApollo(apollo) : [];

  // Preserve page order when DOM cards are present, enriching them with Apollo metadata when available.
  let items: RemoteWorkSummary[];
  if (domItems.length > 0 && apolloItems.length > 0) {
    const byId = new Map(apolloItems.map((item) => [item.workId, item]));
    items = domItems.map((domItem) => byId.get(domItem.workId) ?? domItem);
  } else if (apolloItems.length > 0) {
    items = apolloItems;
  } else {
    items = domItems;
  }

  return {
    items,
    page,
    hasNextPage: detectHasNextPage(html, page),
  };
}

export function parseAuthorProfile(
  html: string,
  authorId: string,
  page: number,
): RemoteAuthorProfile {
  const nextData = extractNextData(html);
  const apollo = extractApolloState(nextData);

  let name = authorId;
  let bio: string | undefined;

  if (apollo) {
    for (const [key, value] of Object.entries(apollo)) {
      if (!key.startsWith("UserAccount:")) continue;
      const user = asRecord(value);
      if (!user) continue;
      const screen = asString(user.name) ?? asString(user.id);
      if (screen === authorId || name === authorId) {
        name = asString(user.activityName) ?? screen ?? authorId;
        bio = asString(user.profile) ?? asString(user.description);
        if (screen === authorId) break;
      }
    }
  }

  if (name === authorId) {
    name =
      host.htmlSelectFirst(html, "h1#user-profile-activityName, h1")?.text?.trim() ?? authorId;
  }
  if (!bio) {
    bio = host.htmlSelectFirst(html, "#user-profile-bio, .profile-description")?.text?.trim();
  }

  const list = parseWorkListPage(html, page);
  return {
    authorId,
    name,
    bio,
    webUrl: `${KAKUYOMU_ORIGIN}/users/${encodeURIComponent(authorId)}`,
    works: list.items,
    hasNextPage: list.hasNextPage,
  };
}

const LOGIN_URL_PATTERN = /\/(?:auth\/)?(?:login|signin|sign_in|signup|register)(?:[/?#]|$)/i;

function extractDomDisplayName(html: string): string | undefined {
  const nameEl = host.htmlSelectFirst(
    html,
    ".header-userMenu-name, #user-profile-activityName, [data-user-name]",
  );
  return nameEl?.text?.trim() || undefined;
}

export function isKakuyomuGuestPage(html: string): boolean {
  const htmlEl = host.htmlSelectFirst(html, "html");
  if (htmlEl) {
    if (htmlEl.attrs["data-is-guest"] === "1") return true;
    const route = htmlEl.attrs["data-route"] ?? "";
    if (route.endsWith(".guest")) return true;
  }
  if (host.htmlSelectFirst(html, ".isGuestUser") !== null) {
    return true;
  }
  const nextData = extractNextData(html);
  if (nextData) {
    const page = asString(nextData.page);
    if (page === "/auth/login" || page === "/-/not_found") return true;
    const pageProps = asRecord(asRecord(nextData.props)?.pageProps);
    const dataLayer = asRecord(pageProps?.__DATA_LAYER__);
    const visitorType = asString(dataLayer?.visitorType)?.toLowerCase();
    if (visitorType === "guest") return true;
  }
  return false;
}

export interface KakuyomuSearchDynamicOptions {
  kw_character: FilterOptionGroup[];
  kw_story: FilterOptionGroup[];
  kw_misc: FilterOptionGroup[];
  contest: FilterOptionGroup[];
  contestCategories: Record<string, FilterOptionGroup[]>;
}

function parseRecommendedKeywordSections(
  apollo: JsonRecord,
  rawSections: unknown,
): FilterOptionGroup[] {
  const groups: FilterOptionGroup[] = [];
  for (const rawRef of asArray(rawSections)) {
    const sec = resolveRef(apollo, rawRef);
    if (!sec) continue;
    const label = asString(sec.name) ?? asString(sec.title);
    if (!label) continue;
    const options: FilterOption[] = [];
    const seen = new Set<string>();
    for (const rawKw of asArray(sec.keywords)) {
      const word =
        typeof rawKw === "string"
          ? rawKw.trim()
          : (() => {
              const kwNode = resolveRef(apollo, rawKw);
              return (
                asString(kwNode?.word) ??
                asString(kwNode?.name) ??
                asString(kwNode?.label) ??
                ""
              );
            })();
      if (!word || seen.has(word)) continue;
      seen.add(word);
      options.push({ value: word, label: word });
    }
    if (options.length > 0) {
      groups.push({ label, options });
    }
  }
  return groups;
}

function parseContestCategoryOptions(
  apollo: JsonRecord,
  rawCategories: unknown,
): FilterOption[] {
  const parsed: Array<{ num: number; label: string }> = [];
  const seen = new Set<number>();
  for (const rawCat of asArray(rawCategories)) {
    const cat = resolveRef(apollo, rawCat);
    if (!cat) continue;
    const num = asNumber(cat.number);
    const label = asString(cat.name) ?? asString(cat.title);
    if (num === undefined || !Number.isInteger(num) || num <= 0 || !label || seen.has(num)) {
      continue;
    }
    seen.add(num);
    parsed.push({ num, label });
  }
  parsed.sort((a, b) => a.num - b.num);
  return parsed.map((item) => ({ value: String(item.num), label: item.label }));
}

function parseContestData(
  apollo: JsonRecord,
  rootQuery: JsonRecord,
): { contest: FilterOptionGroup[]; contestCategories: Record<string, FilterOptionGroup[]> } {
  const options: FilterOption[] = [];
  const contestCategories: Record<string, FilterOptionGroup[]> = {};
  const seen = new Set<string>();

  const appendContest = (rawNode: unknown) => {
    const node = resolveRef(apollo, rawNode);
    if (!node) return;
    const value = asString(node.pathSegment) ?? asString(node.id);
    const label = asString(node.title) ?? asString(node.name);
    if (!value || !label || seen.has(value)) return;
    seen.add(value);
    const categories = parseContestCategoryOptions(apollo, node.categories);
    if (categories.length > 0) {
      contestCategories[value] = [{ label, options: categories }];
      options.push({ value, label, subtitle: `${categories.length}部門` });
    } else {
      options.push({ value, label });
    }
  };

  for (const [key, val] of Object.entries(rootQuery)) {
    if (!key.startsWith("contests")) continue;
    const conn = asRecord(val);
    if (!conn) continue;
    for (const n of asArray(conn.nodes)) appendContest(n);
    for (const edge of asArray(conn.edges)) {
      appendContest(asRecord(edge)?.node);
    }
  }

  if (options.length === 0) {
    for (const [key, val] of Object.entries(apollo)) {
      if (!key.startsWith("Contest:")) continue;
      appendContest(val);
    }
  }

  return {
    contest: options.length > 0 ? [{ label: "コンテスト", options }] : [],
    contestCategories,
  };
}

export function parseSearchDynamicOptions(html: string): KakuyomuSearchDynamicOptions | null {
  const nextData = extractNextData(html);
  const apollo = extractApolloState(nextData);
  const rootQuery = apollo ? asRecord(apollo.ROOT_QUERY) : null;
  if (!apollo || !rootQuery) return null;

  const kw_character = parseRecommendedKeywordSections(
    apollo,
    rootQuery.characterRecommendedKeywordSections,
  );
  const kw_story = parseRecommendedKeywordSections(
    apollo,
    rootQuery.storyRecommendedKeywordSections,
  );
  const kw_misc = parseRecommendedKeywordSections(
    apollo,
    rootQuery.miscRecommendedKeywordSections,
  );
  const { contest, contestCategories } = parseContestData(apollo, rootQuery);

  if (
    kw_character.length === 0 &&
    kw_story.length === 0 &&
    kw_misc.length === 0 &&
    contest.length === 0
  ) {
    return null;
  }

  return { kw_character, kw_story, kw_misc, contest, contestCategories };
}

export function parseAuthStatus(
  html: string,
  finalUrl: string,
  status: number,
): ExtensionAuthStatus {
  if (status < 200 || status >= 400 || LOGIN_URL_PATTERN.test(finalUrl)) {
    return { isLoggedIn: false };
  }
  if (isKakuyomuGuestPage(html)) {
    return { isLoggedIn: false };
  }

  const nextData = extractNextData(html);
  if (nextData) {
    const pageProps = asRecord(asRecord(nextData.props)?.pageProps);
    const apollo = extractApolloState(nextData);
    const rootQuery = apollo ? asRecord(apollo.ROOT_QUERY) : null;
    const visitorNode = apollo && rootQuery ? resolveRef(apollo, rootQuery.visitor) : null;
    const accountNode =
      (apollo && visitorNode
        ? resolveRef(apollo, visitorNode.userAccount ?? visitorNode.account ?? visitorNode.user)
        : null) ?? visitorNode;

    if (accountNode) {
      const displayName =
        asString(accountNode.activityName) ??
        asString(accountNode.displayName) ??
        asString(accountNode.screenName) ??
        asString(accountNode.name);
      const userId = asString(accountNode.name) ?? asString(accountNode.id);
      return {
        isLoggedIn: true,
        displayName,
        userId,
      };
    }

    const dataLayer = asRecord(pageProps?.__DATA_LAYER__);
    const visitorType = asString(dataLayer?.visitorType)?.toLowerCase();
    if (visitorType && visitorType !== "guest") {
      return {
        isLoggedIn: true,
        displayName: extractDomDisplayName(html),
      };
    }

    return { isLoggedIn: false };
  }

  const htmlEl = host.htmlSelectFirst(html, "html");
  const domName = extractDomDisplayName(html);
  if (htmlEl?.attrs?.["data-is-guest"] === "0" || domName) {
    return {
      isLoggedIn: true,
      displayName: domName,
    };
  }

  return { isLoggedIn: false };
}
