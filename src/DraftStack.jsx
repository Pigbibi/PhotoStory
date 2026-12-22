import React from "react";
import {useI18n} from "./i18n.jsx";
import {localizedDraftText} from "./i18n-core.mjs";
import {nextOwnerWindow} from "./Publishing.jsx";

/** The drafts waiting in this view, above the open postcard so switching never needs a scroll. */
export function DraftStack({title,drafts,selectedId,demo,onSelect,onSettings}) {
  const {t,locale}=useI18n();
  return <aside className="draft-stack" aria-label={t("主题草稿")}>
    <h1>{t(title||"")}<span className="contact-count">{drafts.length}</span></h1>
    <div className="draft-row-list">
      {drafts.map(d=>{
        const hasFlag=d.strictReviewEvidence?.screens?.some(s=>Array.isArray(s?.flags)&&s.flags.length>0);
        return <button key={d.id} type="button" className="draft-row" aria-pressed={d.id===selectedId} onClick={()=>onSelect(d.id)}>
          <img className={hasFlag?"flagged":""} src={demo?"/demo-coast.webp":d.photos?.[0]&&"/api/photos/"+d.photos[0].id} alt="" />
          <span><span className="draft-title">{localizedDraftText(d,'title',locale)}</span><small>{t("{count} 张",{count:d.photos?.length??0})}</small></span>
        </button>;
      })}
    </div>
    {!demo&&<button type="button" className="text-button" onClick={onSettings}>{t("管理照片来源")}</button>}
  </aside>;
}

/** Publishing mode, cadence and account as one line of facts above the queue. */
export function QueueFacts({session,onSettings}) {
  const {t,date}=useI18n();
  const schedule=session.publishingSchedule,next=nextOwnerWindow(schedule),instagram=session.instagram;
  return <dl className="queue-facts">
    <div><dt>{t("发布模式")}</dt><dd>{schedule?.publishMode==="automatic"?t("严格 AI 自动发布"):t("人工发布（默认）")}</dd></div>
    <div><dt>{t("发布节奏")}</dt><dd>{next?date(next):t("尚未设置")}</dd></div>
    <div><dt>Instagram</dt><dd>{instagram?.connected&&instagram?.username
      ?t("已连接：@{username}",{username:instagram.username})
      :<button type="button" className="text-button" onClick={onSettings}>{instagram?.configured?t("连接 Instagram"):t("请先配置 Instagram 应用及回调地址。")}</button>}</dd></div>
  </dl>;
}
