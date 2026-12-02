import {LANGUAGES} from '../worker/languages.mjs';
export {LANGUAGES};
export const localeOrDefault = value => Object.hasOwn(LANGUAGES,value)?value:'en';
// A saved choice wins, then the browser's languages in order, then English.
export function preferredLocale(saved,browserLanguages=[]) {
 if(Object.hasOwn(LANGUAGES,saved??''))return saved;
 for(const tag of browserLanguages) {
  if(Object.hasOwn(LANGUAGES,tag))return tag;
  const value=String(tag).toLowerCase(), base=value.split('-')[0];
  if(base==='zh')return /^zh-(hant|tw|hk|mo)\b/.test(value)?'zh-TW':'zh-CN';
  if(Object.hasOwn(LANGUAGES,base))return base;
 }
 return 'en';
}
export const direction = locale => locale==='ar'?'rtl':'ltr';
export function translate(catalogs,locale,key,values={}) {
 const template=catalogs[localeOrDefault(locale)]?.[key]??catalogs.en?.[key]??key;
 return String(template??'').replace(/\{(\w+)\}/g,(whole,k)=>Object.hasOwn(values,k)?String(values[k]):whole);
}

// Translations are display metadata; captions and approval payloads stay intact.
export function localizedDraftText(draft,field,locale) {
 return draft.translations?.[localeOrDefault(locale)]?.[field] || draft[field];
}
