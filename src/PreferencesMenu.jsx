import React, { useState, useEffect, useRef } from "react";
import {LANGUAGES} from "./i18n-core.mjs";
import {useI18n} from "./i18n.jsx";
import {useTheme} from "./theme.jsx";
const THEME_LABELS={system:'跟随系统',light:'浅色',dark:'深色'};
// One quiet pill for both preferences: the visible summary names the current
// language and theme, and the popover keeps the same stored choices.
export default function PreferencesMenu() {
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
      <span className="prefs-summary">{LANGUAGES[locale]}</span>
      <span className="prefs-dot" aria-hidden="true">·</span>
      <span className="prefs-summary prefs-theme-name">{t(THEME_LABELS[theme]||THEME_LABELS.system)}</span>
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
