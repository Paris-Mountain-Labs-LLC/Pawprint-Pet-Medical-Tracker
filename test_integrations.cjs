const assert=require('node:assert/strict');
const fs=require('node:fs');
const React=require('react');
const {renderToStaticMarkup:html}=require('react-dom/server');
const {transformSync}=require('esbuild');
const window={location:{origin:'http://localhost'},DATA:{demo:false}};
for (const name of ['icons','App']) {
  const source=fs.readFileSync(name+'.jsx','utf8').replace('  function App() {','  Object.assign(window,{IntegrationCards,SetupHelp}); function App() {');
  Function('React','window',transformSync(source,{loader:'jsx'}).code)(React,window);
}
for(const id of ['google','home']) {
  let service, tested=false;
  const render=(mode,demo=false)=>window.IntegrationCards({modes:{google:mode,home:mode},results:{},demo,help:s=>service=s,test:x=>tested=x});
  const card=render('off');
  assert.ok(!html(card).includes('private.env'));
  assert.ok(!html(card).includes('Test connection'));
  const buttons=tree=>React.Children.toArray(tree).flatMap(e=>e.type==='button'?[e.props]:e.props?buttons(e.props.children):[]);
  const index=id==='google'?0:1;
  buttons(card)[index].onClick();
  assert.equal(service.id,id);
  const guide=html(React.createElement(window.SetupHelp,{service,close(){}}));
  assert.ok(guide.includes('python3 connect.py '+id));
  assert.ok(guide.includes(id==='home'?'Long-lived access tokens':'Desktop app'));
  assert.ok(guide.includes('Close setup guide'));
  assert.ok(!html(render('off',true)).includes('Test connection'));
  for(const mode of ['test','sync']){
    buttons(render(mode))[2*index+1].onClick();
    assert.equal(tested,id);
  }
}
console.log('Integration card actions, setup guides, demo mode and test buttons passed');
