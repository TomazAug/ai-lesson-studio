import { useLayoutEffect, useRef } from 'react'

/**
 * Rede de segurança contra corte de conteúdo.
 *
 * Os layouts são desenhados para caber, mas o texto vem de um roteiro real:
 * um título de 9 palavras, uma definição longa ou cinco bullets podem estourar
 * a altura útil. Como `.slide-content` centraliza verticalmente, o excesso é
 * cortado nas DUAS pontas — foi assim que um título apareceu decapitado.
 *
 * Aqui medimos o tamanho natural do conteúdo e, se ele não couber, aplicamos
 * um `scale`. Encolher um pouco é sempre melhor do que cortar.
 *
 * O limite inferior é proposital: se precisar de menos que isso, o problema é
 * excesso de texto e o lugar de resolver é no planejador, não no CSS.
 */
const MIN_SCALE = 0.62

export function useFitContent(deps: unknown) {
  const containerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    const inner = innerRef.current
    if (!container || !inner) return

    let cancelled = false

    const apply = () => {
      if (cancelled || !container || !inner) return
      // Mede sem escala: senão o resultado depende da medição anterior.
      inner.style.setProperty('--s-fit', '1')

      const availableH = container.clientHeight
      const availableW = container.clientWidth
      const naturalH = inner.scrollHeight
      const naturalW = inner.scrollWidth
      if (availableH <= 0 || availableW <= 0) return

      const ratio = Math.min(
        naturalH > availableH ? availableH / naturalH : 1,
        naturalW > availableW ? availableW / naturalW : 1,
      )
      // Uma folga de 1% evita ficar oscilando por causa de arredondamento.
      const scale = ratio >= 0.995 ? 1 : Math.max(MIN_SCALE, ratio * 0.99)
      inner.style.setProperty('--s-fit', String(Math.round(scale * 1000) / 1000))
    }

    apply()

    // As métricas mudam quando a fonte real substitui a de fallback.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    if (fonts?.ready) void fonts.ready.then(apply).catch(() => {})

    // Imagens só alteram a altura depois de carregar.
    const images = Array.from(inner.querySelectorAll('img'))
    const onLoad = () => apply()
    for (const img of images) {
      if (!img.complete) {
        img.addEventListener('load', onLoad)
        img.addEventListener('error', onLoad)
      }
    }

    return () => {
      cancelled = true
      for (const img of images) {
        img.removeEventListener('load', onLoad)
        img.removeEventListener('error', onLoad)
      }
    }
  }, [deps])

  return { containerRef, innerRef }
}
