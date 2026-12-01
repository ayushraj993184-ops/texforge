export type FormatCategory =
  | 'document'
  | 'web'
  | 'markup'
  | 'presentation'
  | 'ebook'
  | 'data';

export type PreviewMode = 'pdf' | 'html' | 'text' | 'binary';

export interface OutputFormat {
  id: string;
  label: string;
  extension: string;
  pandocFormat: string;
  mimeType: string;
  category: FormatCategory;
  description: string;
  previewMode: PreviewMode;
  popular?: boolean;
  browserSupported?: boolean;
}

export type BackendMode = 'server' | 'browser';

export type PdfEngineMode = 'tectonic' | 'pandoc-tectonic';
export type MathRenderMode = 'mathjax' | 'katex' | 'mathml' | 'unicode' | 'tex';
export type PageSize = 'a4' | 'letter' | 'a5' | 'legal';

export interface ConversionOptions {
  pdfEngine: PdfEngineMode;
  toc: boolean;
  tocDepth: number;
  numberSections: boolean;
  standalone: boolean;
  pageSize: PageSize;
  marginMm: number;
  mathMode: MathRenderMode;
  useCitations: boolean;
  bibFile?: string;
  cslFile?: string;
  titleOverride?: string;
  authorOverride?: string;
  dateOverride?: string;
}

export type ProjectFileKind = 'tex' | 'bib' | 'style' | 'image' | 'csl' | 'other';

export interface ProjectFile {
  path: string;
  size: number;
  kind: ProjectFileKind;
  isText: boolean;
}

export interface ProjectState {
  projectId: string;
  name: string;
  mainFile: string;
  files: ProjectFile[];
  createdAt: string;
}

export interface ConversionResultItem {
  formatId: string;
  label: string;
  extension: string;
  mimeType: string;
  previewMode: PreviewMode;
  status: 'success' | 'error';
  outputFilename?: string;
  outputSize?: number;
  durationMs: number;
  engineUsed: string;
  logs: string;
  error?: string;
  downloadUrl?: string;
  previewUrl?: string;
}

export interface BatchConversionResponse {
  jobId: string;
  projectId: string;
  mainFile: string;
  results: ConversionResultItem[];
  zipDownloadUrl?: string;
}

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  tags: string[];
  mainFile: string;
  files: Record<string, string>;
}

export interface EngineHealth {
  pandocAvailable: boolean;
  pandocVersion: string | null;
  tectonicAvailable: boolean;
  tectonicVersion: string | null;
}

export const DEFAULT_CONVERSION_OPTIONS: ConversionOptions = {
  pdfEngine: 'tectonic',
  toc: false,
  tocDepth: 3,
  numberSections: true,
  standalone: true,
  pageSize: 'a4',
  marginMm: 22,
  mathMode: 'katex',
  useCitations: true,
};
