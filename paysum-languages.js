;(function () {
  'use strict'
  if (window.__paysumLanguages) return
  const site = 'docs'
  const host = location.hostname
  const dashboard = host === 'dashboard.paysum.io'
  const local = host === 'localhost' || host === '127.0.0.1'
  const docs = site === 'docs'
  const platform = local || dashboard || host === 'paysum.io' || host === 'docs.paysum.io'
  const isAccount = () => !docs && !!document.head.querySelector('meta[name="paysum-buyer-account"]')
  if (!platform && !isAccount() && host !== 'customers.paysum.io') return
  window.__paysumLanguages = true

  const languages = [
  {
    "name": "English",
    "code": "en",
    "flag": "us",
    "retry": "Unable to load English. Try again"
  },
  {
    "name": "Svenska",
    "code": "sv",
    "flag": "se",
    "retry": "Det gick inte att läsa in svenska. Försök igen"
  },
  {
    "name": "Español",
    "code": "es",
    "flag": "es",
    "retry": "No se pudo cargar el español. Volver a intentar"
  },
  {
    "name": "Français",
    "code": "fr",
    "flag": "fr",
    "retry": "Impossible de charger le français. Réessayer"
  },
  {
    "name": "Deutsch",
    "code": "de",
    "flag": "de",
    "retry": "Deutsch konnte nicht geladen werden. Erneut versuchen"
  },
  {
    "name": "Italiano",
    "code": "it",
    "flag": "it",
    "retry": "Impossibile caricare l’italiano. Riprova"
  },
  {
    "name": "Português (Brasil)",
    "code": "pt-BR",
    "flag": "br",
    "retry": "Não foi possível carregar o português. Tentar de novo"
  },
  {
    "name": "Nederlands",
    "code": "nl",
    "flag": "nl",
    "retry": "Nederlands kon niet worden geladen. Opnieuw proberen"
  },
  {
    "name": "Dansk",
    "code": "da",
    "flag": "dk",
    "retry": "Dansk kunne ikke indlæses. Prøv igen"
  },
  {
    "name": "Norsk bokmål",
    "code": "nb",
    "flag": "no",
    "retry": "Kunne ikke laste inn norsk. Prøv igjen"
  },
  {
    "name": "Suomi",
    "code": "fi",
    "flag": "fi",
    "retry": "Suomea ei voitu ladata. Yritä uudelleen"
  },
  {
    "name": "Polski",
    "code": "pl",
    "flag": "pl",
    "retry": "Nie udało się wczytać języka polskiego. Spróbuj ponownie"
  },
  {
    "name": "Türkçe",
    "code": "tr",
    "flag": "tr",
    "retry": "Türkçe yüklenemedi. Tekrar deneyin"
  },
  {
    "name": "Bahasa Indonesia",
    "code": "id",
    "flag": "id",
    "retry": "Bahasa Indonesia gagal dimuat. Coba lagi"
  },
  {
    "name": "ไทย",
    "code": "th",
    "flag": "th",
    "retry": "โหลดภาษาไทยไม่ได้ ลองอีกครั้ง"
  },
  {
    "name": "Tiếng Việt",
    "code": "vi",
    "flag": "vn",
    "retry": "Không tải được tiếng Việt. Thử lại"
  },
  {
    "name": "日本語",
    "code": "ja",
    "flag": "jp",
    "retry": "日本語を読み込めませんでした。再試行"
  },
  {
    "name": "한국어",
    "code": "ko",
    "flag": "kr",
    "retry": "한국어를 불러올 수 없습니다. 다시 시도"
  },
  {
    "name": "简体中文",
    "code": "zh-Hans",
    "flag": "cn",
    "retry": "无法加载简体中文，点击重试"
  },
  {
    "name": "繁體中文",
    "code": "zh-Hant",
    "flag": "tw",
    "retry": "無法載入繁體中文，點一下再試"
  },
  {
    "name": "العربية",
    "code": "ar",
    "flag": "sa",
    "retry": "تعذّر تحميل العربية. أعد المحاولة"
  },
  {
    "name": "हिन्दी",
    "code": "hi",
    "flag": "in",
    "retry": "हिन्दी लोड नहीं हुई। फिर कोशिश करें"
  },
  {
    "name": "Русский",
    "code": "ru",
    "flag": "ru",
    "retry": "Не удалось загрузить русский язык. Повторить"
  },
  {
    "name": "Українська",
    "code": "uk",
    "flag": "ua",
    "retry": "Не вдалося завантажити українську. Спробувати ще раз"
  }
]
  const names = new Map(languages.map(item => [item.code.toLowerCase(), item]))
  const language = value => names.get(value?.toLowerCase())
  const english = language('en')
  const root = document.documentElement
  const preference = 'paysum.language.v1'
  const skip = [
    'script','style','svg','noscript','pre','code','kbd','samp','var','output',
    '[contenteditable]:not([contenteditable=false])','[translate=no]','.notranslate',
    '[data-no-translate]','[data-language-button]','[data-language-picker]','[data-sensitive]',
    '.prose-editor','.monaco-editor','.account-menu-email','.account-menu-name',
    '.store-menu-option .truncate','.ps-language-flag','.app-code-block',
    '[data-order-id] [data-product]','[data-merchant-content]','[data-seller-content]',
    '[role=log] [dir=auto]','[dir=auto][translate=no]','[data-customer-email]',
    '.auth-story a','[role=gridcell]','[data-product-name]','[data-store-name]',
    '[data-user-name]','[data-customer]','[data-slot=avatar-fallback]',
  ].join(',')
  const attributes = ['aria-label', 'aria-description', 'placeholder', 'title', 'alt']
  const normalize = value => value.trim().replace(/\s+/g,' ')
  const original = new WeakMap()
  const choices = new Map()
  let accountMode = false, selected = english, words = new Map(), rev = 0, pending, dialog
  const text = source => words.get(normalize(source)) ?? source

  function route() {
    const url = new URL(location.href)
    const account = isAccount()
    const prefix = !account && language(url.pathname.split('/')[1])
    const path = prefix ? url.pathname.slice(prefix.code.length + 1) || '/' : url.pathname
    const merchant = !docs && /^\/merchant(?:\/|$)/.test(path)
    const dedicated = !docs && /^\/(?:vad-ar-paysum|sellauth-alternativ)\/?$/.test(path)
    const query = language(url.searchParams.get('lang'))
    const explicit = query || prefix || (merchant && language(path.split('/')[2]))
    const allowed = !path.startsWith('//') && (account || platform && (docs || (dashboard && /^\/webhooks\/?$/.test(path)) ||
      (!/^\/(?:api|admin|oauth|pay|checkout|s|cdn|store-frame|embed-demo|webhooks|\.well-known)(?:\/|$)/i.test(path) &&
      (!path.startsWith('/auth/') || /^\/auth\/(login|register|forgot-password)\/?$/.test(path)))))
    return { url, path, merchant, explicit, query, allowed, dedicated, account }
  }

  function stored() {
    try {
      const cookie = document.cookie.match(/(?:^|;\s*)ps_language=([a-zA-Z-]+)/)?.[1]
      return language(cookie) || language(localStorage.getItem(preference))
    } catch { return undefined }
  }
  function save(item) {
    try { localStorage.setItem(preference, item.code) } catch {}
    if (!local && (platform || host === 'customers.paysum.io')) {
      try { document.cookie = 'ps_language=' + item.code + '; Path=/; Domain=paysum.io; Max-Age=31536000; SameSite=Lax; Secure' } catch {}
    }
  }
  function destination(item, current) {
    const {url, query, merchant, dedicated, path} = current
    if (current.account) {
      if (query) url.searchParams.delete('lang')
      return url
    }
    const prefix = item.code === 'en' ? '' : '/' + item.code.toLowerCase()
    const alternative = path.startsWith('/sellauth-alternativ') ? '/alternatives/sellauth' : '/'
    url.pathname = prefix + (merchant ? '/merchant' : dedicated && item.code !== 'sv' ? alternative : path)
    if (query) url.searchParams.delete('lang')
    return url
  }
  function updateAddress(item) {
    const context = route()
    if (!context.allowed) return
    const url = destination(item, context)
    if (url.href !== location.href) {
      if ((context.merchant && document.querySelector('.hub[lang]')?.lang !== item.code) ||
        (context.dedicated && item.code !== 'sv')) {
        location.replace(url.href)
        return
      }
      history.replaceState(history.state, '', url.href)
    }
    if (root.lang !== item.code) root.lang = item.code
    root.dir = item.code === 'ar' ? 'rtl' : 'ltr'
    const auth = document.querySelector('.auth-page')
    if (auth) { auth.lang = item.code; auth.dir = root.dir }
  }

  function translate(source) {
    const exact = words.get(source)
    if (exact) return exact
    const title = source.match(/^(.+?) (\||–|-) Paysum$/)
    if (title && words.has(title[1])) return text(title[1]) + ' ' + title[2] + ' Paysum'
    const ending = source.match(/^(.+?)([.…:!?*]|\.{3})$/)
    if (ending && words.has(ending[1])) return text(ending[1]) + ending[2]
    const count = source.match(/^(\d+)\s+(.+)$/)
    if (count && words.has(count[2])) return Number(count[1]).toLocaleString(selected.code) + ' ' + text(count[2])
    return source
  }
  function visit(node, attr) {
    const element = attr ? node : node.parentElement
    if (!element || element.closest(skip)) return
    if (!attr && element.closest('textarea')) return
    const value = attr ? node.getAttribute(attr) : node.data
    if (!value || value.length > 2400 || !/[^\s\d.,:%/+-]/.test(value)) return
    const record = original.get(node)?.get(attr)
    const source = record?.translated === value ? record.source : value
    const key = normalize(source)
    if (!key || (!record && !words.size)) return
    const date = selected !== english && !attr && element.matches('#site-menu-blog time[datetime]')
      ? new Date(element.dateTime + 'T00:00:00Z') : null
    const result = date && Number.isFinite(date.getTime()) ? date.toLocaleDateString(selected.code, {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }) : translate(key)
    const translated = result === key ? source : source.replace(source.trim(), () => result)
    if (translated === value) return
    const fields = original.get(node) || new Map()
    fields.set(attr, {source, translated})
    original.set(node, fields)
    if (attr) node.setAttribute(attr,translated)
    else node.data = translated
  }
  const docLinks = new WeakMap()

  function articleLink(node) {
    if (node.tagName !== 'A' || node.hasAttribute('hreflang') || node.hasAttribute('download')) return
    const href = node.getAttribute('href')
    const entry = docLinks.get(node)
    const source = entry?.translated === href ? entry.source : href
    if (!source || (!source.startsWith('/') && !source.startsWith(location.origin + '/'))) return
    if (source.startsWith('//') || source.includes('\\')) return
    const url = new URL(source, location.origin)
    if (url.origin !== location.origin || url.searchParams.has('lang') || language(url.pathname.split('/')[1])) return
    if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?$/.test(url.pathname)) return
    if (selected === english && !entry) return
    const translated = selected === english ? source
      : languagePrefix(selected) + url.pathname + url.search + url.hash
    if (translated !== href) node.setAttribute('href',translated)
    if (selected === english) docLinks.delete(node)
    else docLinks.set(node,{source, translated})
  }

  const sourceImages = new WeakMap()
  const shopifyGuide = /^guides\/(?:payments\/shopify-connect|settings\/shopify-sync|migration\/shopify)(?:\.dark)?\.webp$/

  function guideImage(node, item) {
    if (node.tagName !== 'IMG') return
    const src = node.getAttribute('src')
    let path = node.getAttribute('data-path')?.replace(/^\/?images\//, '')
    if (!path && node.closest('[data-ramka-media]')) {
      // Mintlify builds the zoom viewer from the original CDN URL without
      // data-path. Keep the same filename when the viewer is localized again.
      const zoom = src?.split('?')[0].match(/^(?:https:\/\/mintcdn\.com\/[\w-]+\/[\w-]+\/images|\/images|\/[a-z-]+\/_paysum\/previews)\/(guides\/.+)$/)?.[1]
      if (zoom && shopifyGuide.test(zoom)) path = zoom
    }
    if (!path) return
    let file
    if (/^guides\/(?:[a-z0-9-]+\/){0,3}[a-z0-9-]+(?:\.dark)?\.webp$/.test(path)) {
      file = path
    } else if (/^dashboard\/overview(?:\.dark)?\.webp$/.test(path)) {
      file = path.replace('dashboard/', 'guides/payments/')
    } else if (/^dashboard\/dashboard-(?:analytics(?:-dark)?-1440w|(?:orders|products|theme-gallery)(?:-dark)?)\.webp$/.test(path)) {
      file = path.replace('dashboard/', 'landing/')
    } else return

    const srcset = node.getAttribute('srcset')
    const previous = sourceImages.get(node)
    if (!previous || previous.file !== file) {
      // The first HTML response may already contain the selected language's image.
      const cdn = node.getAttribute('data-paysum-original-src')
      const original = [cdn, src].find(url => url?.startsWith('https://mintcdn.com/') &&
        url.split('?')[0].endsWith('/images/' + path))
      sourceImages.set(node, { file, src: original || '/images/' + path, srcset })
    }
    const source = sourceImages.get(node)
    let target = item === english ? source.src : languagePrefix(item) + '/_paysum/previews/' + file
    if (item !== english && shopifyGuide.test(file)) {
      // On an English page switched in-place, use the Mintlify release as
      // the initial revision until a localized page supplies the capture hash.
      const version = document.documentElement.dataset.paysumShopifyVersion ||
        source.src.match(/^https:\/\/mintcdn\.com\/[^/]+\/([a-zA-Z0-9_-]+)\//)?.[1]
      if (version) target += '?v=' + encodeURIComponent(version)
    }
    const candidates = item === english ? source.srcset : null
    if (srcset !== candidates) {
      if (candidates) node.setAttribute('srcset', candidates)
      else node.removeAttribute('srcset')
    }
    if (src !== target) node.setAttribute('src', target)
  }


  function scan(node, mediaLanguage = selected) {
    if (node.nodeType === 3) { visit(node); return }
    if (node.nodeType !== 1 || node.closest(skip)) return
    const tree = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: item => item.nodeType === 1 && item.matches(skip)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    })
    do {
      if (node.nodeType === 3) visit(node)
      else {
        if (docs && node.tagName === 'A') articleLink(node)
        if (docs && node.tagName === 'IMG') guideImage(node, mediaLanguage)
        for (const attr of attributes) if (node.hasAttribute(attr)) visit(node,attr)
      }
    } while ((node = tree.nextNode()))
  }
  function rememberMetadata() {
    for (const element of document.head.querySelectorAll('[data-paysum-source]')) {
      const source = element.getAttribute('data-paysum-source')
      element.removeAttribute('data-paysum-source')
      const isTitle = element.tagName === 'TITLE'
      const node = isTitle ? element.firstChild : element
      if (!node || !source) continue
      const translated = isTitle ? node.data : element.content
      original.set(node, new Map([[isTitle ? undefined : 'content', {source, translated}]]))
    }
  }

  const languagePrefix = item => item === english ? '' : '/' + item.code.toLowerCase()

  function documentAlternates() {
    const {path} = route()
    const canonical = document.head.querySelector('link[rel="canonical"]')
    if (!canonical || !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?$/.test(path)) return
    const address = new URL(canonical.href)
    if (address.origin !== location.origin) return
    const prefix = language(address.pathname.split('/')[1])
    const page = prefix ? address.pathname.slice(prefix.code.length + 1) || '/' : address.pathname
    if (page !== path) return
    const markdown = document.head.querySelector('link[rel="alternate"][type="text/markdown"]')
    if (markdown && new URL(markdown.href).origin === location.origin) {
      const target = markdownPath(path)
      if (target && markdown.href !== location.origin + target) markdown.href = target
    }
    const links = new Map([...document.head.querySelectorAll('link[rel="alternate"][hreflang]')].map(link => [link.hreflang, link]))
    if (!links.size && selected === english) return
    for (const item of [...languages, null]) {
      const tag = item?.code || 'x-default'
      const url = location.origin + languagePrefix(item || english) + path
      let link = links.get(tag)
      if (!link) {
        link = document.createElement('link')
        link.rel = 'alternate'
        link.hreflang = tag
        link.href = url
        document.head.appendChild(link)
      } else if (link.href !== url) link.href = url
    }
  }

  function meta() {
    for (const item of document.querySelectorAll('head meta[name=description],head meta[property="og:title"],head meta[property="og:description"],head meta[name="twitter:title"],head meta[name="twitter:description"]'))
      visit(item, 'content')
    const title = document.head.querySelector('title')
    if (title) scan(title)
    if (dashboard || accountMode) return
    if (docs) documentAlternates()
    const alternate = document.head.querySelector('link[hreflang="' + selected.code + '"]')
    if (alternate && alternate.href === location.origin + location.pathname) {
      const canonical = document.head.querySelector('link[rel="canonical"]')
      if (canonical && canonical.href !== alternate.href) canonical.href = alternate.href
      const og = document.head.querySelector('meta[property="og:url"]')
      if (og && og.content !== alternate.href) og.content = alternate.href
    }
  }
  const observer = new MutationObserver(records => {
    let needsMeta = false, checkButton = false
    for (const record of records) {
      if (!record.target.isConnected) continue
      if (document.head.contains(record.target)) { needsMeta = true; continue }
      if (record.type === 'characterData') visit(record.target)
      else if (record.type === 'attributes') {
        if (['src','srcset','data-path'].includes(record.attributeName)) guideImage(record.target, selected)
        else visit(record.target,record.attributeName)
      }
      else {
        checkButton = true
        for (const node of record.addedNodes) if (node.isConnected) scan(node)
      }
    }
    if (needsMeta) meta()
    if (checkButton && docs) docsButton()
  })

  const flagUrl = item => 'https://paysum.io/flags/' + item.flag + '.svg?v=2'
  function flag(item) {
    const img = document.createElement('img')
    img.src = flagUrl(item)
    img.dataset.country = item.flag
    img.width = 20
    img.height = 15
    img.alt = ''
    img.className = 'ps-language-flag'
    return img
  }
  function svg(path, size = 17) {
    const ns = 'http://www.w3.org/2000/svg'
    const icon = document.createElementNS(ns,'svg')
    const stroke = document.createElementNS(ns,'path')
    for (const [k,v] of Object.entries({
      width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
      'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':2,'aria-hidden':'true',
    })) icon.setAttribute(k, v)
    stroke.setAttribute('d',path)
    icon.append(stroke)
    return icon
  }
  function docsButton() {
    const desktop = document.getElementById('navbar-transition-maple')
    const mobile = document.getElementById('search-bar-entry-mobile')
    const targets = [desktop, mobile?.parentElement].filter(Boolean)
    const fallback = document.querySelector('#footer, main footer')
    if (!targets.length && fallback) targets.push(fallback)
    else fallback?.querySelector('[data-docs-language]')?.remove()
    for (const target of targets) {
      let button = target.querySelector('[data-docs-language]')
      if (!button) {
        button = document.createElement('button')
        button.type = 'button'
        button.setAttribute('data-language-button','')
        button.setAttribute('aria-haspopup','dialog')
        button.className = 'ps-language-trigger'
        if (target === mobile?.parentElement) mobile.before(button)
        else target.append(button)
      }
      if (button.dataset.docsLanguage === selected.code) continue
      button.dataset.docsLanguage = selected.code
      button.setAttribute('aria-label',text('Language') + ' · ' + selected.name)
      button.title = text('Choose a language')
      const name = document.createElement('span')
      name.lang = selected.code
      name.dir = 'auto'
      name.textContent = selected.name
      button.replaceChildren(flag(selected), name, svg('m6 9 6 6 6-6',14))
    }
  }

  function commit(item, messages) {
    observer.disconnect()
    if (selected !== english) {
      words.clear()
      selected = english
      scan(document.body, item)
      meta()
    }
    selected = item
    accountMode = isAccount()
    words = new Map(Object.entries(messages))
    updateAddress(item)
    window.paysumLanguage = {...item, text}
    if (docs) window.paysumDocsLabel = text
    docsButton()
    meta()
    if (item !== english) {
      scan(document.body)
      observer.observe(document.body, {
        childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:[...attributes,'src','srcset','data-path'],
      })
      observer.observe(document.head, {
        childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['content','href'],
      })
    }
    document.getElementById('ps-language-error')?.remove()
    window.dispatchEvent(new CustomEvent('paysum:locale-changed',{detail:item.code}))
  }
  async function load(item) {
    if (item === english) return {}
    const account = isAccount()
    const key = (account ? 'account:' : 'site:') + item.code
    if (choices.has(key)) return choices.get(key)
    const url = account
      ? '/assets/account-language/' + item.code.toLowerCase() + '.json'
      : '/' + item.code.toLowerCase() + '/_paysum/messages.json'
    const response = await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(12000)})
    if (!response.ok) throw new Error('Language unavailable')
    const data = await response.json()
    if (typeof data?.Language !== 'string' || typeof data?.Search !== 'string') throw new Error('Incomplete language')
    if (choices.size >= 2) choices.delete(choices.keys().next().value)
    choices.set(key, data)
    return data
  }
  function retry(item) {
    const action = document.createElement('button')
    action.type = 'button'
    action.id = 'ps-language-error'
    action.setAttribute('data-no-translate','')
    action.textContent = item.retry
    action.lang = item.code
    action.addEventListener('click',() => {
      action.remove()
      switchTo(item, true)
    })
    document.getElementById(action.id)?.remove()
    document.body.append(action)
  }
  async function switchTo(item, persist = false) {
    if (!route().allowed) return
    if (pending === item && !persist) return
    const account = isAccount()
    const ticket = ++rev
    pending = item
    try {
      const messages = await load(item)
      if (ticket !== rev || !route().allowed) return
      if (account !== isAccount()) { pending = null; sync(); return }
      if (persist) save(item)
      commit(item,messages)
      if (dialog?.open && dialog.hasAttribute('aria-busy')) dialog.close()
    } catch {
      if (ticket !== rev) return
      if (dialog?.open) {
        const error = dialog.querySelector('[role=status]')
        error.textContent = text('Unable to load this language. Please try again.')
      } else retry(item)
    } finally {
      if (ticket === rev) {
        pending = null
        dialog?.removeAttribute('aria-busy')
      }
    }
  }
  function sync() {
    const current = route()
    if (!current.allowed) {
      rev++
      pending = null
      if (selected !== english) {
        commit(english,{})
        root.lang = 'en'
        root.dir = 'ltr'
      }
      return
    }
    const item = current.explicit || stored() || (docs ? selected : english)
    if (selected === item && accountMode === current.account && window.paysumLanguage && !pending) {
      updateAddress(item)
      docsButton()
      if (selected !== english) { scan(document.body); meta() }
      if (current.explicit) save(item)
    } else switchTo(item,!!current.explicit)
  }

  function installStyles() {
    const styles = document.createElement('style')
    styles.textContent = `
      .ps-language-flag { display:inline-block; flex:none; width:20px; height:15px; border-radius:2px; object-fit:contain; box-shadow:0 0 0 1px #8080802e }
      .ps-language-trigger { display:flex; align-items:center; gap:8px; width:fit-content; padding:7px 10px; margin:10px auto; font:inherit; font-size:14px; line-height:20px; font-weight:500; min-height:36px; border-radius:8px; color:inherit; border:1px solid #8885; cursor:pointer; background:transparent }
      .ps-language-trigger:hover { background:#8881 }
      .ps-language-trigger:focus-visible { outline:2px solid #548bfa; outline-offset:2px }
      #navbar-transition-maple > .ps-language-trigger {
        flex:none; height:36px; margin:0; margin-inline-start:auto; font-size:13px;
      }
      #navbar .ps-language-trigger {
        flex:none; display:grid; place-items:center; width:44px; height:44px;
        margin:0; padding:0; border:0;
      }
      #navbar .ps-language-trigger :is(span,svg) { display:none }
      @media (max-width:1230px) {
        #navbar-transition-maple .ps-language-trigger { width:40px; padding:0; justify-content:center }
        #navbar-transition-maple .ps-language-trigger :is(span,svg) { display:none }
      }
      #ps-language-error { position:fixed; z-index:9999; inset-inline-end:16px; bottom:16px; padding:12px; color:white; background:#165dff; border:0; border-radius:9px; cursor:pointer }
      html:has(#ps-languages[open]) { overflow:hidden }
      #ps-languages {
        --ps-surface:#fff; --ps-fg:#18181b; --ps-muted:#626773; --ps-line:#e4e6eb; --ps-over:#f4f5f7;
        --ps-current:#edf3ff; --ps-accent:#1552da;
        position:fixed; inset:0; box-sizing:border-box; width:max-content; max-width:min(680px, calc(100% - 32px));
        margin:auto; padding:0; max-height:86vh; max-height:min(86dvh,720px); overscroll-behavior:contain;
        background:var(--ps-surface); color:var(--ps-fg); border:1px solid var(--ps-line);
        border-radius:14px; box-shadow:0 12px 64px #0003; font:inherit; line-height:1.45; text-align:start;
      }
      #ps-languages[data-dark] {
        --ps-surface:#242424; --ps-fg:#f6f6f6; --ps-muted:#b6b6be; --ps-line:#414141;
        --ps-over:#313131; --ps-current:#24385c; --ps-accent:#a0c4ff;
      }
      #ps-languages[open] { display:flex; flex-direction:column; overflow:hidden }
      #ps-languages::backdrop { background:#0007 }
      #ps-languages * { box-sizing:border-box }
      #ps-languages .ps-bar { display:flex; align-items:center; justify-content:space-between; gap:12px; flex:none; padding:10px 16px; padding-inline-start:32px; border-bottom:1px solid var(--ps-line) }
      #ps-lang-heading { color:inherit; text-align:start; font:inherit; font-size:16px; line-height:22px; font-weight:600; letter-spacing:-.02em; margin:0 }
      #ps-languages button { display:flex; align-items:center; gap:9px; cursor:pointer; flex:none; background:none; border:none; border-radius:8px; color:inherit; min-width:0; font:inherit; font-size:14px; font-weight:470; line-height:1.4; min-height:42px; padding:10px 12px; text-align:start }
      #ps-languages button:hover { background:var(--ps-over) }
      #ps-languages .ps-bar button { min-height:36px; height:36px; width:36px; justify-content:center; padding:0; color:var(--ps-muted) }
      #ps-languages .ps-options { display:grid; overflow-y:auto; grid-template-columns:repeat(3,auto); gap:4px; padding:12px; overscroll-behavior:contain }
      /* Fit columns to their labels. Reserve the check in every row so changing language does not shift the grid. */
      #ps-languages .ps-options button { position:relative; padding-inline:28px }
      #ps-languages .ps-options span { min-width:0; overflow-wrap:anywhere; text-align:match-parent }
      #ps-languages .ps-options svg { position:absolute; inset-inline-end:7px }
      #ps-languages button[aria-current] { color:var(--ps-accent); background:var(--ps-current); font-weight:550 }
      #ps-languages button:focus-visible { outline:2px solid var(--ps-accent); outline-offset:-2px }
      #ps-languages [role=status]:not(:empty) { font:inherit; font-size:14px; padding:12px 20px; border-top:1px solid var(--ps-line) }
      #ps-languages[aria-busy] .ps-options button { cursor:progress }
      @media (pointer:coarse) {
        #ps-languages button { min-height:44px }
        #ps-languages .ps-bar button { min-height:44px; width:44px }
      }
      @media (max-width:640px) {
        #ps-languages .ps-options { grid-template-columns:repeat(2,auto); padding:8px }
        #ps-languages .ps-options button { min-height:46px; gap:6px; padding-inline:12px 24px; font-size:13px }
        #ps-languages .ps-options svg { inset-inline-end:4px }
        #ps-languages .ps-bar { padding-inline:20px 12px }
        #ps-languages .ps-bar button { height:44px; width:44px }
      }
      @media (max-width:360px) {
        #ps-languages { max-width:calc(100% - 16px) }
        #ps-languages .ps-options button { padding-inline:9px 23px }
      }
      @media (max-width:319px) { #ps-languages .ps-options { grid-template-columns:1fr } }
    `
    document.head.append(styles)
  }
  function picker() {
    if (!route().allowed || dialog?.open) return
    const previous = document.activeElement
    dialog = document.createElement('dialog')
    dialog.id = 'ps-languages'
    dialog.setAttribute('data-language-picker','')
    dialog.setAttribute('aria-labelledby','ps-lang-heading')
    const themeRoot = document.querySelector('.dashboard-ui, .home-theme, .auth-page') || root
    const mode = themeRoot.closest('[data-scheme],[data-theme],.dark,.light') ?? root
    const scheme = mode.dataset.scheme ?? mode.dataset.theme
    const dark = scheme === 'light' || scheme === 'dark'
      ? scheme === 'dark'
      : mode.classList.contains('dark') || getComputedStyle(themeRoot).colorScheme === 'dark'
    dialog.toggleAttribute('data-dark', dark)
    const bar = document.createElement('div')
    bar.className = 'ps-bar'
    const heading = document.createElement('h2')
    heading.id = 'ps-lang-heading'
    heading.textContent = text('Choose a language')
    const close = document.createElement('button')
    close.type = 'button'
    close.setAttribute('aria-label',text('Close'))
    close.append(svg('m6 6 12 12M6 18 18 6',18))
    close.onclick = () => dialog.close()
    bar.append(heading,close)
    const grid = document.createElement('div')
    grid.className = 'ps-options'
    const status = document.createElement('div')
    status.setAttribute('role','status')
    for (const item of languages) {
      const row = document.createElement('button')
      row.type = 'button'
      row.dataset.locale = item.code
      const label = document.createElement('span')
      label.lang = item.code
      label.dir = 'auto'
      label.textContent = item.name
      row.append(flag(item),label)
      if (item === selected) {
        row.append(svg('m5 12 4 4L19 6',16))
        row.setAttribute('aria-current','true')
      }
      row.addEventListener('click',() => {
        if (item === selected && !pending) { save(item); updateAddress(item); dialog.close(); return }
        dialog.setAttribute('aria-busy','true')
        status.textContent = ''
        switchTo(item, true)
      })
      grid.append(row)
    }
    grid.addEventListener('keydown', event => {
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
      const index = Array.prototype.indexOf.call(grid.children,event.target)
      const dir = root.dir === 'rtl' ? -1 : 1
      const next = {
        ArrowRight:index + dir, ArrowLeft:index - dir,
        ArrowUp:index - columns, ArrowDown:index + columns,
        Home:0,End:grid.children.length - 1,
      }[event.key]
      if (typeof next === 'number') {
        event.preventDefault()
        grid.children[next]?.focus()
      }
    })
    dialog.addEventListener('click',event => {
      if (event.target !== dialog) return
      const r = dialog.getBoundingClientRect()
      if (event.clientX < r.left || event.clientY < r.top || event.clientX > r.right || event.clientY > r.bottom)
        dialog.close()
    })
    const currentDialog = dialog
    currentDialog.addEventListener('close',() => {
      currentDialog.remove()
      if (dialog !== currentDialog) return
      if (currentDialog.hasAttribute('aria-busy') && pending) { rev++; pending = null }
      dialog = null
      if (document.activeElement && document.activeElement !== document.body) return
      if (previous?.isConnected && typeof previous.focus === 'function') previous.focus({preventScroll:true})
    },{once:true})
    dialog.append(bar,grid,status)
    document.body.append(dialog)
    dialog.showModal()
    grid.querySelector('[aria-current]')?.focus()
  }

  let copyTimer
  function notifyCopy(label, failed = false) {
    let notice = document.getElementById('paysum-copy-notice')
    if (!notice) {
      notice = document.createElement('div')
      notice.id = 'paysum-copy-notice'
      notice.setAttribute('role','status')
      notice.setAttribute('data-no-translate','')
      document.body.appendChild(notice)
    }
    const indicator = svg(failed ? 'm6 6 12 12M18 6 6 18' : 'm5 12 4 4L19 6',18)
    indicator.style.color = failed ? '#ef4444' : '#22c55e'
    notice.replaceChildren(indicator,document.createTextNode(text(label)))
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => notice.remove(), failed ? 5000 : 2100)
  }

  function showPlainText(value) {
    const modal = document.createElement('dialog')
    modal.id = 'paysum-copy-manual'
    modal.setAttribute('data-no-translate','')
    modal.setAttribute('aria-labelledby','paysum-copy-title')
    const label = document.createElement('label')
    label.id = 'paysum-copy-title'
    label.htmlFor = 'paysum-copy-text'
    label.textContent = text('Your browser blocked clipboard access. Select the text to copy it.')
    const field = document.createElement('textarea')
    field.id = 'paysum-copy-text'
    field.readOnly = true
    field.dir = 'auto'
    field.value = value
    const close = document.createElement('button')
    close.type = 'button'
    close.textContent = text('Close')
    close.onclick = () => modal.close()
    modal.addEventListener('close',() => modal.remove(),{once:true})
    modal.append(label,field,close)
    document.body.appendChild(modal)
    modal.showModal()
    field.focus()
    field.select()
  }

  async function copyPage(path) {
    const data = fetch(path, { credentials:'omit',signal:AbortSignal.timeout(10000) }).then(response => {
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/markdown')) {
        throw new Error('Article unavailable')
      }
      return response.text()
    })
    try {
      if (navigator.clipboard?.write && window.ClipboardItem) {
        const blob = data.then(value => new Blob([value],{type:'text/plain'}))
        await Promise.all([blob, navigator.clipboard.write([new ClipboardItem({'text/plain':blob})])])
      } else {
        const value = await data
        await navigator.clipboard.writeText(value)
      }
      notifyCopy('Copied to clipboard')
    } catch {
      try {
        const value = await data
        if (path === markdownPath()) showPlainText(value)
      } catch {
        notifyCopy('Could not copy this page. Try again.',true)
      }
    }
  }

  function markdownPath(path = route().path) {
    const slug = path === '/' ? '/index' : path.replace(/\/$/,'')
    if (!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(slug)) return null
    return languagePrefix(selected) + slug + '.md'
  }

  function pageAction(event) {
    if (selected === english || event.defaultPrevented) return
    if (event.target.closest?.('#page-context-menu [aria-haspopup="menu"]')) {
      document.getElementById('paysum-copy-notice')?.remove()
      return
    }
    const button = event.target.closest?.('#page-context-menu-button')
    const item = event.target.closest?.('[role="menuitem"]')
    let trigger, view = false
    if (!button) {
      if (!item) return
      const menu = item.closest('[role="menu"]')
      trigger = document.getElementById(menu?.getAttribute('aria-labelledby') || '')
      if (!trigger?.closest('#page-context-menu')) return
      const label = item.textContent.trim()
      view = label.startsWith(text('View as Markdown')) || label.startsWith('View as Markdown')
      if (!view && !label.startsWith(text('Copy page')) && !label.startsWith('Copy page')) return
    }
    const path = markdownPath()
    if (!path) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (trigger?.getAttribute('aria-expanded') === 'true') trigger.click()
    if (view) window.open(path + '?view=plain','_blank','noopener,noreferrer')
    else void copyPage(path)
  }

  function init() {
    rememberMetadata()
    installStyles()
    window.addEventListener('paysum:languages',picker)
    window.addEventListener('paysum:language-route',sync)
    window.addEventListener('popstate',() => setTimeout(sync,0))
    window.addEventListener('pageshow',event => { if (event.persisted) sync() })
    window.addEventListener('mintlify:navigate',sync)
    if (docs) {
      document.addEventListener('click',pageAction,true)
      window.addEventListener('load',docsButton,{once:true})
      setTimeout(docsButton,1400)
    }
    document.addEventListener('click',event => {
      if (event.target.closest?.('[data-language-button]')) {
        event.preventDefault()
        picker()
      }
      const link = event.target.closest?.('.hub a[hreflang]')
      const item = link && language(link.hreflang)
      if (item && link.origin === location.origin) save(item)
    })
    sync()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true})
  else init()
})()
