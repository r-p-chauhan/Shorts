import React, { useRef } from 'react';
import { ExternalLink, FileText, Trash2, Upload } from 'lucide-react';
import { MEDIA_CONFIG } from '../config';
import type { VideoProject } from '../video/scenes';

export interface UploadedDoc {
  id: string;
  name: string;
  sizeBytes: number;
  content: string;
}

interface ResearchPanelProps {
  project: VideoProject;
  userNotes: string;
  uploadedDocs: UploadedDoc[];
  onChangeNotes: (notes: string) => void;
  onAddDocs: (docs: UploadedDoc[]) => void;
  onRemoveDoc: (id: string) => void;
}

export const ResearchPanel: React.FC<ResearchPanelProps> = ({
  project,
  userNotes,
  uploadedDocs,
  onChangeNotes,
  onAddDocs,
  onRemoveDoc,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(
      0,
      MEDIA_CONFIG.maxUploadedDocs
    );
    if (files.length === 0) return;

    const parsed: UploadedDoc[] = [];
    for (const file of files) {
      if (file.size > MEDIA_CONFIG.maxDocSizeBytes) continue;
      try {
        const text = await file.text();
        parsed.push({
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          sizeBytes: file.size,
          content: text.slice(0, MEDIA_CONFIG.maxDocSnippetChars),
        });
      } catch {
        // Skip unreadable binary files
      }
    }

    if (parsed.length > 0) {
      onAddDocs(parsed);
    }
    e.target.value = '';
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Left: Collected Research Dossier & Verified Citations */}
      <div className="lg:col-span-7 space-y-8">
        <div>
          <p className="text-xs font-mono text-[#8F9BAE]">
            Web-Grounded Research Brief · {project.sources.length} Sources
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#F3F5F7]">
            {project.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#B2BCCB]">
            {project.researchSummary}
          </p>
        </div>

        {/* Verified Key Facts */}
        <div>
          <h3 className="text-sm font-semibold text-[#F3F5F7] mb-3">
            Collected Facts & Key Data
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {project.verifiedFacts.map((fact, idx) => (
              <div
                key={`${fact.label}-${idx}`}
                className="p-4 rounded-xl bg-[#10141B] border border-[#1E2530]"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs text-[#8F9BAE] font-medium">
                    {fact.label}
                  </span>
                  <span className="text-sm font-mono font-semibold tabular-nums text-emerald-400 shrink-0">
                    {fact.value}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#B2BCCB]">
                  {fact.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Grounded Web Sources */}
        <div>
          <h3 className="text-sm font-semibold text-[#F3F5F7] mb-3">
            Verified Sources
          </h3>
          {project.sources.length === 0 ? (
            <p className="text-xs text-[#8F9BAE]">
              Run the pipeline on any topic to gather fresh Google Search citations.
            </p>
          ) : (
            <div className="border-t border-[#1C222B]">
              {project.sources.map((src, idx) => (
                <a
                  key={`${src.uri}-${idx}`}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-4 py-3 border-b border-[#1C222B] text-sm text-[#D6DEE9] hover:text-emerald-400 transition-colors"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#7C889B]" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Custom Research Notes & Reference Files Input */}
      <div className="lg:col-span-5">
        <div className="p-5 rounded-2xl bg-[#10141B] border border-[#1E2530] space-y-5">
          <div>
            <h3 className="text-base font-semibold text-[#F3F5F7]">
              Attach Research Files & Notes
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#8F9BAE]">
              Optional context included automatically the next time you run the
              research pipeline.
            </p>
          </div>

          <div>
            <label
              htmlFor="research-notes"
              className="block text-xs font-medium text-[#C5CFDC] mb-2"
            >
              Custom facts, stats, or talking points
            </label>
            <textarea
              id="research-notes"
              rows={5}
              value={userNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="Paste specific points, Rupee figures, or product details you want included in the Hindi narration..."
              className="w-full rounded-xl bg-[#090B0E] border border-[#232B37] px-3.5 py-2.5 text-sm text-[#F3F5F7] placeholder:text-[#667285] focus:outline-none focus:border-emerald-500 transition-colors resize-y"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#C5CFDC]">
                Reference text files (.txt, .md, .csv)
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#F3F5F7] bg-[#171E28] border border-[#273140] hover:bg-[#1E2734] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Add Files</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.json"
                multiple
                onChange={handleFilePick}
                className="hidden"
              />
            </div>

            {uploadedDocs.length === 0 ? (
              <p className="text-xs text-[#728095] py-3">
                No reference files attached yet.
              </p>
            ) : (
              <ul className="border-t border-[#1C222B]">
                {uploadedDocs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-3 py-2.5 border-b border-[#1C222B]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="text-xs text-[#DCE2EB] truncate">
                        {doc.name}
                      </span>
                      <span className="text-xs font-mono text-[#7C889B] shrink-0">
                        {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveDoc(doc.id)}
                      aria-label={`Remove ${doc.name}`}
                      className="p-1.5 rounded-md text-[#8F9BAE] hover:text-red-400 hover:bg-[#1A2029] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
