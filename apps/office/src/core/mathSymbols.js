// Catálogo de símbolos matemáticos com representação Unicode e equivalente LaTeX

export const MATH_CATEGORIES = [
  {
    id: 'gregas',
    label: 'Gregas',
    symbols: [
      { glyph: 'α', tex: '\\alpha', name: 'alfa' },
      { glyph: 'β', tex: '\\beta', name: 'beta' },
      { glyph: 'γ', tex: '\\gamma', name: 'gama' },
      { glyph: 'δ', tex: '\\delta', name: 'delta' },
      { glyph: 'ε', tex: '\\epsilon', name: 'épsilon' },
      { glyph: 'ζ', tex: '\\zeta', name: 'zeta' },
      { glyph: 'η', tex: '\\eta', name: 'eta' },
      { glyph: 'θ', tex: '\\theta', name: 'teta' },
      { glyph: 'λ', tex: '\\lambda', name: 'lambda' },
      { glyph: 'μ', tex: '\\mu', name: 'mi' },
      { glyph: 'π', tex: '\\pi', name: 'pi' },
      { glyph: 'ρ', tex: '\\rho', name: 'rô' },
      { glyph: 'σ', tex: '\\sigma', name: 'sigma' },
      { glyph: 'τ', tex: '\\tau', name: 'tau' },
      { glyph: 'φ', tex: '\\varphi', name: 'fi' },
      { glyph: 'ω', tex: '\\omega', name: 'ômega' },
      { glyph: 'Γ', tex: '\\Gamma', name: 'Gama' },
      { glyph: 'Δ', tex: '\\Delta', name: 'Delta' },
      { glyph: 'Θ', tex: '\\Theta', name: 'Teta' },
      { glyph: 'Λ', tex: '\\Lambda', name: 'Lambda' },
      { glyph: 'Π', tex: '\\Pi', name: 'Pi' },
      { glyph: 'Σ', tex: '\\Sigma', name: 'Sigma' },
      { glyph: 'Φ', tex: '\\Phi', name: 'Fi' },
      { glyph: 'Ω', tex: '\\Omega', name: 'Ômega' },
    ],
  },
  {
    id: 'operadores',
    label: 'Operadores',
    symbols: [
      { glyph: '±', tex: '\\pm', name: 'mais ou menos' },
      { glyph: '∓', tex: '\\mp', name: 'menos ou mais' },
      { glyph: '×', tex: '\\times', name: 'multiplicação' },
      { glyph: '÷', tex: '\\div', name: 'divisão' },
      { glyph: '·', tex: '\\cdot', name: 'ponto' },
      { glyph: '√', tex: '\\sqrt{}', name: 'raiz quadrada' },
      { glyph: '∛', tex: '\\sqrt[3]{}', name: 'raiz cúbica' },
      { glyph: '≠', tex: '\\neq', name: 'diferente' },
      { glyph: '≈', tex: '\\approx', name: 'aproximado' },
      { glyph: '≡', tex: '\\equiv', name: 'idêntico' },
      { glyph: '≤', tex: '\\leq', name: 'menor ou igual' },
      { glyph: '≥', tex: '\\geq', name: 'maior ou igual' },
      { glyph: '≪', tex: '\\ll', name: 'muito menor' },
      { glyph: '≫', tex: '\\gg', name: 'muito maior' },
      { glyph: '∝', tex: '\\propto', name: 'proporcional' },
      { glyph: '∞', tex: '\\infty', name: 'infinito' },
    ],
  },
  {
    id: 'calculo',
    label: 'Cálculo',
    symbols: [
      { glyph: '∑', tex: '\\sum', name: 'somatório' },
      { glyph: '∏', tex: '\\prod', name: 'produtório' },
      { glyph: '∫', tex: '\\int', name: 'integral' },
      { glyph: '∬', tex: '\\iint', name: 'integral dupla' },
      { glyph: '∮', tex: '\\oint', name: 'integral de linha' },
      { glyph: '∂', tex: '\\partial', name: 'derivada parcial' },
      { glyph: '∇', tex: '\\nabla', name: 'nabla' },
      { glyph: '′', tex: "'", name: 'linha' },
      { glyph: '″', tex: "''", name: 'duas linhas' },
      { glyph: 'ℓ', tex: '\\ell', name: 'ele cursivo' },
      { glyph: '°', tex: '^\\circ', name: 'grau' },
      { glyph: '‰', tex: '\\textperthousand', name: 'por mil' },
    ],
  },
  {
    id: 'conjuntos',
    label: 'Conjuntos & Lógica',
    symbols: [
      { glyph: '∈', tex: '\\in', name: 'pertence' },
      { glyph: '∉', tex: '\\notin', name: 'não pertence' },
      { glyph: '⊂', tex: '\\subset', name: 'subconjunto' },
      { glyph: '⊆', tex: '\\subseteq', name: 'subconjunto ou igual' },
      { glyph: '∪', tex: '\\cup', name: 'união' },
      { glyph: '∩', tex: '\\cap', name: 'interseção' },
      { glyph: '∅', tex: '\\emptyset', name: 'vazio' },
      { glyph: '∀', tex: '\\forall', name: 'para todo' },
      { glyph: '∃', tex: '\\exists', name: 'existe' },
      { glyph: '∄', tex: '\\nexists', name: 'não existe' },
      { glyph: '¬', tex: '\\neg', name: 'negação' },
      { glyph: '∧', tex: '\\land', name: 'E lógico' },
      { glyph: '∨', tex: '\\lor', name: 'OU lógico' },
      { glyph: '⊕', tex: '\\oplus', name: 'OU exclusivo' },
      { glyph: 'ℕ', tex: '\\mathbb{N}', name: 'naturais' },
      { glyph: 'ℤ', tex: '\\mathbb{Z}', name: 'inteiros' },
      { glyph: 'ℚ', tex: '\\mathbb{Q}', name: 'racionais' },
      { glyph: 'ℝ', tex: '\\mathbb{R}', name: 'reais' },
      { glyph: 'ℂ', tex: '\\mathbb{C}', name: 'complexos' },
    ],
  },
  {
    id: 'setas',
    label: 'Setas',
    symbols: [
      { glyph: '→', tex: '\\rightarrow', name: 'seta direita' },
      { glyph: '←', tex: '\\leftarrow', name: 'seta esquerda' },
      { glyph: '↔', tex: '\\leftrightarrow', name: 'seta dupla' },
      { glyph: '⇒', tex: '\\Rightarrow', name: 'implica' },
      { glyph: '⇐', tex: '\\Leftarrow', name: 'implicado por' },
      { glyph: '⇔', tex: '\\Leftrightarrow', name: 'se e somente se' },
      { glyph: '↦', tex: '\\mapsto', name: 'mapeia para' },
      { glyph: '↑', tex: '\\uparrow', name: 'seta cima' },
      { glyph: '↓', tex: '\\downarrow', name: 'seta baixo' },
      { glyph: '∴', tex: '\\therefore', name: 'portanto' },
      { glyph: '∵', tex: '\\because', name: 'porque' },
    ],
  },
];

export const UNICODE_TO_LATEX = {};
for (const cat of MATH_CATEGORIES) {
  for (const s of cat.symbols) {
    if (!UNICODE_TO_LATEX[s.glyph]) {
      UNICODE_TO_LATEX[s.glyph] = s.tex;
    }
  }
}

export const MATH_TEMPLATES = [
  { label: 'Bhaskara', unicode: 'x = (−b ± √(b² − 4ac)) / 2a', tex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'Somatório', unicode: '∑_{i=1}^{n} i = n(n + 1) / 2', tex: '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}' },
  { label: 'Integral', unicode: '∫_{a}^{b} f(x) dx = F(b) − F(a)', tex: '\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)' },
  { label: 'Euler', unicode: 'e^{iπ} + 1 = 0', tex: 'e^{i\\pi} + 1 = 0' },
  { label: 'Desvio padrão', unicode: 'σ = √( (1/N) ∑ (xᵢ − μ)² )', tex: '\\sigma = \\sqrt{\\frac{1}{N} \\sum_{i=1}^{N} (x_i - \\mu)^2}' },
  { label: 'Matriz 2×2', unicode: '[ a  b ; c  d ]', tex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
];
