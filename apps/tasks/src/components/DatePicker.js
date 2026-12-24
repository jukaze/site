import {
  formatDateLabel,
  formatMonthYear,
  formatShortDate,
  getCalendarMonthDays,
  parseDateStr,
  todayStr,
} from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { el, iconEl } from '../core/utils.js';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/**
 * Custom PWA date picker matching the Monokai Pro calendar design.
 * Replaces native <input type="date"> across modals and task detail views.
 */
export function createDatePicker({
  value = null,
  onChange = null,
  ariaLabel = 'Selecionar data',
  expanded = false,
  alwaysExpanded = false,
} = {}) {
  const today = todayStr();
  let selectedDate = parseDateStr(value) ? value : today;
  const initialDate = parseDateStr(selectedDate) || new Date();
  let viewYear = initialDate.getFullYear();
  let viewMonth = initialDate.getMonth();
  let isOpen = alwaysExpanded ? true : Boolean(expanded);

  const labelEl = el('span', { className: 'date-picker-trigger-label' });
  const triggerBtn = alwaysExpanded
    ? null
    : el(
        'button',
        {
          type: 'button',
          className: 'form-input mono date-picker-trigger',
          'aria-label': ariaLabel,
          'aria-expanded': isOpen ? 'true' : 'false',
          onClick: () => {
            isOpen = !isOpen;
            syncVisibility();
            if (isOpen) renderPanel();
          },
        },
        [
          iconEl(ICONS.calendar, 'date-picker-trigger-icon'),
          labelEl,
          iconEl(ICONS.chevronRight, 'date-picker-trigger-chevron'),
        ]
      );

  const panelEl = el('div', {
    className: `date-picker-panel${alwaysExpanded ? ' is-inline' : ''}`,
    role: 'group',
    'aria-label': 'Calendário',
  });

  const updateTriggerLabel = () => {
    const short = formatShortDate(selectedDate);
    const rel = formatDateLabel(selectedDate);
    labelEl.textContent = rel === 'Hoje' || rel === 'Amanhã' || rel === 'Ontem'
      ? `${rel} · ${short}`
      : short;
  };

  const syncVisibility = () => {
    panelEl.hidden = !isOpen;
    if (triggerBtn) {
      triggerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      triggerBtn.classList.toggle('is-open', isOpen);
    }
  };

  const renderPanel = () => {
    panelEl.innerHTML = '';

    const navBar = el('div', { className: 'date-picker-nav' }, [
      el('span', { className: 'date-picker-month', text: formatMonthYear(viewYear, viewMonth) }),
      el('div', { className: 'date-picker-nav-actions' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-ghost date-picker-today-btn',
          text: 'Hoje',
          onClick: () => {
            const now = new Date();
            viewYear = now.getFullYear();
            viewMonth = now.getMonth();
            setValue(today, { notify: true, closeIfCollapsible: true });
          },
        }),
        el(
          'button',
          {
            type: 'button',
            className: 'calendar-nav-arrow-btn date-picker-arrow',
            title: 'Mês anterior',
            'aria-label': 'Mês anterior',
            onClick: () => {
              if (viewMonth === 0) {
                viewMonth = 11;
                viewYear -= 1;
              } else {
                viewMonth -= 1;
              }
              renderPanel();
            },
          },
          [iconEl(ICONS.chevronLeft)]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'calendar-nav-arrow-btn date-picker-arrow',
            title: 'Próximo mês',
            'aria-label': 'Próximo mês',
            onClick: () => {
              if (viewMonth === 11) {
                viewMonth = 0;
                viewYear += 1;
              } else {
                viewMonth += 1;
              }
              renderPanel();
            },
          },
          [iconEl(ICONS.chevronRight)]
        ),
      ]),
    ]);

    const weekdaysRow = el(
      'div',
      { className: 'calendar-weekdays date-picker-weekdays' },
      WEEKDAYS.map((w) => el('div', { className: 'calendar-weekday', text: w }))
    );

    const grid = el('div', { className: 'calendar-grid date-picker-grid', role: 'grid' });
    const monthDays = getCalendarMonthDays(viewYear, viewMonth);

    for (const day of monthDays) {
      const isSelected = day.dateStr === selectedDate;
      grid.appendChild(
        el('button', {
          type: 'button',
          className: `calendar-day date-picker-day${day.isCurrentMonth ? '' : ' is-outside'}${
            day.isToday ? ' is-today' : ''
          }${isSelected ? ' is-selected' : ''}`,
          'aria-label': formatDateLabel(day.dateStr),
          'aria-selected': isSelected ? 'true' : 'false',
          text: String(day.dayNumber),
          onClick: () => {
            setValue(day.dateStr, { notify: true, closeIfCollapsible: true });
          },
        })
      );
    }

    panelEl.appendChild(navBar);
    panelEl.appendChild(weekdaysRow);
    panelEl.appendChild(grid);
  };

  const setValue = (nextDate, { notify = false, closeIfCollapsible = false } = {}) => {
    const parsed = parseDateStr(nextDate);
    if (!parsed) return;
    selectedDate = nextDate;
    viewYear = parsed.getFullYear();
    viewMonth = parsed.getMonth();
    updateTriggerLabel();
    if (closeIfCollapsible && !alwaysExpanded) {
      isOpen = false;
      syncVisibility();
    } else if (isOpen) {
      renderPanel();
    }
    if (notify && typeof onChange === 'function') {
      onChange(selectedDate);
    }
  };

  updateTriggerLabel();
  syncVisibility();
  if (isOpen) renderPanel();

  const root = el('div', { className: 'date-picker' }, [triggerBtn, panelEl]);

  return {
    el: root,
    getValue: () => selectedDate,
    setValue: (nextDate) => setValue(nextDate, { notify: false, closeIfCollapsible: false }),
    open: () => {
      isOpen = true;
      syncVisibility();
      renderPanel();
    },
    close: () => {
      if (alwaysExpanded) return;
      isOpen = false;
      syncVisibility();
    },
  };
}
