import manifestJson from "../manifest.json";
import {
  defineExtension,
  host,
  type ExtensionAuthStatus,
  type ExtensionCapabilities,
  type ExtensionManifest,
  type ExtensionPlugin,
  type FeedRequest,
  type FilterFieldSpec,
  type MatchedTarget,
  type PagedResult,
  type RemoteAuthorProfile,
  type RemoteChapterContent,
  type RemoteTocNode,
  type RemoteWorkDetail,
  type RemoteWorkSummary,
  type SearchRequest,
} from "../../../sdk/src/index";
import {
  ORIGIN,
  parseAuthStatus,
  parseAuthorProfile,
  parseChapterContent,
  parseToc,
  parseWorkDetail,
  parseWorkListPage,
} from "./parser";

const DEFAULT_HEADERS: Record<string, string> = {
  "Accept-Language": "en-US,en;q=0.9",
};

const POPULAR_FILTERS: FilterFieldSpec[] = [
  {
    type: "select",
    key: "period",
    label: "Period",
    options: [
      { value: "daily", label: "Daily" },
      { value: "weekly", label: "Weekly" },
      { value: "all", label: "All Time" },
    ],
    defaultValue: "weekly",
    role: "sort",
    placement: "bar",
  },
  {
    type: "select",
    key: "genre",
    label: "Genre",
    options: [
      { value: "all", label: "All" },
      { value: "fantasy", label: "Fantasy" },
      { value: "scifi", label: "Sci-Fi" },
      { value: "mystery", label: "Mystery" },
    ],
    defaultValue: "all",
    role: "filter",
    placement: "bar",
  },
];

const SEARCH_FILTERS: FilterFieldSpec[] = [
  {
    type: "select",
    key: "order",
    label: "Sort",
    options: [
      { value: "popular", label: "Popular" },
      { value: "updated", label: "Recently Updated" },
      { value: "newest", label: "Newest" },
    ],
    defaultValue: "popular",
    role: "sort",
    placement: "bar",
  },
  {
    type: "select",
    key: "status",
    label: "Status",
    options: [
      { value: "all", label: "All" },
      { value: "ongoing", label: "Ongoing" },
      { value: "completed", label: "Completed" },
    ],
    defaultValue: "all",
    role: "filter",
    placement: "sheet",
  },
  {
    type: "text",
    key: "tag",
    label: "Tag",
    placeholder: "e.g. fantasy",
    placement: "sheet",
  },
];

function buildQuery(params: Record<string, string | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value.length > 0) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

async function fetchHtml(url: string): Promise<string> {
  const response = await host.fetch({
    url,
    method: "GET",
    headers: DEFAULT_HEADERS,
  });
  if (response.status >= 400) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  return response.body;
}

const examplePlugin: ExtensionPlugin = {
  manifest: manifestJson as ExtensionManifest,

  matchUrl(url: string): MatchedTarget | null {
    const trimmed = url.trim();
    const chapterMatch = trimmed.match(
      /^https?:\/\/(?:www\.)?example\.com\/works\/([^/?#]+)\/chapters\/([^/?#]+)/i,
    );
    if (chapterMatch) {
      return {
        type: "episode",
        workId: decodeURIComponent(chapterMatch[1]),
        chapterId: decodeURIComponent(chapterMatch[2]),
      };
    }

    const workMatch = trimmed.match(/^https?:\/\/(?:www\.)?example\.com\/works\/([^/?#]+)/i);
    if (workMatch) {
      return {
        type: "work",
        workId: decodeURIComponent(workMatch[1]),
      };
    }

    const authorMatch = trimmed.match(/^https?:\/\/(?:www\.)?example\.com\/authors\/([^/?#]+)/i);
    if (authorMatch) {
      return {
        type: "author",
        authorId: decodeURIComponent(authorMatch[1]),
      };
    }

    return null;
  },

  getCapabilities(): ExtensionCapabilities {
    return {
      feeds: [
        { id: "popular", label: "Popular", filters: POPULAR_FILTERS },
        { id: "latest", label: "Latest", filters: [] },
      ],
      searchFilters: SEARCH_FILTERS,
      supportsSearch: true,
      supportsAuthorPage: true,
      supportsChapterPreview: true,
      // Optional: remove `auth`, `checkAuthStatus`, and `getUserCollection` if the site has no login.
      auth: {
        loginUrl: `${ORIGIN}/login`,
        cookieDomains: ["example.com"],
        requiredCookieNames: [],
        collections: [{ id: "bookmarks", label: "Bookmarks" }],
      },
    };
  },

  async getFeed(request: FeedRequest): Promise<PagedResult<RemoteWorkSummary>> {
    const page = Math.max(1, request.page || 1);
    if (request.feedId === "latest") {
      const html = await fetchHtml(`${ORIGIN}/latest${buildQuery({ page: page > 1 ? String(page) : undefined })}`);
      return parseWorkListPage(html, page);
    }

    const select = request.filters?.select ?? {};
    const period = select.period || "weekly";
    const genre = select.genre && select.genre !== "all" ? select.genre : undefined;
    const url = `${ORIGIN}/rankings/${encodeURIComponent(period)}${buildQuery({
      genre,
      page: page > 1 ? String(page) : undefined,
    })}`;
    const html = await fetchHtml(url);
    return parseWorkListPage(html, page);
  },

  async search(request: SearchRequest): Promise<PagedResult<RemoteWorkSummary>> {
    const page = Math.max(1, request.page || 1);
    const select = request.filters?.select ?? {};
    const text = request.filters?.text ?? {};
    const status = select.status && select.status !== "all" ? select.status : undefined;
    const order = select.order && select.order !== "popular" ? select.order : undefined;
    const tag = text.tag?.trim() || undefined;

    const url = `${ORIGIN}/search${buildQuery({
      q: request.query.trim() || undefined,
      order,
      status,
      tag,
      page: page > 1 ? String(page) : undefined,
    })}`;
    const html = await fetchHtml(url);
    return parseWorkListPage(html, page);
  },

  async getAuthor(authorId: string, page: number): Promise<RemoteAuthorProfile> {
    const safePage = Math.max(1, page || 1);
    const url = `${ORIGIN}/authors/${encodeURIComponent(authorId)}${buildQuery({
      page: safePage > 1 ? String(safePage) : undefined,
    })}`;
    const html = await fetchHtml(url);
    return parseAuthorProfile(html, authorId, safePage);
  },

  async getWorkDetail(workId: string): Promise<RemoteWorkDetail> {
    const html = await fetchHtml(`${ORIGIN}/works/${encodeURIComponent(workId)}`);
    return parseWorkDetail(html, workId);
  },

  async getToc(workId: string, page: number): Promise<PagedResult<RemoteTocNode>> {
    const safePage = Math.max(1, page || 1);
    if (safePage > 1) {
      return { items: [], page: safePage, hasNextPage: false };
    }
    const html = await fetchHtml(`${ORIGIN}/works/${encodeURIComponent(workId)}`);
    return { items: parseToc(html, workId), page: 1, hasNextPage: false };
  },

  async getChapterContent(workId: string, chapterId: string): Promise<RemoteChapterContent> {
    const url = `${ORIGIN}/works/${encodeURIComponent(workId)}/chapters/${encodeURIComponent(chapterId)}`;
    const html = await fetchHtml(url);
    return parseChapterContent(html, workId, chapterId);
  },

  async checkAuthStatus(): Promise<ExtensionAuthStatus> {
    const response = await host.fetch({
      url: `${ORIGIN}/account`,
      method: "GET",
      headers: DEFAULT_HEADERS,
    });
    return parseAuthStatus(response.body, response.finalUrl, response.status);
  },

  async getUserCollection(
    collectionId: string,
    page: number,
  ): Promise<PagedResult<RemoteWorkSummary>> {
    const safePage = Math.max(1, page || 1);
    const url = `${ORIGIN}/account/${encodeURIComponent(collectionId)}${buildQuery({
      page: safePage > 1 ? String(safePage) : undefined,
    })}`;
    const response = await host.fetch({
      url,
      method: "GET",
      headers: DEFAULT_HEADERS,
    });
    if (!parseAuthStatus(response.body, response.finalUrl, response.status).isLoggedIn) {
      throw new Error("AUTH_REQUIRED");
    }
    return parseWorkListPage(response.body, safePage);
  },
};

export default defineExtension(examplePlugin);
