// Ícones SVG inline minimalistas seguindo o traço uniforme do design

const PATHS = {
  home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  folderOpen: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1H5l-2 9z"/><path d="M5 10h16l-2 9H3z"/>',
  folderPlus: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6"/><path d="M9 13h6"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>',
  sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M3 15h18"/><path d="M9 4v16"/><path d="M15 4v16"/>',
  slide: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 13v-3"/><path d="M12 13V8"/><path d="M17 13v-2"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/>',
  svgFile: '<polygon points="12 3 21 8.5 21 15.5 12 21 3 15.5 3 8.5"/><circle cx="12" cy="12" r="2.5"/>',
  font: '<path d="M4 20L10.5 4h3L20 20"/><path d="M7 14h10"/>',
  star: '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3"/>',
  starFill: '<polygon fill="currentColor" points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h1"/><path d="M3 12h1"/><path d="M3 18h1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronUp: '<path d="M6 15l6-6 6 6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  download: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.9 4.9l1.4 1.4"/><path d="M17.7 17.7l1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M4.9 19.1l1.4-1.4"/><path d="M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h2"/><path d="M10 9h2"/><path d="M14 9h2"/><path d="M18 9h0"/><path d="M6 13h2"/><path d="M10 13h4"/><path d="M16 13h2"/><path d="M8 16h8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8v.5"/><circle cx="12" cy="17" r=".5" fill="currentColor"/>',
  close: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9"/><path d="M14.5 14.5L20 20"/><path d="M8.1 8.1L12 12"/>',
  paste: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V3h6v2"/><path d="M9 11h6"/><path d="M9 15h4"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  undo: '<path d="M3 10h11a5 5 0 0 1 0 10H9"/><path d="M7 6L3 10l4 4"/>',
  redo: '<path d="M21 10H10a5 5 0 0 0 0 10h5"/><path d="M17 6l4 4-4 4"/>',
  bold: '<path d="M6 4h8a4 4 0 0 1 0 8H6z"/><path d="M6 12h9a4 4 0 0 1 0 8H6z"/>',
  italic: '<path d="M14 4h6"/><path d="M4 20h6"/><path d="M15 4L9 20"/>',
  underline: '<path d="M6 4v6a6 6 0 0 0 12 0V4"/><path d="M4 20h16"/>',
  strike: '<path d="M4 12h16"/><path d="M17 6a4 4 0 0 0-4-2H9a3.5 3.5 0 0 0 0 7h6a3.5 3.5 0 0 1 0 7h-4a4 4 0 0 1-4-2"/>',
  alignLeft: '<path d="M3 6h18"/><path d="M3 12h12"/><path d="M3 18h15"/>',
  alignCenter: '<path d="M3 6h18"/><path d="M6 12h12"/><path d="M4 18h16"/>',
  alignRight: '<path d="M3 6h18"/><path d="M9 12h12"/><path d="M6 18h15"/>',
  alignJustify: '<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>',
  ul: '<path d="M9 6h12"/><path d="M9 12h12"/><path d="M9 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>',
  ol: '<path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M3 10h3"/><path d="M3 15a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 3.5h3"/>',
  quote: '<path d="M10 11H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4v6a4 4 0 0 1-4 4"/><path d="M20 11h-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4v6a4 4 0 0 1-4 4"/>',
  code: '<path d="M8 9l-4 3 4 3"/><path d="M16 9l4 3-4 3"/><path d="M14 5l-4 14"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9"/><path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1L13 19.1"/>',
  sigma: '<path d="M18 5H6l6 7-6 7h12"/>',
  chart: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="7" width="3" height="11"/><rect x="17" y="10" width="3" height="8"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
  pivot: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M9 4v16"/><path d="M13 13l4 4"/><path d="M17 13v4h-4"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  triangle: '<polygon points="12 4 21 20 3 20"/>',
  type: '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18"/><path d="M12 4v16"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  layers: '<polygon points="12 3 21 8 12 13 3 8 12 3"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
  fileExport: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M12 17v-6"/><path d="M9 13l3-3 3 3"/>',
  pdf: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 15h2a1.5 1.5 0 0 0 0-3H8v5"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
  install: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/><path d="M12 7v6"/><path d="M9.5 10.5L12 13l2.5-2.5"/>',
  wifiOff: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 13a10 10 0 0 1 5.2-2.7"/><path d="M14.2 10.3A10 10 0 0 1 19 13"/><circle cx="12" cy="20" r="1" fill="currentColor"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  keyframe: '<polygon points="12 3 21 12 12 21 3 12"/>',
  up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a16.5 16.5 0 0 1-3.3 4.2"/><path d="M6.6 6.6C4 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.8-1.2"/>',
  pointer: '<path d="M5 3l14 9-6 1.5L10.5 20z"/>',
  lineTool: '<path d="M4 19L20 5"/>',
  pen: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><circle cx="11" cy="11" r="1.5"/>',
  starShape: '<polygon points="12 3 14.9 8.8 21.2 9.7 16.6 14.2 17.7 20.5 12 17.5 6.3 20.5 7.4 14.2 2.8 9.7 9.1 8.8"/>',
};

export function icon(name, cls = '') {
  const path = PATHS[name] || PATHS.doc;
  const classAttr = cls ? `icon ${cls}` : 'icon';
  return `<svg class="${classAttr}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

export function fileTypeIconName(type) {
  switch (type) {
    case 'folder': return 'folder';
    case 'doc': return 'doc';
    case 'sheet': return 'sheet';
    case 'slide': return 'slide';
    case 'image': return 'image';
    case 'svg': return 'svgFile';
    default: return 'doc';
  }
}

export function fileTypeLabel(type) {
  switch (type) {
    case 'folder': return 'Pasta';
    case 'doc': return 'Documento';
    case 'sheet': return 'Planilha';
    case 'slide': return 'Slides';
    case 'image': return 'Imagem';
    case 'svg': return 'SVG';
    default: return 'Arquivo';
  }
}

export function toolDisplayName(type) {
  switch (type) {
    case 'doc': return 'Editor de Documentos';
    case 'sheet': return 'Editor de Planilhas';
    case 'slide': return 'Editor de Slides';
    case 'svg': return 'Editor de SVG';
    default: return 'Explorador';
  }
}
