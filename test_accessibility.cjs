const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const {transformSync} = require('esbuild');
const window = {DATA:{today:'2026-12-16', vets:[], pets:[{id:'a',name:'Pip'},{id:'b',name:'Bean'}],food:{a:{}}}};
for (const file of ['icons','helpers','modals']) {
  const {code} = transformSync(fs.readFileSync(file+'.jsx','utf8'),{loader:'jsx'});
  Function('React','window',code)(React,window);
}
const render = (type,props={}) => renderToStaticMarkup(React.createElement(window.AppModal,{type,...props}));
let controls = 0;
for (const type of ['pet','record','weight','upload','visit','vet','food','vaccine','medication','reminder','household']) {
  const html = render(type,type==='food'?{pet:window.DATA.pets[0]}:{});
  const title = html.match(/aria-labelledby="([^"]+)"/)[1];
  assert.ok(html.includes('<h3 id="'+title+'"'), type);
  assert.match(html,/aria-label="Close dialog"/);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,type);
  for (const match of html.matchAll(/<(?:input|textarea|select)\b[^>]*>/g)) {
    const tag = match[0];
    if (tag.includes('type="hidden"')) continue;
    const id = tag.match(/ id="([^"]+)"/)?.[1];
    const before = html.slice(0,match.index);
    if (id) {
      assert.ok(before.includes('<label for="'+id+'">'),type+tag);
      if (tag.includes('required=')) assert.match(before,/\(required\)<\/label>$/);
    } else assert.ok(before.lastIndexOf('<label')>before.lastIndexOf('</label>'),type+tag);
    controls++;
  }
}
assert.match(render('upload'),/<option value="" selected="">Choose a pet/);
assert.match(render('upload',{preferredPet:'b'}),/<option value="b" selected="">Bean/);
assert.doesNotMatch(render('visit'),/refill/i);
assert.match(render('medication'),/Next refill/);
console.log('PASS: 11 named dialogs, '+controls+' labeled controls, pet selection and refill placement');
