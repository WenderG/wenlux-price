import { useEffect, useState } from 'react'
import { AlertTriangle, Database, Download, Lock, ShieldCheck, Upload } from 'lucide-react'
import { buildBackupFile, restoreTables } from '../../database/backupService'
import {
  BackupError, isEncryptedBackup, MAX_BACKUP_BYTES, MIN_PASSWORD_LENGTH, parseBackup, type ParsedBackup,
} from '../../lib/backup'
import { downloadBlob } from '../../lib/csv'
import {
  formatBytes, getLastBackupAt, getStorageInfo, markBackupDone, requestPersistentStorage, type StorageInfo,
} from '../../lib/storage'

const TABLE_LABELS: Record<string, string> = {
  equipment: 'Equipamentos', services: 'Serviços', expenses: 'Despesas', budgets: 'Orçamentos',
  transactions: 'Movimentações', planningSettings: 'Planejamento', maintenance: 'Manutenções',
  marketReferences: 'Referências de mercado', planning: 'Planejamento (legado)',
}

const card = 'rounded-2xl border border-slate-800 bg-slate-900 p-5'
const input = 'w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-violet-500'

interface PendingRestore {
  text: string
  password?: string
  parsed: ParsedBackup
}

export default function SettingsPage() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')

  // Exportação
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Restauração
  const [awaitingPassword, setAwaitingPassword] = useState<string | null>(null) // texto do arquivo criptografado
  const [restorePassword, setRestorePassword] = useState('')
  const [pending, setPending] = useState<PendingRestore | null>(null)

  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [lastBackup, setLastBackup] = useState<Date | null>(() => getLastBackupAt())

  useEffect(() => {
    let active = true
    void getStorageInfo().then((info) => { if (active) setStorage(info) })
    return () => { active = false }
  }, [])

  function clearFeedback() {
    setMessage('')
    setWarning('')
    setError('')
  }

  async function exportBackup() {
    clearFeedback()
    if (protect) {
      if (password.length < MIN_PASSWORD_LENGTH) return setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`)
      if (password !== confirmPassword) return setError('A confirmação da senha não confere.')
    }
    setBusy(true)
    try {
      const file = await buildBackupFile(protect ? password : undefined)
      downloadBlob(file.content, 'application/json', file.filename)
      markBackupDone()
      setLastBackup(getLastBackupAt())
      setMessage(protect
        ? 'Backup protegido por senha exportado. Sem a senha ele NÃO pode ser aberto — guarde-a em local seguro, separado do arquivo.'
        : 'Backup exportado. Ele contém dados da empresa sem proteção: guarde em local seguro, fora deste computador.')
      if (file.restorableProblem) {
        setWarning(`Atenção: o backup foi gerado, mas há dados que a restauração recusaria. ${file.restorableProblem}`)
      }
      setPassword('')
      setConfirmPassword('')
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Falha ao exportar o backup.')
    } finally {
      setBusy(false)
    }
  }

  async function inspectBackup(text: string, filePassword?: string) {
    try {
      const parsed = await parseBackup(text, filePassword)
      setAwaitingPassword(null)
      setRestorePassword('')
      setPending({ text, password: filePassword, parsed })
    } catch (e) {
      if (e instanceof BackupError && e.code === 'PASSWORD_REQUIRED') {
        setAwaitingPassword(text)
      } else {
        // Senha errada mantém o campo aberto para nova tentativa.
        if (e instanceof BackupError && e.code === 'WRONG_PASSWORD') setAwaitingPassword(text)
        setError(e instanceof BackupError ? e.message : 'Não foi possível ler o arquivo de backup.')
      }
    }
  }

  async function selectFile(file?: File) {
    if (!file) return
    clearFeedback()
    setPending(null)
    setAwaitingPassword(null)
    if (file.size > MAX_BACKUP_BYTES) return setError('Arquivo grande demais para ser um backup válido.')
    setBusy(true)
    try {
      const text = await file.text()
      if (isEncryptedBackup(text)) setAwaitingPassword(text)
      else await inspectBackup(text)
    } catch {
      setError('Não foi possível ler o arquivo selecionado.')
    } finally {
      setBusy(false)
    }
  }

  async function submitRestorePassword() {
    if (!awaitingPassword) return
    clearFeedback()
    setBusy(true)
    try {
      await inspectBackup(awaitingPassword, restorePassword)
    } finally {
      setBusy(false)
    }
  }

  async function confirmRestore() {
    if (!pending) return
    clearFeedback()
    setBusy(true)
    try {
      // 1) Cópia de segurança automática do estado atual (protegida com a mesma senha, se houver).
      const safety = await buildBackupFile(pending.password, 'seguranca')
      downloadBlob(safety.content, 'application/json', safety.filename)
      // 2) Substituição atômica: se falhar, nenhum dado é alterado.
      await restoreTables(pending.parsed.tables)
      setPending(null)
      setMessage(`Backup restaurado. Uma cópia dos dados anteriores foi baixada (${safety.filename}). A página será recarregada…`)
      window.setTimeout(() => window.location.reload(), 2200)
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'BulkError'
          ? 'A restauração falhou por registros duplicados. Nenhum dado foi alterado.'
          : 'A restauração falhou e nenhum dado foi alterado.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function askPersistence() {
    const granted = await requestPersistentStorage()
    setStorage(await getStorageInfo())
    if (!granted) setWarning('O navegador não concedeu armazenamento persistente. Mantenha backups frequentes.')
  }

  const lastBackupLabel = lastBackup ? lastBackup.toLocaleString('pt-BR') : 'nunca registrado neste navegador'

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Backup e configurações</h1>
        <p className="mt-1 text-sm text-gray-400">Proteja os dados locais e restaure uma cópia quando necessário.</p>
      </header>

      <section className={card}>
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-emerald-500/10 p-3 text-emerald-300"><ShieldCheck /></div>
          <div>
            <h2 className="font-semibold text-white">Backup completo</h2>
            <p className="mt-1 text-sm text-gray-400">
              Exporta cadastros, serviços, equipamentos, despesas, orçamentos, movimentações, manutenção,
              referências de mercado e planejamento em um arquivo JSON, com verificação de integridade.
            </p>
            <p className="mt-1 text-xs text-gray-500">Último backup: {lastBackupLabel}</p>
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-gray-200">
          <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} className="h-4 w-4 accent-violet-500" />
          <Lock size={15} className="text-violet-300" /> Proteger com senha (criptografia AES-256)
        </label>
        {protect && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input className={input} type="password" autoComplete="new-password" placeholder={`Senha (mín. ${MIN_PASSWORD_LENGTH} caracteres)`} value={password} onChange={(e) => setPassword(e.target.value)} />
            <input className={input} type="password" autoComplete="new-password" placeholder="Confirmar senha" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            <p className="text-xs text-amber-200/80 sm:col-span-2">Não existe recuperação de senha: se a esquecer, o backup não poderá ser aberto por ninguém.</p>
          </div>
        )}

        <button disabled={busy} onClick={() => void exportBackup()} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 font-medium text-white disabled:opacity-50">
          <Download size={17} />Exportar backup
        </button>
      </section>

      <section className={card}>
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-sky-500/10 p-3 text-sky-300"><Upload /></div>
          <div>
            <h2 className="font-semibold text-white">Restaurar backup</h2>
            <p className="mt-1 text-sm text-gray-400">
              Importa um backup do WenLux. O arquivo é verificado (integridade e formato) antes de qualquer alteração,
              e uma cópia dos dados atuais é baixada automaticamente antes de substituí-los.
            </p>
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-gray-200 hover:bg-slate-800">
          <Upload size={17} />Selecionar arquivo JSON
          <input
            className="hidden" type="file" accept="application/json,.json" disabled={busy}
            onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ''; void selectFile(file) }}
          />
        </label>

        {awaitingPassword && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input className={input} type="password" autoComplete="off" placeholder="Senha do backup" value={restorePassword} onChange={(e) => setRestorePassword(e.target.value)} />
            <button disabled={busy || !restorePassword} onClick={() => void submitRestorePassword()} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Abrir backup</button>
          </div>
        )}

        {pending && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <p className="font-medium text-amber-100">Confirme a restauração</p>
            <p className="mt-1 text-sm text-amber-100/80">
              Criado em {pending.parsed.createdAt ? new Date(pending.parsed.createdAt).toLocaleString('pt-BR') : 'data desconhecida'}
              {' · '}{pending.parsed.encrypted ? 'protegido por senha' : 'sem senha'}
              {' · '}{pending.parsed.checksumVerified ? 'integridade verificada ✓' : 'formato antigo, sem checksum'}
            </p>
            <ul className="mt-2 grid gap-x-6 text-sm text-amber-100/80 sm:grid-cols-2">
              {Object.entries(pending.parsed.counts).filter(([name]) => name !== 'planning' || pending.parsed.counts.planning > 0).map(([name, count]) => (
                <li key={name}>{TABLE_LABELS[name] ?? name}: <strong>{count}</strong></li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-rose-200">Todos os dados atuais serão substituídos. Esta ação não pode ser desfeita (a cópia de segurança será baixada antes).</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button disabled={busy} onClick={() => void confirmRestore()} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Substituir meus dados</button>
              <button disabled={busy} onClick={() => setPending(null)} className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-gray-300 hover:bg-slate-800">Cancelar</button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 text-amber-300" />
          <div>
            <h2 className="font-semibold text-amber-200">Cuidados importantes</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-100/70">
              <li>Os dados ficam neste navegador e computador; não há sincronização automática na nuvem.</li>
              <li>Limpar os dados do site, trocar de navegador/perfil ou formatar o computador apaga tudo — exporte backups com frequência e guarde cópias em locais diferentes.</li>
              <li>O backup contém dados empresariais (clientes e valores). Prefira protegê-lo com senha e não o envie a repositórios públicos.</li>
              <li>Nunca restaure arquivos de origem desconhecida.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className={card}>
        <div className="flex items-start gap-3">
          <Database className="text-violet-300" />
          <div>
            <h2 className="font-semibold text-white">Armazenamento</h2>
            <p className="mt-1 text-sm text-gray-400">Banco local IndexedDB (WenLuxPriceDB). Este recurso não sincroniza entre dispositivos.</p>
            {storage && (
              <p className="mt-2 text-sm text-gray-300">
                Proteção contra limpeza automática:{' '}
                <strong className={storage.persisted ? 'text-emerald-300' : 'text-amber-300'}>
                  {storage.persisted === null ? 'indisponível neste navegador' : storage.persisted ? 'ativa' : 'inativa'}
                </strong>
                {storage.usage !== null && storage.quota !== null && <> · Em uso: {formatBytes(storage.usage)} de {formatBytes(storage.quota)}</>}
              </p>
            )}
            {storage?.persisted === false && (
              <button onClick={() => void askPersistence()} className="mt-3 rounded-lg border border-slate-700 px-3 py-2 text-sm text-gray-200 hover:bg-slate-800">
                Solicitar armazenamento persistente
              </button>
            )}
          </div>
        </div>
      </section>

      {message && <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-300">{message}</p>}
      {warning && <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">{warning}</p>}
      {error && <p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-300">{error}</p>}
    </div>
  )
}
