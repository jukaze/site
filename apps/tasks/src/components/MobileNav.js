import { ICONS } from '../core/icons.js';
import { searchTasks } from '../core/search.js';
import { CATEGORIES, store } from '../core/store.js';
import { el, iconEl, isMobileViewport } from '../core/utils.js';
import {
  createCategoryButton,
  createInstallButton,
  createProgressWidget,
  createUtilityRow,
} from './Sidebar.js';
import { createTaskCard } from './TaskCard.js';

const CATEGORY_TITLES = {
  today: 'Hoje',
  scheduled: 'Agendadas',
  calendar: 'Calendário',
  drafts: 'Rascunhos',
  archived: 'Arquivadas',
  recurring: 'Recorrentes',
  settings: 'Configurações',
  trash: 'Lixeira',
};

export function createMobileHeader() {
  const overlay = store.ui.mobileOverlay;
  const isOverlayOpen = overlay === 'search' || overlay === 'menu';

  const leftTitle =
    overlay === 'search'
      ? 'Buscar'
      : overlay === 'menu'
      ? 'Categorias'
      : CATEGORY_TITLES[store.ui.activeCategory] || 'Hoje';

  const leftBtn = el(
    'button',
    {
      type: 'button',
      className: 'mobile-header-btn',
      'aria-label': isOverlayOpen ? 'Fechar' : 'Buscar tarefas',
      onClick: () => {
        if (isOverlayOpen) {
          if (overlay === 'search') store.setSearchQuery('');
          store.setMobileOverlay(null);
        } else {
          store.setMobileOverlay('search');
        }
      },
    },
    [iconEl(isOverlayOpen ? ICONS.x : ICONS.search)]
  );

  // Right button disappears when the categories/menu page is open (per spec)
  const rightBtn = el(
    'button',
    {
      type: 'button',
      className: `mobile-header-btn${overlay === 'menu' || overlay === 'search' ? ' hidden-slot' : ''}`,
      'aria-label': 'Abrir categorias e lixeira',
      'aria-hidden': overlay === 'menu' || overlay === 'search' ? 'true' : 'false',
      onClick: () => store.setMobileOverlay('menu'),
    },
    [iconEl(ICONS.menu)]
  );

  return el('header', { className: 'mobile-header' }, [
    leftBtn,
    el('h1', { className: 'mobile-header-title', text: leftTitle }),
    rightBtn,
  ]);
}

export function createMobileMenuOverlay() {
  const isOpen = store.ui.mobileOverlay === 'menu';
  const counts = store.getCounts();
  const activeCat = store.ui.activeCategory;
  const installBtn = createInstallButton();

  const overlay = el('div', {
    className: `mobile-overlay${isOpen ? ' open' : ''}`,
    'aria-label': 'Categorias, lixeira e progresso',
    'aria-hidden': isOpen ? 'false' : 'true',
  });

  if (!isOpen) return overlay;

  const categoryButtons = CATEGORIES.map((cat) =>
    createCategoryButton(
      cat.id,
      cat.label,
      counts[cat.id] || 0,
      cat.id === 'today' ? counts.overdue : cat.id === 'recurring' ? counts.overdueRecurring : 0,
      activeCat === cat.id,
      () => store.setCategory(cat.id)
    )
  );

  const trashBtn = createCategoryButton(
    'trash',
    'Lixeira',
    counts.trash || 0,
    0,
    activeCat === 'trash',
    () => store.setCategory('trash')
  );

  overlay.appendChild(
    el('div', { className: 'mobile-menu-inner' }, [
      el('div', { className: 'mobile-menu-categories' }, [
        el('span', { className: 'sidebar-section-label', text: 'Categorias' }),
        ...categoryButtons,
      ]),
      el('div', { className: 'mobile-menu-spacer' }),
      el('div', { className: 'mobile-menu-bottom' }, [
        installBtn,
        createUtilityRow(),
        el('div', { className: 'sidebar-divider', role: 'separator' }),
        trashBtn,
        el('div', { className: 'sidebar-divider', role: 'separator' }),
        createProgressWidget(),
      ]),
    ])
  );

  return overlay;
}

export function createMobileSearchOverlay(mobileSearchInput) {
  const isOpen = store.ui.mobileOverlay === 'search';

  const overlay = el('div', {
    className: `mobile-overlay${isOpen ? ' open' : ''}`,
    'aria-label': 'Busca de tarefas',
    'aria-hidden': isOpen ? 'false' : 'true',
  });

  if (!isOpen) return overlay;

  const query = store.ui.searchQuery.trim();
  const clearBtn = el(
    'button',
    {
      type: 'button',
      className: 'search-clear-btn',
      'aria-label': 'Limpar busca',
      style: query ? '' : 'display: none;',
      onClick: () => {
        store.setSearchQuery('');
        mobileSearchInput.value = '';
        if (!isMobileViewport()) mobileSearchInput.focus();
      },
    },
    [iconEl(ICONS.x)]
  );

  const resultsContainer = el('div', { className: 'task-list' });
  const renderResults = (q) => {
    resultsContainer.innerHTML = '';
    const trimmed = q.trim();
    clearBtn.style.display = trimmed ? '' : 'none';

    if (!trimmed) {
      resultsContainer.appendChild(
        el('div', { className: 'empty-state' }, [
          el('div', { className: 'empty-state-icon' }, [iconEl(ICONS.search)]),
          el('h3', { className: 'empty-state-title', text: 'Buscar tarefas' }),
          el('p', {
            className: 'empty-state-desc',
            text: 'Pesquise por título, tags, datas, prioridade (alta, média, baixa), detalhes ou tarefas atrasadas.',
          }),
        ])
      );
      return;
    }

    const tagsById = store.getTagsMap();
    const matches = searchTasks(store.tasks, tagsById, trimmed);
    if (!matches.length) {
      resultsContainer.appendChild(
        el('div', { className: 'empty-state' }, [
          el('div', { className: 'empty-state-icon' }, [iconEl(ICONS.inbox)]),
          el('h3', { className: 'empty-state-title', text: 'Nenhum resultado' }),
          el('p', {
            className: 'empty-state-desc',
            text: `Não encontramos tarefas correspondentes a "${trimmed}".`,
          }),
        ])
      );
      return;
    }

    resultsContainer.appendChild(
      el('div', { className: 'task-section-header' }, [
        el('span', {
          text: `${matches.length} ${matches.length === 1 ? 'tarefa encontrada' : 'tarefas encontradas'}`,
        }),
      ])
    );

    for (const task of matches) {
      resultsContainer.appendChild(createTaskCard(task, { mode: 'search', tagsById }));
    }
  };

  renderResults(store.ui.searchQuery);

  overlay.appendChild(
    el('div', { className: 'mobile-search-inner' }, [
      el('div', { className: 'search-box search-box--mobile' }, [
        iconEl(ICONS.search),
        mobileSearchInput,
        clearBtn,
      ]),
      resultsContainer,
    ])
  );

  // Store callback so typing updates live without losing input focus
  overlay._updateResults = renderResults;
  return overlay;
}
