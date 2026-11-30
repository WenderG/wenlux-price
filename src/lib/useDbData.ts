import { useCallback, useEffect, useRef, useState } from 'react'

export interface DbData<T> {
  data: T
  loading: boolean
  /** Mensagem amigável quando a leitura do banco falha (vazia quando está tudo certo). */
  error: string
  /** Relê os dados — chame após gravar/excluir. */
  reload: () => void
}

/**
 * Carrega dados assíncronos (IndexedDB) com tratamento de erro, "loading" e
 * proteção contra atualização após o componente ser desmontado.
 */
export function useDbData<T>(loader: () => Promise<T>, initial: T): DbData<T> {
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  // Mantém sempre a versão mais recente do loader sem re-disparar o efeito a cada render.
  const loaderRef = useRef(loader)
  useEffect(() => {
    loaderRef.current = loader
  })

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = await loaderRef.current()
        if (!active) return
        setData(result)
        setError('')
      } catch {
        if (active) setError('Não foi possível ler os dados do banco local. Recarregue a página; se persistir, restaure um backup.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((current) => current + 1), [])
  return { data, loading, error, reload }
}
