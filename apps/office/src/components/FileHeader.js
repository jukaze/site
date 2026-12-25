// Cabeçalho compartilhado exibido ao abrir um arquivo (nome da ferramenta, nome do arquivo, favoritar, lixeira)

import { icon, toolDisplayName, fileTypeIconName } from '../core/icons.js';
import { getTheme } from '../core/theme.js';
import { renameItem, toggleFavorite } from '../core/store.js';
import { showToast } from './Toast.js';

export function buildFileHeader(file, {
  onBack,
  onTrash,
  onToggleTheme,
  onShowShortcuts,
  onSave,
  extraActions = [],
}) {
  const header = document.createElement('header');
  header.className = 'editor-header';

  const typeClass = `type-${file.type}`;
  const left = document.createElement('div');
  left.className = 'editor-header-left';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn-icon';
  backBtn.title = 'Voltar ao explorador (Ctrl+H)';
  backBtn.innerHTML = icon('arrowLeft');
  backBtn.addEventListener('click', onBack);

  const badge = document.createElement('span');
  badge.className = `tool-label ${typeClass}`;
  badge.innerHTML = `${icon(fileTypeIconName(file.type), 'icon-sm')}<span>${toolDisplayName(file.type)}</span>`;

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'file-title-input';
  titleInput.value = file.name;
  titleInput.title = 'Clique para renomear o arquivo';
  titleInput.setAttribute('aria-label', 'Nome do arquivo');

  const commitName = () => {
    const val = titleInput.value.trim();
    if (!val) {
      titleInput.value = file.name;
      return;
    }
    if (val !== file.name) {
      renameItem(file.id, val);
      file.name = val;
      showToast('Arquivo renomeado.', { type: 'success', duration: 2000 });
    }
  };
  titleInput.addEventListener('blur', commitName);
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      titleInput.blur();
    } else if (e.key === 'Escape') {
      titleInput.value = file.name;
      titleInput.blur();
    }
  });

  left.append(backBtn, badge, titleInput);

  const right = document.createElement('div');
  right.className = 'editor-header-right';

  extraActions.forEach((act) => {
    if (act instanceof HTMLElement) {
      right.appendChild(act);
    } else {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${act.primary ? 'btn-primary' : ''}`;
      if (act.title) b.title = act.title;
      b.innerHTML = `${act.icon ? icon(act.icon, 'icon-sm') : ''}<span>${act.label}</span>`;
      b.addEventListener('click', act.onClick);
      right.appendChild(b);
    }
  });

  const sep = document.createElement('div');
  sep.className = 'tb-sep';
  right.appendChild(sep);

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = `btn-icon${file.favorite ? ' is-star' : ''}`;
  favBtn.title = file.favorite ? 'Remover dos favoritos' : 'Favoritar arquivo';
  favBtn.innerHTML = icon(file.favorite ? 'starFill' : 'star');
  favBtn.addEventListener('click', () => {
    const updated = toggleFavorite(file.id);
    if (updated) {
      file.favorite = updated.favorite;
      favBtn.className = `btn-icon${file.favorite ? ' is-star' : ''}`;
      favBtn.title = file.favorite ? 'Remover dos favoritos' : 'Favoritar arquivo';
      favBtn.innerHTML = icon(file.favorite ? 'starFill' : 'star');
      showToast(file.favorite ? 'Adicionado aos favoritos.' : 'Removido dos favoritos.', { duration: 1800 });
    }
  });

  const trashBtn = document.createElement('button');
  trashBtn.type = 'button';
  trashBtn.className = 'btn-icon is-danger';
  trashBtn.title = 'Mover para a lixeira';
  trashBtn.innerHTML = icon('trash');
  trashBtn.addEventListener('click', onTrash);

  const shortcutsBtn = document.createElement('button');
  shortcutsBtn.type = 'button';
  shortcutsBtn.className = 'btn-icon';
  shortcutsBtn.title = 'Atalhos de teclado (Ctrl+?)';
  shortcutsBtn.innerHTML = icon('keyboard');
  shortcutsBtn.addEventListener('click', onShowShortcuts);

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'btn-icon';
  themeBtn.title = 'Alternar tema claro/escuro';
  themeBtn.innerHTML = icon(getTheme() === 'dark' ? 'sun' : 'moon');
  themeBtn.addEventListener('click', () => {
    const next = onToggleTheme();
    themeBtn.innerHTML = icon(next === 'dark' ? 'sun' : 'moon');
  });

  if (onSave) {
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-icon';
    saveBtn.title = 'Salvar agora (Ctrl+S)';
    saveBtn.innerHTML = icon('check');
    saveBtn.addEventListener('click', onSave);
    right.appendChild(saveBtn);
  }

  right.append(favBtn, trashBtn, shortcutsBtn, themeBtn);
  header.append(left, right);
  return header;
}
