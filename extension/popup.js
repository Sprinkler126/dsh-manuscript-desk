import {phrases,labels} from './phrases.js'

const el=s=>document.querySelector(s)
const tabs=['索取材料','回复作者','收藏','最近','内部汇报','全部']
const status=el('[role=status]')
const query=el('#query')
const pattern=/\{\{([a-zA-Z]\w*)\}\}/g
let tab='索取材料', selected=[], values=new Map(), cards
let prefs={custom:[],stars:[],recent:[]}
try {
  const saved=localStorage.getItem('ae')
  if(saved) prefs=JSON.parse(saved)
} catch {status.textContent='本机配置读取失败，请重新导入'}
function save(patch) {
  const next={...prefs,...patch}
  try {localStorage.setItem('ae',JSON.stringify(next));prefs=next;return true}
  catch {status.textContent='无法保存，请检查可用空间';return false}
}
function button(text,action) {
  const b=document.createElement('button')
  b.textContent=text
  b.onclick=action
  return b
}
function updateCards() {
  const all=new Map(phrases.map(c=>[c.id,c]))
  for(const c of prefs.custom)all.set(c.id,c)
  cards=[...all.values()]
  query.placeholder='搜索全部 '+cards.length+' 张话术 · 中文或英文'
  show()
}
function show() {
  const q=query.value.trim().toLowerCase()
  const nav=el('nav')
  const list=el('#list')
  nav.replaceChildren()
  list.replaceChildren()
  for(const t of tabs) {
    const b=button(t,()=>{tab=t;query.value='';choose([])})
    b.setAttribute('aria-pressed',!q && tab===t)
    nav.append(b)
  }
  const matches=q?cards.filter(c=>[c.name,c.body,c.subject,c.group,c.purpose].join(' ').toLowerCase().includes(q)):
    tab==='最近'?prefs.recent.map(id=>cards.find(c=>c.id===id)).filter(Boolean):
    cards.filter(c=>tab==='收藏'?prefs.stars.includes(c.id):tab==='全部'||c.purpose===tab)
  if(!matches.length)list.textContent='暂无匹配话术'
  for(const c of matches) {
    const row=document.createElement('div')
    const picked=selected.includes(c)
    row.className='item'+(picked?' selected':'')
    if(c.purpose==='索取材料') {
      const input=document.createElement('input')
      input.type='checkbox'
      input.checked=picked
      input.setAttribute('aria-label','合并 '+c.name)
      input.onchange=()=>choose(picked?selected.filter(x=>x!==c):[...selected.filter(x=>x.purpose==='索取材料'),c],true)
      row.append(input)
    }
    const name=button(c.name,()=>{
      if(!picked)choose([c])
      copy()
    })
    name.title=c.body
    const marked=prefs.stars.includes(c.id)
    const star=button(marked?'★':'☆',()=>{
      if(save({stars:marked?prefs.stars.filter(id=>id!==c.id):[c.id,...prefs.stars]}))show()
    })
    star.setAttribute('aria-label',(marked?'取消收藏':'收藏')+c.name)
    const page=document.createElement('small')
    page.textContent=c.page?'P'+c.page:'自定义'
    row.append(name,page,star)
    list.append(row)
  }
}
function template() {
  return selected.map((c,i)=>(selected.length>1?(i+1)+'. ':'')+c.body).join('\n\n')
}
function update() {
  const text=template().replace(pattern,(whole,k)=>values.get(k)?.trim() || whole)
  el('#preview').textContent=text || '勾选多项材料，可合并为一段编号清单。'
  el('#copy').disabled=!text || /\{\{|\}\}/.test(text)
  status.textContent=text && el('#copy').disabled?'请补全变量后再复制':''
}
function choose(next,keep=false) {
  selected=next
  if(!keep)values.clear()
  el('#title').textContent=next.length>1?'合并索取 '+next.length+' 项':next[0]?.name || '点卡片复制，回到输入框按 Ctrl + V 粘贴'
  const fields=el('#fields')
  fields.replaceChildren()
  const keys=new Set([...template().matchAll(pattern)].map(m=>m[1]))
  for(const k of keys) {
    const label=document.createElement('label')
    label.textContent=Object.hasOwn(labels,k)?labels[k]:k
    const input=document.createElement(['summary','qc'].includes(k)?'textarea':'input')
    input.value=values.get(k) || ''
    input.oninput=()=>{values.set(k,input.value);update()}
    label.append(input)
    fields.append(label)
  }
  show()
  update()
  fields.querySelector('input,textarea')?.focus()
}
async function copy() {
  if(el('#copy').disabled)return
  const ids=selected.map(c=>c.id)
  try {await navigator.clipboard.writeText(el('#preview').textContent)}
  catch {status.textContent='复制失败，请检查剪贴板权限';return}
  if(save({recent:[...new Set([...ids,...prefs.recent])].slice(0,20)})){
    status.textContent='已复制 · Ctrl + V 粘贴'
    if(tab==='最近')show()
  }
}
el('#import').onclick=()=>el('#file').click()
el('#file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try {
    if(file.size>2000000)throw Error()
    const custom=JSON.parse(await file.text())
    if(!Array.isArray(custom) || !custom.length || custom.some(c=>
      ![c.id,c.name,c.purpose,c.body].every(v=>typeof v==='string' && v.trim()) ||
      /\{\{|\}\}/.test(c.body.replace(pattern,''))))throw Error()
    if(!confirm('用工作台导出内容更新扩展的模板和收藏？'))return
    if(!save({custom,stars:custom.filter(c=>c.star).map(c=>c.id)}))return
    choose([]);updateCards()
    status.textContent='已导入 '+custom.length+' 张话术'
  }catch {status.textContent='请导入工作台导出的 AE-cards.json'}
}
el('#copy').onclick=copy
query.oninput=()=>{show();el('#list').scrollTop=0}
updateCards()
