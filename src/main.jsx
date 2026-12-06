import History from './History.jsx';
import PostcardArt from './postcard-art.jsx';
import {Publishing, nextOwnerWindow} from './Publishing.jsx';
import {LANGUAGES,localizedDraftText} from './i18n-core.mjs';
import {I18nProvider,useI18n} from "./i18n.jsx";
import {ThemeProvider,useTheme} from "./theme.jsx";
import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { reviewDraft } from "../worker/review.mjs";
const LifecycleSettings = lazy(() => import('./LifecycleSettings.jsx'));
import "./style.css";
import {frameStyle,photoFrame} from "../worker/framing.mjs";
import {aspects,feedbackCategories} from "../worker/vocabulary.mjs";
import { OUTAGE_MESSAGE, currentDraft, showExport, showOutage } from './view-state.mjs';
const demoDraft = {
  id: "demo-coast",
  title: "海边的慢时光",
  caption: "Salt in the air, nowhere to rush.",
  hashtags: "#Thailand #CoastalViews #TravelPhotography",
  reason: "用海岸与船作为视觉主题。此图为 AI 生成的界面示例，不是你的照片。",
  photos: [{ id: "demo-coast", alt: "石灰岩海岸与长尾船" }],
  version: 1,
  status: "draft",
};
const dayInShanghai = (offset) =>
  new Date(Date.now() + 8 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
const errors = {
  unauthorized: "请先使用 GitHub 登录。",
  github_not_configured: "尚未配置 GitHub 登录，请按连接设置完成应用注册。",
  instagram_not_configured: "请先配置 Instagram 应用及回调地址。",
  instagram_connection_failed: "授权未完成，请重新连接。",
  microsoft_not_configured: "尚未配置 Microsoft 应用，请按连接设置完成注册。",
  version_conflict: "草稿已被更新，请刷新后重新审核。",
  save_before_approval: "请先保存修改，再确认批准。",
  job_in_progress: "已有选片任务，请等待它完成。",
  onedrive_not_connected: "请先连接 OneDrive。",
  invalid_dates: "请选择有效日期，结束日期不能早于开始日期。",
  invalid_range: "请选择有效的照片范围。",
  invalid_settings: "请检查制作规则中的文件夹、时间和数量范围。",
  storage_limit: "图片容量已达到上限，已停止新增；现有照片保留。",
  storage_request_limit: "本月图片请求额度已用完，请检查存储设置。",
  storage_busy: "图片上传状态待核实，请稍后检查，未覆盖原图。",
  storage_conflict: "图片内容发生冲突，已停止覆盖。",
  storage_unavailable: "图片存储暂不可用，请检查 R2 连接。",
  invalid_batch_size: "每批照片数量需在 1 到 100 之间。",
  github_not_allowed: "此 GitHub 账号不在管理员允许名单中。",
  invalid_framing: "请选择有效的尺寸和裁剪位置。",
  invalid_language: "AI 文案语言配置无效，请检查 AI_CAPTION_LANGUAGE。",
  request_failed: "操作没有完成。请检查连接状态；未自动重试。",
};
async function api(path, method = "GET", body) {
  const r = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(errors[data.error] || "操作未完成，请检查设置后重试。");
  return data;
}
const THEME_LABELS={system:'跟随系统',light:'浅色',dark:'深色'};
// One quiet pill for both preferences: the visible summary names the current
// language and theme, and the popover keeps the same stored choices.
function PreferencesMenu() {
  const {theme,setTheme}=useTheme();
  const {locale,setLocale,t}=useI18n();
  const [open,setOpen]=useState(false);
  const box=useRef(null);
  useEffect(()=>{
    if(!open) return;
    const dismiss=event=>{if(!box.current?.contains(event.target))setOpen(false);};
    const escape=event=>{
      if(event.key!=='Escape') return;
      setOpen(false);
      box.current?.querySelector('.prefs-pill')?.focus();
    };
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape);};
  },[open]);
  return <div className="prefs" ref={box}>
    <button
      type="button"
      className="prefs-pill"
      aria-haspopup="true"
      aria-expanded={open}
      aria-controls={open?"preferences-menu":undefined}
      onClick={()=>setOpen(value=>!value)}
    >
      <span className="prefs-globe" aria-hidden="true">🌐</span>
      <span className="prefs-summary">{LANGUAGES[locale]}</span>
      <span className="prefs-dot" aria-hidden="true">·</span>
      <span className="prefs-summary">{t(THEME_LABELS[theme]||THEME_LABELS.system)}</span>
    </button>
    {open && <div className="prefs-menu" id="preferences-menu" role="group" aria-label={t("界面与语言")}>
      <fieldset className="prefs-group">
        <legend>{t("语言")}</legend>
        <div className="prefs-language">
          {Object.entries(LANGUAGES).map(([code,name])=><label key={code} className="prefs-option">
            <input type="radio" name="photostory-language" value={code} checked={locale===code} onChange={()=>setLocale(code)} />
            <span lang={code}>{name}</span>
          </label>)}
        </div>
      </fieldset>
      <fieldset className="prefs-group">
        <legend>{t("界面主题")}</legend>
        <div className="prefs-theme">
          {Object.entries(THEME_LABELS).map(([value,label])=><label key={value} className="prefs-option">
            <input type="radio" name="photostory-theme" value={value} checked={theme===value} onChange={()=>setTheme(value)} />
            <span>{t(label)}</span>
          </label>)}
        </div>
      </fieldset>
    </div>}
  </div>;
}
function App() {
  const {t,locale,date}=useI18n();
  const [session, setSession] = useState(null),
    [sessionLoaded, setSessionLoaded] = useState(false),
    [loadFailed, setLoadFailed] = useState(false),
    [view, setView] = useState("review"),
    [demo, setDemo] = useState(false),
    [drafts, setDrafts] = useState([]),
    [selected, setSelected] = useState(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const s = await api("/api/session");
      setSession(s);
      if (s.user) {
        const ds = await api("/api/drafts");
        setDrafts(ds);
        setSelected((prev) =>
          ds.some((d) => d.id === prev) ? prev : ds[0]?.id,
        );
      }
      setLoadFailed(false);
      setMessage((prev) => (prev === OUTAGE_MESSAGE ? "" : prev));
    } catch {
      setLoadFailed(true);
      setMessage(OUTAGE_MESSAGE);
    } finally {
      setSessionLoaded(true);
    }
  };
  useEffect(() => {
    load();
    const params=new URLSearchParams(location.search);
    const error = params.get("error");
    if(params.get("instagram")==="connected"||error?.startsWith("instagram_")){setView("settings");history.replaceState(null,"",location.pathname);}
    if (error) {
      setMessage(errors[error] || t("授权未完成，请重新连接。"));
      history.replaceState(null, "", location.pathname);
    }
  }, []);
  useEffect(()=>{
    if(!session?.user||demo)return;
    const timer=setInterval(()=>api('/api/session').then(setSession).catch(()=>{}),60000);
    return ()=>clearInterval(timer);
  },[session?.user?.login,demo]);
  const startDemo = () => {
    setDemo(true);
    setDrafts([{...structuredClone(demoDraft),title:t(demoDraft.title),reason:t(demoDraft.reason),photos:demoDraft.photos.map(p=>({...p,alt:t(p.alt)}))}]);
    setSelected(demoDraft.id);
    setView("review");
    setMessage("演示修改仅保留在当前页面，不会保存或发布真实内容。");
  };
  const leaveDemo = () => {
    setDemo(false);
    setDrafts([]);
    setSelected(null);
    setMessage("");
    load();
  };
  const update = async (d, action) => {
    setBusy(true);
    try {
      const next = demo
        ? reviewDraft(
            drafts.find((x) => x.id === d.id),
            { ...d, action },
          )
        : await api("/api/drafts/" + d.id, "PATCH", { ...d, translations:undefined, action });
      setDrafts((ds) => ds.map((x) => (x.id === next.id ? next : x)));
      setMessage(
        action === "approve"
          ? "已批准，保留在发布队列中。"
          : action === 'trash' ? '已移入回收站，保留 30 天，可恢复到待审核。'
          : action === 'restore' ? '已恢复到待审核，需要重新确认后才能批准。'
          : action === "return"
            ? "已退回待审核。"
            : "修改已保存。",
      );
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };
  const openHistoryDraft = (id) => {
    const draft = drafts.find((d) => d.id === id);
    if (!draft) {
      setMessage("操作没有完成。请检查连接状态；未自动重试。");
      return;
    }
    setView(draft.status === "trash" ? "trash" : draft.status === "approved" ? "queue" : "review");
    setSelected(id);
  };
  const filtered = drafts.filter((d) => inView(d, view)),
    current = currentDraft(filtered, selected),
    outage = showOutage({ loadFailed, demo, drafts, view });
  return (
    <>
      <a className="skip-link" href="#main">{t("跳到主要内容")}</a>
      <header>
        <a
          href="/"
          className="brand"
          onClick={(e) => {
            if (!session?.user && !demo && view === "settings") {
              e.preventDefault();
              setView("review");
            }
          }}
        >
          <img className="brand-icon" src="/favicon.svg" alt="" width="32" height="32" />
          <span>PhotoStory</span>
        </a>
        {session?.user || demo ? (
          <nav aria-label={t("主导航")}>
            {VIEWS.map(({id: v, label}) => (
              <button
                key={v}
                type="button"
                className={view === v ? "active" : ""}
                aria-current={view === v ? "page" : undefined}
                onClick={() => {
                  setView(v);
                  if (v !== "settings" && session?.user && !demo) load();
                  const ds = drafts.filter((d) => inView(d, v));
                  if (!ds.some((d) => d.id === selected)) setSelected(ds[0]?.id);
                }}
              >
                {t(label)}
              </button>
            ))}
          </nav>
        ) : (
          <nav className="visitor-nav" aria-label={t("主导航")}>
            <button
              type="button"
              className={view === "settings" ? "active" : ""}
              aria-current={view === "settings" ? "page" : undefined}
              onClick={() => setView(view === "settings" ? "review" : "settings")}
            >
              {t("连接设置")}
            </button>
          </nav>
        )}
        <div className="header-controls">
          <PreferencesMenu />
        </div>
        <div className="identity">
          {demo ? (
            <button className="quiet-pill" onClick={leaveDemo}>{t("退出演示")}</button>
          ) : session?.user ? (
            <button
              onClick={async () => {
                try {
                  await api("/auth/logout", "POST");
                  setSession(null);
                  setDrafts([]);
                  location.reload();
                } catch (e) {
                  setMessage(e.message);
                }
              }}
            >
              {t("{user} · 退出",{user:session.user.login})}
            </button>
          ) : null}
        </div>
      </header>
      <main id="main" data-view={view}>
        {(session?.user || demo || view === "settings") && (
          <section className="intro">
            <h1>
              {t(viewOf(view)?.label || "")}
              {viewOf(view)?.status && filtered.length > 0 && <span className="contact-count">{filtered.length}</span>}
            </h1>
          </section>
        )}
        {session?.user && session.publishingIssue && !demo && <div className="notice" role="alert">
          <p>{t(session.publishingIssue.failure?.category==='authorization'?'Instagram authorization needs attention':'Instagram publication needs attention')}</p>
          {session.publishingIssue.failure && <p>{t('Publication failure details',{time:new Date(session.publishingIssue.failure.at).toLocaleString(),stage:session.publishingIssue.failure.stage,code:session.publishingIssue.failure.code??session.publishingIssue.failure.httpStatus??'-'})}</p>}
          <button onClick={()=>{setView('queue');setSelected(session.publishingIssue.draftId);}}>{t('Publishing Queue')}</button>
        </div>}
        {message && !outage && (
          <div className="notice" role="status">
            {t(message)}
            <button type="button" className="notice-close" aria-label={t("关闭提示")} onClick={() => setMessage("")}>{t("关闭")}</button>
          </div>
        )}
        {window.location.pathname !== "/" ? (
          <section className="empty">
            <PostcardArt kind="empty" />
            <h1>{t("没有这个页面")}</h1>
            <a className="button secondary" href="/">{t("返回首页")}</a>
          </section>
        ) : outage ? (
          <section className="empty" role="alert">
            <PostcardArt kind="outage" />
            <h1>{t(OUTAGE_MESSAGE)}</h1>
            <p>{t("草稿没有改变，也没有发布任何内容。")}</p>
            <button type="button" className="button secondary" onClick={load}>{t("重试")}</button>
          </section>
        ) : view === "history" && session?.user && !demo ? <History api={api} onOpenDraft={openHistoryDraft}/> : view === "settings" ? (
          <Settings session={session} notify={setMessage} />
        ) : !sessionLoaded && !demo ? (
          <div className="empty" role="status" aria-busy="true">
            <PostcardArt kind="loading" />
          </div>
        ) : !session?.user && !demo ? (
          <section className="welcome">
            <div className="welcome-copy">
              <p className="welcome-brand">PhotoStory</p>
              <h1>{t("慢慢挑，喜欢了再分享。")}</h1>
              <p className="welcome-lede">{t("从 OneDrive 限定范围挑选风景照，起草配文并经 AI 复核；每篇由你亲手批准后才进入发布队列。")}</p>
              <div className="welcome-actions">
                <a className="button primary" href="/auth/github/start">{t("使用 GitHub 登录")}</a>
                <button type="button" className="button secondary" onClick={startDemo}>{t("先体验审核流程")}</button>
              </div>
              <ol className="welcome-steps">
                <li><b>1</b><span>{t("待审核")}</span></li>
                <li><b>2</b><span>{t("批准草稿")}</span></li>
                <li><b>3</b><span>{t("发布队列")}</span></li>
              </ol>
              <p className="muted welcome-fine">{t("示意图片由 AI 生成。真实照片仅登录后可见。")}</p>
              {session && !session.githubConfigured && (
                <p className="setup-hint">{t("首次部署：请在「连接设置」完成 GitHub 应用配置。")}</p>
              )}
            </div>
            <div className="welcome-media">
              <img
                src="/demo-coast.webp"
                width="1448"
                height="1086"
                alt={t("AI 生成的海岸示意图，不是用户照片")}
              />
            </div>
          </section>
        ) : (
          <>
          {view === "queue" && session?.user && !demo && (
            <section className="queue-summary" aria-label={t("发布队列")}>
              <div className="sum-card">
                <span className="sum-label">{t("发布模式")}</span>
                <strong>{session.publishingSchedule?.publishMode === "automatic" ? t("严格 AI 自动发布") : t("人工发布（默认）")}</strong>
              </div>
              <div className="sum-card">
                <span className="sum-label">{t("发布节奏")}</span>
                <strong>{nextOwnerWindow(session.publishingSchedule) ? date(nextOwnerWindow(session.publishingSchedule)) : t("尚未设置")}</strong>
              </div>
              <div className="sum-card">
                <span className="sum-label">Instagram</span>
                <strong className={session.instagram?.connected ? "sum-ok" : ""}>
                  {session.instagram?.connected && session.instagram?.username
                    ? t("已连接：@{username}", {username: session.instagram.username})
                    : session.instagram?.configured
                      ? t("连接 Instagram")
                      : t("请先配置 Instagram 应用及回调地址。")}
                </strong>
              </div>
            </section>
          )}
          <div className="workspace">
            {current ? (
              <Editor
                key={current.id + ":" + current.version}
                draft={current}
                relatedDrafts={drafts}
                demo={demo}
                busy={busy}
                update={update}
                onPublication={p=>setDrafts(ds=>ds.map(d=>d.id===current.id?{...d,publication:p}:d))}
                publishingEnabled={session?.publishingEnabled}
                publishingSchedule={session?.publishingSchedule}
                onPublishingSettings={()=>setView('settings')}
              />
            ) : (
              <div className="empty">
                <PostcardArt kind="empty" />
                <h2>
                  {t(viewOf(view)?.emptyTitle || "")}
                </h2>
                <p>{t(viewOf(view)?.emptyBody || "")}</p>
                {view!=='trash' && <button
                  className="button secondary"
                  onClick={() => setView("settings")}
                >{t("打开连接设置")}</button>}
              </div>
            )}
            <aside>
              <h2>{t("主题草稿")}</h2>
              {filtered.map((d) => {
                const hasFlag = d.strictReviewEvidence?.screens?.some((s) => Array.isArray(s?.flags) && s.flags.length > 0);
                return (
                <button
                  key={d.id}
                  className={
                    "draft-row " + (d.id === current?.id ? "selected" : "")
                  }
                  aria-pressed={d.id === current?.id}
                  onClick={() => setSelected(d.id)}
                >
                  <img
                    className={hasFlag ? "flagged" : ""}
                    src={
                      demo ? "/demo-coast.webp" : "/api/photos/" + d.photos[0].id
                    }
                    alt=""
                  />
                  <span>
                    {localizedDraftText(d,'title',locale)}
                    <small>
                      {t("{count} 张",{count:d.photos.length})}{" · "}
                      {t(DRAFT_STATUS[d.status]||"")}
                    </small>
                  </span>
                </button>
                );
              })}
              {!filtered.length && (
                <p className="muted">
                  {t(viewOf(view)?.emptyList || "")}
                </p>
              )}
              {!demo && (
                <button
                  className="text-button"
                  onClick={() => setView("settings")}
                >{t("管理照片来源")}</button>
              )}
            </aside>
          </div>
          </>
        )}
      </main>
      <footer>
        <span>PhotoStory · by Pigbibi</span>
        <a
          href="https://github.com/Pigbibi/PhotoStory"
          target="_blank"
          rel="noreferrer"
        >{t("开源 · MIT")}</a>
      </footer>
    </>
  );
}
const feedbackLabels={not_scenery:'不是景点或风景',wrong_place_time:'地点或时间不符',incoherent:'照片主题不连贯',weak_cover:'封面或构图较弱',inaccurate_caption:'文案或标签不准确',ordinary:'普通或重复',other:'其他原因'};
// The draft status each view shows, and the words it shows when empty. Keeping
// them together means selecting a view, labelling it and filtering it can no
// longer disagree.
const VIEWS=[
  {id:'review',label:'待审核',status:'draft',
    emptyList:'还没有待审核草稿。连接 OneDrive 后可创建第一批选片任务。',
    emptyTitle:'从一次旅行开始。',emptyBody:'先连接照片来源，再让 Codex 整理一组你愿意分享的故事。'},
  {id:'queue',label:'发布队列',status:'approved',
    emptyList:'还没有批准的草稿。',
    emptyTitle:'慢慢挑，喜欢了再分享。',emptyBody:'先连接照片来源，再让 Codex 整理一组你愿意分享的故事。'},
  {id:'history',label:'Publication history'},
  {id:'trash',label:'回收站',status:'trash',
    emptyList:'回收站是空的。',
    emptyTitle:'回收站里没有草稿。',emptyBody:'不采用的草稿会在这里保留 30 天，期间可以恢复。'},
  {id:'settings',label:'连接设置'},
];
const viewOf=id=>VIEWS.find(v=>v.id===id);
const inView=(draft,id)=>{const status=viewOf(id)?.status;return Boolean(status)&&draft.status===status;};
const DRAFT_STATUS={draft:'待审核',approved:'已批准',trash:'回收站'};
const JOB_STATUS={pending:'等待处理器',running:'处理中',complete:'已完成',failed:'处理失败，未自动重试',cancelled:'已停止后续批次',limited:'已达到本次分析上限，剩余照片留到下个周期'};
const ASPECT_LABELS={'4:5':'4:5 竖版','1:1':'1:1 方形','3:2':'3:2 横版'};
// Labels are UI copy; the codes themselves come from the shared vocabulary so a
// new aspect or feedback category cannot silently render as blank.
const feedbackLabelsFor=()=>Object.fromEntries(feedbackCategories.map(code=>[code,feedbackLabels[code]]));
/** Postage and postmark. The mark is dashed until the draft is approved; the status text is elsewhere. */
function Stamp({ src }) {
  return (
    <div className="postage" aria-hidden="true">
      <svg className="postmark" viewBox="0 0 220 120">
        <circle cx="62" cy="60" r="54" />
        <circle cx="62" cy="60" r="38" />
        <text x="62" y="64">PhotoStory</text>
        <path d="M120 34q12-9 24 0t24 0 24 0 24 0M120 54q12-9 24 0t24 0 24 0 24 0M120 74q12-9 24 0t24 0 24 0 24 0" />
      </svg>
      <span className="stamp"><img key={src} src={src} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /></span>
    </div>
  );
}
function Editor({ draft, relatedDrafts=[], demo, busy, update, onPublication, publishingEnabled, publishingSchedule, onPublishingSettings }) {
  const locked=Boolean(draft.publication&&draft.publication.status!=='prepared');
  busy=busy||locked;
  const {t,date,locale}=useI18n();
  const [form, setForm] = useState(structuredClone(draft)),
    [index, setIndex] = useState(0),
    [photoFailedId, setPhotoFailedId] = useState(''),
    [rejecting,setRejecting]=useState(false),[feedbackCategory,setFeedbackCategory]=useState(''),[feedbackNote,setFeedbackNote]=useState(''),
    [exporting,setExporting]=useState(false),[exportProgress,setExportProgress]=useState(''),[exportError,setExportError]=useState(false),
    [feedPreview,setFeedPreview]=useState(false);
  const download=async()=>{
    setExporting(true);setExportError(false);setExportProgress('');
    try{const {exportDraft}=await import('./export.mjs');await exportDraft(draft,(done,total)=>setExportProgress(`${done}/${total}`));}
    catch(err){setExportError(true);console.warn('PhotoStory export: '+(['source_unavailable','source_changed','original_format','original_too_large','original_too_small','approval_required','version_conflict','reauthorization_required'].includes(err?.message)?err.message:'export_failed'));}
    finally{setExporting(false);}
  };
  const content=({publication,...value})=>value;
  const dirty = JSON.stringify(content(form)) !== JSON.stringify(content(draft)),
    photo = form.photos[index] || form.photos[0],
    currentFrame = photoFrame(photo.frame),
    mainFrame = frameStyle(form.aspect,photo.frame);
  // Review receipts name photo IDs; positions change when the owner reorders.
  // Display recorded concerns only. Do not infer risk from an alt or caption.
  const reviewConcerns = new Map();
  const reviewScreens = draft.strictReviewEvidence?.screens;
  for (const screen of Array.isArray(reviewScreens) ? reviewScreens : []) {
    const flags = Array.isArray(screen?.flags)
      ? screen.flags.filter(flag => typeof flag === 'string' && flag.trim()) : [];
    if (flags.length && form.photos.some(p => p.id === screen.id)) {
      reviewConcerns.set(screen.id, flags);
    }
  }
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setFrame = patch => set("photos",form.photos.map(p=>p.id===photo.id?{...p,frame:{...photoFrame(p.frame),...patch}}:p));
  const move = (delta) => {
    const dest = index + delta;
    if (dest < 0 || dest >= form.photos.length) return;
    const photos = [...form.photos];
    [photos[index], photos[dest]] = [photos[dest], photos[index]];
    set("photos", photos);
    setIndex(dest);
  };
  return (
    <>
      <article className={draft.status==='approved' ? "postcard is-approved" : "postcard"}>
      <section className="canvas" aria-label={t("照片预览")}>
        <div className="loupe-bar">
          <span className="loupe-frame">{String(index + 1).padStart(2, "0")} / {String(form.photos.length).padStart(2, "0")}</span>
          <button
            type="button"
            className={"preview-toggle" + (feedPreview ? " is-active" : "")}
            aria-pressed={feedPreview}
            onClick={() => setFeedPreview((v) => !v)}
          >{feedPreview ? t("返回明信片编辑") : t("预览发布效果")}</button>
          <div className="framing-toggle" role="group" aria-label={t("整组构图")}>
            <button
              type="button"
              className={currentFrame.mode === "fit" ? "is-active" : ""}
              aria-pressed={currentFrame.mode === "fit"}
              disabled={draft.status === "trash" || busy}
              onClick={() => setFrame({mode:"fit"})}
            >{t("完整照片")}</button>
            <button
              type="button"
              className={currentFrame.mode === "crop" ? "is-active" : ""}
              aria-pressed={currentFrame.mode === "crop"}
              disabled={draft.status === "trash" || busy}
              onClick={() => setFrame({mode:"crop"})}
            >{t("裁满 {aspect}",{aspect:form.aspect || "4:5"})}</button>
          </div>
        </div>
        <div className="mat">
          {feedPreview ? (
            <div className="ig-preview-card">
              <div className="ig-preview-head">
                <span className="ig-avatar" aria-hidden="true">PS</span>
                <strong>PhotoStory</strong>
                <span className="muted">{form.aspect || "4:5"}</span>
              </div>
              <img
                key={photo.id}
                className="main-photo"
                style={{...mainFrame,"--photo-ratio":mainFrame.aspectRatio}}
                src={demo ? "/demo-coast.webp" : "/api/photos/" + photo.id}
                alt={photo.alt}
                onLoad={() => setPhotoFailedId('')}
                onError={() => setPhotoFailedId(photo.id)}
              />
              <div className="ig-preview-body">
                {localizedDraftText(form,'title',locale) && <p className="ig-preview-title">{localizedDraftText(form,'title',locale)}</p>}
                <p className="ig-preview-caption" dir="auto">{form.caption}</p>
                {form.hashtags && <p className="ig-preview-tags" dir="auto">{form.hashtags}</p>}
              </div>
            </div>
          ) : (
            <img
              key={photo.id}
              className="main-photo"
              style={{...mainFrame,"--photo-ratio":mainFrame.aspectRatio}}
              src={demo ? "/demo-coast.webp" : "/api/photos/" + photo.id}
              alt={photo.alt}
              onLoad={() => setPhotoFailedId('')}
              onError={() => setPhotoFailedId(photo.id)}
            />
          )}
        </div>
        {photoFailedId === photo.id && <p className="review-warning" role="alert">{t("图片存储暂不可用，请检查 R2 连接。")}</p>}
        {form.photos.length > 1 && <div className="filmstrip">
          {form.photos.map((p, i) => (
            <button
              key={p.id}
              className={[i === index ? "selected" : "", reviewConcerns.has(p.id) ? "has-review-concern" : ""].filter(Boolean).join(' ')}
              onClick={() => setIndex(i)}
              aria-label={t("查看第 {count} 张照片",{count:i+1})}
              aria-pressed={i === index}
              aria-describedby={reviewConcerns.has(p.id) ? `photo-review-${i}` : undefined}
            >
              <img
                src={demo ? "/demo-coast.webp" : "/api/photos/" + p.id}
                alt={p.alt}
                style={frameStyle(form.aspect,p.frame)}
              />
              <span>
                {i + 1}
                {i === 0 ? t(" · 封面") : ""}
              </span>
            </button>
          ))}
        </div>}
        <details className="adjust">
        <summary>{t("整组构图")}</summary>
        <fieldset className="framing" aria-label={t("整组构图")} disabled={draft.status==='trash'||busy}>
          <div className="date-fields">
            <label>{t("统一尺寸")}<select value={form.aspect||'4:5'} onChange={e=>set('aspect',e.target.value)}>
              {aspects.map(value=><option key={value} value={value}>{t(ASPECT_LABELS[value]||value)}</option>)}
            </select></label>
            <label>{t("当前照片")}<select value={currentFrame.mode} onChange={e=>setFrame({mode:e.target.value})}>
              <option value="fit">{t("完整保留 · 白色留边")}</option><option value="crop">{t("裁剪填满")}</option>
            </select></label>
          </div>
          {currentFrame.mode==='crop' && <div className="date-fields">
            <label>{t("水平位置")}<input dir="ltr" type="range" min="0" max="100" value={currentFrame.x} onChange={e=>setFrame({x:Number(e.target.value)})}/></label>
            <label>{t("垂直位置")}<input dir="ltr" type="range" min="0" max="100" value={currentFrame.y} onChange={e=>setFrame({y:Number(e.target.value)})}/></label>
          </div>}
          <p className="muted">{t("同一篇使用统一画布。逐张检查裁剪后的主体；留边模式保留完整画面。这里只保存构图参数和预览，正式发布图仍需从 OneDrive 原图生成。")}</p>
        </fieldset>
        {draft.status!=='trash' && <div className="photo-tools" inert={locked}>
          <button onClick={() => move(-1)} disabled={index === 0}>{t("前移")}</button>
          <button
            onClick={() => move(1)}
            disabled={index === form.photos.length - 1}
          >{t("后移")}</button>
          <button
            onClick={() => {
              set(
                "photos",
                form.photos.filter((_, i) => i !== index),
              );
              setIndex(0);
            }}
            disabled={form.photos.length === 1}
          >{t("移出这篇")}</button>
        </div>}
        </details>
        {!demo && <p className="muted">{t("照片为私有预览。原始文件保留在 OneDrive。")}</p>}
        <p className="selection-reason">{localizedDraftText(form,'reason',locale)}</p>
      </section>
      <section className="editor" aria-label={t("帖子编辑")}>
        <Stamp src={demo ? "/demo-coast.webp" : "/api/photos/" + form.photos[0].id} />
        <label className="title-label">{t("主题")}<input
            className="title-input"
            dir="auto"
            readOnly={draft.status==='trash'||locked}
            value={localizedDraftText(form,'title',locale)}
            maxLength={160}
            onChange={(e) => setForm(f=>({...f,title:e.target.value,translations:undefined}))}
          />
        </label>
        {draft.status==='approved' && draft.approvalSource==='owner_scheduled_v1' && <p className="muted">{t(publishingSchedule?.publishMode==='automatic'?"已由你批准，正等待排期发布。":"已批准，保留在发布队列中。")}</p>}
        <label className="message-label">{t("文案")}<textarea dir="auto"
            value={form.caption}
            readOnly={draft.status==='trash'||locked}
            rows={4}
            maxLength={1800}
            onChange={(e) => set("caption", e.target.value)}
          />
        </label>
        <label className="address-label">
          Hashtags
          <textarea dir="auto"
            value={form.hashtags}
            readOnly={draft.status==='trash'||locked}
            rows={3}
            maxLength={350}
            onChange={(e) => set("hashtags", e.target.value)}
          />
        </label>
        {draft.status==='trash'?<>
          <p>{t("保留至 {date}，之后在启用清理时移除。",{date:date(draft.trashedAt+30*86400000)})}</p>
          {draft.ownerFeedback&&<p>{t('不采用原因')}：{t(feedbackLabels[draft.ownerFeedback.category]||'其他原因')}{draft.ownerFeedback.note?` · ${draft.ownerFeedback.note}`:''}</p>}
          <button className="button primary" disabled={busy} onClick={()=>update(draft,'restore')}>{t("恢复到待审核")}</button>
        </>:<>
        {(draft.approvalSource==='strict_ai_v1' || reviewConcerns.size>0 || draft.crossReview?.duplicateIds?.length>0 || draft.crossReview?.captionGrounded===false || draft.crossReview?.locationGrounded===false || draft.crossReview?.status==='unavailable' || (draft.crossReview?.status==='checked' && draft.crossReview.captionGrounded===null)) && (
          <div className="ai-review-panel">
            <div className="ai-review-head">
              <span className="ai-review-badge">{t("严格 AI 自动审核")}</span>
              {draft.status==='approved' && draft.approvalSource==='strict_ai_v1' && <span className="ai-review-status">{t("由严格 AI 自动审核批准")}</span>}
            </div>
            {form.photos.map((p, i) => reviewConcerns.has(p.id) ? <div key={p.id} className="review-warning photo-review-concern">
              <button type="button" className="text-button" onClick={() => setIndex(i)}>{t("Review concern · photo {count}", {count:i+1})}</button>
              <p id={`photo-review-${i}`}>{t("Recorded review concern: {flags}. Check this photo before approval.", {flags:reviewConcerns.get(p.id).join(', ')})}</p>
            </div> : null)}
            {draft.crossReview?.duplicateIds?.length>0 && <p className="review-warning" role="alert">{t("疑似与「{titles}」拍摄同一画面；请只批准要保留的一篇。",{titles:draft.crossReview.duplicateIds.map(id=>relatedDrafts.find(x=>x.id===id)?.title||id).join('、')})}</p>}
            {draft.crossReview?.captionGrounded===false && <p className="review-warning" role="alert">{t("文案或标签含有画面未能证实的细节，请核对并修改。")}</p>}
            {draft.crossReview?.locationGrounded===false && <p className="review-warning" role="alert">{t("地点或站名与画面证据可能不符，请逐字核对标牌。")}</p>}
            {draft.crossReview?.status==='unavailable' && <p className="review-warning" role="alert">{t("跨草稿和文案核对未完成，请人工检查后再批准。")}</p>}
            {draft.crossReview?.status==='checked' && draft.crossReview.captionGrounded===null && <p className="review-warning" role="alert">{t("文案修改后尚未重新核对，请人工检查地点和事实。")}</p>}
          </div>
        )}
        <p className="approval-line">{t("发布前逐张看一遍：人物、隐私、位置和文案。AI 可能漏看。")}</p>
        <div className="decision-group">
          <button
            className="button primary approve"
            disabled={busy || dirty || draft.status === "approved"}
            onClick={() => update(form, "approve")}
          >
            {draft.status === "approved" ? t("草稿已批准") : t("批准草稿")}
          </button>
          <div className="decision-secondary">
            <button
              className="button secondary"
              disabled={busy || !dirty}
              onClick={() => update(form, "save")}
            >{t("保存修改")}</button>
            {draft.status === "approved" && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => update(form, "return")}
              >{t("退回待审核")}</button>
            )}
            {!rejecting && (
              <button
                className="quiet-action"
                disabled={busy || dirty}
                onClick={() => setRejecting(true)}
              >{t("不采用，移入回收站")}</button>
            )}
          </div>
        </div>
        {showExport(draft) && <>
          <button className="button secondary" disabled={demo||busy||dirty||exporting} onClick={download}>{exporting?t('正在生成…')+' '+exportProgress:t('下载成品 ZIP')}</button>
          <p className="muted">{t('从已批准原图生成统一 1080px 宽 JPEG，不保留 GPS；同时附上文案。')}</p>
        </>}
        {exportError&&<p role="alert">{t('导出失败：请确认批准、原图格式和版本；单张最多 25 MB，且清晰度足够。')}</p>}
        {rejecting && <div className="approval-note">
          <label>{t('不采用原因')}<select value={feedbackCategory} onChange={e=>setFeedbackCategory(e.target.value)}><option value="">{t('请选择原因')}</option>{Object.entries(feedbackLabelsFor()).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label>{t('补充说明（可选）')}<textarea value={feedbackNote} maxLength={400} rows={3} onChange={e=>setFeedbackNote(e.target.value)}/></label>
          <p className="muted">{t('反馈会作为后续制稿的参考，不会自行更改审核规则。')}</p>
          <div className="decision-secondary">
            <button className="button danger" disabled={busy||!feedbackCategory||(feedbackCategory==='other'&&!feedbackNote.trim())} onClick={()=>update({...draft,feedback:{category:feedbackCategory,note:feedbackNote}},'trash')}>{t('确认不采用')}</button>
            <button className="button secondary" disabled={busy} onClick={()=>setRejecting(false)}>{t('取消')}</button>
          </div>
        </div>}
        </>}
      </section>
      </article>
      {!demo&&draft.status==='approved'&&(publishingEnabled||draft.approvalSource==='owner_scheduled_v1')&&<Publishing draft={draft} onChange={onPublication} disabled={dirty} schedule={publishingSchedule} onSettings={onPublishingSettings} />}
    </>
  );
}
function Settings({ session, notify }) {
  const {t,locale,date}=useI18n();
  const startInput=useRef(null), endInput=useRef(null);
  const [folder, setFolder] = useState(""),
    [range,setRange] = useState("1m"),
    [start, setStart] = useState(() => dayInShanghai(-30)),
    [end, setEnd] = useState(() => dayInShanghai(0)),
    [maxPhotos,setMaxPhotos] = useState(50),
    [locationHint,setLocationHint] = useState(""),
    [jobs, setJobs] = useState([]),
    [lifecycleState, setLifecycleState] = useState(null),
    [backlogPaused,setBacklogPaused]=useState(false),
    [busy, setBusy] = useState(false);
  const refresh = async (restore=false) => {
    try {
      const [rows, lifecycle]=await Promise.all([api("/api/jobs"), api("/api/settings")]);
      setJobs(rows);
      setLifecycleState(lifecycle);
      if(restore && rows[0]) {
        const last=rows[0];
        setFolder(last.folder||"");
        setRange(last.selection?.range||"1m");
        if(last.selection?.start) setStart(last.selection.start);
        if(last.selection?.end) setEnd(last.selection.end);
        setMaxPhotos(Math.min(100,last.maxPhotos||50));
        setLocationHint(last.locationHint||"");
      }
    } catch (e) { notify(e.message); }
  };
  useEffect(() => {
    if (!session?.user) return;
    refresh(true);
    let timer;
    let stopped=false;
    let inFlight=false;
    const run=()=>{
      if(stopped||document.visibilityState==='hidden'||inFlight)return;
      inFlight=true;
      refresh().finally(()=>{inFlight=false;});
    };
    const schedule=()=>{
      clearInterval(timer);
      if(document.visibilityState!=='hidden')timer=setInterval(run,15000);
    };
    const onVisibility=()=>{schedule();if(document.visibilityState!=='hidden')run();};
    document.addEventListener('visibilitychange',onVisibility);
    schedule();
    return ()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',onVisibility);};
  }, [session?.user?.login]);
  const createJob = async () => {
    setBusy(true);
    try {
      const selectedDates=range==="custom"
        ? {start:startInput.current?.value,end:endInput.current?.value}
        : {start,end};
      await api("/api/jobs", "POST", { folder, range, ...selectedDates, maxPhotos, locationHint });
      notify("任务已排队。处理器会先扫描所选范围，再自动分批整理草稿。");
      await refresh();
    } catch (e) { notify(e.message); }
    finally { setBusy(false); }
  };
  const stopJob=async id=>{
    try { await api(`/api/jobs/${id}/stop`,"POST",{}); await refresh(); }
    catch(e) { notify(e.message); }
  };
  const callback = (path) => location.origin + path;
  return (
    <div className="settings">
      <section>
        <h2>{t("GitHub 登录")}</h2>
        <p>
          {session?.user
            ? t("当前账号：{user}",{user:session.user.login})
            : session?.githubConfigured
              ? t("已配置，等待登录。")
              : t("尚未配置。为这个新网站单独创建一个 GitHub OAuth App。")}
        </p>
        {!session?.user && (
          <a className="button secondary" href="/auth/github/start">{t("使用 GitHub 登录")}</a>
        )}
        <details>
          <summary>{t("部署者配置说明")}</summary>
          <p>{t("创建 OAuth App，将回调地址设置为：")}</p>
          <code>{callback("/auth/github/callback")}</code>
          <p>{t("在 Cloudflare 的加密 Secret 中配置 GITHUB_CLIENT_ID、GITHUB_CLIENT_SECRET；ALLOWED_GITHUB_USERS 仅填写允许登录的 GitHub 用户名。")}</p>
          <a
            href="https://github.com/settings/developers"
            target="_blank"
            rel="noreferrer"
          >{t("打开 GitHub 开发者设置")}</a>
        </details>
      </section>
      <section>
        <h2>{t("OneDrive 照片来源")}</h2>
        <p>
          {session?.onedriveConnected
            ? t("已授权连接。按指定文件夹和时间读取照片。")
            : t("尚未连接。授权时仅申请读取文件，不修改或删除原图。")}
        </p>
        <a
          className={
            "button secondary " + (!session?.user ? "disabled-link" : "")
          }
          aria-disabled={!session?.user}
          href={session?.user ? "/auth/microsoft/start" : undefined}
        >
          {session?.onedriveConnected ? t("重新授权 OneDrive") : t("连接 OneDrive")}
        </a>
        <details>
          <summary>{t("首次连接需要配置 Microsoft 应用")}</summary>
          <p>{t("在 Microsoft Entra 应用注册中新建应用，支持个人 Microsoft 账户，平台选择 Web，回调地址：")}</p>
          <code>{callback("/auth/microsoft/callback")}</code>
          <p>{t("配置 MICROSOFT_CLIENT_ID、MICROSOFT_CLIENT_SECRET 和 TOKEN_ENCRYPTION_KEY 后，再点击连接。应用使用 Files.Read 和 offline_access；微软权限覆盖可读取文件，PhotoStory 按选定文件夹限制处理范围。")}</p>
          <a
            href="https://entra.microsoft.com/"
            target="_blank"
            rel="noreferrer"
          >{t("打开 Microsoft Entra")}</a>
        </details>
        <label>{t("照片文件夹（相对 OneDrive 根目录）")}<input dir="ltr"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder={t("例如：Pictures/Camera Roll")}
          />
        </label>
        <label>{t("照片范围")}<select value={range} onChange={e=>setRange(e.target.value)}>
            <option value="1m">{t("最近一个月")}</option>
            <option value="3m">{t("最近三个月")}</option>
            <option value="6m">{t("最近六个月")}</option>
            <option value="12m">{t("最近一年")}</option>
            <option value="all">{t("全部照片")}</option>
            <option value="custom">{t("自定义日期")}</option>
          </select>
        </label>
        {range==="custom" && (
        <div className="date-fields">
          <label>{t("开始日期")}<input
              ref={startInput}
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>{t("结束日期（包含当天）")}<input
              ref={endInput}
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>)}
        <div className="date-fields">
          <label>{t("每批最多分析")}<select value={maxPhotos} onChange={e=>setMaxPhotos(Number(e.target.value))}>
              <option value={20}>{t("20 张")}</option><option value={50}>{t("50 张")}</option><option value={100}>{t("100 张")}</option>
            </select>
          </label>
          <label>{t("地点备注（可选）")}<input value={locationHint} maxLength={160} onChange={e=>setLocationHint(e.target.value)} placeholder={t("国家或地区；留空则按画面描述")} />
          </label>
        </div>
        <p className="muted">{t("按拍摄时间筛选，时区 Asia/Shanghai。先扫描整个范围，再自动分批分析；照片多不会整批失败。 以连续拍摄时间、可用的粗略地点和画面主题分组，没有可靠地点时不会编造地名。 已处理的相同版本照片会复用记录；无拍摄时间的文件会跳过。")}</p>
        {range==="all" && <p className="approval-note">{t("“全部”会持续分批处理这个文件夹内的合格照片，可能消耗较多 Codex 额度。可在任务列表停止后续批次。")}</p>}
        <button
          className="button primary"
          disabled={!session?.onedriveConnected || busy || !folder.trim() || jobs.some(j=>["pending","running"].includes(j.status))}
          onClick={createJob}
        >{t("创建选片任务")}</button>
        <p className="muted">{t("预览图会发送到你配置的 Codex 服务进行辨识。不确定或不适合公开的照片不进入草稿。")}</p>
      </section>
      <section>
        <h2>{t("Codex 处理器")}</h2>
        <p>{t("AI 文案语言：{language}。更改网站语言不会改写草稿。",{language:session?.captionLanguage||"en"})}</p>
        <p>{t("选择适合你的部署方式。两种模式都只用 Codex，不自动切换付费 API。")}</p>
        <details>
          <summary>{t("从零部署：Codex CLI 模式")}</summary>
          <p>{t("在独立 Linux VPS 上安装 Codex CLI 并登录已有账号，即可选片和生成文案，无需 AIGateway。")}</p>
        </details>
        <details>
          <summary>{t("已有服务：AIGateway 模式")}</summary>
          <p>{t("接入你已部署的兼容 AIGateway，复用其 Codex 能力。登录是否需要另行配置，取决于现有服务的运行账户和凭据管理。")}</p>
        </details>
        <p><a href={locale.startsWith("zh")?"https://github.com/Pigbibi/PhotoStory/blob/main/docs/ai-setup.zh-CN.md":"https://github.com/Pigbibi/PhotoStory/blob/main/README.md#ai-caption-language"} target="_blank" rel="noreferrer">{t("查看 AI 配置教程、密钥和权限说明 ↗")}</a></p>
        <p><a href="https://github.com/Pigbibi/PhotoStory/blob/main/docs/github-actions-processor.zh-CN.md" target="_blank" rel="noreferrer">GitHub Actions + CodexGateway</a></p>
        {session?.user && (
          <>
            <button className="text-button" onClick={()=>refresh()}>{t("刷新任务状态")}</button>
            <ul className="jobs">
              {jobs.map((j) => (
                <li key={j.id}>
                  {date(j.created)}
                  <strong>
                    {t(JOB_STATUS[j.status]||"")}
                  </strong>
                  {j.progress && <p className="job-progress">
                    {j.progress.phase==="scanning" ? t("正在扫描 · 已发现 {count} 张候选",{count:j.progress.total}) : t("已处理 {done} / {total} 张 · {batches} 批",{done:j.progress.processed,total:j.progress.total,batches:j.progress.batches})}
                    {j.analysisLimit && t(" · 本次分析 {done} / {total} 张",{done:j.progress.analyzed||0,total:j.analysisLimit})}
                    {j.status==='pending' && backlogPaused && t(' · 待审核已达阈值，暂停后续批次')}
                  </p>}
                  {j.status==='failed' && <p className="job-progress" role="alert">{t("处理失败，未自动重试")}</p>}
                  {["pending","running"].includes(j.status) && (
                    <button className="text-button" disabled={j.stopRequested} onClick={()=>stopJob(j.id)}>
                      {j.stopRequested ? t("本批结束后停止") : t("停止后续批次")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <h2>Instagram</h2>
        <p>{t("Instagram 账号连接不会发布照片。")}</p>
        {session?.user && <>
          {session.instagram?.connected && <p>{t("已连接：@{username}",{username:session.instagram.username})}</p>}
          {session.instagram?.expires && <p>{t("授权有效期至 {date}。",{date:date(session.instagram.expires)})}</p>}
          {session.instagram?.autoRefresh && session.instagram.connected && <p>{t(session.instagram.refreshState==='failed'?"自动续期暂未成功，将于一天后重试；若授权已过期，请重新连接。":"自动续期已启用：有效期不足 30 天时更新。")}</p>}
          {session.instagram?.lastRenewedAt && <p>{t("上次自动续期：{date}。",{date:date(session.instagram.lastRenewedAt)})}</p>}
          {session.instagram?.configured
            ? <a className="button secondary" href="/auth/instagram/start">{t(session.instagram.username ? "重新连接 Instagram" : "连接 Instagram")}</a>
            : <p>{t("请先配置 Instagram 应用及回调地址。")}</p>}
        </>}
        <p><a href={locale.startsWith('zh') ? "https://github.com/Pigbibi/PhotoStory/blob/main/docs/instagram-setup.zh-CN.md" : "https://github.com/Pigbibi/PhotoStory/blob/main/docs/instagram-setup.md"} target="_blank" rel="noreferrer">{t("Instagram 配置教程")}</a></p>
      </section>
      {session?.user && <Suspense fallback={<p>{t("正在读取制作与保留规则…")}</p>}><LifecycleSettings api={api} notify={notify} folder={folder} onStatus={setBacklogPaused} settingsData={lifecycleState} onSettingsChange={setLifecycleState} onRefresh={refresh}/></Suspense>}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<I18nProvider><ThemeProvider><App /></ThemeProvider></I18nProvider>);
