import { getMeta, META_WELCOMED, setMeta } from '../core/db.js';
import { ICONS } from '../core/icons.js';
import { store } from '../core/store.js';
import { el, iconEl } from '../core/utils.js';
import { closeActiveModal, mountModal } from './Modals.js';

export const WELCOME_STORAGE_KEY = 'monotask_welcomed_v1';

export function openWelcomeModal(options = {}) {
  const markWelcomed = () => {
    setMeta(META_WELCOMED, true);
  };

  const featureCards = [
    {
      icon: ICONS.sparkles,
      color: '#ffd866',
      title: 'Linguagem Natural',
      desc: 'Escreva datas e repetições livremente no campo de texto (ex: "amanhã às 15h #trabalho", "todo início de semana", "todo fim de mês").',
    },
    {
      icon: ICONS.calendarGrid,
      color: '#78dce8',
      title: 'Visualização de Calendário',
      desc: 'Navegue pelo mês, visualize indicadores de prioridade e clique em qualquer data para preencher o agendamento da tarefa automaticamente.',
    },
    {
      icon: ICONS.fileText,
      color: '#ab9df2',
      title: 'Rascunhos com "!"',
      desc: 'Comece sua tarefa com um ponto de exclamação (ex: "!Comprar presente") para guardá-la na pasta de rascunhos sem gerar notificações.',
    },
    {
      icon: ICONS.bell,
      color: '#ff6188',
      title: 'Alertas e Notificações',
      desc: 'Receba alertas pontuais no horário das tarefas e lembretes a cada 1 hora com a contagem exata de tarefas atrasadas.',
    },
    {
      icon: ICONS.arrowUpDown,
      color: '#a9dc76',
      title: '100% Offline & Portátil',
      desc: 'Funciona sem internet, sem contas e sem compiladores. Exporte e importe suas tarefas em JSON a qualquer momento.',
    },
  ];

  const heroSection = el('div', { className: 'welcome-hero' }, [
    el('div', { className: 'welcome-logo-wrap' }, [iconEl(ICONS.logo)]),
    el('h3', { className: 'welcome-title', text: 'Bem-vindo ao Tarefas' }),
    el('p', {
      className: 'welcome-subtitle',
      text: 'Seu organizador de tarefas inteligente, leve e focado em privacidade.',
    }),
  ]);

  const cardsContainer = el(
    'div',
    { className: 'welcome-features-grid' },
    featureCards.map((f) =>
      el('div', { className: 'welcome-feature-card' }, [
        el(
          'div',
          {
            className: 'welcome-feature-icon',
            style: `color: ${f.color}; border-color: ${f.color}33; background-color: ${f.color}15;`,
          },
          [iconEl(f.icon)]
        ),
        el('div', { className: 'welcome-feature-content' }, [
          el('h4', { className: 'welcome-feature-title', text: f.title }),
          el('p', { className: 'welcome-feature-desc', text: f.desc }),
        ]),
      ])
    )
  );

  const body = [heroSection, cardsContainer];

  const calendarBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary',
      onClick: () => {
        markWelcomed();
        closeActiveModal();
        store.setCategory('calendar');
        if (typeof options.onExploreCalendar === 'function') {
          options.onExploreCalendar();
        }
      },
    },
    [iconEl(ICONS.calendarGrid), document.createTextNode('Explorar Calendário')]
  );

  const startBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-primary',
      onClick: () => {
        markWelcomed();
        closeActiveModal();
      },
    },
    [document.createTextNode('Começar a usar')]
  );

  mountModal({
    title: 'Guia do PWA',
    body,
    footer: [calendarBtn, startBtn],
    maxWidth: '560px',
    onClose: markWelcomed,
  });
}

export async function checkAutoWelcome() {
  try {
    const welcomed = await getMeta(META_WELCOMED, false);
    if (!welcomed) {
      openWelcomeModal();
    }
  } catch (_) {}
}
