(() => {
  const pages = ['painel', 'lancamentos', 'novo-lancamento', 'vencidos', 'configuracoes'];
  let entries = [];
  let overdueEntries = [];
  let days = 7;
  let charts = [];
  let entryPage = 1;
  const pageSize = 6;
  let sourcePage = 'lancamentos';
  const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dateBR = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR') : '—';
  const isoDate = value => value ? String(value).slice(0, 10) : '';
  const dueDate = e => isoDate(e.type === 'payable' ? e.due_date : e.expect_receipt_date);
  const kind = e => e.type === 'payable' ? 'a_pagar' : 'a_receber';
  const state = e => e.status === 'pending' && dueDate(e) < new Date().toISOString().slice(0, 10) ? 'vencido' : ({ pending: 'pendente', paid: 'pago' }[e.status] || e.status);
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (message, error = false) => {
    const el = document.getElementById('toast'); el.textContent = message; el.className = `toast${error ? ' error' : ''}`;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.add('hidden'), 4000);
  };
  const badge = value => {
    const status = value === 'pending' ? 'pendente' : value;
    const styles = { pendente: 'bg-slate-100 text-slate-700', pago: 'bg-emerald-100 text-emerald-700', vencido: 'bg-red-100 text-red-700' };
    return `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${styles[status] || styles.pendente}">${escapeHTML(status.charAt(0).toUpperCase() + status.slice(1))}</span>`;
  };
  async function navigate(page) {
    if (!pages.includes(page)) page = 'painel';
    try {
      const response = await fetch(`web/pages/${page}.html`);
      if (!response.ok) throw new Error('Não foi possível abrir esta página.');
      document.getElementById('page-content').innerHTML = await response.text();
      document.querySelector('main').scrollTop = 0;
      history.replaceState(null, '', `/#${page}`);
      document.querySelectorAll('[data-page]').forEach(link => {
        const active = link.dataset.page === (page === 'novo-lancamento' ? 'lancamentos' : page);
        link.className = `${active ? 'nav-active' : 'nav-inactive'} w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition`;
        link.setAttribute('aria-current', active ? 'page' : 'false');
      });
      await loadPageData(page);
    } catch (error) { toast(error.message, true); }
  }
  async function loadPageData(page) {
    try {
      entries = await CashFlowAPI.listEntries();
      if (!Array.isArray(entries)) throw new Error('Resposta inválida ao listar lançamentos.');
      if (page === 'painel') await renderDashboard();
      if (page === 'lancamentos') { entryPage = 1; renderEntries(); }
      if (page === 'vencidos') await renderOverdue();
      if (page === 'configuracoes') await loadSettings();
    } catch (error) {
      entries = [];
      toast(error.message, true);
      if (page === 'painel') renderDashboard();
      if (page === 'lancamentos') renderEntries();
      if (page === 'vencidos') {
        overdueEntries = [];
        document.getElementById('vencidos-count-text').textContent = '0 contas vencidas e ainda não quitadas';
        document.getElementById('total-pagar-vencidas').textContent = money(0);
        document.getElementById('total-receber-vencidas').textContent = money(0);
        document.getElementById('tabela-vencidos').innerHTML = '<tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">API indisponível para carregar vencidos.</td></tr>';
      }
    }
  }
  function refresh() { loadPageData(location.hash.slice(2) || 'painel'); }
  function setPeriodo(value) {
    days = Number(value);
    [7, 15, 30, 60].forEach(n => {
      const el = document.getElementById(`btn-${n}`); if (!el) return;
      el.className = `${n === days ? 'font-semibold bg-slate-900 text-white' : 'font-medium text-slate-600 hover:text-slate-900'} px-3.5 py-1.5 text-xs rounded-md`;
    });
    document.querySelectorAll('.lbl-dias').forEach(el => el.textContent = days);
    renderDashboard();
  }
  async function renderDashboard() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const limit = new Date(today); limit.setDate(limit.getDate() + days);
    const active = entries.filter(e => e.status === 'pending' && dueDate(e) && new Date(`${dueDate(e)}T00:00:00`) <= limit);
    const receivable = active.filter(e => e.type === 'receivable').reduce((sum, e) => sum + Number(e.amount), 0);
    const payable = active.filter(e => e.type === 'payable').reduce((sum, e) => sum + Number(e.amount), 0);
    let balance = receivable - payable, target = payable;
    try {
      const [b, f, late] = await Promise.all([CashFlowAPI.balance(days), CashFlowAPI.expectedRevenue(days), CashFlowAPI.overdue()]);
      balance = Number(b.saldo_liquido); target = Number(f.faturamento_esperado); overdueEntries = Array.isArray(late) ? late : [];
    } catch (error) { toast(error.message, true); }
    const overdueCount = entries.filter(e => state(e) === 'vencido').length;
    document.getElementById('banner-vencidos-texto').textContent = `${overdueCount} conta(s) vencida(s) e ainda não quitada(s)`;
    document.getElementById('banner-vencidos').style.display = overdueCount ? 'flex' : 'none';
    document.getElementById('card-receber').textContent = money(receivable);
    document.getElementById('card-pagar').textContent = money(payable);
    document.getElementById('card-saldo').textContent = money(balance);
    document.getElementById('card-saldo').className = `text-2xl font-bold mt-2 ${balance >= 0 ? 'text-emerald-600' : 'text-red-600'}`;
    document.getElementById('card-faturamento').textContent = money(Math.max(0, target));
    document.getElementById('card-faturamento-legenda').textContent = target <= 0 ? `Tudo coberto, sobra ${money(Math.abs(target))}` : 'Você precisa faturar este valor.';
    document.querySelectorAll('.lbl-dias').forEach(el => el.textContent = days);
    const pays = entries.filter(e => e.type === 'payable' && e.status === 'pending').slice(0, 5);
    const receives = entries.filter(e => e.type === 'receivable' && e.status === 'pending').slice(0, 5);
    document.getElementById('painel-lista-pagar').innerHTML = tableQuick(pays, false);
    document.getElementById('painel-lista-receber').innerHTML = tableQuick(receives, true);
    renderCharts();
  }
  function tableQuick(list, receive) {
    return list.length ? list.map(e => `<tr><td class="py-2.5 font-medium text-slate-800">${escapeHTML(e.description)}</td><td class="py-2.5 text-slate-500">${dateBR(dueDate(e))}</td><td class="py-2.5 font-semibold">${money(e.amount)}</td><td class="py-2.5">${receive ? (e.confirmed ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">Confirmado</span>' : '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700">Previsto</span>') : badge(state(e))}</td><td class="py-2.5 text-right"><button class="quick-action" onclick="marcarLancamentoComoPago(${e.id})" aria-label="${receive ? 'Marcar como recebido' : 'Marcar como pago'}" title="${receive ? 'Marcar como recebido' : 'Marcar como pago'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg></button></td></tr>`).join('') : `<tr><td colspan="5" class="py-4 text-center text-slate-400">Nenhum lançamento.</td></tr>`;
  }
  function renderCharts() {
    if (typeof Chart === 'undefined') return;
    charts.forEach(c => c.destroy()); charts = [];
    const income = [0, 0, 0, 0], expense = [0, 0, 0, 0], expenses = {};
    entries.forEach(e => {
      if (e.status !== 'pending' || !dueDate(e)) return;
      const d = new Date(`${dueDate(e)}T00:00:00`); const week = Math.min(3, Math.floor(Math.max(0, d - new Date()) / (7 * 86400000)));
      if (e.type === 'receivable') income[week] += Number(e.amount);
      else { expense[week] += Number(e.amount); expenses[e.category || 'Outros'] = (expenses[e.category || 'Outros'] || 0) + Number(e.amount); }
    });
    const balance = income.map((value, index) => value - expense[index]);
    charts.push(new Chart(document.getElementById('chartFluxo'), { type: 'bar', data: { labels: ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4'], datasets: [{ label: 'Receitas', data: income, backgroundColor: '#2864e9', borderRadius: 4 }, { label: 'Despesas', data: expense, backgroundColor: '#112c47', borderRadius: 4 }, { type: 'line', label: 'Saldo', data: balance, borderColor: '#14796f', backgroundColor: '#14796f', pointRadius: 3, borderWidth: 2, tension: .25 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'start', labels: { usePointStyle: true, boxWidth: 12 } } }, scales: { y: { beginAtZero: true } } } }));
    charts.push(new Chart(document.getElementById('chartCategorias'), { type: 'doughnut', data: { labels: Object.keys(expenses), datasets: [{ data: Object.values(expenses), backgroundColor: ['#0f172a', '#2563eb', '#0d9488', '#38bdf8', '#cbd5e1'], borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { position: 'right' } } } }));
  }
  function renderEntries() {
    const type = document.getElementById('filtro-tipo').value, status = document.getElementById('filtro-status').value;
    const from = document.getElementById('filtro-de').value, to = document.getElementById('filtro-ate').value;
    const filtered = entries.filter(e => (!type || type === 'todos' || kind(e) === type) && (!status || status === 'todos' || state(e) === status) && (!from || dueDate(e) >= from) && (!to || dueDate(e) <= to));
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    entryPage = Math.min(entryPage, totalPages);
    const visible = filtered.slice((entryPage - 1) * pageSize, entryPage * pageSize);
    const start = filtered.length ? (entryPage - 1) * pageSize + 1 : 0;
    const end = Math.min(entryPage * pageSize, filtered.length);
    document.getElementById('contador-lancamentos').textContent = `Mostrando ${start}–${end} de ${filtered.length} lançamentos`;
    document.getElementById('pagina-anterior').disabled = entryPage <= 1;
    document.getElementById('pagina-proxima').disabled = entryPage >= totalPages;
    document.getElementById('tabela-lancamentos').innerHTML = visible.map(e => `<tr class="hover:bg-slate-50/70"><td class="px-5 py-3.5 font-medium text-slate-900">${escapeHTML(e.description)}</td><td class="px-5 py-3.5 text-slate-600">${escapeHTML(e.category)}</td><td class="px-5 py-3.5 font-medium ${e.type === 'payable' ? 'text-red-600' : 'text-emerald-600'}">${e.type === 'payable' ? '▼ A pagar' : '▲ A receber'}</td><td class="px-5 py-3.5 text-slate-600">${dateBR(dueDate(e))}</td><td class="px-5 py-3.5 font-semibold">${money(e.amount)}</td><td class="px-5 py-3.5">${badge(state(e))}</td><td class="px-5 py-3.5 text-right text-xs font-semibold">${e.status === 'pending' ? `<button onclick="marcarLancamentoComoPago(${e.id})" class="text-blue-600 hover:text-blue-800">${e.type === 'payable' ? 'Marcar como pago' : 'Marcar como recebido'}</button>` : `<span class="text-slate-400">${e.type === 'payable' ? 'Pago' : 'Recebido'}</span>`}</td></tr>`).join('') || '<tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">Nenhum lançamento encontrado.</td></tr>';
  }
  async function renderOverdue() {
    try { overdueEntries = await CashFlowAPI.overdue(); } catch (error) { overdueEntries = []; toast(error.message, true); }
    const today = new Date().toISOString().slice(0, 10);
    const reportIDs = new Set(overdueEntries.map(e => e.id));
    const reportPayables = entries.filter(e => reportIDs.has(e.id));
    const dateOverdue = entries.filter(e => e.status === 'pending' && dueDate(e) && dueDate(e) < today);
    const list = [...new Map([...reportPayables, ...dateOverdue].map(e => [e.id, e])).values()]
      .filter(e => e.status === 'pending' && dueDate(e) && dueDate(e) < today);
    document.getElementById('vencidos-count-text').textContent = `${list.length} conta(s) vencida(s) e ainda não quitada(s)`;
    document.getElementById('total-pagar-vencidas').textContent = money(list.filter(e => e.type === 'payable').reduce((s, e) => s + Number(e.amount), 0));
    document.getElementById('total-receber-vencidas').textContent = money(list.filter(e => e.type === 'receivable').reduce((sum, e) => sum + Number(e.amount), 0));
    document.getElementById('tabela-vencidos').innerHTML = list.map(e => `<tr><td class="px-5 py-3.5 font-medium">${escapeHTML(e.description)}</td><td class="px-5 py-3.5">${escapeHTML(e.category)}</td><td class="px-5 py-3.5 ${e.type === 'payable' ? 'text-red-600' : 'text-emerald-600'}">${e.type === 'payable' ? '▼ A pagar' : '▲ A receber'}</td><td class="px-5 py-3.5">${dateBR(dueDate(e))}</td><td class="px-5 py-3.5 font-semibold">${money(e.amount)}</td><td class="px-5 py-3.5">${badge('vencido')}</td><td class="px-5 py-3.5 text-right"><button onclick="marcarLancamentoComoPago(${e.id})" class="text-blue-600 font-medium hover:text-blue-800">${e.type === 'payable' ? 'Marcar como pago' : 'Marcar como recebido'}</button></td></tr>`).join('') || '<tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">Nenhuma conta vencida retornada pela API.</td></tr>';
  }
  async function loadSettings() {
    const result = await CashFlowAPI.getBudget(); document.getElementById('input-orcamento').value = result.orcamento_reposicao;
  }
  async function marcarLancamentoComoPago(id) {
    try {
      const lancamento = await CashFlowAPI.markEntryPaid(id);
      toast(lancamento.type === 'payable' ? 'Despesa marcada como paga.' : 'Recebimento marcado como recebido.');
      await navigate(location.hash.slice(2) || 'painel');
    } catch (error) { toast(error.message, true); }
  }
  async function saveSettings() {
    const value = Number(document.getElementById('input-orcamento').value);
    const error = document.getElementById('erro-orcamento'), success = document.getElementById('msg-sucesso-config');
    if (!Number.isFinite(value) || value < 0) { error.classList.remove('hidden'); success.classList.add('hidden'); return; }
    try { await CashFlowAPI.updateBudget(value); error.classList.add('hidden'); success.classList.remove('hidden'); toast('Orçamento atualizado.'); }
    catch (e) { toast(e.message, true); }
  }
  function openModal() { sourcePage = location.hash.slice(2) || 'painel'; navigate('novo-lancamento'); }
  function closeModal() { navigate(sourcePage); }
  function selecionarTipoLancamento(button, type) {
    const form = button.closest('form'); form.dataset.entryType = type;
    form.querySelectorAll('.entry-type-option').forEach(option => {
      const selected = option === button; option.classList.toggle('is-selected', selected); option.setAttribute('aria-pressed', String(selected));
    });
    form.querySelector('.entry-date-label').textContent = type === 'payable' ? 'Data de vencimento' : 'Data prevista de recebimento';
    form.querySelector('.entry-heading').textContent = `Tipo: ${type === 'payable' ? 'A pagar' : 'A receber'}`;
    form.querySelector('.entry-date-error').textContent = type === 'payable' ? 'Informe a data de vencimento.' : 'Informe a data prevista de recebimento.';
    form.querySelector('.entry-confirmed').classList.toggle('hidden', type !== 'receivable');
    form.querySelector('.entry-confirmed').classList.toggle('flex', type === 'receivable');
    form.querySelector('.entry-confirmed-hint').classList.toggle('hidden', type !== 'receivable');
  }
  function mudarPagina(delta) { entryPage += delta; renderEntries(); }
  async function saveEntry(event) {
    event.preventDefault();
    const form = event.currentTarget, values = new FormData(form), receiving = form.dataset.entryType === 'receivable', date = values.get('date');
    const payload = { description: String(values.get('description')).trim(), amount: Number(values.get('amount')), type: receiving ? 'receivable' : 'payable', category: String(values.get('category')).trim() };
    const timestamp = date ? `${date}T00:00:00Z` : null;
    if (receiving) { payload.expect_receipt_date = timestamp; payload.confirmed = values.has('confirmed'); } else payload.due_date = timestamp;
    try { await CashFlowAPI.createEntry(payload); toast('Lançamento criado.'); await navigate(sourcePage); }
    catch (error) { toast(error.message, true); }
  }
  document.addEventListener('click', event => {
    const period = event.target.closest('[data-period]'); if (period) setPeriodo(period.dataset.period);
  });
  document.addEventListener('invalid', event => {
    if (event.target.name !== 'date') return;
    const field = event.target;
    field.classList.add('border-red-600');
    const message = field.parentElement.querySelector('.entry-date-error');
    if (message) message.classList.remove('hidden');
  }, true);
  document.addEventListener('input', event => {
    if (event.target.name !== 'date' || !event.target.value) return;
    event.target.classList.remove('border-red-600');
    const message = event.target.parentElement.querySelector('.entry-date-error');
    if (message) message.classList.add('hidden');
  });
  window.navigate = navigate; window.setPeriodo = setPeriodo; window.openModal = openModal; window.closeModal = closeModal;
  window.selecionarTipoLancamento = selecionarTipoLancamento; window.salvarLancamento = saveEntry; window.renderLancamentos = () => { entryPage = 1; renderEntries(); };
  window.mudarPagina = mudarPagina;
  window.cancelarLancamento = closeModal;
  window.limparFiltros = () => { ['filtro-tipo', 'filtro-status'].forEach(id => document.getElementById(id).value = 'todos'); ['filtro-de', 'filtro-ate'].forEach(id => document.getElementById(id).value = ''); entryPage = 1; renderEntries(); };
  window.salvarConfiguracoes = saveSettings;
  window.marcarLancamentoComoPago = marcarLancamentoComoPago;
  navigate(location.hash.slice(2) || 'painel');
})();
