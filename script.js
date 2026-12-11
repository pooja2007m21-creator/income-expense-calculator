/* =========================================================
   Income & Expense Tracker - script.js
   Sections:
   1. Constants & state
   2. DOM references
   3. Helper functions (formatting, IDs, escaping)
   4. localStorage (load / save)
   5. Calculations (filter + reduce)
   6. Rendering (summary, list, category bars)
   7. Form handling & validation
   8. Delete, filters, CSV export, theme
   9. Initialisation
   ========================================================= */

'use strict';

/* ---------- 1. Constants & state ---------- */

const STORAGE_KEY = 'tracker.transactions';
const THEME_KEY = 'tracker.theme';

// Categories grouped by transaction type
const CATEGORIES = {
  income: ['Salary', 'Freelance', 'Allowance', 'Other Income'],
  expense: ['Food', 'Transportation', 'Education', 'Shopping', 'Entertainment', 'Bills', 'Healthcare', 'Other Expense'],
};

// The single source of truth for the app. Every change goes through this array.
let transactions = [];

/* ---------- 2. DOM references ---------- */

const form = document.getElementById('transaction-form');
const descriptionInput = document.getElementById('description');
const amountInput = document.getElementById('amount');
const typeSelect = document.getElementById('type');
const categorySelect = document.getElementById('category');
const dateInput = document.getElementById('date');
const formSuccess = document.getElementById('form-success');

const totalIncomeEl = document.getElementById('total-income');
const totalExpenseEl = document.getElementById('total-expense');
const balanceEl = document.getElementById('balance');

const listEl = document.getElementById('transaction-list');
const emptyStateEl = document.getElementById('empty-state');
const categorySummaryEl = document.getElementById('category-summary');

const searchInput = document.getElementById('search');
const filterTypeSelect = document.getElementById('filter-type');
const filterCategorySelect = document.getElementById('filter-category');

const exportBtn = document.getElementById('export-csv');
const themeToggle = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');
const themeLabel = document.getElementById('theme-label');

// Fields that can show validation errors
const fields = {
  description: descriptionInput,
  amount: amountInput,
  category: categorySelect,
  date: dateInput,
};

let successTimer = null;

/* ---------- 3. Helper functions ---------- */

// Indian Rupee formatting with Indian digit grouping, e.g. ₹1,23,456.00
const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
});
const formatCurrency = (value) => currencyFormatter.format(value);

// Today's date as YYYY-MM-DD in local time (used as the default date)
const todayString = () => {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now - offsetMs).toISOString().slice(0, 10);
};

// Format a YYYY-MM-DD string as "07 Dec 2026"
const formatDate = (isoDate) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
};

// Unique ID: timestamp + random part
const generateId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Escape user text before putting it inside innerHTML (prevents HTML injection)
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

/* ---------- 4. localStorage ---------- */

// Check that a stored object looks like a real transaction
const isValidTransaction = (t) =>
  t && typeof t === 'object' &&
  typeof t.id === 'string' &&
  typeof t.description === 'string' &&
  typeof t.amount === 'number' && Number.isFinite(t.amount) && t.amount > 0 &&
  (t.type === 'income' || t.type === 'expense') &&
  typeof t.category === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(t.date);

const loadTransactions = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidTransaction) : [];
  } catch (error) {
    console.warn('Could not read saved transactions:', error);
    return [];
  }
};

const saveTransactions = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (error) {
    console.warn('Could not save transactions:', error);
  }
};

/* ---------- 5. Calculations ---------- */

// Add up the amounts of all transactions of one type
const sumByType = (list, type) =>
  list.filter((t) => t.type === type).reduce((sum, t) => sum + t.amount, 0);

// Returns { Food: 1200, Bills: 800, ... } for expense transactions
const expensesByCategory = (list) =>
  list
    .filter((t) => t.type === 'expense')
    .reduce((totals, { category, amount }) => {
      totals[category] = (totals[category] || 0) + amount;
      return totals;
    }, {});

/* ---------- 6. Rendering ---------- */

const renderSummary = () => {
  const totalIncome = sumByType(transactions, 'income');
  const totalExpense = sumByType(transactions, 'expense');
  const balance = totalIncome - totalExpense;

  totalIncomeEl.textContent = formatCurrency(totalIncome);
  totalExpenseEl.textContent = formatCurrency(totalExpense);
  balanceEl.textContent = formatCurrency(balance);
  balanceEl.classList.toggle('negative', balance < 0);
};

// Apply search + type filter + category filter together
const getFilteredTransactions = () => {
  const query = searchInput.value.trim().toLowerCase();
  const type = filterTypeSelect.value;
  const category = filterCategorySelect.value;

  return transactions
    .filter((t) => t.description.toLowerCase().includes(query))
    .filter((t) => type === 'all' || t.type === type)
    .filter((t) => category === 'all' || t.category === category)
    // Most recent first; use id as a tiebreaker for same-day entries
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
};

const renderTransactions = () => {
  const visible = getFilteredTransactions();

  if (visible.length === 0) {
    listEl.innerHTML = '';
    emptyStateEl.hidden = false;
    emptyStateEl.textContent = transactions.length === 0
      ? 'No transactions yet. Add your first income or expense to get started!'
      : 'No matching transactions found. Try a different search or filter.';
    return;
  }

  emptyStateEl.hidden = true;
  listEl.innerHTML = visible
    .map(({ id, description, amount, type, category, date }) => {
      const isIncome = type === 'income';
      return `
        <li class="transaction ${type}">
          <span class="t-icon" aria-hidden="true">${isIncome ? '↑' : '↓'}</span>
          <div class="t-info">
            <div class="t-desc">${escapeHtml(description)}</div>
            <div class="t-meta">
              ${escapeHtml(category)} · ${formatDate(date)}
              <span class="badge">${isIncome ? 'Income' : 'Expense'}</span>
            </div>
          </div>
          <span class="t-amount">${isIncome ? '+' : '−'}${formatCurrency(amount)}</span>
          <button class="btn-delete" type="button" data-id="${escapeHtml(id)}"
                  aria-label="Delete ${escapeHtml(description)}">Delete</button>
        </li>`;
    })
    .join('');
};

const renderCategorySummary = () => {
  const totals = expensesByCategory(transactions);
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    categorySummaryEl.innerHTML = '<p class="category-empty">Expense categories will appear here once you add an expense.</p>';
    return;
  }

  const totalExpense = entries.reduce((sum, [, value]) => sum + value, 0);

  categorySummaryEl.innerHTML = entries
    .map(([category, value]) => {
      const percent = (value / totalExpense) * 100;
      return `
        <div class="cat-row">
          <div class="cat-row-top">
            <span class="cat-name">${escapeHtml(category)}</span>
            <span class="cat-value">${formatCurrency(value)} (${percent.toFixed(0)}%)</span>
          </div>
          <div class="bar-track" role="img" aria-label="${escapeHtml(category)} is ${percent.toFixed(0)} percent of expenses">
            <div class="bar-fill" style="width: ${percent}%"></div>
          </div>
        </div>`;
    })
    .join('');
};

// Re-draw everything that depends on the transactions array
const renderAll = () => {
  renderSummary();
  renderTransactions();
  renderCategorySummary();
};

// Fill a <select> with options
const fillSelect = (select, options, extraFirst) => {
  const items = extraFirst ? [extraFirst, ...options.map((o) => ({ value: o, label: o }))]
                           : options.map((o) => ({ value: o, label: o }));
  select.innerHTML = items
    .map(({ value, label }) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join('');
};

// Category dropdown in the form depends on the selected type
const updateCategoryOptions = () => {
  fillSelect(categorySelect, CATEGORIES[typeSelect.value]);
};

/* ---------- 7. Form handling & validation ---------- */

const showError = (name, message) => {
  fields[name].classList.add('invalid');
  fields[name].setAttribute('aria-invalid', 'true');
  document.getElementById(`${name}-error`).textContent = message;
};

const clearError = (name) => {
  fields[name].classList.remove('invalid');
  fields[name].removeAttribute('aria-invalid');
  document.getElementById(`${name}-error`).textContent = '';
};

// Returns an object of error messages (empty object means the form is valid)
const validateForm = () => {
  const errors = {};

  if (descriptionInput.value.trim() === '') {
    errors.description = 'Enter a description.';
  }

  const rawAmount = amountInput.value.trim();
  const amount = Number(rawAmount);
  if (rawAmount === '') {
    errors.amount = 'Enter an amount.';
  } else if (!Number.isFinite(amount)) {
    errors.amount = 'Enter a valid number.';
  } else if (amount <= 0) {
    errors.amount = 'Amount must be greater than zero.';
  }

  if (categorySelect.value === '') {
    errors.category = 'Select a category.';
  }

  if (dateInput.value === '') {
    errors.date = 'Select a date.';
  }

  return errors;
};

const showSuccess = (message) => {
  formSuccess.textContent = message;
  clearTimeout(successTimer);
  successTimer = setTimeout(() => { formSuccess.textContent = ''; }, 3000);
};

const handleSubmit = (event) => {
  event.preventDefault();
  formSuccess.textContent = '';

  // Clear old errors, then show the new ones
  Object.keys(fields).forEach(clearError);
  const errors = validateForm();
  const errorEntries = Object.entries(errors);

  if (errorEntries.length > 0) {
    errorEntries.forEach(([name, message]) => showError(name, message));
    fields[errorEntries[0][0]].focus(); // jump to the first problem
    return;
  }

  const newTransaction = {
    id: generateId(),
    description: descriptionInput.value.trim(),
    amount: Math.round(Number(amountInput.value) * 100) / 100, // 2 decimal places
    type: typeSelect.value,
    category: categorySelect.value,
    date: dateInput.value,
  };

  transactions.push(newTransaction);
  saveTransactions();
  renderAll();

  // Reset the form but keep the type, and default the date to today
  descriptionInput.value = '';
  amountInput.value = '';
  dateInput.value = todayString();
  updateCategoryOptions();
  descriptionInput.focus();

  showSuccess('Transaction added.');
};

/* ---------- 8. Delete, filters, CSV export, theme ---------- */

// Event delegation: one listener handles every Delete button in the list
const handleListClick = (event) => {
  const button = event.target.closest('.btn-delete');
  if (!button) return;

  const { id } = button.dataset;
  const transaction = transactions.find((t) => t.id === id);
  if (!transaction) return;

  const confirmed = window.confirm(`Delete "${transaction.description}" (${formatCurrency(transaction.amount)})?`);
  if (!confirmed) return;

  transactions = transactions.filter((t) => t.id !== id);
  saveTransactions();
  renderAll();
};

// Wrap a value in quotes and escape quotes inside it so commas don't break the CSV
const csvCell = (value) => `"${String(value).replace(/"/g, '""')}"`;

const exportCSV = () => {
  if (transactions.length === 0) {
    window.alert('There are no transactions to export yet.');
    return;
  }

  const header = ['Description', 'Amount (INR)', 'Type', 'Category', 'Date'];
  const rows = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(({ description, amount, type, category, date }) =>
      [description, amount.toFixed(2), type, category, date].map(csvCell).join(','));

  // "\uFEFF" helps Excel read the file as UTF-8
  const csv = '\uFEFF' + [header.map(csvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `transactions-${todayString()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const applyTheme = (theme) => {
  document.documentElement.setAttribute('data-theme', theme);
  const isDark = theme === 'dark';
  themeIcon.textContent = isDark ? '☀️' : '🌙';
  themeLabel.textContent = isDark ? 'Light' : 'Dark';
  themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
};

const toggleTheme = () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (error) { /* ignore */ }
};

const loadTheme = () => {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (error) { /* ignore */ }
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/* ---------- 9. Initialisation ---------- */

const init = () => {
  applyTheme(loadTheme());

  transactions = loadTransactions();

  updateCategoryOptions();
  fillSelect(
    filterCategorySelect,
    [...CATEGORIES.income, ...CATEGORIES.expense],
    { value: 'all', label: 'All categories' }
  );
  dateInput.value = todayString();

  // Form events
  form.addEventListener('submit', handleSubmit);
  typeSelect.addEventListener('change', updateCategoryOptions);

  // Remove an error as soon as the user edits the field
  Object.entries(fields).forEach(([name, el]) => {
    el.addEventListener('input', () => clearError(name));
    el.addEventListener('change', () => clearError(name));
  });

  // History events
  listEl.addEventListener('click', handleListClick);
  searchInput.addEventListener('input', renderTransactions);
  filterTypeSelect.addEventListener('change', renderTransactions);
  filterCategorySelect.addEventListener('change', renderTransactions);

  exportBtn.addEventListener('click', exportCSV);
  themeToggle.addEventListener('click', toggleTheme);

  renderAll();
};

init();
