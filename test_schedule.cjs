const assert=require('node:assert/strict');
const fs=require('node:fs');
const React=require('react');
const {renderToStaticMarkup:html}=require('react-dom/server');
const {transformSync}=require('esbuild');
const window={location:{origin:'http://localhost'}, DATA:{
  today:'2026-12-16', pets:[{id:'p',name:'Pip'}], vets:[], reminders:[],
  visits:[{id:1,petId:'p',date:'2027-01-03',title:'Next visit',upcoming:true},
          {id:2,petId:'p',date:'2024-02-29',title:'Previous visit',upcoming:false}],
  care:[{key:'visit-1',due:'2027-01-03',title:'Next visit'},
        {key:'next-1',petId:'p',due:'2027-01-03',title:'Medication due'}],
  records:{p:[{date:'2024-02-29',title:'Annual screening',note:'Sample note'}]},
  vaccines:{p:[{given:'2024-02-29',name:'Vaccine A'}]},
  log:[{pet_id:'p',happened:'2024-02-29T13:45',title:'Medication A',action:'dose'}]
}};
let cursor=0, state=[], modal;
const hook=(value)=>{
  const i=cursor++;
  if (!(i in state)) state[i]=value;
  return [state[i],next=>state[i]=next];
};
for (const name of ['icons','helpers','globalscreens','modals']) {
  const source=fs.readFileSync(name+'.jsx','utf8');
  const {code}=transformSync(source,{loader:'jsx'});
  Function('React','window',code)(name==='globalscreens'?{...React,useState:hook}:React,window);
}
function render(){
  cursor=0;
  return window.Schedule({openModal:(type,item,initialDate)=>modal={type,item,initialDate}});
}
function find(tree,predicate){
  if (!tree || typeof tree!=='object') return;
  if (Array.isArray(tree)) {
    for(const elem of tree){const found=find(elem,predicate);if(found)return found;}
  } else if (predicate(tree.props)) return tree.props;
  else return find(tree.props.children,predicate);
}
function click(label) {
  const target=find(render(),props=>props.children===label || props['aria-label']===label);
  assert.ok(target,label);
  target.onClick();
}
click('Next month');
assert.match(html(render()),/January 2027/);
assert.equal(html(render()).match(/Next visit/g).length,1);
click('January 3, 2027, 2 items');
assert.match(html(render()),/Medication due/);
for (const name of ['Add appointment','Add reminder','Add record']) {
  click(name);
  assert.equal(modal.item,null);
  assert.match(html(React.createElement(window.AppModal,modal)),/value="2027-01-03"/);
}
click('Previous month');
assert.match(html(render()),/December 2026/);
click('History');
for (const label of ['Annual screening','Vaccine A','Medication A','Previous visit']) assert.ok(html(render()).includes(label));
assert.ok(!html(render()).includes('Next visit'));
click('Feb 29, 2024');
assert.match(html(render()),/February 29, 2024, 4 items/);
click('February 1, 2024, 0 items');
assert.match(html(render()),/No entries for this date/);
find(render(),p=>p.type==='date').onChange({target:{value:'2027-01-03',validity:{valid:true}}});
assert.match(html(render()),/Medication due/);
click('Today');
assert.match(html(render()),/December 16, 2026/);
console.log('Schedule passed: day, month, year boundary, leap day, history, empty day, date jump and all three forms');
window.DATA.reminders.push({id:3,due:'2026-12-10'});
window.DATA.care.push(
  {key:'r-3',petId:'p',title:'Overdue task',due:'2026-12-10',days:-6},
  {key:'r-4',petId:'p',title:'Paused task',due:'2026-12-10',days:-6,snooze:'2026-12-20'}
);
click('Due now');
const due = html(render());
for(const name of ['Overdue task','Complete','Snooze 7 days','Reschedule']) assert.ok(due.includes(name), name);
assert.doesNotMatch(due,/Paused task|Next visit/);
console.log('PASS due reminders and snooze exclusion');
