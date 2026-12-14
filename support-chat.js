(() => {
  if (document.getElementById('paysum-monolith')) return
  const script = document.createElement('script')
  script.id = 'paysum-monolith'
  script.src = 'https://monolithlabs.tech/api/v1/widget.js'
  script.dataset.workspace = 'paysum'
  script.dataset.mode = 'support'
  script.dataset.accent = '#2563eb'
  script.async = true
  script.onerror = () => script.remove()
  document.head.append(script)
})()
