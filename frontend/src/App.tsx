import { Navigate, Route, Routes, Link, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import {
  LayoutDashboard, ArrowLeftRight, WalletCards, Tags, CreditCard, ReceiptText,
  PackageCheck, PiggyBank, Target, TrendingUp, Bot, ChartNoAxesCombined,
  FileBarChart, Bell, Settings, CircleUserRound, LogOut, Menu, X, Search,
  Eye, EyeOff, Sparkles
} from 'lucide-react'
import { api } from './services/api'

type PageProps = { title?: string }
type ModuleField = {
  name: string
  label: string
  type?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea'
  required?: boolean
  step?: string
  source?: string
  options?: [string, string][]
}

const moduleFields: Record<string, ModuleField[]> = {
  contas: [
    { name: 'nome', label: 'Nome', required: true }, { name: 'banco', label: 'Banco' },
    { name: 'tipo', label: 'Tipo', type: 'select', required: true, options: [['corrente', 'Conta corrente'], ['poupanca', 'Poupança'], ['carteira', 'Carteira'], ['dinheiro', 'Dinheiro'], ['investimento', 'Investimento']] },
    { name: 'saldo_inicial', label: 'Saldo inicial', type: 'number', step: '0.01' },
    { name: 'cor', label: 'Cor' }, { name: 'ativa', label: 'Ativa', type: 'checkbox' }
  ],
  transacoes: [
    { name: 'descricao', label: 'Descrição', required: true },
    { name: 'tipo', label: 'Tipo', type: 'select', required: true, options: [['receita', 'Receita'], ['despesa', 'Despesa'], ['transferencia', 'Transferência']] },
    { name: 'valor', label: 'Valor', type: 'number', required: true, step: '0.01' },
    { name: 'conta_id', label: 'Conta', type: 'select', required: true, source: 'contas' },
    { name: 'categoria_id', label: 'Categoria', type: 'select', source: 'categorias' },
    { name: 'data_transacao', label: 'Data', type: 'date', required: true },
    { name: 'status', label: 'Status', type: 'select', options: [['pago', 'Pago'], ['pendente', 'Pendente'], ['atrasado', 'Atrasado']] }
  ],
  categorias: [
    { name: 'nome', label: 'Nome', required: true },
    { name: 'tipo', label: 'Tipo', type: 'select', required: true, options: [['receita', 'Receita'], ['despesa', 'Despesa']] },
    { name: 'icone', label: 'Ícone' }, { name: 'cor', label: 'Cor' }
  ],
  cartoes: [
    { name: 'nome', label: 'Nome', required: true },
    { name: 'conta_id', label: 'Conta de pagamento', type: 'select', source: 'contas' },
    { name: 'bandeira', label: 'Bandeira' }, { name: 'ultimos_digitos', label: 'Últimos 4 dígitos' },
    { name: 'limite_total', label: 'Limite', type: 'number', step: '0.01' },
    { name: 'dia_fechamento', label: 'Dia de fechamento', type: 'number' },
    { name: 'dia_vencimento', label: 'Dia de vencimento', type: 'number' }
  ],
  faturas: [
    { name: 'cartao_id', label: 'Cartão', type: 'select', required: true, source: 'cartoes' },
    { name: 'mes_referencia', label: 'Mês', type: 'number', required: true },
    { name: 'ano_referencia', label: 'Ano', type: 'number', required: true },
    { name: 'valor_total', label: 'Valor total', type: 'number', step: '0.01' },
    { name: 'data_fechamento', label: 'Fechamento', type: 'date' },
    { name: 'data_vencimento', label: 'Vencimento', type: 'date' }
  ],
  parcelamentos: [
    { name: 'descricao', label: 'Descrição', required: true },
    { name: 'cartao_id', label: 'Cartão', type: 'select', source: 'cartoes' },
    { name: 'categoria_id', label: 'Categoria', type: 'select', source: 'categorias' },
    { name: 'valor_total', label: 'Valor total', type: 'number', required: true, step: '0.01' },
    { name: 'quantidade_parcelas', label: 'Quantidade de parcelas', type: 'number', required: true },
    { name: 'valor_parcela', label: 'Valor da parcela', type: 'number', required: true, step: '0.01' },
    { name: 'data_compra', label: 'Data da compra', type: 'date', required: true }
  ],
  orcamentos: [
    { name: 'categoria_id', label: 'Categoria', type: 'select', required: true, source: 'categorias' },
    { name: 'valor_limite', label: 'Limite', type: 'number', required: true, step: '0.01' },
    { name: 'mes', label: 'Mês', type: 'number', required: true },
    { name: 'ano', label: 'Ano', type: 'number', required: true }
  ],
  metas: [
    { name: 'nome', label: 'Nome', required: true }, { name: 'descricao', label: 'Descrição', type: 'textarea' },
    { name: 'valor_objetivo', label: 'Objetivo', type: 'number', required: true, step: '0.01' },
    { name: 'data_inicio', label: 'Data de início', type: 'date', required: true },
    { name: 'data_limite', label: 'Prazo', type: 'date' }
  ],
  investimentos: [
    { name: 'nome', label: 'Nome', required: true },
    { name: 'tipo', label: 'Tipo', type: 'select', required: true, options: [['acao', 'Ação'], ['fii', 'FII'], ['renda_fixa', 'Renda fixa'], ['tesouro_direto', 'Tesouro Direto'], ['criptoativo', 'Criptoativo'], ['fundo', 'Fundo'], ['outro', 'Outro']] },
    { name: 'conta_id', label: 'Conta', type: 'select', source: 'contas' },
    { name: 'valor_investido', label: 'Valor investido', type: 'number', required: true, step: '0.01' },
    { name: 'valor_atual', label: 'Valor atual', type: 'number', required: true, step: '0.01' },
    { name: 'data_aplicacao', label: 'Data da aplicação', type: 'date', required: true }
  ],
  configuracoes: [
    { name: 'ia_ativa', label: 'IA ativa', type: 'checkbox' },
    { name: 'analisar_gastos', label: 'Analisar gastos', type: 'checkbox' },
    { name: 'gerar_previsoes', label: 'Gerar previsões', type: 'checkbox' },
    { name: 'enviar_recomendacoes', label: 'Enviar recomendações', type: 'checkbox' },
    { name: 'nivel_detalhamento', label: 'Detalhamento', type: 'select', options: [['basico', 'Básico'], ['completo', 'Completo']] }
  ],
  notificacoes: [
    { name: 'titulo', label: 'Título', required: true }, { name: 'mensagem', label: 'Mensagem', type: 'textarea', required: true },
    { name: 'tipo', label: 'Tipo', type: 'select', options: [['info', 'Informação'], ['sucesso', 'Sucesso'], ['alerta', 'Alerta'], ['erro', 'Erro'], ['ia', 'IA']] }
  ]
}

const nav = [
  ['/dashboard', LayoutDashboard, 'Dashboard'],
  ['/transacoes', ArrowLeftRight, 'Transações'],
  ['/contas', WalletCards, 'Contas'],
  ['/categorias', Tags, 'Categorias'],
  ['/cartoes', CreditCard, 'Cartões'],
  ['/faturas', ReceiptText, 'Faturas'],
  ['/parcelamentos', PackageCheck, 'Parcelamentos'],
  ['/orcamentos', PiggyBank, 'Orçamentos'],
  ['/metas', Target, 'Metas'],
  ['/investimentos', TrendingUp, 'Investimentos'],
  ['/assistente', Bot, 'Assistente IA'],
  ['/analises', ChartNoAxesCombined, 'Análises'],
  ['/relatorios', FileBarChart, 'Relatórios'],
  ['/notificacoes', Bell, 'Notificações'],
  ['/configuracoes', Settings, 'Configurações'],
  ['/perfil', CircleUserRound, 'Perfil']
] as const

function money(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function Dashboard() {
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.get('/dashboard/resumo').then(r => setData(r.data.data)).catch(e =>
      setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível carregar os dados.')
    )
  }, [])

  const cards = [
    ['Saldo total', data?.saldo_total ?? 0, 'emContas'],
    ['Receitas do mês', data?.receitas ?? 0, 'positive'],
    ['Despesas do mês', data?.despesas ?? 0, 'negative'],
    ['Economia mensal', data?.economia ?? 0, 'positive']
  ]

  return (
    <div>
      <div className="pageHeading"><div><span>Visão geral</span><h1>Olá, seja bem-vindo</h1></div></div>
      {error && <div className="alert">{error}</div>}
      <section className="metricGrid">
        {cards.map(([label, value, tone]) => (
          <article className="metricCard" key={label as string}>
            <p>{label as string}</p><strong className={tone as string}>{money(Number(value))}</strong>
          </article>
        ))}
      </section>
      <section className="dashboardGrid">
        <article className="panel wide">
          <div className="panelHeader"><h2>Movimentação financeira</h2><span>Este mês</span></div>
          <div className="emptyChart"><TrendingUp size={34}/><p>Dados reais serão exibidos conforme suas transações</p></div>
        </article>
        <article className="panel">
          <div className="panelHeader"><h2>Gastos por categoria</h2></div>
          <div className="emptyChart"><ChartNoAxesCombined size={34}/><p>Sem dados suficientes</p></div>
        </article>
      </section>
    </div>
  )
}

function CrudPage({ title, resource: resourceProp }: PageProps & { resource?: string }) {
  const [items, setItems] = useState<any[]>([])
  const [form, setForm] = useState<Record<string, any>>({})
  const [references, setReferences] = useState<Record<string, any[]>>({})
  const [paymentAccountId, setPaymentAccountId] = useState('')
  const [error, setError] = useState('')
  const location = useLocation()
  const resource = resourceProp || location.pathname.split('/')[1]
  const fields = moduleFields[resource] || []

  const load = async () => {
    try {
      const r = await api.get(`/${resource}`)
      setItems(r.data.data || r.data || [])
    } catch (e: any) {
      setError(e.response?.data?.error?.message || e.response?.data?.message || 'Faça login para acessar este módulo.')
    }
  }

  useEffect(() => {
    setError('')
    load()
    const sources = [...new Set(fields.map(field => field.source).filter(Boolean))] as string[]
    if (resource === 'faturas') sources.push('contas')
    Promise.all(sources.map(async source => {
      const response = await api.get(`/${source}`)
      return [source, response.data.data || []] as const
    })).then(results => setReferences(Object.fromEntries(results))).catch(() => setReferences({}))
  }, [resource])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const payload = Object.fromEntries(Object.entries(form)
        .filter(([, value]) => value !== '' && value !== undefined)
        .map(([key, value]) => [key, typeof value === 'string' && fields.find(field => field.name === key)?.type === 'number' ? Number(value) : value]))
      await api.post(`/${resource}`, payload)
      setForm({})
      await load()
    } catch (e: any) {
      setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível salvar.')
    }
  }

  const payInvoice = async (invoiceId: string) => {
    try {
      await api.post(`/faturas/${invoiceId}/pagar`, { conta_id: paymentAccountId })
      await load()
    } catch (e: any) {
      setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível pagar a fatura.')
    }
  }

  return (
    <div>
      <div className="pageHeading"><div><span>Módulo financeiro</span><h1>{title}</h1></div></div>
      {error && <div className="alert">{error}</div>}
      <section className="panel">
        <div className="panelHeader"><h2>Registros</h2><span>{items.length} itens</span></div>
        {resource === 'faturas' && <label className="paymentAccount">Conta para pagamento<select required value={paymentAccountId} onChange={e => setPaymentAccountId(e.target.value)}><option value="">Selecione uma conta</option>{(references.contas || []).map(account => <option key={account.id} value={account.id}>{account.nome}</option>)}</select></label>}
        {items.length === 0 ? (
          <div className="emptyState"><p>Nenhum registro encontrado.</p></div>
        ) : (
          <div className="tableWrap"><table><thead><tr>{Object.keys(items[0]).slice(0, 6).map(k => <th key={k}>{k}</th>)}{resource === 'faturas' && <th>Ação</th>}</tr></thead>
            <tbody>{items.map((item, i) => <tr key={item.id || i}>{Object.keys(items[0]).slice(0, 6).map(k => <td key={k}>{String(item[k] ?? '-')}</td>)}{resource === 'faturas' && <td><button className="textAction" disabled={item.status === 'paga' || !paymentAccountId} onClick={() => payInvoice(item.id)}>{item.status === 'paga' ? 'Paga' : 'Pagar'}</button></td>}</tr>)}</tbody>
          </table></div>
        )}
      </section>
      {fields.length > 0 && <section className="panel formPanel">
        <div className="panelHeader"><h2>Novo registro</h2></div>
        <form onSubmit={submit}>
          {fields.map(field => <label className={field.type === 'checkbox' ? 'checkField' : ''} key={field.name}>
            {field.type === 'checkbox' ? <><input type="checkbox" checked={Boolean(form[field.name])} onChange={e => setForm({ ...form, [field.name]: e.target.checked })}/>{field.label}</> : <>
              {field.label}
              {field.type === 'select' ? <select required={field.required} value={form[field.name] || ''} onChange={e => setForm({ ...form, [field.name]: e.target.value })}>
                <option value="">Selecione</option>
                {(field.options || references[field.source || '']?.map(item => [item.id, item.nome]) || []).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select> : field.type === 'textarea' ? <textarea required={field.required} value={form[field.name] || ''} onChange={e => setForm({ ...form, [field.name]: e.target.value })}/> :
                <input type={field.type || 'text'} step={field.step} required={field.required} value={form[field.name] ?? ''} onChange={e => setForm({ ...form, [field.name]: e.target.value })}/>
              }</>}
          </label>)}
          <button className="primary" type="submit">Salvar</button>
        </form>
      </section>}
    </div>
  )
}

function AssistantPage() {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<any>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true); setError(''); setAnswer(null)
    try { const response = await api.post('/ai/chat', { pergunta: question }); setAnswer(response.data.data); setQuestion('') }
    catch (e: any) { setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível consultar a IA.') }
    finally { setLoading(false) }
  }
  return <div><div className="pageHeading"><div><span>Planejamento</span><h1>Assistente IA</h1></div></div>{error && <div className="alert">{error}</div>}
    <section className="panel"><form className="assistantForm" onSubmit={submit}><label>Sua pergunta<textarea required maxLength={2000} value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ex.: como estão meus gastos neste mês?"/></label><button className="primary" disabled={loading}>{loading ? 'Analisando...' : 'Perguntar'}</button></form>
      {answer && <div className="assistantAnswer"><h2>Resposta</h2><p>{answer.answer || JSON.stringify(answer)}</p>{answer.facts?.length > 0 && <ul>{answer.facts.map((fact: string) => <li key={fact}>{fact}</li>)}</ul>}</div>}
    </section></div>
}

function AnalyticsPage() {
  const [data, setData] = useState<any>({ evolution: [], categories: [], transactions: null })
  const [error, setError] = useState('')
  useEffect(() => { Promise.all([
    api.get('/dashboard/evolucao'), api.get('/dashboard/categorias'), api.get('/transacoes/resumo')
  ]).then(([evolution, categories, transactions]) => setData({ evolution: evolution.data.data, categories: categories.data.data, transactions: transactions.data.data }))
    .catch(e => setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível carregar as análises.')) }, [])
  return <div><div className="pageHeading"><div><span>Seu dinheiro</span><h1>Análises</h1></div></div>{error && <div className="alert">{error}</div>}
    <section className="metricGrid"><article className="metricCard"><p>Receitas no período</p><strong className="positive">{money(Number(data.transactions?.receitas || 0))}</strong></article><article className="metricCard"><p>Despesas no período</p><strong className="negative">{money(Number(data.transactions?.despesas || 0))}</strong></article><article className="metricCard"><p>Saldo do período</p><strong>{money(Number(data.transactions?.saldo_periodo || 0))}</strong></article><article className="metricCard"><p>Movimentações</p><strong>{data.transactions?.quantidade || 0}</strong></article></section>
    <section className="panel"><div className="panelHeader"><h2>Evolução mensal</h2></div><div className="tableWrap"><table><thead><tr><th>Período</th><th>Receitas</th><th>Despesas</th><th>Saldo</th></tr></thead><tbody>{data.evolution.map((row: any) => <tr key={`${row.ano}-${row.mes}`}><td>{String(row.mes).padStart(2, '0')}/{row.ano}</td><td>{money(Number(row.receitas))}</td><td>{money(Number(row.despesas))}</td><td>{money(Number(row.saldo))}</td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="panelHeader"><h2>Despesas por categoria</h2></div><div className="tableWrap"><table><thead><tr><th>Categoria</th><th>Total</th><th>Transações</th></tr></thead><tbody>{data.categories.map((row: any) => <tr key={row.categoria_id}><td>{row.categoria}</td><td>{money(Number(row.total_gasto))}</td><td>{row.quantidade_transacoes}</td></tr>)}</tbody></table></div></section>
  </div>
}

function ReportsPage() {
  const [error, setError] = useState('')
  const download = async () => {
    try {
      const response = await api.get('/transacoes?limit=100')
      const rows = response.data.data || []
      const columns = ['data_transacao', 'tipo', 'descricao', 'categoria_id', 'valor', 'status']
      const csv = [columns.join(';'), ...rows.map((row: any) => columns.map(key => `"${String(row[key] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n')
      const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a'); link.href = url; link.download = 'relatorio-transacoes.csv'; link.click(); URL.revokeObjectURL(url)
    } catch (e: any) { setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível gerar o relatório.') }
  }
  return <div><div className="pageHeading"><div><span>Exportação</span><h1>Relatórios</h1></div></div>{error && <div className="alert">{error}</div>}<section className="panel reportRow"><div><h2>Transações financeiras</h2><p>Exportar até 100 registros recentes em CSV.</p></div><button className="primary" onClick={download}>Baixar CSV</button></section></div>
}

function ProfilePage() {
  const [form, setForm] = useState({ nome: '', email: '', telefone: '', moeda: 'BRL' })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api.get('/auth/me').then(response => setForm({ nome: response.data.data.nome, email: response.data.data.email, telefone: response.data.data.telefone || '', moeda: response.data.data.moeda || 'BRL' })).catch(e => setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível carregar o perfil.')) }, [])
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setMessage(''); setError(''); try { await api.put('/auth/me', { nome: form.nome, telefone: form.telefone || null, moeda: form.moeda }); setMessage('Perfil atualizado.') } catch (e: any) { setError(e.response?.data?.error?.message || e.response?.data?.message || 'Não foi possível atualizar o perfil.') } }
  return <div><div className="pageHeading"><div><span>Conta</span><h1>Perfil</h1></div></div>{error && <div className="alert">{error}</div>}{message && <div className="notice">{message}</div>}<section className="panel formPanel"><form onSubmit={submit}><label>Nome<input required value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })}/></label><label>E-mail<input disabled value={form.email}/></label><label>Telefone<input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })}/></label><label>Moeda<input maxLength={3} value={form.moeda} onChange={e => setForm({ ...form, moeda: e.target.value.toUpperCase() })}/></label><button className="primary">Salvar alterações</button></form></section></div>
}

type ApiErrorResult = { message: string; details: Record<string, string> }

function apiError(error: any, fallback: string): ApiErrorResult {
  const apiError = error.response?.data?.error
  const details = Array.isArray(apiError?.details)
    ? Object.fromEntries(apiError.details.map((detail: any) => [detail.path?.[0], detail.message]).filter(([field]: string[]) => field))
    : {}
  return { message: apiError?.message || error.response?.data?.message || fallback, details }
}

function AuthLayout({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <main className="authPage">
      <section className="authBrand" aria-label="Finance AI">
        <div className="authBrandHead">
          <div className="logoMark authLogo">F</div>
          <h1>Finance <b>AI</b></h1>
        </div>
        <p className="authSubtitle">{subtitle}</p>
        <ul className="authBenefits">
          <li><WalletCards size={20} aria-hidden="true"/><span>Veja para onde vai seu dinheiro</span></li>
          <li><Bell size={20} aria-hidden="true"/><span>Alertas de orçamento</span></li>
          <li><Sparkles size={20} aria-hidden="true"/><span>Análises com IA</span></li>
        </ul>
      </section>
      <section className="authCard">{children}</section>
    </main>
  )
}

function PasswordField({
  label, value, onChange, autoComplete, minLength, maxLength, error, hint, id = 'password', action
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  minLength?: number
  maxLength?: number
  error?: string
  hint?: string
  id?: string
  action?: React.ReactNode
}) {
  const [visible, setVisible] = useState(false)
  const helpId = `${id}-help`
  return (
    <div className="authField">
      <div className="authLabelRow"><label htmlFor={id}>{label}</label>{action}</div>
      <div className="passwordInputWrap">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          value={value}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? helpId : undefined}
          onChange={event => onChange(event.target.value)}
        />
        <button
          className="passwordToggle"
          type="button"
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
        </button>
      </div>
      {error && <span className="fieldError" id={helpId}>{error}</span>}
      {!error && hint && <span className="fieldHint" id={helpId}>{hint}</span>}
    </div>
  )
}

function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [form, setForm] = useState({ email: '', senha: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')
    try {
      const r = await api.post('/auth/login', form)
      const token = r.data.data.token
      localStorage.setItem('finance_token', token)
      onLogin(token)
      navigate('/dashboard', { replace: true })
    } catch (e: any) {
      setError(apiError(e, 'Não foi possível entrar.').message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <AuthLayout subtitle="Controle financeiro inteligente">
      <form className="authForm" onSubmit={submit}>
        <header className="authFormHeader"><h2>Bem-vindo de volta</h2><p>Acesse sua conta financeira</p></header>
        <div className="authField">
          <label htmlFor="login-email">E-mail</label>
          <input id="login-email" type="email" inputMode="email" autoComplete="email" placeholder="voce@email.com" required value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
        </div>
        <PasswordField id="login-password" label="Senha" value={form.senha} onChange={senha => setForm({ ...form, senha })} autoComplete="current-password" action={<Link className="authLink" to="/recuperar-senha">Esqueci minha senha</Link>} />
        {error && <div className="alert authError" role="alert">{error}</div>}
        <button className="primary authSubmit" type="submit" disabled={loading}>
          {loading && <span className="spinner" aria-hidden="true"/>}{loading ? 'Entrando...' : 'Entrar'}
        </button>
        <div className="authFooter">Não tem conta? <Link className="authLink" to="/cadastro">Criar conta</Link></div>
      </form>
    </AuthLayout>
  )
}

function PasswordRecovery() {
  const location = useLocation()
  const resetting = location.pathname === '/redefinir-senha'
  const token = new URLSearchParams(location.search).get('token') || ''
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage(''); setError('')
    if (loading) return
    setLoading(true)
    try {
      const response = resetting
        ? await api.post('/auth/reset-password', { token, nova_senha: password })
        : await api.post('/auth/forgot-password', { email })
      setMessage(response.data.data.message)
      setPassword('')
    } catch (e: any) { setError(apiError(e, 'Não foi possível concluir a solicitação.').message) }
    finally { setLoading(false) }
  }
  return <AuthLayout subtitle="Controle financeiro inteligente"><form className="authForm" onSubmit={submit}>
    <header className="authFormHeader"><h2>{resetting ? 'Criar nova senha' : 'Recuperar senha'}</h2><p>{resetting ? 'Defina uma nova senha para sua conta.' : 'Enviaremos um link para o e-mail cadastrado.'}</p></header>
    {error && <div className="alert authError" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}
    {resetting
      ? <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" minLength={8} maxLength={72} hint="Mínimo de 8 caracteres" id="reset-password"/>
      : <div className="authField"><label htmlFor="recovery-email">E-mail</label><input id="recovery-email" type="email" inputMode="email" autoComplete="email" placeholder="voce@email.com" required value={email} onChange={event => setEmail(event.target.value)}/></div>}
    <button className="primary authSubmit" type="submit" disabled={loading}>{loading && <span className="spinner" aria-hidden="true"/>}{loading ? 'Enviando...' : resetting ? 'Redefinir senha' : 'Enviar link'}</button>
    <div className="authFooter"><Link className="authLink" to="/login">Voltar ao login</Link></div>
  </form></AuthLayout>
}

function Cadastro({ onLogin }: { onLogin: (token: string) => void }) {
  const [form, setForm] = useState({ nome: '', email: '', senha: '' })
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')
    setFieldErrors({})
    try {
      const r = await api.post('/auth/register', form)
      const token = r.data.data.token
      localStorage.setItem('finance_token', token)
      onLogin(token)
      navigate('/dashboard', { replace: true })
    } catch (e: any) {
      const result = apiError(e, 'Não foi possível criar a conta.')
      if (e.response?.data?.error?.code === 'DUPLICATE') {
        setFieldErrors({ email: 'Este e-mail já está em uso' })
      } else if (Object.keys(result.details).length) {
        setFieldErrors(result.details)
      } else {
        setError(result.message)
      }
    } finally {
      setLoading(false)
    }
  }
  return (
    <AuthLayout subtitle="Crie seu controle financeiro">
      <form className="authForm" onSubmit={submit}>
        <header className="authFormHeader"><h2>Criar conta</h2><p>Comece sua organização financeira</p></header>
        {error && <div className="alert authError" role="alert">{error}</div>}
        <div className="authField">
          <label htmlFor="register-name">Nome</label>
          <input id="register-name" autoComplete="name" required aria-invalid={Boolean(fieldErrors.nome)} aria-describedby={fieldErrors.nome ? 'register-name-error' : undefined} value={form.nome} onChange={e => setForm({...form, nome: e.target.value})}/>
          {fieldErrors.nome && <span className="fieldError" id="register-name-error">{fieldErrors.nome}</span>}
        </div>
        <div className="authField">
          <label htmlFor="register-email">E-mail</label>
          <input id="register-email" type="email" inputMode="email" autoComplete="email" placeholder="voce@email.com" required aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'register-email-error' : undefined} value={form.email} onChange={e => setForm({...form, email: e.target.value})}/>
          {fieldErrors.email && <span className="fieldError" id="register-email-error">{fieldErrors.email}. <Link className="authLink" to="/login">Entrar</Link></span>}
        </div>
        <PasswordField label="Senha" value={form.senha} onChange={senha => setForm({ ...form, senha })} autoComplete="new-password" minLength={8} maxLength={72} error={fieldErrors.senha} hint="Mínimo de 8 caracteres" id="register-password"/>
        <button className="primary authSubmit" type="submit" disabled={loading}>{loading && <span className="spinner" aria-hidden="true"/>}{loading ? 'Criando conta...' : 'Criar conta'}</button>
        <div className="authFooter">Já tem conta? <Link className="authLink" to="/login">Entrar</Link></div>
      </form>
    </AuthLayout>
  )
}

function Layout({ onLogout }: { onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const logout = async () => {
    try { await api.post('/auth/logout') }
    finally {
      localStorage.removeItem('finance_token')
      onLogout()
      window.location.href = '/login'
    }
  }
  return (
    <div className="appShell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand"><div className="logoMark">F</div><div><strong>Finance</strong><span>AI</span></div><button className="close" onClick={() => setOpen(false)}><X /></button></div>
        <nav>{nav.map(([path, Icon, label]) =>
          <Link key={path} to={path} className={location.pathname === path ? 'active' : ''} onClick={() => setOpen(false)}>
            <Icon size={18}/><span>{label}</span>
          </Link>
        )}</nav>
        <button className="logout" onClick={logout}><LogOut size={18}/>Sair</button>
      </aside>
      <main className="main">
        <header className="topbar"><button className="menu" onClick={() => setOpen(true)}><Menu /></button><div className="search"><Search size={17}/><input placeholder="Pesquisar..." /></div><div className="avatar">US</div></header>
        <div className="content">
          <Routes>
            <Route path="/dashboard" element={<Dashboard/>}/>
            {nav.slice(1).map(([path,,label]) => {
              if (path === '/assistente') return <Route key={path} path={path} element={<AssistantPage/>}/>
              if (path === '/analises') return <Route key={path} path={path} element={<AnalyticsPage/>}/>
              if (path === '/relatorios') return <Route key={path} path={path} element={<ReportsPage/>}/>
              if (path === '/perfil') return <Route key={path} path={path} element={<ProfilePage/>}/>
              const resource = path === '/configuracoes' ? 'configuracoes-ia' : path.slice(1)
              return <Route key={path} path={path} element={<CrudPage title={label} resource={resource}/>}/>
            })}
            <Route path="*" element={<Navigate to="/dashboard"/>}/>
          </Routes>
        </div>
      </main>
    </div>
  )
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('finance_token'))
  const handleLogin = (nextToken: string) => setToken(nextToken)
  const handleLogout = () => setToken(null)
  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/dashboard" replace/> : <Login onLogin={handleLogin}/>} />
      <Route path="/cadastro" element={token ? <Navigate to="/dashboard" replace/> : <Cadastro onLogin={handleLogin}/>} />
      <Route path="/recuperar-senha" element={<PasswordRecovery/>}/>
      <Route path="/redefinir-senha" element={<PasswordRecovery/>}/>
      <Route path="/*" element={token ? <Layout onLogout={handleLogout}/> : <Navigate to="/login" replace/>}/>
    </Routes>
  )
}
