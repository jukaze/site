import { formatDateFull, formatMonthYear, getCalendarMonthDays, parseDateStr, todayStr } from '../core/dates.js';
import { ICONS } from '../core/icons.js';
import { PRIORITIES, store } from '../core/store.js';
import { el, iconEl } from '../core/utils.js';
import { createTaskCard } from './TaskCard.js';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function createCalendarView(promptComposer) {
  const container = el('div', { className: 'workspace-inner calendar-view-container' });
  const today = todayStr();

  // Active calendar view navigation state
  let currentYear = new Date().getFullYear();
  let currentMonth = new Date().getMonth();
  let selectedDate = today;

  // Auto-schedule prompt composer for selected date on entering calendar view
  if (promptComposer && typeof promptComposer.setCalendarSchedule === 'function') {
    promptComposer.setCalendarSchedule(selectedDate);
  }

  const calendarCard = el('div', { className: 'calendar-card' });
  const dayPanel = el('div', { className: 'calendar-day-panel' });

  function renderDayDetails() {
    dayPanel.innerHTML = '';
    const tagsById = store.getTagsMap();
    const dayTasks = store.getTasksForDate(selectedDate);
    const isToday = selectedDate === today;

    const formattedHeader = formatDateFull(selectedDate);
    const dayBadgeText = isToday
      ? 'Hoje'
      : dayTasks.length === 1
      ? '1 tarefa'
      : `${dayTasks.length} tarefas`;

    const panelHeader = el('div', { className: 'calendar-day-header' }, [
      el('div', { className: 'calendar-day-header-left' }, [
        iconEl(ICONS.calendar),
        el('h2', { className: 'calendar-day-title', text: formattedHeader }),
        el('span', { className: 'calendar-day-badge', text: dayBadgeText }),
      ]),
      el('div', { className: 'calendar-day-tip' }, [
        iconEl(ICONS.sparkles),
        el('span', { text: 'Data preenchida no campo abaixo' }),
      ]),
    ]);

    dayPanel.appendChild(panelHeader);

    if (dayTasks.length === 0) {
      dayPanel.appendChild(
        el('div', { className: 'calendar-day-empty' }, [
          el('div', { className: 'calendar-day-empty-icon' }, [iconEl(ICONS.calendar)]),
          el('h3', { className: 'calendar-day-empty-title', text: 'Nenhuma tarefa agendada' }),
          el('p', {
            className: 'calendar-day-empty-desc',
            text: 'Digite um título no campo abaixo e pressione Enter para criar uma tarefa agendada para este dia.',
          }),
        ])
      );
    } else {
      const taskList = el('div', { className: 'task-list' });
      for (const task of dayTasks) {
        taskList.appendChild(createTaskCard(task, { mode: 'default', tagsById }));
      }
      dayPanel.appendChild(taskList);
    }
  }

  let gridResizeObserver = null;

  function fitCalendarDayDots(dotsWrap, orderedTasks) {
    const total = orderedTasks.length;
    if (total === 0) return;

    const renderRange = (count, remaining = 0, compact = false) => {
      dotsWrap.innerHTML = '';
      dotsWrap.classList.toggle('is-compact', compact);
      for (let i = 0; i < count; i++) {
        const t = orderedTasks[i];
        const color = PRIORITIES[t.priority]?.color || '#a9dc76';
        dotsWrap.appendChild(
          el('span', {
            className: 'calendar-dot',
            style: `background-color: ${color};`,
          })
        );
      }
      if (remaining > 0) {
        dotsWrap.appendChild(
          el('span', {
            className: 'calendar-dot-more',
            text: `+${remaining}`,
          })
        );
      }
    };

    const fits = () =>
      dotsWrap.scrollHeight <= dotsWrap.clientHeight + 1 &&
      dotsWrap.scrollWidth <= dotsWrap.clientWidth + 1;

    // First try showing every task dot inside the available blank space
    renderRange(total, 0, false);
    if (dotsWrap.clientWidth === 0 || dotsWrap.clientHeight === 0) {
      // Not laid out yet; fall back to compact preview until ResizeObserver runs
      const compactCount = Math.min(3, total);
      renderRange(compactCount, total > 3 ? total - 3 : 0, true);
      return;
    }
    if (fits()) return;

    // If not all dots fit, try filling space with as many dots as fit + "+N"
    // Otherwise fall back to the classic compact "3 dots +N" behavior
    let bestFit = -1;
    for (let count = total - 1; count >= 3; count--) {
      renderRange(count, total - count, false);
      if (fits()) {
        bestFit = count;
        break;
      }
    }

    if (bestFit >= 3) {
      return;
    }

    const compactCount = Math.min(3, total);
    renderRange(compactCount, total > 3 ? total - 3 : 0, true);
  }

  function renderCalendarGrid() {
    if (gridResizeObserver) {
      gridResizeObserver.disconnect();
      gridResizeObserver = null;
    }
    calendarCard.innerHTML = '';

    const monthTitle = formatMonthYear(currentYear, currentMonth);
    const monthDays = getCalendarMonthDays(currentYear, currentMonth);
    const rangeStart = monthDays.length > 0 ? monthDays[0].dateStr : null;
    const rangeEnd = monthDays.length > 0 ? monthDays[monthDays.length - 1].dateStr : null;
    const dateMap = store.getTasksDateMap(rangeStart, rangeEnd);

    // Calendar Navigation Bar
    const navBar = el('div', { className: 'calendar-nav-bar' }, [
      el('div', { className: 'calendar-nav-title-wrap' }, [
        el('h2', { className: 'calendar-month-title', text: monthTitle }),
      ]),
      el('div', { className: 'calendar-nav-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost calendar-today-btn',
            title: 'Ir para o mês e dia atual',
            onClick: () => {
              const now = new Date();
              currentYear = now.getFullYear();
              currentMonth = now.getMonth();
              selectedDate = today;
              if (promptComposer && typeof promptComposer.setCalendarSchedule === 'function') {
                promptComposer.setCalendarSchedule(selectedDate);
              }
              renderCalendarGrid();
              renderDayDetails();
            },
          },
          [document.createTextNode('Hoje')]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'calendar-nav-arrow-btn',
            title: 'Mês anterior',
            'aria-label': 'Mês anterior',
            onClick: () => {
              if (currentMonth === 0) {
                currentMonth = 11;
                currentYear -= 1;
              } else {
                currentMonth -= 1;
              }
              renderCalendarGrid();
            },
          },
          [iconEl(ICONS.chevronLeft)]
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'calendar-nav-arrow-btn',
            title: 'Próximo mês',
            'aria-label': 'Próximo mês',
            onClick: () => {
              if (currentMonth === 11) {
                currentMonth = 0;
                currentYear += 1;
              } else {
                currentMonth += 1;
              }
              renderCalendarGrid();
            },
          },
          [iconEl(ICONS.chevronRight)]
        ),
      ]),
    ]);

    // Weekday labels
    const weekdaysRow = el(
      'div',
      { className: 'calendar-weekdays' },
      WEEKDAYS.map((w) => el('div', { className: 'calendar-weekday', text: w }))
    );

    // Days grid
    const daysGrid = el('div', { className: 'calendar-grid', role: 'grid' });
    const dotEntries = [];

    for (const day of monthDays) {
      const isSelected = day.dateStr === selectedDate;
      const tasksOnDay = dateMap.get(day.dateStr) || [];
      const activeTasks = tasksOnDay.filter((t) => !t.completed);
      const completedTasks = tasksOnDay.filter((t) => t.completed);
      const orderedTasks = [...activeTasks, ...completedTasks];
      const hasTasks = tasksOnDay.length > 0;

      const dayCell = el('button', {
        type: 'button',
        className: `calendar-day${day.isCurrentMonth ? '' : ' is-outside'}${
          day.isToday ? ' is-today' : ''
        }${isSelected ? ' is-selected' : ''}${hasTasks ? ' has-tasks' : ''}`,
        'aria-label': `${day.dateStr}, ${tasksOnDay.length} tarefas`,
        'aria-selected': isSelected ? 'true' : 'false',
        onClick: () => {
          selectedDate = day.dateStr;
          // If user clicked day from adjacent month, shift month view
          const clickedDate = parseDateStr(day.dateStr);
          if (clickedDate) {
            currentYear = clickedDate.getFullYear();
            currentMonth = clickedDate.getMonth();
          }
          if (promptComposer && typeof promptComposer.setCalendarSchedule === 'function') {
            promptComposer.setCalendarSchedule(day.dateStr);
          }
          renderCalendarGrid();
          renderDayDetails();
        },
      });

      const dayHeader = el('div', { className: 'calendar-day-header-cell' }, [
        el('span', { className: 'calendar-day-num', text: String(day.dayNumber) }),
        day.isToday ? el('span', { className: 'calendar-today-badge', text: 'Hoje' }) : null,
      ]);

      dayCell.appendChild(dayHeader);

      if (hasTasks) {
        const dotsWrap = el('div', { className: 'calendar-day-dots' });
        dayCell.appendChild(dotsWrap);
        dotEntries.push({ dotsWrap, orderedTasks });
      }

      daysGrid.appendChild(dayCell);
    }

    calendarCard.appendChild(navBar);
    calendarCard.appendChild(weekdaysRow);
    calendarCard.appendChild(daysGrid);

    const refitAll = () => {
      if (!calendarCard.isConnected) return;
      for (const entry of dotEntries) {
        fitCalendarDayDots(entry.dotsWrap, entry.orderedTasks);
      }
    };

    if (calendarCard.isConnected) {
      refitAll();
    } else if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(refitAll);
    }
    if (typeof ResizeObserver === 'function' && dotEntries.length > 0) {
      let lastWidth = 0;
      gridResizeObserver = new ResizeObserver((entries) => {
        if (!calendarCard.isConnected) {
          gridResizeObserver?.disconnect();
          gridResizeObserver = null;
          return;
        }
        const width = Math.round(entries[0]?.contentRect?.width || 0);
        if (width === lastWidth) return;
        lastWidth = width;
        refitAll();
      });
      gridResizeObserver.observe(daysGrid);
    }
  }

  // View Top Header
  const counts = store.getCounts();
  const viewHeader = el('div', { className: 'view-header' }, [
    el('div', { className: 'view-header-main' }, [
      el('h1', { className: 'view-title', text: 'Calendário' }),
      el('div', { className: 'view-subtitle' }, [
        el('span', {
          className: 'tabular',
          text: `${counts.calendar} ${counts.calendar === 1 ? 'tarefa com data' : 'tarefas com data'}`,
        }),
        el('span', { 'aria-hidden': 'true', text: '·' }),
        el('span', { text: 'Clique em um dia para inspecionar ou agendar' }),
      ]),
    ]),
  ]);

  renderCalendarGrid();
  renderDayDetails();

  container.appendChild(viewHeader);
  container.appendChild(calendarCard);
  container.appendChild(dayPanel);

  return container;
}
