import { DatabaseZap } from 'lucide-react'

/** Exibida quando o IndexedDB não abre (modo anônimo restrito, armazenamento bloqueado ou disco cheio). */
export default function FatalScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090d16] p-6 text-gray-200">
      <div role="alert" className="max-w-lg rounded-2xl border border-amber-500/30 bg-amber-500/5 p-8 text-center">
        <DatabaseZap className="mx-auto mb-3 text-amber-300" size={36} />
        <h1 className="text-xl font-semibold text-white">Não foi possível abrir o banco de dados local</h1>
        <p className="mt-3 text-sm text-gray-400">
          O WenLux Pricer guarda tudo no armazenamento do navegador (IndexedDB), e ele está indisponível.
          Causas comuns: janela anônima/privada, armazenamento bloqueado nas configurações do navegador,
          disco cheio ou outra aba usando uma versão mais antiga do aplicativo.
        </p>
        <p className="mt-3 text-sm text-gray-400">
          Feche as outras abas do app, use uma janela normal e recarregue. Nenhum dado foi apagado.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-5 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500"
        >
          Tentar novamente
        </button>
      </div>
    </div>
  )
}
