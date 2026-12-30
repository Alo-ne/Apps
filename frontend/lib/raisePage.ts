const isCard = (style: CSSStyleDeclaration, box: DOMRect) =>
  parseFloat(style.borderTopLeftRadius) >= 12 && box.width >= 130 && box.height >= 56 &&
  (style.borderTopWidth !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none')

function findCards(parent: Element): Element[] {
  return [...parent.children].flatMap((child) => {
    const box = child.getBoundingClientRect()
    if (box.top > innerHeight) return []
    return isCard(getComputedStyle(child), box) ? [child] : findCards(child)
  })
}

function raise(element: Element, from: number, duration: number, delay = 0, easing = 'ease-out') {
  element.animate({ opacity: 0, translate: `0 ${from}px`, offset: 0 }, { duration, delay, easing, fill: 'backwards' })
}

export function raisePage(page: Element) {
  const title = page.querySelector('h1')
  const cards = findCards(page)
  page.animate({ opacity: 0, offset: 0 }, { duration: 400, easing: 'ease-out' })
  if (title && !cards.some((card) => card.contains(title))) {
    raise(title, 8, 350, 0, 'cubic-bezier(0.22, 1, 0.36, 1)')
    const line = title.nextElementSibling
    if (line) raise(line, 6, 300, 100)
  }
  cards.forEach((card, i) => raise(card, 16, 400, Math.min(i, 5) * 50))
}
