import React, { useState } from "react";
import {useI18n} from "./i18n.jsx";
import {localizedDraftText} from "./i18n-core.mjs";
import {Publishing} from "./Publishing.jsx";
import {showExport} from "./view-state.mjs";
import {frameStyle,photoFrame} from "../worker/framing.mjs";
import {aspects,feedbackCategories} from "../worker/vocabulary.mjs";
const feedbackLabels={not_scenery:'不是景点或风景',wrong_place_time:'地点或时间不符',incoherent:'照片主题不连贯',weak_cover:'封面或构图较弱',inaccurate_caption:'文案或标签不准确',ordinary:'普通或重复',other:'其他原因'};
const ASPECT_LABELS={'4:5':'4:5 竖版','1:1':'1:1 方形','3:2':'3:2 横版'};
// Labels are UI copy; the codes themselves come from the shared vocabulary so a
// new aspect or feedback category cannot silently render as blank.
const feedbackLabelsFor=()=>Object.fromEntries(feedbackCategories.map(code=>[code,feedbackLabels[code]]));
/** Postage and postmark. The mark is dashed until the draft is approved; the status text is elsewhere. */
export function Stamp({ src }) {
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
export default function Editor({ draft, relatedDrafts=[], demo, busy, update, onPublication, publishingEnabled, publishingSchedule, onPublishingSettings }) {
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
  const removePhoto = () => {
    set("photos", form.photos.filter((_, i) => i !== index));
    setIndex(0);
  };
  const editable = draft.status !== "trash" && !busy;
  const photoNode = (
    <img
      key={photo.id}
      className="main-photo"
      style={{...mainFrame,"--photo-ratio":mainFrame.aspectRatio}}
      src={demo ? "/demo-coast.webp" : "/api/photos/" + photo.id}
      alt={photo.alt}
      onLoad={() => setPhotoFailedId('')}
      onError={() => setPhotoFailedId(photo.id)}
    />
  );
  return (
    <>
      <article className={draft.status==='approved' ? "postcard is-approved" : "postcard"}>
      <section className="canvas" aria-label={t("照片预览")}>
        {form.photos.length > 1 && <div className="filmstrip">
          {form.photos.map((p, i) => (
            <button
              key={p.id}
              className={[i === index ? "selected" : "", reviewConcerns.has(p.id) ? "has-review-concern" : ""].filter(Boolean).join(' ')}
              onClick={() => setIndex(i)}
              aria-label={t("查看第 {count} 张照片",{count:i+1})+(i === 0 ? t(" · 封面") : "")}
              aria-pressed={i === index}
              aria-describedby={reviewConcerns.has(p.id) ? `photo-review-${i}` : undefined}
            >
              <img
                src={demo ? "/demo-coast.webp" : "/api/photos/" + p.id}
                alt=""
                style={frameStyle(form.aspect,p.frame)}
              />
            </button>
          ))}
        </div>}
        <div className="mat">
          {feedPreview ? (
            <div className="ig-preview-card">
              <div className="ig-preview-head">
                <span className="ig-avatar" aria-hidden="true">PS</span>
                <strong>PhotoStory</strong>
                <span className="muted">{form.aspect || "4:5"}</span>
              </div>
              {photoNode}
              <div className="ig-preview-body">
                {localizedDraftText(form,'title',locale) && <p className="ig-preview-title" dir="auto">{localizedDraftText(form,'title',locale)}</p>}
                <p className="ig-preview-caption" dir="auto">{form.caption}</p>
                {form.hashtags && <p className="ig-preview-tags" dir="auto">{form.hashtags}</p>}
              </div>
            </div>
          ) : (
            photoNode
          )}
        </div>
        <div className="photo-bar">
          {photoFailedId === photo.id && <p className="review-warning" role="alert">{t("图片存储暂不可用，请检查 R2 连接。")}</p>}
          <div className="tool-row">
            <fieldset disabled={!editable} aria-label={t("整组构图")}>
              <button type="button" aria-pressed={currentFrame.mode === "fit"} onClick={() => setFrame({mode:"fit"})}>{t("完整照片")}</button>
              <button type="button" aria-pressed={currentFrame.mode === "crop"} onClick={() => setFrame({mode:"crop"})}>{t("裁满 {aspect}",{aspect:form.aspect || "4:5"})}</button>
              <select aria-label={t("统一尺寸")} value={form.aspect||'4:5'} onChange={e=>set('aspect',e.target.value)}>
                {aspects.map(value=><option key={value} value={value}>{t(ASPECT_LABELS[value]||value)}</option>)}
              </select>
            </fieldset>
            <div className="tool-end">
              {draft.status!=='trash' && form.photos.length > 1 && <fieldset disabled={locked}>
                <button type="button" onClick={() => move(-1)} disabled={index === 0}>{t("前移")}</button>
                <button type="button" onClick={() => move(1)} disabled={index === form.photos.length - 1}>{t("后移")}</button>
                <button type="button" onClick={removePhoto}>{t("移出这篇")}</button>
              </fieldset>}
              <button type="button" aria-pressed={feedPreview} onClick={() => setFeedPreview((v) => !v)}>{feedPreview ? t("返回明信片编辑") : t("预览发布效果")}</button>
            </div>
          </div>
          {currentFrame.mode==='crop' && <fieldset className="crop-row" disabled={!editable} aria-label={t("裁剪填满")}>
            <label>{t("水平位置")}<input dir="ltr" type="range" min="0" max="100" value={currentFrame.x} onChange={e=>setFrame({x:Number(e.target.value)})}/></label>
            <label>{t("垂直位置")}<input dir="ltr" type="range" min="0" max="100" value={currentFrame.y} onChange={e=>setFrame({y:Number(e.target.value)})}/></label>
            <p className="muted">{t("同一篇使用统一画布。逐张检查裁剪后的主体；留边模式保留完整画面。这里只保存构图参数和预览，正式发布图仍需从 OneDrive 原图生成。")}</p>
          </fieldset>}
        </div>
      </section>
      <section className="editor" aria-label={t("帖子编辑")}>
        <div className="card-head">
          <label className="title-label">{t("主题")}<textarea
              className="title-input"
              dir="auto"
              rows={1}
              readOnly={draft.status==='trash'||locked}
              value={localizedDraftText(form,'title',locale)}
              maxLength={160}
              onChange={(e) => setForm(f=>({...f,title:e.target.value.replace(/\n/g,' '),translations:undefined}))}
            />
          </label>
          <Stamp src={demo ? "/demo-coast.webp" : "/api/photos/" + form.photos[0].id} />
        </div>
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
        <p className="selection-reason">{localizedDraftText(form,'reason',locale)}{!demo && <> {t("照片为私有预览。原始文件保留在 OneDrive。")}</>}</p>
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
