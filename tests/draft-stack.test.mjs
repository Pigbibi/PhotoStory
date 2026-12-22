import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

async function load(t,file){
 const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false}});
 t.after(()=>vite.close());
 return {module:await vite.ssrLoadModule(file),i18n:await vite.ssrLoadModule('/src/i18n.jsx')};
}

test('a draft without photos still appears in the stack',async t=>{
 const {module:{DraftStack},i18n:{I18nProvider}}=await load(t,'/src/DraftStack.jsx');
 const drafts=[{id:'a',title:'Coast',photos:[{id:'p1'}]},{id:'b',title:'Empty',photos:[]},{id:'c',title:'Missing'}];
 const html=renderToStaticMarkup(React.createElement(I18nProvider,null,React.createElement(DraftStack,{title:'待审核',drafts,selectedId:'a',onSelect:()=>{},onSettings:()=>{}})));
 assert.equal((html.match(/class="draft-row"/g)||[]).length,3);
 assert.match(html,/src="\/api\/photos\/p1"/);
 assert.ok(!html.includes('/api/photos/undefined'));
});

test('the boundary shows its fallback only after a failure',async t=>{
 const {module:{default:ErrorBoundary}}=await load(t,'/src/ErrorBoundary.jsx');
 assert.deepEqual(ErrorBoundary.getDerivedStateFromError(),{failed:true});
 const boundary=new ErrorBoundary({fallback:'fallback',children:'content'});
 boundary.props={fallback:'fallback',children:'content'};
 assert.equal(boundary.render(),'content');
 boundary.state={failed:true};
 assert.equal(boundary.render(),'fallback');
});
