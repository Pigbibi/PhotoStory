import React,{useEffect,useState} from 'react';
import PostcardArt from './postcard-art.jsx';
import {useI18n} from './i18n.jsx';

// Covers come from the first published photo through the same /api/photos route
// the review desk uses. Temporary images can be cleaned up after publishing; a
// missing image falls back to the blank postcard.
const coverURL=record=>typeof record?.coverPhotoId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(record.coverPhotoId)
 ?'/api/photos/'+encodeURIComponent(record.coverPhotoId):'';
function Cover({src,alt}){
 const [broken,setBroken]=useState(false);
 if(!src||broken)return <PostcardArt kind="empty" />;
 return <img className="postcard-wall-photo" src={src} alt={alt} loading="lazy" onError={()=>setBroken(true)} />;
}

const dayOf=(value,locale)=>{
 const date=new Date(value);
 if(Number.isNaN(date.getTime()))return '';
 return new Intl.DateTimeFormat(locale,{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Shanghai'}).format(date);
};

// A published post is a postcard: blank art or cover, the date as its postmark,
// the photo count and the Instagram handle. The whole card is one focusable
// control so keyboard users get the same entry point as a pointer.
export function PostcardWall({records=[],onOpenDraft}){
 const {t,locale}=useI18n();
 if(!records.length)return <div className="empty history-empty"><PostcardArt kind="empty" /></div>;
 return <ul className="postcard-wall" aria-label={t('Publication history')}>
  {records.map(record=>{
   const date=dayOf(record.at,locale),cover=coverURL(record);
   return <li className="postcard-wall-item" key={record.draftId||record.mediaId}>
    <button type="button" className="postcard-wall-card" aria-label={t('Open post published {date} by @{username}',{date,username:record.username})} onClick={()=>onOpenDraft?.(record.draftId)}>
     <span className="postcard-wall-cover">
      <Cover src={cover} alt={t('Cover photo of the post published on {date}',{date})} />
     </span>
     <span className="postcard-wall-meta">
      <span className="postcard-wall-date">{date}</span>
      <span className="postcard-wall-count">{t('Photos')} · {record.photos}</span>
     </span>
     <span className="postcard-wall-handle"><bdi dir="ltr">@{record.username}</bdi></span>
    </button>
   </li>;
  })}
 </ul>;
}

export default function History({api,onOpenDraft}){
 const {t}=useI18n(),[data,setData]=useState(null),[matching,setMatching]=useState(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[confirming,setConfirming]=useState(false),[running,setRunning]=useState(false);
 useEffect(()=>{api('/api/history').then(setData).catch(()=>setFailed(true));api('/api/history/matches').then(setMatching).catch(()=>setMatching(null));},[api]);
 const confirmMatches=async()=>{if(!matching?.proposals?.length)return;setConfirming(true);setFailed(false);try{const value=await api('/api/history/matches/confirm','POST',{matches:matching.proposals.map(({instagramId,photoId})=>({instagramId,photoId}))});setMatching(value);setData(await api('/api/history'));}catch{setFailed(true);}finally{setConfirming(false);}};
 const runMatching=async()=>{setRunning(true);setFailed(false);try{await api('/api/history/matches/run','POST',{});}catch{setFailed(true);}finally{setRunning(false);}};
 return <section className="settings-panel history-panel">
  <div className="history-head">
   <div>
    <h2>{t('Publication history')}</h2>
    <p className="muted">{t('Published records remain after Instagram deletion or temporary image cleanup.')}</p>
   </div>
   <div className="history-actions">
    <button className="button secondary history-action" disabled={busy||!data} onClick={async()=>{setBusy(true);setFailed(false);try{setData(await api('/api/history/sync','POST',{}));}catch{setFailed(true);}finally{setBusy(false);}}}>{t('Read Instagram history page')}</button>
    {data&&<button className="button secondary history-action" disabled={running} onClick={runMatching}>{t('Check history again')}</button>}
   </div>
  </div>
  {failed&&<p role="alert">{t('操作没有完成。请检查连接状态；未自动重试。')}</p>}
  {!data&&!failed&&<div className="empty history-empty" role="status" aria-busy="true"><PostcardArt kind="loading" /></div>}
  {data&&<>
   <div className="history-stats">
    <div className="sum-card"><span className="sum-label">{t('Publication history')}</span><strong>{t('History totals',{posts:data.posts,photos:data.photos,unique:data.uniquePhotos})}</strong></div>
    {data.instagram&&<div className="sum-card"><span className="sum-label">Instagram</span><strong>{t('Instagram history totals',{posts:data.instagram.posts,photos:data.instagram.photos})}</strong><span className="muted">{t(data.instagram.complete?'Inventory complete':'More pages remaining')}</span></div>}
    {matching&&<div className="sum-card"><span className="sum-label">OneDrive</span><strong>{t('Historical match status',{confirmed:matching.confirmedCount,proposals:matching.proposalCount})}</strong><span className="muted">{t('Historical matches require confirmation before exclusion.')}</span>{matching.pendingCount>0&&<button className="button secondary history-action" disabled={confirming} onClick={confirmMatches}>{t('Confirm all visible matches')}</button>}</div>}
   </div>
   <p className="notice history-banner">{t('History coverage warning')}</p>
   <PostcardWall records={data.records} onOpenDraft={onOpenDraft} />
  </>}
 </section>;
}
