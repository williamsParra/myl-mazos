import { Check, Copy, Upload, X } from "lucide-react";
import { useState } from "react";

interface DeckImportExportModalProps {
  mode: "import" | "export" | null;
  exportText: string;
  onClose: () => void;
  onImport: (rawText: string) => Promise<void>;
}

export function DeckImportExportModal({
  mode,
  exportText,
  onClose,
  onImport,
}: DeckImportExportModalProps) {
  const [inputText, setInputText] = useState("");
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!mode) return null;

  async function handleCopy() {
    await navigator.clipboard.writeText(exportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleSubmit() {
    if (!inputText.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onImport(inputText);
      setInputText("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo importar la lista");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[#34343E] bg-[#121215] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-amber-300">
            {mode === "export" ? "Exportar mazo a texto" : "Importar mazo desde texto"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-[#19191E] hover:text-[#F4F4F6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "export" ? (
          <div className="space-y-4">
            <textarea
              readOnly
              value={exportText}
              rows={14}
              className="w-full rounded-lg border border-[#34343E] bg-[#0B0B0D] p-3 font-mono text-xs text-[#F4F4F6] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-[#0B0B0D] transition hover:bg-amber-400"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar lista"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-[#A1A1AA]">
              Pega una lista con líneas como{" "}
              <code className="rounded bg-[#19191E] px-1.5 py-0.5 text-amber-300">
                3x Rey Arturo Pendragon [espada-sagrada]
              </code>{" "}
              o{" "}
              <code className="rounded bg-[#19191E] px-1.5 py-0.5 text-amber-300">
                12x Tierras Cultivadas
              </code>
              .
            </p>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={12}
              placeholder={"3x Rey Arturo Pendragon [espada-sagrada]\n1x Dragon Dorado\n14x Tierras Cultivadas"}
              className="w-full rounded-lg border border-[#34343E] bg-[#0B0B0D] p-3 font-mono text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:border-amber-500 focus:outline-none"
            />
            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#34343E] px-4 py-2 text-sm text-[#D4D4D8] hover:bg-[#19191E]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting || !inputText.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-[#0B0B0D] transition hover:bg-amber-400 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {submitting ? "Importando..." : "Cargar en constructor"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
