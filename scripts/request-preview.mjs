// Render sample data only. Do not evaluate user markup, request credentials,
// or call merchant endpoints. The only frame is the first-party demo checkout.
const { routes, operations, events } = PREVIEW_DATA
const mountId = 'paysum-request-preview'
const origin = 'https://paysum.io'
const checkout = 'POST /api/checkout-api/sessions'
const json = value => JSON.stringify(value, null, 2)
const t = key => window.paysumLanguage?.text(key) || key
const node = (name, text, cls) => {
  const n = document.createElement(name)
  if (text !== undefined) n.textContent = text
  if (cls) n.className = cls
  return n
}
function action(text, fn, cls) {
  const b = node('button', t(text),cls)
  b.dataset.previewLabel = text
  b.type = 'button'
  b.addEventListener('click', fn)
  return b
}
function menu(options,label) {
  const select = node('select')
  select.dataset.previewAria = label
  for (const value of options) select.add(new Option(value,value))
  return select
}
const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'"
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
function request(op, input) {
  const path = op.path.replace(/{(\w+)}/g, (_, key) => {
    const value = input.path?.[key]
    if (typeof value !== 'string' || !value || value==='.' || value==='..') throw Error()
    return encodeURIComponent(value)
  })
  const query = new URLSearchParams(Object.entries(input.query || {}).filter(([,v])=>v!==null&&v!==''))
  const url = origin+path+(query.size?'?'+query:'')
  const args = ['curl -X '+op.method+' '+quote(url)]
  if (op.auth) args.push("-H 'Authorization: Bearer YOUR_STORE_API_KEY'")
  if (op.sample.body) {
    if (!plain(input.body)) throw Error()
    args.push("-H 'Content-Type: application/json'", '--data '+quote(json(input.body)))
  }
  return args.join(' ' + String.fromCharCode(92) + '\n  ')
}
function markup(data) {
  const kind = data.bundle ? 'bundle' : 'product'
  for (const v of [data[kind],data.store]) if (typeof v!=='string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(v)) throw Error()
  const label = String(data.label || 'Buy now').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return '<script src="'+origin+'/embed.js" defer></script>\n<button type="button" data-'+kind+'="'+data[kind]+'" data-store="'+data.store+'">'+label+'</button>'
}
function demoData(data, embed) {
  const list = embed ? [data] : data.body?.line_items || data.body?.product_ids
  if (!Array.isArray(list) || !list.length || list.length>20) throw Error()
  const items = list.map(item => ({
    name:String(item.name || item.product_id || item.id || item).slice(0,120),
    price:Number(item.price ?? 29), quantity:Number(item.quantity ?? 1),
  }))
  if (items.some(i=>!i.name || !Number.isFinite(i.price) || i.price<0 || i.price>1e7 ||
    !Number.isInteger(i.quantity) || i.quantity<1 || i.quantity>1e4)) throw Error()
  return {items,store:embed ? data.store : 'Paysum Demo',color:embed ? data.color : undefined}
}
function displayDemo(sample, owner, signal) {
  const dialog=node('dialog',undefined,'ps-try-modal')
  const frame=node('iframe')
  const head=node('div',undefined,'ps-try-row')
  const close=action('Close',()=>dialog.close())
  head.append(node('strong',t('Demo checkout')),close)
  dialog.append(head,frame)
  dialog.setAttribute('aria-label',t('Demo checkout'))
  frame.title=t('Demo checkout')
  const abort = new AbortController()
  const cleanup=()=>{abort.abort();dialog.remove();if(owner.isConnected) owner.focus({preventScroll:true})}
  signal.addEventListener('abort',cleanup,{once:true,signal:abort.signal})
  dialog.addEventListener('close',cleanup,{once:true})
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()})
  window.addEventListener('message',e=>{
    if(e.origin!==origin || e.source!==frame.contentWindow) return
    if(e.data?.type==='PAYSUM_DOCS_READY') {
      frame.contentWindow.postMessage({type:'PAYSUM_DOCS_PREVIEW',...sample},origin)
    }
    if(e.data?.type==='PAYSUM_DEMO_COMPLETED') {
      head.firstChild.textContent=t('Demo checkout')+' · '+Number(e.data.payload?.total).toFixed(2)+' USD ✓'
    }
  },{signal:abort.signal})
  frame.src=origin+'/embed-demo?docs=true&lang='+encodeURIComponent(window.paysumLanguage?.code || 'en')
  document.body.append(dialog)
  dialog.showModal()
  close.focus()
}
let mounted
function sync() {
  const locale=window.paysumLanguage?.code||'en'
  const path=location.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2,4})?(?=\/)/i,p=>p==='/api'?p:'').replace(/\/$/,'')
  const article=document.querySelector('#content')
  const embed=path==='/embed', webhook=path==='/webhooks', all=path==='/api'
  const initial=routes[path] || (all || path==='/quickstart' ? checkout : null)
  if (mounted?.path===path && article?.contains(mounted.root)) {
    if (mounted.locale!==locale) {
      mounted.locale=locale
      mounted.relabel()
    }
    return
  }
  mounted?.cancel.abort()
  mounted?.root.remove()
  mounted=null
  if (!article || !(initial||embed||webhook)) return
  const root=node('section')
  root.id=mountId
  root.translate=false
  const cancel=new AbortController()
  // The language bundle can finish loading after the visitor starts editing.
  // Keep the textarea, caret, selected operation and response status intact.
  let edited=false
  function label(name, key, cls) {
    const element=node(name,key,cls)
    element.dataset.previewLabel=key
    return element
  }
  function relabel() {
    for (const element of root.querySelectorAll('[data-preview-label]')) {
      const value=t(element.dataset.previewLabel)
      if (element.firstChild?.nodeType===Node.TEXT_NODE) element.firstChild.data=value
    }
    for (const element of root.querySelectorAll('[data-preview-aria]')) {
      element.setAttribute('aria-label',t(element.dataset.previewAria))
    }
    if (embed && !edited && document.activeElement!==input && root.isConnected) load()
  }
  mounted={root,path,locale,cancel,relabel}
  const head=node('div',undefined,'ps-try-row')
  head.append(label('strong',embed?'Checkout embed':webhook?'Webhooks':'Request preview'))
  const reset=action('Use example',load)
  head.append(reset)
  const input=node('textarea')
  input.rows=8
  input.dir='ltr'
  input.autocomplete='off'
  input.spellcheck=false
  input.dataset.previewAria='Edit JSON'
  input.setAttribute('data-ph-no-capture','')
  input.maxLength=65536
  const hint=label('p','Local demo. No live requests. Use sample data, never secrets.','ps-try-note')
  const selector=menu(Object.keys(webhook?events:operations),webhook?'Webhooks':'Request')
  selector.dir='ltr'
  if (initial) selector.value=initial
  const error=label('p','Check the JSON and required fields.','ps-try-error')
  error.setAttribute('role','alert')
  const output=node('pre'), response=node('pre'), code=node('code'), result=node('code')
  output.dir=response.dir='ltr'
  output.append(code); response.append(result)
  const bar=node('div',undefined,'ps-try-row')
  const copy=action('Copy',async()=>{
    try {
      await navigator.clipboard.writeText(code.textContent)
      copy.textContent=t('Copied')
      setTimeout(()=>copy.textContent=t('Copy'),1400)
    } catch { const r=document.createRange(); r.selectNodeContents(code);getSelection()?.removeAllRanges();getSelection()?.addRange(r) }
  })
  let preview
  const open=action('Preview checkout',()=>displayDemo(preview,open,cancel.signal),'ps-try-main')
  bar.append(node('strong',embed?'HTML':webhook?'JSON':'cURL'),copy,open)
  const detail=node('details')
  const summary=label('summary','Example response')
  const statuses=menu([],'Example response')
  detail.append(summary,statuses,response)
  const form=label('label','Edit JSON')
  form.append(input)
  root.append(head,hint)
  if(all||webhook)root.append(selector)
  root.append(form,error,bar,output,detail)
  function show() {
    const op=operations[selector.value]
    const demo=embed || selector.value===checkout
    error.hidden=true
    open.hidden=!demo
    open.disabled=copy.disabled=false
    detail.hidden=embed||webhook
    try {
      const data=JSON.parse(input.value)
      if(!plain(data))throw Error()
      const text=embed?markup(data):webhook?json(data):request(op,data)
      if(demo) preview=demoData(data,embed)
      code.textContent=text
      if(!detail.hidden) {
        const sample=op.responses[statuses.value]
        const body=structuredClone(sample)
        if(demo && /^2/.test(statuses.value) && plain(body)) {
          body.total_amount=Number(preview.items.reduce((sum,i)=>sum+i.price*i.quantity,0).toFixed(2))
        }
        result.textContent=json(body)
      }
    } catch {
      code.textContent=result.textContent=''
      open.disabled=copy.disabled=true
      error.hidden=false
    }
  }
  function load() {
    edited=false
    const op=operations[selector.value]
    const sample=embed?{store:'your-store',product:'demo-product',label:t('Buy now'),name:'Creative toolkit',price:29,quantity:1,color:'#225eff'}:
      webhook?events[selector.value]:op.sample
    input.value=json(sample)
    form.hidden=!Object.keys(sample).length
    input.rows=Math.max(4,Math.min(11,input.value.split('\n').length))
    statuses.replaceChildren()
    if(op)for(const status of Object.keys(op.responses))statuses.add(new Option('HTTP '+status,status))
    show()
  }
  input.addEventListener('input',()=>{edited=true;show()})
  selector.addEventListener('change',load)
  statuses.addEventListener('change',show)
  relabel()
  load()
  const anchor=article.querySelector(':scope > p') || article.firstElementChild
  if(anchor)anchor.after(root)
  else article.append(root)
}
let scheduled=false
function refresh(){
  if(scheduled)return
  scheduled=true
  requestAnimationFrame(()=>{scheduled=false;sync()})
}
for(const type of ['mintlify:navigate','paysum:locale-changed','popstate','load']) window.addEventListener(type,refresh)
new MutationObserver(records=>{
  if(records.some(r=>r.target===document.body || (!mounted?.root.contains(r.target) && (r.addedNodes.length||r.removedNodes.length))))refresh()
}).observe(document.documentElement,{childList:true,subtree:true})
refresh()
