import { openURL } from '../lib/device'

const openInBrowser = (path: string) => void openURL(new URL(path, 'https://alo.ne').href.replace(/[$|`\\]/g, encodeURIComponent))

const openLink = (event: MouseEvent) => {
  const link = (event.target as Element).closest('a[href]')
  if (!link || (event.type === 'auxclick' && event.button !== 1)) return
  event.preventDefault()
  openInBrowser(link.getAttribute('href')!)
}
document.addEventListener('click', openLink)
document.addEventListener('auxclick', openLink)

const routeMailLinks = ({ target }: Event) => {
  if (!(target instanceof HTMLIFrameElement)) return
  for (const link of [...(target.contentDocument?.links ?? [])]) {
    const href = link.getAttribute('href')!
    if (href.startsWith('about:blank')) continue
    link.target = '_self'
    link.href = /^\s*(https?|mailto):/i.test(href) ? `about:blank#${link.href}` : 'about:blank'
    link.onclick = link.onauxclick = (event) => {
      if (event.button > 1) return
      event.preventDefault()
      target.contentWindow!.location.href = link.href
    }
  }
}
const openMailLink = ({ target }: Event) => {
  if (!(target instanceof HTMLIFrameElement) || !target.srcdoc) return
  const url = target.contentDocument?.URL ?? ''
  if (url.startsWith('about:srcdoc')) return
  target.srcdoc = target.srcdoc
  if (/^about:blank#(https?|mailto):/.test(url)) openInBrowser(url.replace('about:blank#', ''))
}
document.addEventListener('mouseover', routeMailLinks)
document.addEventListener('load', routeMailLinks, true)
document.addEventListener('load', openMailLink, true)

const router = { push: openInBrowser }
export const useRouter = () => router
export const usePathname = () => '/'
