import { ICONS } from '../core/icons.js';
import { pwa } from '../core/pwa.js';
import { CATEGORIES, store } from '../core/store.js';
import { theme } from '../core/theme.js';
import { el, iconEl } from '../core/utils.js';
import { openIOSInstallModal } from './Modals.js';
import { showToast } from './Toast.js';

const CATEGORY_ICONS = {
  today: ICONS.sun,
  scheduled: ICONS.calendar,
  calendar: ICONS.calendarGrid,
  drafts: ICONS.fileText,
  archived: ICONS.archive,
  recurring: ICONS.repeat,
  settings: ICONS.settings,
};

export function createProgressWidget() {
  const progress = store.getDailyProgress();
  const caption =
    progress.total === 0
      ? 'Nenhuma tarefa prevista para hoje'
      : `${progress.completed} de ${progress.total} ${progress.total === 1 ? 'concluída' : 'concluídas'} hoje`;

  const fill = el('div', {
    className: 'progress-fill',
    style: `width: ${progress.percent}%`,
  });

  return el('div', { className: 'progress-widget' }, [
    el('div', { className: 'progress-header' }, [
      el('span', { className: 'progress-title', text: 'Progresso de hoje' }),
      el('span', { className: 'progress-pct', text: `${progress.percent}%` }),
    ]),
    el('div', {
      className: 'progress-track',
      role: 'progressbar',
      'aria-valuenow': String(progress.percent),
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-label': 'Progresso de tarefas do dia',
    }, [fill]),
    el('span', { className: 'progress-caption', text: caption }),
  ]);
}

export function createInstallButton() {
  if (pwa.canPromptInstall) {
    return el(
      'button',
      {
        type: 'button',
        className: 'pwa-install-btn',
        onClick: () => pwa.promptInstall(),
      },
      [iconEl(ICONS.download), document.createTextNode('Instalar aplicativo')]
    );
  }
  if (pwa.showIOSInstallHint) {
    return el(
      'button',
      {
        type: 'button',
        className: 'pwa-install-btn',
        onClick: () => openIOSInstallModal(),
      },
      [iconEl(ICONS.download), document.createTextNode('Instalar no iOS')]
    );
  }
  return null;
}

export function createCategoryButton(catId, label, count, overdueCount, isActive, onClick) {
  return el(
    'button',
    {
      type: 'button',
      className: `nav-item${isActive ? ' active' : ''}`,
      dataset: { category: catId },
      'aria-current': isActive ? 'page' : false,
      onClick,
    },
    [
      el('span', { className: 'nav-item-left' }, [
        iconEl(catId === 'trash' ? ICONS.trash : CATEGORY_ICONS[catId]),
        el('span', { className: 'nav-item-label', text: label }),
      ]),
      el('span', { className: 'nav-count' }, [
        document.createTextNode(String(count)),
        overdueCount > 0
          ? el('span', { className: 'nav-overdue-hint', text: ` (${overdueCount})` })
          : null,
      ]),
    ]
  );
}

export function createSidebarNav() {
  const counts = store.getCounts();
  const activeCat = store.ui.activeCategory;
  const isSearching = Boolean(store.ui.searchQuery.trim());

  const categoryButtons = CATEGORIES.map((cat) =>
    createCategoryButton(
      cat.id,
      cat.label,
      counts[cat.id] || 0,
      cat.id === 'today' ? counts.overdue : cat.id === 'recurring' ? counts.overdueRecurring : 0,
      !isSearching && activeCat === cat.id,
      () => store.setCategory(cat.id)
    )
  );

  return el('nav', { className: 'sidebar-nav', 'aria-label': 'Categorias' }, categoryButtons);
}

export function createUtilityRow() {
  const settingsBtn = el(
    'button',
    {
      type: 'button',
      className: 'utility-btn utility-btn--full',
      dataset: { utility: 'settings' },
      title: 'Abrir configurações do PWA',
      'aria-label': 'Configurações',
      onClick: () => store.setCategory('settings'),
    },
    [iconEl(ICONS.settings), document.createTextNode('Configurações')]
  );

  return el('div', { className: 'sidebar-utility-row' }, [settingsBtn]);
}

export function createSidebarBottom() {
  const counts = store.getCounts();
  const activeCat = store.ui.activeCategory;
  const isSearching = Boolean(store.ui.searchQuery.trim());

  const trashBtn = createCategoryButton(
    'trash',
    'Lixeira',
    counts.trash || 0,
    0,
    !isSearching && activeCat === 'trash',
    () => store.setCategory('trash')
  );

  const installBtn = createInstallButton();

  return el('div', { className: 'sidebar-bottom' }, [
    installBtn,
    createUtilityRow(),
    el('div', { className: 'sidebar-divider', role: 'separator' }),
    trashBtn,
    el('div', { className: 'sidebar-divider', role: 'separator' }),
    createProgressWidget(),
  ]);
}

export function createSidebarShell(searchInputEl) {
  const clearBtn = el(
    'button',
    {
      type: 'button',
      className: 'search-clear-btn',
      'aria-label': 'Limpar busca',
      style: store.ui.searchQuery.trim() ? '' : 'display: none;',
      onClick: () => {
        store.setSearchQuery('');
        if (searchInputEl) {
          searchInputEl.value = '';
          searchInputEl.focus();
        }
      },
    },
    [iconEl(ICONS.x)]
  );

  const searchBox = el('div', { className: 'search-box' }, [
    iconEl(ICONS.search),
    searchInputEl,
    clearBtn,
  ]);

  let navEl = createSidebarNav();
  let bottomEl = createSidebarBottom();

  const aside = el('aside', { className: 'sidebar', 'aria-label': 'Navegação lateral' }, [
    el('div', { className: 'sidebar-top' }, [
      el('div', { className: 'brand' }, [
        el('div', { className: 'brand-mark' }, [
          el('span', { className: 'brand-icon' }, [iconEl(ICONS.logo)]),
          document.createTextNode('Tarefas'),
        ]),
      ]),
      searchBox,
    ]),
    navEl,
    bottomEl,
  ]);

  aside._update = () => {
    clearBtn.style.display = store.ui.searchQuery.trim() ? '' : 'none';
    const nextNav = createSidebarNav();
    navEl.replaceWith(nextNav);
    navEl = nextNav;
    const nextBottom = createSidebarBottom();
    bottomEl.replaceWith(nextBottom);
    bottomEl = nextBottom;
  };

  return aside;
}
