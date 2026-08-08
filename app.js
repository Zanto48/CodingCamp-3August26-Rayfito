// =============================================
//  Expense & Budget Visualizer — app.js
//  Features: Add/Delete transactions, LocalStorage,
//  Pie Chart (Chart.js), Sort, Spending Highlight,
//  Dark/Light Mode, Custom Categories, Monthly Summary
// =============================================

// ---- STATE ----
let transactions = [];
let spendingLimit = 0;
let chartInstance = null;

// ---- CATEGORY COLORS ----
const CATEGORY_COLORS = {
  Food:      '#06d6a0',
  Transport: '#4361ee',
  Fun:       '#ff6b35',
};

function getCategoryColor(cat) {
  if (!CATEGORY_COLORS[cat]) {
    // Generate a deterministic color for custom categories
    let hash = 0;
    for (let i = 0; i < cat.length; i++) {
      hash = cat.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash) % 360;
    CATEGORY_COLORS[cat] = `hsl(${hue}, 65%, 50%)`;
  }
  return CATEGORY_COLORS[cat];
}

// ---- LOCAL STORAGE ----
function saveToStorage() {
  localStorage.setItem('eb_transactions', JSON.stringify(transactions));
  localStorage.setItem('eb_limit', spendingLimit.toString());
}

function loadFromStorage() {
  const stored = localStorage.getItem('eb_transactions');
  if (stored) transactions = JSON.parse(stored);
  const limit = localStorage.getItem('eb_limit');
  if (limit) spendingLimit = parseFloat(limit);
}

// ---- FORMAT CURRENCY ----
function formatRp(amount) {
  return 'Rp ' + Number(amount).toLocaleString('id-ID');
}

// ---- TOTAL BALANCE ----
function getTotalBalance() {
  return transactions.reduce((sum, t) => sum + t.amount, 0);
}

function updateBalanceDisplay() {
  const total = getTotalBalance();
  const balanceEl = document.getElementById('total-balance');
  balanceEl.textContent = formatRp(total);

  const warningEl = document.getElementById('limit-warning');
  if (spendingLimit > 0 && total > spendingLimit) {
    balanceEl.classList.add('over-limit');
    warningEl.classList.remove('hidden');
  } else {
    balanceEl.classList.remove('over-limit');
    warningEl.classList.add('hidden');
  }
}

// ---- SORT TRANSACTIONS ----
function getSortedTransactions() {
  const sortVal = document.getElementById('sort-select').value;
  const sorted = [...transactions];

  switch (sortVal) {
    case 'newest':
      return sorted.sort((a, b) => b.id - a.id);
    case 'oldest':
      return sorted.sort((a, b) => a.id - b.id);
    case 'amount-desc':
      return sorted.sort((a, b) => b.amount - a.amount);
    case 'amount-asc':
      return sorted.sort((a, b) => a.amount - b.amount);
    case 'category':
      return sorted.sort((a, b) => a.category.localeCompare(b.category));
    default:
      return sorted;
  }
}

// ---- RENDER TRANSACTION LIST ----
function renderTransactionList() {
  const list = document.getElementById('transaction-list');
  const sorted = getSortedTransactions();

  if (sorted.length === 0) {
    list.innerHTML = '<li class="empty-state">No transactions yet. Add one above!</li>';
    return;
  }

  const total = getTotalBalance();

  list.innerHTML = sorted.map(t => {
    const isOverLimit = spendingLimit > 0 && total > spendingLimit;
    const badgeClass = ['Food', 'Transport', 'Fun'].includes(t.category)
      ? `badge-${t.category}`
      : 'badge-custom';

    return `
      <li class="transaction-item ${isOverLimit ? 'over-limit-item' : ''}" data-id="${t.id}">
        <div class="transaction-info">
          <div class="transaction-name">${escapeHtml(t.name)}</div>
          <div class="transaction-amount">${formatRp(t.amount)}</div>
          <div class="transaction-meta">
            <span class="category-badge ${badgeClass}">${escapeHtml(t.category)}</span>
            ${t.date ? `<span class="transaction-date-label">${t.date}</span>` : ''}
          </div>
        </div>
        <button class="btn-delete" onclick="deleteTransaction(${t.id})" aria-label="Delete ${escapeHtml(t.name)}">Delete</button>
      </li>
    `;
  }).join('');
}

// Prevent XSS
function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

// ---- ADD TRANSACTION ----
function addTransaction(name, amount, category, date) {
  const id = Date.now();
  transactions.push({ id, name, amount, category, date });
  saveToStorage();
}

// ---- DELETE TRANSACTION ----
function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveToStorage();
  renderAll();
}

// ---- PIE CHART ----
function renderChart() {
  const canvas = document.getElementById('spending-chart');
  const emptyMsg = document.getElementById('chart-empty');

  if (transactions.length === 0) {
    canvas.style.display = 'none';
    emptyMsg.style.display = 'block';
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
    return;
  }

  canvas.style.display = 'block';
  emptyMsg.style.display = 'none';

  // Aggregate by category
  const categoryTotals = {};
  transactions.forEach(t => {
    categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
  });

  const labels = Object.keys(categoryTotals);
  const data   = Object.values(categoryTotals);
  const colors = labels.map(getCategoryColor);

  if (chartInstance) {
    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data = data;
    chartInstance.data.datasets[0].backgroundColor = colors;
    chartInstance.update();
  } else {
    chartInstance = new Chart(canvas, {
      type: 'pie',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderWidth: 2,
          borderColor: '#ffffff',
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: { size: 12 },
              padding: 14,
              color: getComputedStyle(document.body).getPropertyValue('--text') || '#1a1a2e',
            }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${formatRp(ctx.raw)}`
            }
          }
        }
      }
    });
  }
}

// ---- MONTHLY SUMMARY ----
function getAvailableMonths() {
  const months = new Set();
  transactions.forEach(t => { if (t.date) months.add(t.date); });
  return [...months].sort().reverse();
}

function populateMonthFilter() {
  const select = document.getElementById('month-filter');
  const current = select.value;
  const months = getAvailableMonths();

  // Rebuild options
  select.innerHTML = '<option value="all">All Months</option>';
  months.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = formatMonthLabel(m);
    select.appendChild(opt);
  });

  // Restore selection if still valid
  if ([...select.options].some(o => o.value === current)) {
    select.value = current;
  }
}

function formatMonthLabel(ym) {
  if (!ym) return '';
  const [year, month] = ym.split('-');
  const date = new Date(year, parseInt(month) - 1);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
}

function renderMonthlySummary() {
  const filterVal = document.getElementById('month-filter').value;
  const breakdown = document.getElementById('monthly-breakdown');

  const filtered = filterVal === 'all'
    ? transactions
    : transactions.filter(t => t.date === filterVal);

  if (filtered.length === 0) {
    breakdown.innerHTML = '<p class="empty-state">No transactions for this period.</p>';
    return;
  }

  const categoryTotals = {};
  filtered.forEach(t => {
    categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
  });

  const total = Object.values(categoryTotals).reduce((a, b) => a + b, 0);

  breakdown.innerHTML =
    Object.entries(categoryTotals).map(([cat, amt]) => `
      <div class="monthly-category-item">
        <div class="cat-name">${escapeHtml(cat)}</div>
        <div class="cat-amount">${formatRp(amt)}</div>
      </div>
    `).join('') +
    `<div class="monthly-total">Total: <span>${formatRp(total)}</span></div>`;
}

// ---- RENDER ALL ----
function renderAll() {
  updateBalanceDisplay();
  renderTransactionList();
  renderChart();
  populateMonthFilter();
  renderMonthlySummary();
}

// ---- CUSTOM CATEGORY TOGGLE ----
function setupCustomCategoryToggle() {
  const categorySelect = document.getElementById('category');
  const customGroup    = document.getElementById('custom-category-group');

  // Add "Add Custom..." option
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = '+ Add Custom Category';
  categorySelect.appendChild(customOpt);

  categorySelect.addEventListener('change', () => {
    if (categorySelect.value === '__custom__') {
      customGroup.style.display = 'block';
    } else {
      customGroup.style.display = 'none';
    }
  });
}

// ---- DARK / LIGHT MODE ----
function setupThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  const saved = localStorage.getItem('eb_theme') || 'light';
  applyTheme(saved);

  btn.addEventListener('click', () => {
    const isDark = document.body.classList.contains('dark');
    applyTheme(isDark ? 'light' : 'dark');
  });
}

function applyTheme(theme) {
  document.body.classList.remove('light', 'dark');
  document.body.classList.add(theme);
  const btn = document.getElementById('theme-toggle');
  btn.textContent = theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
  localStorage.setItem('eb_theme', theme);

  // Update chart legend colors if chart exists
  if (chartInstance) {
    const textColor = theme === 'dark' ? '#eaeaea' : '#1a1a2e';
    chartInstance.options.plugins.legend.labels.color = textColor;
    chartInstance.update();
  }
}

// ---- SPENDING LIMIT ----
function setupLimitControl() {
  const input  = document.getElementById('spending-limit');
  const setBtn = document.getElementById('set-limit-btn');

  // Restore saved limit
  if (spendingLimit > 0) input.value = spendingLimit;

  setBtn.addEventListener('click', () => {
    const val = parseFloat(input.value);
    if (!isNaN(val) && val >= 0) {
      spendingLimit = val;
      saveToStorage();
      renderAll();
    }
  });
}

// ---- FORM SUBMISSION ----
function setupForm() {
  const form       = document.getElementById('transaction-form');
  const errorEl    = document.getElementById('form-error');
  const catSelect  = document.getElementById('category');
  const customInput = document.getElementById('custom-category-input');

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    const name   = document.getElementById('item-name').value.trim();
    const amount = parseFloat(document.getElementById('amount').value);
    const date   = document.getElementById('transaction-date').value;

    let category = catSelect.value;
    if (category === '__custom__') {
      category = customInput.value.trim();
    }

    // Validation
    if (!name || isNaN(amount) || amount <= 0 || !category || category === '') {
      errorEl.classList.remove('hidden');
      return;
    }

    errorEl.classList.add('hidden');
    addTransaction(name, amount, category, date);
    renderAll();

    // Reset form
    form.reset();
    customInput.value = '';
    document.getElementById('custom-category-group').style.display = 'none';
  });
}

// ---- SORT & MONTH FILTER LISTENERS ----
function setupFilterListeners() {
  document.getElementById('sort-select').addEventListener('change', renderTransactionList);
  document.getElementById('month-filter').addEventListener('change', renderMonthlySummary);
}

// ---- INIT ----
function init() {
  loadFromStorage();
  setupThemeToggle();
  setupCustomCategoryToggle();
  setupLimitControl();
  setupForm();
  setupFilterListeners();
  renderAll();
}

document.addEventListener('DOMContentLoaded', init);
