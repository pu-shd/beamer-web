// Exercise the standalone file with no access to the source PDF or movie.
// Developer check only. Authors and presenters do not need Swift or Xcode.
import AppKit
import WebKit

@MainActor
final class Check: NSObject, WKNavigationDelegate {
  let web: WKWebView
  let host = NSWindow(
    contentRect: NSRect(x: 0, y: 0, width: 1280, height: 720), styleMask: .borderless,
    backing: .buffered, defer: false)
  let path: URL
  let imagePath: URL
  init(_ path: URL, _ imagePath: URL) {
    let config = WKWebViewConfiguration()
    // The test window has no hardware click.
    config.mediaTypesRequiringUserActionForPlayback = []
    config.preferences.isElementFullscreenEnabled = true
    // Break slide 2's PDF before the player prepares it, so the advance below
    // exercises the PNG fallback. Slides are prepared ahead of time.
    let tamper = """
      new MutationObserver((_, observer) => {
        const image = document.querySelector('section[aria-label="Slide 2"] img')
        if (!image) return
        image.dataset.pdf = 'data:application/pdf;base64,AA=='
        observer.disconnect()
      }).observe(document, {childList: true, subtree: true})
      """
    config.userContentController.addUserScript(
      WKUserScript(source: tamper, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 720), configuration: config)
    self.path = path
    self.imagePath = imagePath
    super.init()
    host.contentView = web
    host.orderFront(nil)
    web.navigationDelegate = self
    web.loadFileURL(path, allowingReadAccessTo: path)
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    Task {
      do {
        let play = """
          const v = document.querySelector('video')
          const slides = document.querySelectorAll('section')
          // The first slide appears once decoded, never half painted.
          for (let i = 0; i < 100 && slides[0].hidden; i++)
            await new Promise(resolve => setTimeout(resolve, 20))
          const button = document.getElementById('fullscreen')
          if (button?.tagName !== 'BUTTON' || button.textContent !== 'Full screen' ||
              button.getAttribute('aria-keyshortcuts') !== 'F' || button.getBoundingClientRect().width < 80)
              throw new Error('Missing accessible full screen button')
          const box = v.getBoundingClientRect()
          if (slides.length !== 2 || slides[0].hidden || !slides[1].hidden ||
              !v.controls || !v.playsInline || !v.src.startsWith('blob:') ||
              Math.abs(box.x - 80) > 1 || Math.abs(box.y - 173.57) > 1 ||
              Math.abs(box.width - 705.6) > 1 || Math.abs(box.height - 396.9) > 1)
              throw new Error('Placement or controls failed ' + JSON.stringify(box))
          await document.querySelector('img').decode()
          // A decoded PDF overlay keeps geometry sharp while the PNG supplies the poster.
          for (let i = 0; i < 50 && !slides[0].querySelector('.vector'); i++)
            await new Promise(resolve => setTimeout(resolve, 20))
          const vector = slides[0].querySelector('.vector')
          if (!vector?.src.startsWith('data:application/pdf'))
            throw new Error('Missing vector slide')
          // WebKit rounds PDF image dimensions up to integer points. The
          // painted page inside that image must still line up with its links.
          const vr = vector.getBoundingClientRect()
          const sr = slides[0].getBoundingClientRect()
          if (Math.abs(vr.width*453.543/vector.naturalWidth-sr.width) > .1 ||
              Math.abs(vr.height*255.118/vector.naturalHeight-sr.height) > .1 ||
              Math.abs(vr.bottom-sr.bottom) > .1)
            throw new Error('Vector page drift relative to HTML hotspots')
          const buttons = slides[0].querySelectorAll('.symbol')
          if (buttons.length !== 20) throw new Error('Navigation toolbar not recognized')
          for (const b of buttons) {
            const r = b.getBoundingClientRect()
            if (document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) !== b)
              throw new Error('Symbol is not clickable')
            if (b.dataset.side === 'start') {
              const other = b.nextElementSibling
              const center = el => {
                el.focus()
                const style = getComputedStyle(el,'::after')
                return el.getBoundingClientRect().x + parseFloat(style.left)
              }
              if (other.dataset.side !== 'end' || Math.abs(center(b)-center(other)) > .1)
                throw new Error('Split symbol has two different highlight centers')
              other.blur()
            }
          }
          if (!v.poster) throw new Error('Missing PDF poster')
          const poster = new Image()
          poster.src = v.poster
          await poster.decode()
          if (poster.width < 1000 || poster.height < 590) throw new Error('Bad poster dimensions')
          return true
          """
        _ = try await web.callAsyncJavaScript(play, arguments: [:], in: nil, contentWorld: .page)
        let image = try await web.takeSnapshot(configuration: nil)
        guard let data = image.tiffRepresentation,
          let png = NSBitmapImageRep(data: data)?.representation(using: .png, properties: [:])
        else { fatalError("No snapshot") }
        try png.write(to: imagePath)
        let start = """
          const v = document.querySelector('video')
          v.volume = 0.01
          await v.play()
          return v.duration
          """
        let duration = try await web.callAsyncJavaScript(
          start, arguments: [:], in: nil, contentWorld: .page)
        guard let seconds = duration as? Double, abs(seconds - 8) < 0.1 else {
          fatalError("Unexpected duration")
        }
        try await Task.sleep(nanoseconds: 700_000_000)
        let seek = """
          const v = document.querySelector('video')
          if (v.currentTime <= 0 || v.paused || v.videoWidth !== 1280) throw new Error('Did not play')
          v.pause()
          await new Promise(resolve => { v.onseeked = resolve; v.currentTime = 4.5 })
          if (Math.abs(v.currentTime-4.5) > .1) throw new Error('Seek failed')
          // WKWebView snapshots can omit the accelerated video layer. Inspect the decoded frame.
          const canvas = document.createElement('canvas')
          canvas.width = v.videoWidth
          canvas.height = v.videoHeight
          const ctx = canvas.getContext('2d')
          // Frame-accurate seeking can land on an adjacent sample. Wait for a
          // decoded frame and check the dot beside the thin vertical line.
          await v.play()
          let found = false
          for (let i = 0; i < 12 && !found; i++) {
            await new Promise(resolve => v.requestVideoFrameCallback(resolve))
            ctx.drawImage(v, 0, 0)
            const pixels = ctx.getImageData(630, 465, 1, 120).data
            for (let j = 0; j < pixels.length; j += 4) {
              if (pixels[j] > 210 && pixels[j+1] > 130 && pixels[j+2] < 130) found = true
            }
          }
          v.pause()
          if (!found) throw new Error('Missing moving dot after seek')
          return true
          """
        _ = try await web.callAsyncJavaScript(seek, arguments: [:], in: nil, contentWorld: .page)
        let advance = """
          const v = document.querySelector('video')
          const press = key => document.dispatchEvent(new KeyboardEvent('keydown', {key}))
          v.volume = 0.01
          await v.play()
          const second = document.querySelectorAll('section')[1]
          const fallback = second.querySelector('img')
          press('ArrowRight')
          // Prepared ahead, the next slide appears fully decoded in the same
          // task. A blank first frame made text flash on first view.
          if (second.hidden || !fallback.complete || !fallback.naturalWidth)
            throw new Error('Next slide was not decoded before it appeared')
          if (second.querySelector('.vector'))
            throw new Error('PNG fallback did not survive a bad PDF')
          if (!v.paused || document.title !== 'Slide 2 / 2') throw new Error('Audio leak on advance')
          press('ArrowLeft')
          if (v.closest('section').hidden || v.currentTime < 4 || !v.paused) throw new Error('Return failed')
          press('k')
          if (v.paused) throw new Error('Resume failed')
          press('k')
          if (!v.paused) throw new Error('Pause failed')
          return true
          """
        _ = try await web.callAsyncJavaScript(advance, arguments: [:], in: nil, contentWorld: .page)
        // Exercise PDF link hit testing after the image scales, not just keyboard events.
        let controls = """
          const pages = document.querySelectorAll('section')
          const dialog = document.querySelector('#locator')
          const input = dialog.querySelector('input')
          function click(action, page) {
            const b = document.querySelector('section:not([hidden]) button[data-action="'+action+'"]')
            if (!b || !b.getAttribute('aria-label')) throw new Error('Missing control '+action)
            const r = b.getBoundingClientRect()
            const hit = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)
            if (hit !== b) throw new Error('Control blocked: '+action)
            hit.click()
            if (pages[page-1].hidden) throw new Error('Wrong destination from '+action)
          }
          click('page-2',2)
          click('back',1)
          click('forward',2)
          click('jump',2)
          if (!dialog.open) throw new Error('No page picker')
          input.value='1'
          dialog.querySelector('form').requestSubmit()
          if (pages[0].hidden || dialog.open) throw new Error('Page picker failed')
          click('find',1)
          if (!dialog.open) throw new Error('No search box')
          input.value='up and down'
          dialog.querySelector('form').requestSubmit()
          if (pages[1].hidden || dialog.open) throw new Error('Text search failed')
          click('page-1',1)
          return true
          """
        _ = try await web.callAsyncJavaScript(
          controls, arguments: [:], in: nil, contentWorld: .page)
        // Fullscreen must include both the movie and its surrounding slide.
        let fullscreen = """
          const button = document.querySelector('#fullscreen')
          // The idle control must not intercept clicks on the author's slide.
          button.classList.add('idle')
          if (getComputedStyle(button).pointerEvents !== 'none') throw new Error('Idle button blocks clicks')
          document.dispatchEvent(new PointerEvent('pointermove'))
          if (button.classList.contains('idle')) throw new Error('Button stayed hidden after pointer movement')
          const changed = () => new Promise((resolve, reject) => {
            document.addEventListener('fullscreenchange', resolve, {once:true})
            document.addEventListener('fullscreenerror', () => reject(new Error('Fullscreen denied')), {once:true})
          })
          const entered = changed()
          button.click()
          await entered
          if (document.fullscreenElement !== document.documentElement || button.textContent !== 'Exit full screen')
            throw new Error('Fullscreen did not include the complete slide')
          const exited = changed()
          document.dispatchEvent(new KeyboardEvent('keydown',{key:'f'}))
          await exited
          if (document.fullscreenElement || button.textContent !== 'Full screen')
            throw new Error('Failed to exit fullscreen')
          return true
          """
        _ = try await web.callAsyncJavaScript(
          fullscreen, arguments: [:], in: nil, contentWorld: .page)
        print(
          "PASS WebKit PDF/PNG, playback, seeking, links, history, jump, search and full screen")
        exit(0)
      } catch {
        print(error as NSError, (error as NSError).userInfo)
        exit(1)
      }
    }
  }
}
let app = NSApplication.shared
let check = Check(
  URL(fileURLWithPath: CommandLine.arguments[1]), URL(fileURLWithPath: CommandLine.arguments[2]))
DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
  print("Timed out")
  exit(1)
}
app.run()
