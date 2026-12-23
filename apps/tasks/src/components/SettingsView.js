import { notifications } from '../core/notifications.js';
import { store } from '../core/store.js';
import { theme } from '../core/theme.js';
import { el, iconEl } from '../core/utils.js';
import { ICONS } from '../core/icons.js';
import { openDataTransferModal } from './Modals.js';
import { openWelcomeModal } from './WelcomeModal.js';
import { showToast } from './Toast.js';

export function createSettingsView() {
  const container = el('div', { className: 'workspace-inner settings-view-container' });

  // Header
  container.appendChild(
    el('div', { className: 'view-header' }, [
      el('div', { className: 'view-header-main' }, [
        el('h1', { className: 'view-title', text: 'Configurações' }),
        el('div', { className: 'view-subtitle' }, [
          document.createTextNode('Gerencie seus dados, tema, notificações e preferências do aplicativo'),
        ]),
      ]),
    ])
  );

  // 1. Theme Card
  const themeMode = theme.mode;
  const resolvedLabel = theme.isLight ? 'Claro' : 'Escuro';
  const themeIconFor = (m) => (m === 'auto' ? ICONS.monitor : m === 'light' ? ICONS.sun : ICONS.moon);
  const themeDesc =
    themeMode === 'auto'
      ? `Atualmente no modo Automático (seguindo o dispositivo: ${resolvedLabel}).`
      : themeMode === 'light'
      ? 'Atualmente usando o tema Claro (Monokai Light).'
      : 'Atualmente usando o tema Escuro (Monokai Pro).';

  const themeCard = el('div', { className: 'settings-card' }, [
    el('div', { className: 'settings-card-left' }, [
      el('div', { className: 'settings-card-icon settings-card-icon--theme' }, [
        iconEl(themeIconFor(themeMode)),
      ]),
      el('div', { className: 'settings-card-text' }, [
        el('h3', { className: 'settings-card-title', text: 'Tema do Aplicativo' }),
        el('p', {
          className: 'settings-card-desc',
          text: themeDesc,
        }),
      ]),
    ]),
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        'aria-label': `Alterar tema (atual: ${theme.label}, próximo: ${theme.nextLabel})`,
        onClick: () => {
          theme.toggle();
          showToast(`Tema alterado para ${theme.label}.`, { variant: 'success' });
        },
      },
      [iconEl(themeIconFor(themeMode)), document.createTextNode(theme.label)]
    ),
  ]);

  // 2. Notifications Card
  let notifyCardContent = null;
  const renderNotifyCard = () => {
    if (!notifications.isSupported) {
      return el('div', { className: 'settings-card' }, [
        el('div', { className: 'settings-card-left' }, [
          el('div', { className: 'settings-card-icon settings-card-icon--notify' }, [iconEl(ICONS.bellOff)]),
          el('div', { className: 'settings-card-text' }, [
            el('h3', { className: 'settings-card-title', text: 'Notificações do Navegador' }),
            el('p', { className: 'settings-card-desc', text: 'Seu navegador não suporta a API de notificações.' }),
          ]),
        ]),
      ]);
    }

    const perm = notifications.permission;
    const isEnabled = notifications.enabled;
    let statusText = 'Desativadas';
    let btnText = 'Ativar Notificações';
    let btnClass = 'btn btn-primary';

    if (perm === 'granted' && isEnabled) {
      statusText = 'Ativas (Alertas no horário e a cada 1h para atrasadas)';
      btnText = 'Pausar';
      btnClass = 'btn btn-secondary';
    } else if (perm === 'granted' && !isEnabled) {
      statusText = 'Pausadas pelo usuário';
      btnText = 'Retomar';
      btnClass = 'btn btn-primary';
    } else if (perm === 'denied') {
      statusText = 'Bloqueadas nas configurações do navegador';
      btnText = 'Bloqueado';
      btnClass = 'btn btn-danger';
    }

    return el('div', { className: 'settings-card' }, [
      el('div', { className: 'settings-card-left' }, [
        el('div', { className: 'settings-card-icon settings-card-icon--notify' }, [iconEl(ICONS.bell)]),
        el('div', { className: 'settings-card-text' }, [
          el('h3', { className: 'settings-card-title', text: 'Notificações de Tarefas' }),
          el('p', { className: 'settings-card-desc', text: statusText }),
        ]),
      ]),
      el(
        'button',
        {
          type: 'button',
          className: btnClass,
          disabled: perm === 'denied',
          onClick: async () => {
            const res = await notifications.toggleEnabled();
            if (res.status === 'denied') {
              showToast('Notificações bloqueadas no navegador. Libere nas configurações do site.', {
                variant: 'warning',
              });
            } else {
              showToast('Status de notificações atualizado.', { variant: 'success' });
            }
            // Re-render card
            const nextCard = renderNotifyCard();
            notifyCardContent.replaceWith(nextCard);
            notifyCardContent = nextCard;
          },
        },
        [document.createTextNode(btnText)]
      ),
    ]);
  };

  notifyCardContent = renderNotifyCard();

  // 3. Data & Backup Card (JSON Export/Import with exact timestamp including seconds)
  const dataCard = el('div', { className: 'settings-card' }, [
    el('div', { className: 'settings-card-left' }, [
      el('div', { className: 'settings-card-icon settings-card-icon--data' }, [iconEl(ICONS.arrowUpDown)]),
      el('div', { className: 'settings-card-text' }, [
        el('h3', { className: 'settings-card-title', text: 'Dados e Backup JSON' }),
        el('p', {
          className: 'settings-card-desc',
          text: 'Exporte suas tarefas e tags com carimbo de data e hora (incluindo segundos) ou importe um backup.',
        }),
      ]),
    ]),
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => openDataTransferModal(),
      },
      [iconEl(ICONS.arrowUpDown), document.createTextNode('Gerenciar Dados')]
    ),
  ]);

  // 4. Guide & About Card
  const guideCard = el('div', { className: 'settings-card' }, [
    el('div', { className: 'settings-card-left' }, [
      el('div', { className: 'settings-card-icon settings-card-icon--guide' }, [iconEl(ICONS.sparkles)]),
      el('div', { className: 'settings-card-text' }, [
        el('h3', { className: 'settings-card-title', text: 'Guia e Boas-Vindas do PWA' }),
        el('p', {
          className: 'settings-card-desc',
          text: 'Revise os recursos, linguagem natural, calendário e funcionamento 100% offline.',
        }),
      ]),
    ]),
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => openWelcomeModal(),
      },
      [iconEl(ICONS.sparkles), document.createTextNode('Abrir Guia')]
    ),
  ]);

  container.appendChild(themeCard);
  container.appendChild(notifyCardContent);
  container.appendChild(dataCard);
  container.appendChild(guideCard);

  return container;
}
