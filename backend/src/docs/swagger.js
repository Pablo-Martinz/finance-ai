const swaggerJsdoc = require('swagger-jsdoc');

const paths = {};
const bearer = [{ bearerAuth: [] }];
const add = (path, method, summary, protectedRoute = true, requestBody) => {
  paths[path] = paths[path] || {};
  const parameters = path.includes('{id}') ? [{
    name: 'id', in: 'path', required: true,
    schema: { type: 'string', format: 'uuid' }, description: 'Identificador UUID do registro.'
  }] : [];
  if (method === 'get' && /^\/api\/(contas|categorias|cartoes|faturas|parcelamentos|orcamentos|metas|investimentos|transacoes)$/.test(path)) {
    parameters.push({ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 }, description: 'Itens por página.' });
    parameters.push({ name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Deslocamento da paginação.' });
  }
  paths[path][method] = {
    summary,
    description: 'Retorna JSON padronizado. Registros e referências são limitados ao usuário autenticado.',
    tags: [path.split('/')[2] || 'Sistema'],
    ...(parameters.length ? { parameters } : {}),
    ...(protectedRoute ? { security: bearer } : {}),
    ...(requestBody ? { requestBody: {
      required: true,
      content: { 'application/json': { schema: { type: 'object', additionalProperties: true }, example: requestBody } }
    } } : {}),
    responses: {
      200: { description: 'Operação realizada.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Success' } } } },
      400: { description: 'Dados inválidos.' },
      401: { description: 'Autenticação necessária.' },
      404: { description: 'Registro não encontrado.' },
      500: { description: 'Erro interno.' }
    }
  };
};

const resources = {
  contas: 'contas', categorias: 'categorias', cartoes: 'cartoes', faturas: 'faturas',
  parcelamentos: 'parcelamentos', orcamentos: 'orcamentos', metas: 'metas',
  investimentos: 'investimentos', 'recomendacoes-ia': 'recomendacoes-ia',
  notificacoes: 'notificacoes', 'configuracoes-ia': 'configuracoes-ia'
};
const resourceExamples = {
  contas: { nome: 'Conta corrente', tipo: 'corrente', saldo_inicial: 0 },
  categorias: { nome: 'Alimentação', tipo: 'despesa' },
  cartoes: { nome: 'Cartão principal', limite_total: 2500 },
  faturas: { cartao_id: '550e8400-e29b-41d4-a716-446655440000', mes_referencia: 12, ano_referencia: 2026 },
  parcelamentos: { descricao: 'Compra parcelada', valor_total: 1200, quantidade_parcelas: 12, valor_parcela: 100, data_compra: '2026-01-15' },
  orcamentos: { categoria_id: '550e8400-e29b-41d4-a716-446655440000', valor_limite: 800, mes: 12, ano: 2026 },
  metas: { nome: 'Reserva de emergência', valor_objetivo: 10000, data_inicio: '2026-01-01' },
  investimentos: { nome: 'Tesouro Selic', tipo: 'tesouro_direto', valor_investido: 1000, valor_atual: 1000, data_aplicacao: '2026-01-01' },
  'recomendacoes-ia': { titulo: 'Rever gastos', descricao: 'Analise suas despesas recentes.', tipo: 'economia' },
  notificacoes: { titulo: 'Bem-vindo', mensagem: 'Sua conta está pronta.' },
  'configuracoes-ia': { ia_ativa: true, analisar_gastos: true, gerar_previsoes: true, enviar_recomendacoes: true, nivel_detalhamento: 'completo' }
};
const resourceFilters = {
  contas: ['tipo', 'ativa'], categorias: ['tipo'], cartoes: ['ativo'],
  faturas: ['cartao_id', 'mes_referencia', 'ano_referencia', 'status'],
  parcelamentos: ['cartao_id', 'categoria_id'], orcamentos: ['categoria_id', 'mes', 'ano'],
  metas: ['status'], investimentos: ['tipo', 'ativo'],
  'recomendacoes-ia': ['tipo', 'prioridade', 'status'],
  notificacoes: ['tipo', 'lida']
};
Object.entries(resources).forEach(([path, tag]) => {
  const collectionPath = `/api/${path}`;
  add(collectionPath, 'get', `Listar ${tag}`);
  paths[collectionPath].get.parameters = paths[collectionPath].get.parameters || [];
  const params = resourceFilters[path] || [];
  for (const name of params) {
    paths[collectionPath].get.parameters.push({
      name, in: 'query', schema: { type: 'string' }, description: `Filtrar por ${name}.`
    });
  }
  add(collectionPath, 'post', `Criar ${tag}`, true, resourceExamples[path]);
  add(`/api/${path}/{id}`, 'get', `Consultar ${tag}`);
  add(`/api/${path}/{id}`, 'put', `Atualizar ${tag}`, true, resourceExamples[path]);
  add(`/api/${path}/{id}`, 'delete', `Remover ou desativar ${tag}`);
});

[
  ['/api/auth/register', 'post', 'Cadastrar usuário', false, { nome: 'Ana Silva', email: 'ana@example.com', senha: 'senha-segura-123' }],
  ['/api/auth/login', 'post', 'Autenticar usuário', false, { email: 'ana@example.com', senha: 'senha-segura-123' }],
  ['/api/auth/logout', 'post', 'Encerrar sessão'],
  ['/api/auth/me', 'get', 'Consultar perfil'],
  ['/api/auth/me', 'put', 'Atualizar perfil', true, { nome: 'Ana Silva', moeda: 'BRL' }],
  ['/api/auth/forgot-password', 'post', 'Solicitar redefinição de senha', false, { email: 'ana@example.com' }],
  ['/api/auth/reset-password', 'post', 'Redefinir senha', false, { token: 'token-de-redefinicao', nova_senha: 'senha-segura-123' }],
  ['/api/transacoes', 'get', 'Listar transações'],
  ['/api/transacoes', 'post', 'Criar transação', true, { conta_id: '550e8400-e29b-41d4-a716-446655440000', tipo: 'despesa', descricao: 'Mercado', valor: 90, data_transacao: '2026-12-01' }],
  ['/api/transacoes/{id}', 'get', 'Consultar transação'],
  ['/api/transacoes/{id}', 'put', 'Atualizar transação', true, { descricao: 'Mercado e feira', valor: 95 }],
  ['/api/transacoes/{id}', 'delete', 'Cancelar transação'],
  ['/api/transacoes/resumo', 'get', 'Resumo das transações'],
  ['/api/transacoes/historico', 'get', 'Histórico financeiro'],
  ['/api/faturas/{id}/pagar', 'post', 'Pagar fatura'],
  ['/api/orcamentos/progresso', 'get', 'Consultar progresso dos orçamentos'],
  ['/api/metas/{id}/adicionar-valor', 'post', 'Adicionar valor a uma meta', true, { valor: 100 }],
  ['/api/investimentos/{id}/historico', 'get', 'Histórico do investimento'],
  ['/api/dashboard/resumo', 'get', 'Resumo do dashboard'],
  ['/api/dashboard/evolucao', 'get', 'Evolução financeira'],
  ['/api/dashboard/categorias', 'get', 'Gastos por categoria'],
  ['/api/dashboard/ultimas-transacoes', 'get', 'Últimas transações'],
  ['/api/dashboard/comparativo', 'get', 'Comparativo mensal']
].forEach(([path, method, summary, protectedRoute, example]) => add(path, method, summary, protectedRoute !== false, example));

for (const name of ['data_inicio', 'data_fim', 'conta_id', 'categoria_id', 'tipo', 'status']) {
  paths['/api/transacoes'].get.parameters.push({
    name,
    in: 'query',
    schema: { type: 'string' },
    description: `Filtrar transações por ${name}.`
  });
}
paths['/api/transacoes/historico'].get.parameters = [
  { name: 'data_inicio', in: 'query', schema: { type: 'string', format: 'date' } },
  { name: 'data_fim', in: 'query', schema: { type: 'string', format: 'date' } }
];
paths['/api/transacoes/resumo'].get.parameters = [
  { name: 'data_inicio', in: 'query', schema: { type: 'string', format: 'date' } },
  { name: 'data_fim', in: 'query', schema: { type: 'string', format: 'date' } }
];

[
  ['/api/dashboard/resumo', 'ano', 'integer'], ['/api/dashboard/resumo', 'mes', 'integer'],
  ['/api/dashboard/evolucao', 'meses', 'integer']
].forEach(([path, name, type]) => {
  paths[path].get.parameters = paths[path].get.parameters || [];
  paths[path].get.parameters.push({ name, in: 'query', schema: { type } });
});

[
  'analisar-gastos', 'prever-financas', 'recomendar-economia',
  'detectar-anomalias', 'resumo-mensal', 'chat'
].forEach((operation) => add(`/api/ai/${operation}`, 'post', `Encaminhar ${operation} ao serviço IA`, true,
  { periodo_inicio: '2026-01-01', periodo_fim: '2026-12-31', pergunta: 'Quanto gastei neste mês?' }));
add('/api/ai/health', 'get', 'Verificar o serviço IA');
add('/health', 'get', 'Verificar a API', false);

module.exports = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: { title: 'FinanControl AI API', version: '1.0.0', description: 'API de gestão financeira pessoal.' },
    servers: [{ url: 'http://localhost:3000' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Success: {
          type: 'object',
          properties: { success: { type: 'boolean', example: true }, data: { oneOf: [{ type: 'object' }, { type: 'array', items: { type: 'object' } }] } }
        },
        Error: {
          type: 'object',
          properties: { success: { type: 'boolean', example: false }, error: { type: 'object', properties: {
            code: { type: 'string' }, message: { type: 'string' }
          } } }
        }
      }
    },
    paths
  },
  apis: []
});
