(() => {
  const configuredBase = document.querySelector('meta[name="cashflow-api-base"]')?.content;
  const previewPorts = ['3000', '5500', '5501', '5173'];
  const apiBase = configuredBase || (location.protocol === 'file:'
    ? 'http://localhost:8080'
    : previewPorts.includes(location.port)
      ? `${location.protocol}//${location.hostname || 'localhost'}:8080`
      : '');
  const request = async (path, options = {}) => {
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('json') ? await response.json() : await response.text();
    if (!response.ok) {
      const detail = typeof body === 'string' ? body : body.error?.message || body.message || body.detail;
      throw new Error(detail || `Erro HTTP ${response.status}`);
    }
    return body;
  };
  window.CashFlowAPI = {
    listEntries: () => request('/lancamentos'),
    createEntry: (entry) => request('/lancamentos', { method: 'POST', body: JSON.stringify(entry) }),
    markEntryPaid: (id) => request(`/lancamentos/${encodeURIComponent(id)}/baixar`, { method: 'PATCH' }),
    overdue: () => request('/relatorios/vencidos'),
    balance: (days) => request(`/relatorios/saldo-liquido?dias=${encodeURIComponent(days)}`),
    expectedRevenue: (days) => request(`/relatorios/faturamento-esperado?dias=${encodeURIComponent(days)}`),
    getBudget: () => request('/configuracoes/orcamento-reposicao'),
    updateBudget: (value) => request('/configuracoes/orcamento-reposicao', { method: 'PUT', body: JSON.stringify({ orcamento_reposicao: value }) })
  };
})();
