import type { TemplateInfo } from '../shared/types.js';

export const SAMPLE_TEMPLATES: TemplateInfo[] = [
  {
    id: 'academic-paper',
    name: 'Academic Research Paper (with BibTeX & Math)',
    description: 'Multi-file paper with equations, tables, theorem blocks, and bibliography citations.',
    tags: ['Math', 'BibTeX', 'Tables', 'Multi-file'],
    mainFile: 'main.tex',
    files: {
      'main.tex': `\\documentclass[11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath, amssymb}
\\usepackage{booktabs}
\\usepackage{hyperref}

\\title{Efficient Cross-Format Typesetting for Scientific Documents}
\\author{A. Researcher \\\\ Department of Computational Publishing}
\\date{December 2026}

\\begin{document}

\\maketitle

\\begin{abstract}
Modern scientific authoring relies heavily on \\LaTeX{} for mathematical precision, while collaborators and publishers frequently require Word (\\texttt{.docx}), EPUB, HTML5, or Markdown representations. This sample demonstrates equations, tables, lists, and BibTeX references working seamlessly across output formats.
\\end{abstract}

\\section{Introduction}
Reproducible technical writing combines structured prose with exact mathematical notation \\cite{knuth1984texbook}. Consider the Gaussian integral and Euler's identity:
\\begin{equation}
  \\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}, \\qquad e^{i\\pi} + 1 = 0.
\\end{equation}

Inline expressions such as $\\mathcal{O}(n \\log n)$ and $\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}$ render cleanly across PDF, DOCX, and HTML targets.

\\section{Experimental Comparison}
Table~\\ref{tab:formats} summarizes structural fidelity across common target formats \\cite{macfarlane2024pandoc}.

\\begin{table}[h]
\\centering
\\caption{Target format capabilities across conversion pipelines.}
\\label{tab:formats}
\\begin{tabular}{@{}lll@{}}
\\toprule
Format & Primary Engine & Best Use Case \\\\
\\midrule
PDF & Tectonic (XeTeX) & Print, arxiv, journal submission \\\\
DOCX & Pandoc OOXML & Collaborative Word editing \\\\
HTML5 & Pandoc + KaTeX & Interactive web publishing \\\\
Typst & Pandoc Typst & Fast modern typesetting \\\\
EPUB 3 & Pandoc EPUB & Mobile e-readers \\\\
\\bottomrule
\\end{tabular}
\\end{table}

\\subsection{Key Advantages}
\\begin{itemize}
  \\item \\textbf{Single source of truth:} Maintain one canonical \\texttt{.tex} repository.
  \\item \\textbf{Batch exports:} Generate archival PDF, editable DOCX, and web HTML together.
  \\item \\textbf{Citations:} Automated reference formatting from \\texttt{.bib} databases.
\\end{itemize}

\\bibliographystyle{plain}
\\bibliography{references}

\\end{document}
`,
      'references.bib': `@book{knuth1984texbook,
  author    = {Donald E. Knuth},
  title     = {The TeXbook},
  year      = {1984},
  publisher = {Addison-Wesley}
}

@misc{macfarlane2024pandoc,
  author = {John MacFarlane},
  title  = {Pandoc: A Universal Document Converter},
  year   = {2025},
  note   = {https://pandoc.org}
}
`,
    },
  },
  {
    id: 'resume-cv',
    name: 'Modern Technical Resume / CV',
    description: 'Clean single-page curriculum vitae that converts nicely to PDF, DOCX, and HTML.',
    tags: ['CV', 'Single-file', 'Clean'],
    mainFile: 'resume.tex',
    files: {
      'resume.tex': `\\documentclass[11pt,a4paper]{article}
\\usepackage[margin=1.8cm]{geometry}
\\usepackage{enumitem}
\\usepackage{hyperref}

\\title{Jordan Rivera — Software Engineer}
\\author{jordan@example.dev $\\cdot$ github.com/jrivera $\\cdot$ Bengaluru}
\\date{}

\\begin{document}

\\section*{Jordan Rivera}
\\textbf{Senior Systems & Full-Stack Engineer} \\\\
Email: \\texttt{jordan@example.dev} \\quad | \\quad Portfolio: \\texttt{https://example.dev}

\\section{Summary}
Systems-oriented engineer with 6+ years building developer tools, document compilers, and mobile-responsive web applications using TypeScript, Rust, and Python.

\\section{Experience}
\\subsection*{Staff Engineer — Acme Cloud Tools \\hfill 2023--Present}
\\begin{itemize}
  \\item Architected a multi-format publishing pipeline processing 40k documents/day with 99.95\\% reliability.
  \\item Reduced PDF compilation latency by 62\\% using incremental Tectonic caching.
\\end{itemize}

\\subsection*{Software Engineer — Horizon Labs \\hfill 2020--2023}
\\begin{itemize}
  \\item Built real-time collaborative LaTeX and Markdown previewers in React and CodeMirror 6.
  \\item Automated DOCX and EPUB accessibility validation in CI.
\\end{itemize}

\\section{Technical Skills}
\\begin{description}
  \\item[Languages:] TypeScript, Rust, Python, LaTeX, SQL
  \\item[Frameworks:] React, Node.js, Express, Tailwind CSS, Vite
  \\item[Publishing:] Tectonic, Pandoc, Typst, KaTeX
\\end{description}

\\section{Education}
\\textbf{B.Tech in Computer Science}, Institute of Technology (2016--2020)

\\end{document}
`,
    },
  },
  {
    id: 'beamer-deck',
    name: 'Presentation Deck (Slides & Handouts)',
    description: 'Structured slides source designed for Beamer PDF, PowerPoint (.pptx), and Reveal.js.',
    tags: ['Slides', 'PPTX', 'Reveal.js'],
    mainFile: 'slides.tex',
    files: {
      'slides.tex': `\\documentclass{article}
\\usepackage{amsmath}

\\title{From LaTeX to Everywhere}
\\author{TeXForge Studio}
\\date{2026}

\\begin{document}

\\maketitle

\\section{Why Multi-Format Publishing?}
\\begin{itemize}
  \\item Write math and structure once in \\LaTeX{}.
  \\item Deliver PDF handouts, PowerPoint decks (\\texttt{.pptx}), and Reveal.js web slides.
  \\item Share editable Word documents (\\texttt{.docx}) with non-TeX reviewers.
\\end{itemize}

\\section{Core Formula Showcase}
The Discrete Fourier Transform maps time-domain samples to frequency components:
\\begin{equation}
  X_k = \\sum_{n=0}^{N-1} x_n \\, e^{-i 2\\pi k n / N}
\\end{equation}

\\section{Workflow Architecture}
\\begin{enumerate}
  \\item Upload a \\texttt{.tex} file or full \\texttt{.zip} project with images and \\texttt{.bib}.
  \\item Configure TOC, page geometry, math engine, and citation processing.
  \\item Batch-export all target formats or download as a single archive.
\\end{enumerate}

\\end{document}
`,
    },
  },
  {
    id: 'math-notes',
    name: 'Math & Physics Formula Sheet',
    description: 'Equation-dense reference sheet ideal for testing KaTeX, MathML, DOCX OMML, and Typst.',
    tags: ['Equations', 'Physics', 'KaTeX'],
    mainFile: 'formulas.tex',
    files: {
      'formulas.tex': `\\documentclass[10pt]{article}
\\usepackage{amsmath, amssymb}

\\title{Core Calculus & Linear Algebra Reference}
\\author{TeXForge Math Suite}
\\date{\\today}

\\begin{document}

\\maketitle

\\section{Linear Algebra}
For an invertible matrix $A \\in \\mathbb{R}^{n \\times n}$ with singular value decomposition $A = U \\Sigma V^T$:
\\begin{align}
  \\det(AB) &= \\det(A)\\det(B), \\\\
  \\|Ax\\|_2 &\\le \\sigma_{\\max}(A)\\|x\\|_2.
\\end{align}

\\section{Vector Calculus}
Stokes' Theorem generalizes fundamental integration across manifolds:
\\begin{equation}
  \\iint_{\\Sigma} (\\nabla \\times \\mathbf{F}) \\cdot d\\mathbf{\\Sigma} = \\oint_{\\partial \\Sigma} \\mathbf{F} \\cdot d\\mathbf{r}.
\\end{equation}

\\section{Probability}
Bayes' theorem updates posterior beliefs given evidence $D$:
\\begin{equation}
  P(\\theta \\mid D) = \\frac{P(D \\mid \\theta) P(\\theta)}{\\int P(D \\mid \\theta') P(\\theta')\\,d\\theta'}.
\\end{equation}

\\end{document}
`,
    },
  },
];
