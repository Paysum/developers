(() => {
  const buttonId = 'paysum-support-chat'
  function mount() {
    if (document.getElementById(buttonId)) return
    const button = document.createElement('button')
    button.id = buttonId
    button.type = 'button'
    button.textContent = 'Chat with support'
    button.addEventListener('click', () => {
      window.$crisp ||= []
      window.CRISP_WEBSITE_ID = 'e4e4a31b-1d51-41d9-b06f-7281dfe1c392'
      window.$crisp.push(['do', 'chat:open'])
      if (document.getElementById('paysum-crisp')) return
      const script = document.createElement('script')
      script.id = 'paysum-crisp'
      script.src = 'https://client.crisp.chat/l.js'
      script.async = true
      script.onerror = () => script.remove()
      document.head.append(script)
    })
    document.body.append(button)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true })
  else mount()
})()
