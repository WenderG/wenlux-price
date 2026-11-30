import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

interface Props {
  children: ReactNode
}
interface State {
  failed: boolean
}

/** Evita a "tela preta" quando um módulo quebra: mostra mensagem e permite recarregar. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Apenas no console local: nenhum dado sai do computador.
    console.error('Erro na interface:', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-rose-500/30 bg-rose-500/5 p-8 text-center">
        <AlertTriangle className="mx-auto mb-3 text-rose-300" size={34} />
        <h2 className="text-lg font-semibold text-white">Algo deu errado nesta tela</h2>
        <p className="mt-2 text-sm text-gray-400">
          Seus dados continuam salvos no banco local. Recarregue a página para tentar novamente.
          Se o problema se repetir, exporte um backup em “Backup e configurações” e restaure-o depois.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-5 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500"
        >
          Recarregar
        </button>
      </div>
    )
  }
}
