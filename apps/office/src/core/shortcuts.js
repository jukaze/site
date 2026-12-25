// Mapa de teclas de atalho por ferramenta (exibido ao pressionar Ctrl+?)

export const SHORTCUTS = {
  global: [
    { keys: 'Ctrl + ?', desc: 'Mostrar atalhos da ferramenta atual' },
    { keys: 'Ctrl + S', desc: 'Salvar alterações imediatamente' },
    { keys: 'Ctrl + Shift + L', desc: 'Alternar tema claro / escuro' },
    { keys: 'Esc', desc: 'Fechar modal, menu ou sair da apresentação' },
  ],
  explorer: [
    { keys: 'Ctrl + F', desc: 'Focar na busca de arquivos' },
    { keys: 'Ctrl + Shift + N', desc: 'Criar nova pasta' },
    { keys: 'Ctrl + C', desc: 'Copiar item selecionado' },
    { keys: 'Ctrl + X', desc: 'Recortar item selecionado' },
    { keys: 'Ctrl + V', desc: 'Colar item na pasta atual' },
    { keys: 'F2', desc: 'Renomear item selecionado' },
    { keys: 'Delete', desc: 'Mover item selecionado para a lixeira' },
    { keys: 'Enter', desc: 'Abrir pasta ou arquivo selecionado' },
    { keys: 'Backspace', desc: 'Voltar para a pasta superior' },
  ],
  doc: [
    { keys: 'Ctrl + B', desc: 'Negrito' },
    { keys: 'Ctrl + I', desc: 'Itálico' },
    { keys: 'Ctrl + U', desc: 'Sublinhado' },
    { keys: 'Ctrl + Z / Y', desc: 'Desfazer / Refazer' },
    { keys: 'Ctrl + M', desc: 'Inserir símbolo ou fórmula matemática' },
    { keys: 'Ctrl + P', desc: 'Exportar documento para PDF' },
    { keys: 'Ctrl + Shift + R', desc: 'Inserir referência de planilha' },
    { keys: 'Ctrl + H', desc: 'Voltar ao explorador de arquivos' },
  ],
  sheet: [
    { keys: 'Setas / Tab / Enter', desc: 'Navegar entre células' },
    { keys: 'F2 / Duplo clique', desc: 'Editar célula ativa' },
    { keys: '=', desc: 'Iniciar fórmula (clique/arraste células para inserir)' },
    { keys: 'Delete', desc: 'Limpar células selecionadas' },
    { keys: 'Ctrl + B / I / U', desc: 'Negrito / Itálico / Sublinhado nas células' },
    { keys: 'Ctrl + G', desc: 'Abrir painel de gráficos automáticos' },
    { keys: 'Ctrl + Shift + F', desc: 'Abrir filtros avançados' },
    { keys: 'Ctrl + Shift + D', desc: 'Abrir tabela dinâmica' },
    { keys: 'Ctrl + P', desc: 'Exportar planilha para PDF' },
    { keys: 'Ctrl + H', desc: 'Voltar ao explorador de arquivos' },
  ],
  slide: [
    { keys: 'F5 / Ctrl + Enter', desc: 'Iniciar apresentação em tela cheia' },
    { keys: 'Ctrl + M', desc: 'Adicionar novo slide' },
    { keys: 'Ctrl + D', desc: 'Duplicar elemento ou slide selecionado' },
    { keys: 'Delete', desc: 'Excluir elemento selecionado' },
    { keys: 'Setas', desc: 'Mover elemento selecionado (10px com Shift)' },
    { keys: 'Ctrl + K', desc: 'Adicionar keyframe na timeline de animação' },
    { keys: 'Ctrl + P', desc: 'Exportar slides para PDF' },
    { keys: 'Ctrl + H', desc: 'Voltar ao explorador de arquivos' },
  ],
  svg: [
    { keys: 'V / R / O / P / L / T', desc: 'Selecionar / Retângulo / Elipse / Traço livre / Linha / Texto' },
    { keys: 'Ctrl + Z / Y', desc: 'Desfazer / Refazer alteração vetorial' },
    { keys: 'Ctrl + D', desc: 'Duplicar objeto selecionado' },
    { keys: 'Delete', desc: 'Excluir objeto selecionado' },
    { keys: 'Setas', desc: 'Mover objeto (10px com Shift)' },
    { keys: 'Ctrl + Shift + N', desc: 'Criar nova camada' },
    { keys: 'Ctrl + E', desc: 'Exportar arquivo vetorial (.svg)' },
    { keys: 'Ctrl + P', desc: 'Exportar desenho para PDF' },
    { keys: 'Ctrl + H', desc: 'Voltar ao explorador de arquivos' },
  ],
};

export function isHelpShortcut(e) {
  // Ctrl+? (ou Ctrl+Shift+/) e Ctrl+Shift+?
  return (e.ctrlKey || e.metaKey) && (e.key === '?' || (e.shiftKey && e.key === '/'));
}
