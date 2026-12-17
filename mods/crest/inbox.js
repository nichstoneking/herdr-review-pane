import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, focused, nextCommand, notify, openOverlay, panes, settings, spaces, theme, window } from "herdr";
import { git, message } from "./engine.js";
import { checkoutPR, inbox, nextInbox, repoSlug } from "./github.js";
import { openReviewTab } from "./review.js";

const ICONS = "mods/crest/icons";
const LOCAL = {};
const POPUP_W = 560;
const POPUP_H = 480;
const COUNT_W = 24;

const counts = (d) => ({
  asked: d ? d.review.filter((p) => p.direct).length : 0,
  waiting: d ? d.mine.reduce((n, p) => n + p.threads.filter((x) => x.waiting).length, 0) : 0,
});

function browse(url) {
  const platform = window()?.platform;
  const opener = platform === "windows" ? "explorer.exe" : platform === "linux" ? "xdg-open" : "open";
  exec(opener, [url], { timeout: 10000 }).catch((e) => notify({ title: "Couldn't open the browser", body: message(e), level: "error" }));
}

function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on: on ?? null, space: space?.id ?? null };
}

let reviewers = [];

export class InboxButton {
  constructor(cx) {
    this.data = null;
    this.error = null;
    this.busy = null;
    this.anchor = null;
    this.wake = null;
    if (checking()) return;
    this.load(cx);
    cx.timer.every(300000, (cx) => this.load(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        this.data = await nextInbox();
        this.error = null;
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const request = await new Promise((wake) => { this.wake = wake; reviewers.push(wake); });
        await this.review(request, cx);
      }
    });
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "inbox") this.open();
        cx.notify();
      }
    });
  }

  close() {
    reviewers = reviewers.filter((wake) => wake !== this.wake);
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        this.data = await inbox(LOCAL);
        this.error = null;
      } catch (e) {
        this.error = message(e);
      }
      cx.notify();
    });
  }

  async review({ pr, here, root }, cx) {
    this.busy = pr.number;
    cx.notify();
    try {
      const { dir, info } = await checkoutPR(pr, { root, on: here.on });
      await openReviewTab(dir, info, { on: here.on, space: here.space, root }, cx);
    } catch (e) {
      notify({ title: `Couldn't start reviewing ${pr.repo}#${pr.number}`, body: message(e), level: "error" });
    } finally {
      this.busy = null;
      cx.notify();
    }
  }

  open() {
    const b = this.anchor, zoom = Number(settings().zoom ?? 1);
    const at = b ? { at: { x: Math.max(8, b.x + b.width - POPUP_W * zoom), y: b.y + b.height + 4 * zoom } } : {};
    openOverlay({ mod: "crest", kind: "popup", width: POPUP_W, height: POPUP_H, ...at, props: { part: "inbox-popup", here: location() } });
  }

  render() {
    const t = theme(), { asked, waiting } = counts(this.data), n = asked + waiting;
    const tip = this.busy ? `Checking out #${this.busy}…` : this.error ? `The inbox didn't load: ${this.error}` : "Across GitHub: pull requests waiting for your review, and unresolved comments on yours";
    const slot = () => div().flex_none().w(COUNT_W).h(16).flex().items_center().justify_center();
    return h_flex().id("review-inbox").size_full().items_center().justify_start().child(
      h_flex().id("review-inbox-button").h(28).w(104).px(9).justify_center().gap(6).flex_none().items_center().rounded(7).text_size(12.5)
        .text_color(this.error ? t.blocked : t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(tip)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.anchor = e.bounds ?? null; })
        .on_click(() => this.open())
        .child(svg(`${ICONS}/inbox.svg`).size(14))
        .child("Inbox")
        .when(Boolean(this.busy), (e) => e.child(slot().child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900))))
        .when(n > 0 && !this.busy, (e) => e.child(slot().rounded(8).bg(t.accent)
          .text_size(10.5).text_color(t.accent_foreground).child(String(n)))),
    );
  }
}

export class InboxPopup {
  constructor(p, cx, host) {
    this.host = host;
    this.overlay = p.overlay;
    this.here = p.here ?? {};
    this.tab = "review";
    this.data = null;
    this.error = null;
    this.loading = false;
    this.root = null;
    this.slug = null;
    this.load(cx, false);
    if (this.here.cwd) {
      cx.spawn(async (cx) => {
        try {
          this.root = (await git(["rev-parse", "--show-toplevel"], { cwd: this.here.cwd, on: this.here.on })).trim();
          this.slug = await repoSlug({ cwd: this.root, on: this.here.on });
        } catch {
          this.slug = null;
        }
        cx.notify();
      });
    }
  }

  load(cx, fresh) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        this.data = await inbox(LOCAL, fresh);
        this.error = null;
      } catch (e) {
        this.error = message(e);
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  inRepo(pr) {
    return Boolean(this.slug) && pr.repo.toLowerCase() === this.slug.toLowerCase();
  }

  openPR(pr) {
    if (!this.inRepo(pr)) return browse(pr.url);
    const wake = reviewers.pop();
    if (!wake) return notify({ title: "Already checking out a pull request", body: "Try again when it's open.", level: "warning" });
    wake({ pr, here: this.here, root: this.root });
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme(), d = this.data, tab = this.tab, { asked, waiting } = counts(d);
    const line = (text, c) => div().flex_none().p(10).text_size(12).text_color(c).child(text);
    const heading = (text) => div().flex_none().px(10).pt(8).pb(2).text_size(10.5).text_color(t.dim).child(text);
    const chip = (text, c) => div().flex_none().px(6).rounded(5).border_1().border_color(c).text_size(10.5).text_color(c).child(text);
    const note = (text) => div().flex_none().text_size(10.5).text_color(t.dim).child(text);
    const prRow = (pr, extra) => h_flex().id(`inbox-${tab}-${pr.repo}-${pr.number}`).flex_none().h(30).px(10).gap(8).items_center().rounded(6).cursor_pointer().text_size(12)
      .hover((s) => s.bg(t.hover))
      .tooltip(`${pr.repo}#${pr.number}: ${this.inRepo(pr) ? "review it in a new tab" : "open on GitHub"}`)
      .on_click(() => this.openPR(pr))
      .child(div().flex_none().text_color(t.dim).child(`${pr.repo.split("/").pop()}#${pr.number}`))
      .child(div().flex_1().min_w(0).truncate().child(pr.title))
      .children(extra);
    const reviewRow = (pr) => prRow(pr, [
      ...(pr.isDraft ? [note("draft")] : []),
      div().flex_none().text_size(11).text_color(t.dim).child(`@${pr.author?.login ?? "?"}`),
    ]);
    const threadRow = (n) => h_flex().id(`inbox-thread-${n.id}`).flex_none().h(26).pl(26).pr(10).gap(8).items_center().rounded(6).cursor_pointer().text_size(11.5)
      .hover((s) => s.bg(t.hover))
      .tooltip(`${n.path}${n.line ? `:${n.line}` : ""}: open on GitHub`)
      .on_click(() => browse(n.url))
      .child(div().flex_none().max_w(180).truncate().text_color(t.dim).child(`${n.path.split("/").pop()}${n.line ? `:${n.line}` : ""}`))
      .child(div().flex_none().text_color(n.waiting ? t.ansi2 : t.muted).child(`@${n.who}`))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(n.text))
      .when(n.replies > 0, (e) => e.child(note(`${n.replies} repl${n.replies === 1 ? "y" : "ies"}`)))
      .when(n.outdated, (e) => e.child(note("outdated")))
      .when(!n.waiting, (e) => e.child(note("you replied")));
    let rows;
    if (!d) rows = [this.error ? line(this.error, t.ansi1) : line("Loading from GitHub…", t.dim)];
    else if (tab === "review") {
      const you = d.review.filter((p) => p.direct), teams = d.review.filter((p) => !p.direct);
      rows = [
        ...(d.review.length ? [] : [line("Nothing waiting for your review", t.dim)]),
        ...(you.length ? [heading("Asked of you"), ...you.map(reviewRow)] : []),
        ...(teams.length ? [heading("Asked of your teams"), ...teams.map(reviewRow)] : []),
      ];
    } else {
      rows = d.mine.length
        ? d.mine.flatMap((pr) => [prRow(pr, [chip(`${pr.threads.length} unresolved`, t.accent)]), ...pr.threads.map(threadRow)])
        : [line("No unresolved comments on your open pull requests", t.dim)];
    }
    if (d && this.error) rows.unshift(line(`Couldn't update: ${this.error}`, t.ansi1));
    const pick = (id) => (cx) => { this.tab = id; cx.notify(); };
    const tabs = h_flex().flex_none().gap(2).p(2).rounded(8).bg(t.chrome)
      .child(this.host.button(t, "inbox-review", `To review${d ? ` (${asked})` : ""}`, pick("review"), { on: tab === "review" }))
      .child(this.host.button(t, "inbox-comments", `On your PRs${d ? ` (${waiting})` : ""}`, pick("comments"), { on: tab === "comments", tip: "Unresolved review threads on your open pull requests; the count is the ones where the last word isn't yours" }));
    return v_flex().id("inbox-popup").size_full().min_h(0).p(4).gap(4).bg(t.popover).text_color(t.foreground).text_size(12)
      .child(h_flex().flex_none().gap(8).items_center().child(tabs).child(div().flex_1())
        .when(this.loading, (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child("Updating…")))
        .child(this.host.button(t, "inbox-refresh", null, (cx) => this.load(cx, true), { iconName: "refresh", tip: "Refresh from GitHub" })))
      .child(v_flex().id("inbox-list").flex_1().min_h(0).overflow_y_scrollbar().children(rows));
  }
}
