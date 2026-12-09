import { beforeEach, describe, expect, test } from "bun:test";
import type { HostHttpRequest, HostHttpResponse, HtmlElementSnapshot } from "../../../sdk/src/index";
import kakuyomu from "./index";

const SAMPLE_WORK_ID = "16818093081234567890";

const SAMPLE_NEXT_DATA = {
  props: {
    pageProps: {
      __APOLLO_STATE__: {
        [`Work:${SAMPLE_WORK_ID}`]: {
          __typename: "Work",
          id: SAMPLE_WORK_ID,
          title: "星降る図書館の記憶",
          catchphrase: "失われた物語を紡ぐ旅",
          introduction: "古い図書館の地下で見つけた一冊の本から始まる物語。",
          genre: "FANTASY",
          serialStatus: "RUNNING",
          totalReviewPoint: 15420,
          totalFollowers: 8230,
          publicEpisodeCount: 2,
          totalCharacterCount: 6420,
          isCruel: true,
          isViolent: false,
          isSexual: false,
          tagLabels: ["異世界", "図書館", "ダークファンタジー"],
          publishedAt: "2026-01-10T00:00:00Z",
          lastEpisodePublishedAt: "2026-03-01T12:00:00Z",
          author: { __ref: "UserAccount:star_author" },
          enteredContests: [{ __ref: "Contest:kaku10" }],
          tableOfContentsV2: [{ __ref: "TableOfContentsChapter:ch1" }],
        },
        "UserAccount:star_author": {
          __typename: "UserAccount",
          id: "star_author",
          name: "star_author",
          activityName: "星野アカリ",
          profile: "ファンタジー小説を書いています。",
        },
        "Contest:kaku10": {
          __typename: "Contest",
          id: "kaku10",
          title: "カクヨムコン10",
        },
        "TableOfContentsChapter:ch1": {
          __typename: "TableOfContentsChapter",
          id: "ch1",
          chapter: { __ref: "Chapter:c1" },
          episodeUnions: [
            { __ref: "Episode:1001" },
            { __ref: "Episode:1002" },
          ],
        },
        "Chapter:c1": {
          __typename: "Chapter",
          id: "c1",
          title: "第一章 始まりの書庫",
        },
        "Episode:1001": {
          __typename: "Episode",
          id: "1001",
          title: "第一話 扉の向こう",
          publishedAt: "2026-01-10T00:00:00Z",
          totalCharacterCount: 3100,
        },
        "Episode:1002": {
          __typename: "Episode",
          id: "1002",
          title: "第二話 銀の栞",
          publishedAt: "2026-03-01T12:00:00Z",
          totalCharacterCount: 3320,
        },
      },
    },
  },
};

const SAMPLE_WORK_HTML = `<!doctype html>
<html>
  <body>
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(SAMPLE_NEXT_DATA)}</script>
  </body>
</html>`;

const SAMPLE_EPISODE_HTML = `<!doctype html>
<html>
  <body>
    <p class="chapterTitle">第一章 始まりの書庫</p>
    <p class="widget-episodeTitle">第一話 扉の向こう</p>
    <time class="widget-episode-datePublished" datetime="2026-01-10T00:00:00Z">2026年1月10日</time>
    <div class="widget-episodeBody">
      <p id="p1">　彼女は<ruby><rb>書庫</rb><rp>（</rp><rt>しょこ</rt><rp>）</rp></ruby>の奥へ進んだ。</p>
      <p id="p2">　それは<em class="emphasisDots"><span>決</span><span>し</span><span>て</span></em>忘れてはならない言葉だった。</p>
    </div>
  </body>
</html>`;

interface SimpleNode {
  tag: string;
  attrs: Record<string, string>;
  innerHtml: string;
  outerHtml: string;
  text: string;
  children: SimpleNode[];
  parent: SimpleNode | null;
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of rawAttrs.matchAll(/([a-zA-Z0-9_:-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g)) {
    attrs[match[1]] = match[2] ?? match[3] ?? "";
  }
  return attrs;
}

function parseSimpleDom(html: string): SimpleNode[] {
  const roots: SimpleNode[] = [];
  const stack: Array<{ node: SimpleNode; start: number; contentStart: number }> = [];
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g;

  for (const match of html.matchAll(tagRegex)) {
    const full = match[0];
    const index = match.index ?? 0;
    const isClose = full.startsWith("</");
    const tag = match[1].toLowerCase();
    const rawAttrs = match[2] ?? "";
    const isSelfClose = match[3] === "/" || VOID_TAGS.has(tag);

    if (isClose) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].node.tag === tag) {
          const popped = stack.splice(i)[0];
          popped.node.innerHtml = html.slice(popped.contentStart, index);
          popped.node.outerHtml = html.slice(popped.start, index + full.length);
          popped.node.text =
            tag === "script" || tag === "style"
              ? popped.node.innerHtml
              : stripHtmlTags(popped.node.innerHtml);
          break;
        }
      }
      continue;
    }

    const parent = stack.length > 0 ? stack[stack.length - 1].node : null;
    const node: SimpleNode = {
      tag,
      attrs: parseAttributes(rawAttrs),
      innerHtml: "",
      outerHtml: full,
      text: "",
      children: [],
      parent,
    };
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
    if (!isSelfClose) {
      stack.push({ node, start: index, contentStart: index + full.length });
    }
  }

  for (const open of stack) {
    open.node.innerHtml = html.slice(open.contentStart);
    open.node.outerHtml = html.slice(open.start);
    open.node.text =
      open.node.tag === "script" || open.node.tag === "style"
        ? open.node.innerHtml
        : stripHtmlTags(open.node.innerHtml);
  }

  return roots;
}

function matchesSimplePart(node: SimpleNode, part: string): boolean {
  let rest = part.trim();
  if (!rest) return false;

  const attrMatches = [...rest.matchAll(/\[([a-zA-Z0-9_-]+)(?:(\^|\*)?=(?:'([^']*)'|"([^"]*)"))?\]/g)];
  rest = rest.replace(/\[[^\]]+\]/g, "");

  const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    if (node.attrs.id !== idMatch[1]) return false;
    rest = rest.replace(idMatch[0], "");
  }

  const classes = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, "");

  const tag = rest.trim().toLowerCase();
  if (tag && node.tag !== tag) return false;

  const nodeClasses = (node.attrs.class ?? "").split(/\s+/).filter(Boolean);
  for (const cls of classes) {
    if (!nodeClasses.includes(cls)) return false;
  }

  for (const am of attrMatches) {
    const attrName = am[1];
    const op = am[2];
    const expected = am[3] ?? am[4];
    const actual = node.attrs[attrName];
    if (actual === undefined) return false;
    if (expected !== undefined) {
      if (op === "^" && !actual.startsWith(expected)) return false;
      if (op === "*" && !actual.includes(expected)) return false;
      if (!op && actual !== expected) return false;
    }
  }
  return true;
}

function matchesCompoundSelector(node: SimpleNode, selector: string): boolean {
  const parts = selector.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;
  if (!matchesSimplePart(node, parts[parts.length - 1])) return false;

  let cursor = node.parent;
  for (let i = parts.length - 2; i >= 0; i--) {
    let matched = false;
    while (cursor) {
      if (matchesSimplePart(cursor, parts[i])) {
        matched = true;
        cursor = cursor.parent;
        break;
      }
      cursor = cursor.parent;
    }
    if (!matched) return false;
  }
  return true;
}

function toSnapshot(node: SimpleNode): HtmlElementSnapshot {
  return {
    tag: node.tag,
    text: node.text,
    html: node.innerHtml,
    outerHtml: node.outerHtml,
    attrs: node.attrs,
  };
}

function mockHtmlSelectAll(html: string, selector: string): HtmlElementSnapshot[] {
  const branches = selector.split(",").map((s) => s.trim()).filter(Boolean);
  const roots = parseSimpleDom(html);
  const matched: HtmlElementSnapshot[] = [];

  const visit = (nodes: SimpleNode[]) => {
    for (const node of nodes) {
      if (branches.some((branch) => matchesCompoundSelector(node, branch))) {
        matched.push(toSnapshot(node));
      }
      visit(node.children);
    }
  };
  visit(roots);
  return matched;
}

function mockHtmlSelectFirst(html: string, selector: string): HtmlElementSnapshot | null {
  return mockHtmlSelectAll(html, selector)[0] ?? null;
}

let lastFetchedUrl = "";
let customFetchHandler: ((req: HostHttpRequest) => HostHttpResponse) | null = null;

beforeEach(() => {
  lastFetchedUrl = "";
  customFetchHandler = null;
  globalThis.__aperireBridge = {
    async fetch(requestJson: string): Promise<string> {
      const req = JSON.parse(requestJson) as HostHttpRequest;
      lastFetchedUrl = req.url;
      if (customFetchHandler) {
        return JSON.stringify(customFetchHandler(req));
      }
      let body = SAMPLE_WORK_HTML;
      if (req.url.includes("/episodes/")) {
        body = SAMPLE_EPISODE_HTML;
      }
      const res: HostHttpResponse = {
        status: 200,
        finalUrl: req.url,
        body,
        headers: {},
      };
      return JSON.stringify(res);
    },
    htmlSelectFirst: (html: string, selector: string) =>
      JSON.stringify(mockHtmlSelectFirst(html, selector)),
    htmlSelectAll: (html: string, selector: string) =>
      JSON.stringify(mockHtmlSelectAll(html, selector)),
    htmlCleanChapter: (html: string) => html.trim(),
    storageGet: () => null,
    storageSet: () => {},
    log: () => {},
  };
});

describe("Kakuyomu extension", () => {
  test("matches work, episode, and author URLs", () => {
    expect(kakuyomu.matchUrl(`https://kakuyomu.jp/works/${SAMPLE_WORK_ID}`)).toEqual({
      type: "work",
      workId: SAMPLE_WORK_ID,
    });
    expect(
      kakuyomu.matchUrl(`https://kakuyomu.jp/works/${SAMPLE_WORK_ID}/episodes/1001?foo=bar`),
    ).toEqual({
      type: "episode",
      workId: SAMPLE_WORK_ID,
      chapterId: "1001",
    });
    expect(kakuyomu.matchUrl("https://kakuyomu.jp/users/star_author/works")).toEqual({
      type: "author",
      authorId: "star_author",
    });
    expect(kakuyomu.matchUrl("https://example.com/works/123")).toBeNull();
  });

  test("declares schema-driven capabilities without hardcoded UI", () => {
    const caps = kakuyomu.getCapabilities();
    expect(caps.feeds.map((f) => f.id)).toEqual(["rankings", "recent"]);
    expect(caps.supportsSearch).toBe(true);
    expect(caps.supportsAuthorPage).toBe(true);
    expect(caps.auth?.loginUrl).toBe("https://kakuyomu.jp/auth/login");
    expect(caps.auth?.requiredCookieNames).toEqual([]);
    expect(caps.auth?.collections.map((c) => c.id)).toEqual(["following", "history"]);
  });

  test("checkAuthStatus fails closed for guest pages, login redirects, and unknown HTML", async () => {
    // 1. Redirect to /auth/login
    customFetchHandler = () => ({
      status: 200,
      finalUrl: "https://kakuyomu.jp/auth/login?location=%2Fsettings",
      body: "<html><body>Login</body></html>",
      headers: {},
    });
    expect(await kakuyomu.checkAuthStatus!()).toEqual({ isLoggedIn: false });
    expect(lastFetchedUrl).toBe("https://kakuyomu.jp/settings");

    // 2. HTTP 200 guest page with data-is-guest="1"
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: `<html lang="ja" data-route="public:my:dashboard.guest" data-is-guest="1"><body>Guest</body></html>`,
      headers: {},
    });
    expect(await kakuyomu.checkAuthStatus!()).toEqual({ isLoggedIn: false });

    // 3. HTTP 200 Next.js page with guest visitorType & null visitor
    const guestNextData = {
      page: "/settings",
      props: {
        pageProps: {
          __DATA_LAYER__: { visitorType: "guest" },
          __APOLLO_STATE__: { ROOT_QUERY: { visitor: null } },
        },
      },
    };
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: `<html><body><script id="__NEXT_DATA__">${JSON.stringify(guestNextData)}</script></body></html>`,
      headers: {},
    });
    expect(await kakuyomu.checkAuthStatus!()).toEqual({ isLoggedIn: false });

    // 4. Plain HTTP 200 HTML with no positive user identity
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: "<html><body>Maintenance</body></html>",
      headers: {},
    });
    expect(await kakuyomu.checkAuthStatus!()).toEqual({ isLoggedIn: false });
  });

  test("checkAuthStatus extracts authenticated identity from __NEXT_DATA__ visitor", async () => {
    const authedNextData = {
      page: "/settings",
      props: {
        pageProps: {
          __DATA_LAYER__: { visitorType: "member" },
          __APOLLO_STATE__: {
            ROOT_QUERY: { visitor: { __ref: "Visitor:1" } },
            "Visitor:1": { userAccount: { __ref: "UserAccount:star_author" } },
            "UserAccount:star_author": {
              id: "star_author",
              name: "star_author",
              activityName: "星野アカリ",
            },
          },
        },
      },
    };
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: `<html><body><script id="__NEXT_DATA__">${JSON.stringify(authedNextData)}</script></body></html>`,
      headers: {},
    });

    expect(await kakuyomu.checkAuthStatus!()).toEqual({
      isLoggedIn: true,
      displayName: "星野アカリ",
      userId: "star_author",
    });
  });

  test("getUserCollection rejects guest pages and uses reading_histories path", async () => {
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: `<html lang="ja" data-route="public:my:antenna:reading_histories.guest" data-is-guest="1"><body></body></html>`,
      headers: {},
    });

    await expect(kakuyomu.getUserCollection!("history", 1)).rejects.toThrow("AUTH_REQUIRED");
    expect(lastFetchedUrl).toBe("https://kakuyomu.jp/my/antenna/reading_histories");
  });

  test("getUserCollection parses following works from /my/antenna/works/all antenna DOM", async () => {
    const followingHtml = `<!DOCTYPE html>
<html lang="ja" data-route="public:my:antenna:works" data-is-guest="0">
  <body id="page-my-antenna-works" class="wrapper-antenna isTouch">
    <main>
      <ul class="widget-antennaList js-antenna-work-list">
        <li class="widget-antennaList-item js-antenna-work-list-item isUnread">
          <div class="widget-antennaList-itemInner widget-antennaList-itemDefault">
            <a class="widget-antennaList-workInfo" href="/works/16818093081111111111">
              <div class="widget-antennaList-workInfoDetail">
                <p class="widget-antennaList-title">月夜の錬金術師</p>
                <p class="widget-antennaList-author">白銀ユウ</p>
                <ul class="widget-antennaList-event">
                  <li class="widget-antennaList-unreadEpisodeCount">未読<b>3</b>話</li>
                  <li><time datetime="2026-12-08T10:00:00Z">2026年12月8日</time>更新</li>
                </ul>
                <ul class="widget-antennaList-followingLabels">
                  <li>お気に入り</li>
                  <li>通勤用</li>
                </ul>
              </div>
            </a>
            <a class="widget-antennaList-continueReading" href="/works/16818093081111111111/episodes/9001">
              <span>続きを読む</span>
            </a>
          </div>
          <div class="widget-antennaList-itemInner widget-antennaList-itemEdit isHidden">
            <input type="checkbox" class="js-antenna-work-list-item-checkbox" data-antenna-work-id="16818093081111111111" />
            <p class="widget-antennaList-title">月夜の錬金術師</p>
            <ul class="widget-antennaList-followingLabels"><li>お気に入り</li></ul>
          </div>
        </li>
        <li class="widget-antennaList-item js-antenna-work-list-item">
          <div class="widget-antennaList-itemInner widget-antennaList-itemDefault">
            <a class="widget-antennaList-workInfo" href="/works/16818093082222222222">
              <div class="widget-antennaList-workInfoDetail">
                <p class="widget-antennaList-title">星屑の記録係</p>
                <p class="widget-antennaList-author"><a href="/users/hoshikuzu_writer">星屑太郎</a></p>
                <ul class="widget-antennaList-event">
                  <li>完結済</li>
                </ul>
              </div>
            </a>
          </div>
        </li>
      </ul>
      <div class="widget-pager js-antenna-works-pager">
        <p class="widget-pagerNext">
          <a href="/my/antenna/works/all?page=2">次へ</a>
        </p>
      </div>
    </main>
  </body>
</html>`;

    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: followingHtml,
      headers: {},
    });

    const page1 = await kakuyomu.getUserCollection!("following", 1);
    expect(lastFetchedUrl).toBe("https://kakuyomu.jp/my/antenna/works/all");
    expect(page1.hasNextPage).toBe(true);
    expect(page1.items).toHaveLength(2);
    expect(page1.items[0]).toMatchObject({
      workId: "16818093081111111111",
      title: "月夜の錬金術師",
      authorName: "白銀ユウ",
      subtitle: "2026年12月8日 更新",
      updatedAt: "2026-12-08T10:00:00Z",
      badges: [{ text: "未読 3 話", tone: "accent" }],
      tags: ["お気に入り", "通勤用"],
      webUrl: "https://kakuyomu.jp/works/16818093081111111111",
    });
    expect(page1.items[1]).toMatchObject({
      workId: "16818093082222222222",
      title: "星屑の記録係",
      authorName: "星屑太郎",
      authorId: "hoshikuzu_writer",
      subtitle: "完結済",
    });

    await kakuyomu.getUserCollection!("following", 2);
    expect(lastFetchedUrl).toBe("https://kakuyomu.jp/my/antenna/works/all?page=2");
  });

  test("getUserCollection parses reading histories from /my/antenna/reading_histories DOM", async () => {
    const historyHtml = `<!DOCTYPE html>
<html lang="ja" data-route="public:my:antenna:reading_histories" data-is-guest="0">
  <body id="page-my-antenna-readingHistories" class="wrapper-antenna isTouch">
    <main class="js-reading-histories-container">
      <ul class="widget-antennaList">
        <li class="widget-antennaList-item js-reading-history">
          <div class="widget-antennaList-itemInner widget-antennaList-itemDefault">
            <a class="widget-antennaList-workInfo" href="/works/16818093083333333333/episodes/55555">
              <div class="widget-antennaList-workInfoDetail">
                <p class="widget-antennaList-title">蒼穹の図書館司書</p>
                <p class="widget-antennaList-author">蒼井ミナ</p>
                <ul class="widget-antennaList-event">
                  <li>第12話 静かな夜明け</li>
                  <li><time datetime="2026-12-08T12:30:00Z">2時間前</time></li>
                </ul>
              </div>
            </a>
            <a class="widget-antennaList-continueReading" href="/works/16818093083333333333/episodes/55555">
              <span>続きを読む</span>
            </a>
          </div>
        </li>
      </ul>
    </main>
  </body>
</html>`;

    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: historyHtml,
      headers: {},
    });

    const result = await kakuyomu.getUserCollection!("history", 1);
    expect(lastFetchedUrl).toBe("https://kakuyomu.jp/my/antenna/reading_histories");
    expect(result.hasNextPage).toBe(false);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      workId: "16818093083333333333",
      title: "蒼穹の図書館司書",
      authorName: "蒼井ミナ",
      subtitle: "第12話 静かな夜明け · 2時間前",
      updatedAt: "2026-12-08T12:30:00Z",
      webUrl: "https://kakuyomu.jp/works/16818093083333333333",
    });
  });

  test("parses work detail and multi-level TOC from __NEXT_DATA__", async () => {
    const detail = await kakuyomu.getWorkDetail(SAMPLE_WORK_ID);
    expect(detail.title).toBe("星降る図書館の記憶");
    expect(detail.authorName).toBe("星野アカリ");
    expect(detail.authorId).toBe("star_author");
    expect(detail.genre).toBe("異世界ファンタジー");
    expect(detail.writingMode).toBe("vertical-rl");
    expect(detail.badges.some((b) => b.tone === "warning" && b.text === "残酷描写有り")).toBe(true);
    expect(detail.badges.some((b) => b.tone === "award" && b.text === "カクヨムコン10")).toBe(true);
    expect(detail.tags.map((t) => t.label)).toEqual(["異世界", "図書館", "ダークファンタジー"]);

    const tocPage = await kakuyomu.getToc(SAMPLE_WORK_ID, 1);
    expect(tocPage.page).toBe(1);
    expect(tocPage.hasNextPage).toBe(false);
    expect(tocPage.items).toHaveLength(3);
    expect(tocPage.items[0]).toMatchObject({ isGroup: true, title: "第一章 始まりの書庫" });
    expect(tocPage.items[1]).toMatchObject({ id: "1001", isGroup: false, groupTitle: "第一章 始まりの書庫" });
    expect(tocPage.items[2]).toMatchObject({ id: "1002", isGroup: false, wordCount: 3320 });
  });

  test("extracts chapter body preserving ruby and emphasisDots", async () => {
    const chapter = await kakuyomu.getChapterContent(SAMPLE_WORK_ID, "1001");
    expect(chapter.title).toBe("第一話 扉の向こう");
    expect(chapter.groupTitle).toBe("第一章 始まりの書庫");
    expect(chapter.bodyHtml).toContain("<ruby><rb>書庫</rb>");
    expect(chapter.bodyHtml).toContain('class="emphasisDots"');
  });

  test("builds ranking & search URLs and dispatches through __aperireDispatch", async () => {
    await kakuyomu.getFeed({
      feedId: "rankings",
      page: 2,
      filters: { select: { genre: "fantasy", period: "daily", status: "completed" } },
    });
    expect(lastFetchedUrl).toBe(
      "https://kakuyomu.jp/rankings/fantasy/daily?page=2&work_status=completed",
    );

    await kakuyomu.search({
      query: "図書館",
      page: 1,
      filters: {
        select: {
          order: "POPULAR",
          status: "COMPLETED",
          contest: "kakuyomu-web-novel-10",
          contest_category: "2",
        },
        include: {
          genres: ["FANTASY", "MYSTERY"],
          kw_character: ["女主人公"],
          conditions: ["HAS_PUBLICATION"],
        },
        exclude: {
          kw_story: ["デスゲーム"],
          conditions: ["CRUEL", "VIOLENT"],
        },
        text: { exclude_q: "ハーレム" },
        range: {
          char_count: { min: 50000, max: 200000 },
          review_point: { preset: "100-" },
        },
        dateRange: {
          published_date: { preset: "1months" },
          updated_date: { start: "2026-01-01", end: "2026-03-01" },
        },
      },
    });
    const parsedUrl = new URL(lastFetchedUrl);
    expect(parsedUrl.pathname).toBe("/search");
    expect(parsedUrl.searchParams.get("q")).toBe("図書館 女主人公");
    expect(parsedUrl.searchParams.get("ex_q")).toBe("ハーレム デスゲーム");
    expect(parsedUrl.searchParams.get("order")).toBe("POPULAR");
    expect(parsedUrl.searchParams.get("genre_name")).toBe("FANTASY,MYSTERY");
    expect(parsedUrl.searchParams.get("serial_status")).toBe("COMPLETED");
    expect(parsedUrl.searchParams.get("inclusion_conditions")).toBe("HAS_PUBLICATION");
    expect(parsedUrl.searchParams.get("exclusion_conditions")).toBe("CRUEL,VIOLENT");
    expect(parsedUrl.searchParams.get("total_character_count_range")).toBe("custom");
    expect(parsedUrl.searchParams.get("total_character_count_min")).toBe("50000");
    expect(parsedUrl.searchParams.get("total_character_count_max")).toBe("200000");
    expect(parsedUrl.searchParams.get("total_review_point_range")).toBe("100-");
    expect(parsedUrl.searchParams.get("published_date_range")).toBe("1months");
    expect(parsedUrl.searchParams.get("last_episode_published_date_range")).toBe("custom");
    expect(parsedUrl.searchParams.get("last_episode_published_date_start")).toBe("2026-01-01");
    expect(parsedUrl.searchParams.get("last_episode_published_date_end")).toBe("2026-03-01");
    expect(parsedUrl.searchParams.get("contest_path_segment")).toBe("kakuyomu-web-novel-10");
    expect(parsedUrl.searchParams.get("contest_category_number")).toBe("2");

    // Orphan contest_category without contest must not be sent.
    await kakuyomu.search({
      query: "図書館",
      page: 1,
      filters: { select: { contest_category: "2" } },
    });
    const orphanUrl = new URL(lastFetchedUrl);
    expect(orphanUrl.searchParams.get("contest_path_segment")).toBeNull();
    expect(orphanUrl.searchParams.get("contest_category_number")).toBeNull();

    // Single tag with leading '#' routes directly to /tags/{tag}.
    await kakuyomu.search({
      query: "",
      page: 1,
      filters: { text: { tag: "#異世界転生" } },
    });
    expect(lastFetchedUrl).toBe(
      `https://kakuyomu.jp/tags/${encodeURIComponent("異世界転生")}`,
    );

    // Multi-tag input splits whitespace/fullwidth-space/comma and deduplicates.
    await kakuyomu.search({
      query: "",
      page: 1,
      filters: { text: { tag: "#異世界転生　チート, 異世界転生" } },
    });
    const multiTagUrl = new URL(lastFetchedUrl);
    expect(multiTagUrl.pathname).toBe("/search");
    expect(multiTagUrl.searchParams.get("q")).toBe("#異世界転生 #チート");

    const dispatched = await globalThis.__aperireDispatch!(
      "matchUrl",
      JSON.stringify({ url: `https://kakuyomu.jp/works/${SAMPLE_WORK_ID}` }),
    );
    expect(JSON.parse(dispatched)).toEqual({ type: "work", workId: SAMPLE_WORK_ID });
  });

  test("exposes bar-only ranking filters, grouped search conditions, and cascading contest categories", async () => {
    const caps = kakuyomu.getCapabilities();
    const ranking = caps.feeds.find((f) => f.id === "rankings")!;
    expect(ranking.filters.every((f) => f.placement === "bar")).toBe(true);
    expect(ranking.filters[0].role).toBe("sort");
    expect(caps.searchFilterGroups?.map((g) => g.id)).toEqual(["core", "keywords", "detail"]);

    const statusField = caps.searchFilters.find((f) => f.key === "status");
    expect(statusField?.placement).toBe("both");

    const conditionsField = caps.searchFilters.find((f) => f.key === "conditions");
    expect(conditionsField?.type).toBe("multi");
    if (conditionsField?.type === "multi") {
      expect(conditionsField.optionGroups?.map((g) => g.label)).toEqual([
        "描写・内容",
        "作品特徴",
        "マイ記録（要ログイン）",
      ]);
    }

    const contestCategoryField = caps.searchFilters.find((f) => f.key === "contest_category");
    expect(contestCategoryField).toMatchObject({
      type: "select",
      dynamicOptions: true,
      dependsOn: ["contest"],
    });

    const searchPageData = {
      props: {
        pageProps: {
          __APOLLO_STATE__: {
            ROOT_QUERY: {
              characterRecommendedKeywordSections: [{ __ref: "Sec:c1" }],
              storyRecommendedKeywordSections: [{ __ref: "Sec:s1" }],
              miscRecommendedKeywordSections: [{ __ref: "Sec:m1" }],
              'contests({"first":20})': {
                nodes: [{ __ref: "Contest:k10" }, { __ref: "Contest:es26" }],
              },
            },
            "Sec:c1": { name: "年齢・性別", keywords: ["女主人公", "男主人公"] },
            "Sec:s1": { name: "展開", keywords: ["追放", "ハッピーエンド"] },
            "Sec:m1": { name: "形式", keywords: ["時代小説"] },
            "Contest:k10": {
              pathSegment: "kakuyomu-web-novel-10",
              title: "カクヨムコン10",
              categories: [
                { __ref: "ContestCategory:k10-2" },
                { __typename: "ContestCategory", number: 1, name: "エンタメ総合" },
              ],
            },
            "ContestCategory:k10-2": {
              __typename: "ContestCategory",
              number: 2,
              name: "恋愛・溺愛",
            },
            "Contest:es26": {
              pathSegment: "earthstar_2026",
              title: "アース・スター大賞",
              categories: [],
            },
          },
        },
      },
    };
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: `<html><body><script id="__NEXT_DATA__">${JSON.stringify(searchPageData)}</script></body></html>`,
      headers: {},
    });

    const charGroups = await kakuyomu.getFilterOptions!("search", "kw_character");
    expect(charGroups).toEqual([
      {
        label: "年齢・性別",
        options: [
          { value: "女主人公", label: "女主人公" },
          { value: "男主人公", label: "男主人公" },
        ],
      },
    ]);

    const contestRaw = await globalThis.__aperireDispatch!(
      "getFilterOptions",
      JSON.stringify({ scope: "search", fieldKey: "contest" }),
    );
    expect(JSON.parse(contestRaw)).toEqual([
      {
        label: "コンテスト",
        options: [
          { value: "kakuyomu-web-novel-10", label: "カクヨムコン10", subtitle: "2部門" },
          { value: "earthstar_2026", label: "アース・スター大賞" },
        ],
      },
    ]);

    // No contest selected -> empty category list.
    expect(await kakuyomu.getFilterOptions!("search", "contest_category")).toEqual([]);

    // Contest without categories -> empty category list.
    expect(
      await kakuyomu.getFilterOptions!("search", "contest_category", {
        filters: { select: { contest: "earthstar_2026" } },
      }),
    ).toEqual([]);

    // Contest with categories -> sorted by category number via __aperireDispatch context.
    const contestCatRaw = await globalThis.__aperireDispatch!(
      "getFilterOptions",
      JSON.stringify({
        scope: "search",
        fieldKey: "contest_category",
        filters: { select: { contest: "kakuyomu-web-novel-10" } },
      }),
    );
    expect(JSON.parse(contestCatRaw)).toEqual([
      {
        label: "カクヨムコン10",
        options: [
          { value: "1", label: "エンタメ総合" },
          { value: "2", label: "恋愛・溺愛" },
        ],
      },
    ]);
  });

  test("ignores ogImageUrl and selects earliest published NOVEL cover over comic and later volumes", async () => {
    const buildWorkHtml = (apolloState: Record<string, unknown>) =>
      `<html><body><script id="__NEXT_DATA__">${JSON.stringify({
        props: { pageProps: { __APOLLO_STATE__: apolloState } },
      })}</script></body></html>`;

    // 1. Unpublished work with ogImageUrl only -> coverUrl must remain undefined.
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: buildWorkHtml({
        [`Work:${SAMPLE_WORK_ID}`]: {
          id: SAMPLE_WORK_ID,
          title: "未書籍化作品",
          ogImageUrl: `https://cdn-static.kakuyomu.jp/works/${SAMPLE_WORK_ID}/ogimage.png?sig=1`,
          adminCoverImageUrl: null,
          newestMediaFranchisedWork: null,
          publicMediaFranchisedWorks: { totalCount: 0, nodes: [] },
        },
      }),
      headers: {},
    });
    const unpublished = await kakuyomu.getWorkDetail(SAMPLE_WORK_ID);
    expect(unpublished.coverUrl).toBeUndefined();

    // 2. Work with newer COMIC + NOVEL vol. 2 + NOVEL vol. 1 -> picks earliest NOVEL (vol. 1).
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: buildWorkHtml({
        [`Work:${SAMPLE_WORK_ID}`]: {
          id: SAMPLE_WORK_ID,
          title: "書籍化＆コミカライズ作品",
          ogImageUrl: `https://cdn-static.kakuyomu.jp/works/${SAMPLE_WORK_ID}/ogimage.png?sig=2`,
          adminCoverImageUrl: "https://cdn.kdkw.jp/cover_1000/comic1.webp",
          newestMediaFranchisedWork: { __ref: "MediaFranchisedWork:comic1" },
          publicMediaFranchisedWorks: {
            totalCount: 3,
            nodes: [
              { __ref: "MediaFranchisedWork:comic1" },
              { __ref: "MediaFranchisedWork:novel2" },
              { __ref: "MediaFranchisedWork:novel1" },
            ],
          },
        },
        "MediaFranchisedWork:comic1": {
          kind: "COMIC",
          releasedAt: "2026-11-27T00:00:00.000Z",
          thumbnail: { src: "https://cdn.kdkw.jp/cover_1000/comic1.webp" },
        },
        "MediaFranchisedWork:novel2": {
          kind: "NOVEL",
          releasedAt: "2026-07-10T00:00:00.000Z",
          thumbnail: { src: "https://cdn.kdkw.jp/cover_1000/novel2.webp" },
        },
        "MediaFranchisedWork:novel1": {
          kind: "NOVEL",
          releasedAt: "2026-03-10T00:00:00.000Z",
          thumbnail: { src: "https://cdn.kdkw.jp/cover_1000/novel1.webp" },
        },
      }),
      headers: {},
    });
    const published = await kakuyomu.getWorkDetail(SAMPLE_WORK_ID);
    expect(published.coverUrl).toBe("https://cdn.kdkw.jp/cover_1000/novel1.webp");

    // 3. Comic-only adaptation (no NOVEL entries) -> must not fall back to comic adminCoverImageUrl.
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: buildWorkHtml({
        [`Work:${SAMPLE_WORK_ID}`]: {
          id: SAMPLE_WORK_ID,
          title: "コミカライズのみ作品",
          ogImageUrl: `https://cdn-static.kakuyomu.jp/works/${SAMPLE_WORK_ID}/ogimage.png?sig=3`,
          adminCoverImageUrl: "https://cdn.kdkw.jp/cover_1000/comic_only.webp",
          newestMediaFranchisedWork: { __ref: "MediaFranchisedWork:comic_only" },
          publicMediaFranchisedWorks: {
            totalCount: 1,
            nodes: [{ __ref: "MediaFranchisedWork:comic_only" }],
          },
        },
        "MediaFranchisedWork:comic_only": {
          kind: "COMIC",
          releasedAt: "2026-09-01T00:00:00.000Z",
          thumbnail: { src: "https://cdn.kdkw.jp/cover_1000/comic_only.webp" },
        },
      }),
      headers: {},
    });
    const comicOnly = await kakuyomu.getWorkDetail(SAMPLE_WORK_ID);
    expect(comicOnly.coverUrl).toBeUndefined();

    // 4. Direct editorial adminCoverImageUrl without franchised records -> accepted.
    customFetchHandler = (req) => ({
      status: 200,
      finalUrl: req.url,
      body: buildWorkHtml({
        [`Work:${SAMPLE_WORK_ID}`]: {
          id: SAMPLE_WORK_ID,
          title: "公式カバー付き作品",
          ogImageUrl: `https://cdn-static.kakuyomu.jp/works/${SAMPLE_WORK_ID}/ogimage.png?sig=4`,
          adminCoverImageUrl: "https://cdn.kdkw.jp/cover_1000/editorial.webp",
          newestMediaFranchisedWork: null,
          publicMediaFranchisedWorks: { totalCount: 0, nodes: [] },
        },
      }),
      headers: {},
    });
    const editorial = await kakuyomu.getWorkDetail(SAMPLE_WORK_ID);
    expect(editorial.coverUrl).toBe("https://cdn.kdkw.jp/cover_1000/editorial.webp");
  });
});
