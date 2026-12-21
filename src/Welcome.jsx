import React from "react";
import {useI18n} from "./i18n.jsx";
import {Stamp} from "./Editor.jsx";

/** Signed-out page: the two sides of one postcard. The address lines hold the actions. */
export default function Welcome({session,startDemo}) {
  const {t}=useI18n();
  return <section className="welcome">
    <div className="welcome-front">
      <img src="/demo-coast.webp" width="1448" height="1086" alt={t("AI 生成的海岸示意图，不是用户照片")} />
    </div>
    <div className="welcome-back">
      <div className="welcome-message">
        <h1>{t("慢慢挑，喜欢了再分享。")}</h1>
        <p>{t("从 OneDrive 限定范围挑选风景照，起草配文并经 AI 复核；每篇由你亲手批准后才进入发布队列。")}</p>
      </div>
      <div className="welcome-address">
        <Stamp src="/demo-coast.webp" />
        <a className="button primary" href="/auth/github/start">{t("使用 GitHub 登录")}</a>
        <button type="button" className="address-line" onClick={startDemo}>{t("先体验审核流程")}</button>
        <p className="address-line muted">{t("示意图片由 AI 生成。真实照片仅登录后可见。")}</p>
        {session && !session.githubConfigured && <p className="address-line muted">{t("首次部署：请在「连接设置」完成 GitHub 应用配置。")}</p>}
      </div>
    </div>
  </section>;
}
