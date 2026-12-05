import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

async function ui(t){
 const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false}});
 t.after(()=>vite.close());
 const history=await vite.ssrLoadModule('/src/History.jsx');
 const {I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx');
 return {History:history.default,PostcardWall:history.PostcardWall,I18nProvider};
}
const render=(I18nProvider,children)=>renderToStaticMarkup(React.createElement(I18nProvider,null,children));
const records=[
 {draftId:'post-a',username:'owner',at:Date.parse('2026-05-01T04:30:00Z'),photos:3,mediaId:'100'},
 {draftId:'post-b',username:'landscapes',at:Date.parse('2026-04-12T09:00:00Z'),photos:1,mediaId:'200'},
];

test('history is a postcard wall with date postmarks, photo counts and handles',async t=>{
 const {PostcardWall,I18nProvider}=await ui(t);
 const html=render(I18nProvider,React.createElement(PostcardWall,{records,onOpenDraft:()=>{}}));
 assert.match(html,/class="postcard-wall"/);
 assert.equal((html.match(/class="postcard-wall-card"/g)||[]).length,2);
 assert.match(html,/class="postcard-wall-date">May 1, 2026</);
 assert.match(html,/class="postcard-wall-count">Photos · 3</);
 assert.match(html,/class="postcard-wall-handle"><bdi dir="ltr">@owner<\/bdi>/);
 assert.match(html,/class="postcard-wall-handle"><bdi dir="ltr">@landscapes<\/bdi>/);
 assert.match(html,/<button type="button" class="postcard-wall-card"/);
 assert.match(html,/aria-label="Open post published May 1, 2026 by @owner"/);
 assert.ok(!html.includes('<table'),'the old table must be gone');
});

test('a record without an image URL keeps the blank postcard art',async t=>{
 const {PostcardWall,I18nProvider}=await ui(t);
 const html=render(I18nProvider,React.createElement(PostcardWall,{records,onOpenDraft:()=>{}}));
 assert.equal((html.match(/postcard-art postcard-art-empty/g)||[]).length,2);
 assert.ok(!html.includes('<img'),'no cover is fetched for records without a cover photo id');
});

test('a record with a cover photo id renders the cover from /api/photos',async t=>{
 const {PostcardWall,I18nProvider}=await ui(t);
 const html=render(I18nProvider,React.createElement(PostcardWall,{
  records:[{...records[0],coverPhotoId:'photo-123'}],
  onOpenDraft:()=>{},
 }));
 assert.match(html,/class="postcard-wall-photo" src="\/api\/photos\/photo-123"/);
 assert.match(html,/alt="Cover photo of the post published on May 1, 2026"/);
 assert.ok(!html.includes('postcard-art-empty'));
});

test('an empty history shows the empty postcard art and no cards',async t=>{
 const {PostcardWall,I18nProvider}=await ui(t);
 const html=render(I18nProvider,React.createElement(PostcardWall,{records:[],onOpenDraft:()=>{}}));
 assert.match(html,/class="empty history-empty"/);
 assert.match(html,/data-kind="empty"/);
 assert.ok(!html.includes('postcard-wall-card'));
});

test('the history panel keeps the loading postcard art before data arrives',async t=>{
 const {History,I18nProvider}=await ui(t);
 const api=()=>Promise.resolve({posts:0,photos:0,uniquePhotos:0,records:[]});
 const html=render(I18nProvider,React.createElement(History,{api,onOpenDraft:()=>{}}));
 assert.match(html,/role="status" aria-busy="true"/);
 assert.match(html,/data-kind="loading"/);
});
