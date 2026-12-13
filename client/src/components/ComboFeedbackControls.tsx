import { Check, MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import type { ComboFeedbackItem, ComboFeedbackVerdict } from "../types/myl";

interface ComboFeedbackControlsProps {
  existing?: ComboFeedbackItem;
  busy?: boolean;
  onVote: (verdict: ComboFeedbackVerdict, note?: string) => void;
  onClear: () => void;
}

export function ComboFeedbackControls({
  existing,
  busy = false,
  onVote,
  onClear,
}: ComboFeedbackControlsProps) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [draftNote, setDraftNote] = useState(existing?.note ?? "");
  const [savedPing, setSavedPing] = useState(false);

  const verdict = existing?.verdict;

  const handleThumbClick = (clicked: ComboFeedbackVerdict) => {
    if (verdict === clicked) {
      setNoteOpen(false);
      onClear();
      return;
    }
    const nextNote = draftNote.trim() || existing?.note || "";
    onVote(clicked, nextNote);
    if (clicked === "bad") {
      setDraftNote(nextNote);
      setNoteOpen(true);
    } else {
      setNoteOpen(false);
    }
  };

  const handleSaveNote = () => {
    if (!verdict) return;
    onVote(verdict, draftNote.trim());
    setSavedPing(true);
    window.setTimeout(() => setSavedPing(false), 1500);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => handleThumbClick("good")}
          title={verdict === "good" ? "Quitar marca de bueno" : "Marcar combo como bueno"}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-50 ${
            verdict === "good"
              ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
              : "border-slate-700 bg-slate-900 text-slate-400 hover:border-emerald-500/50 hover:text-emerald-300"
          }`}
        >
          <ThumbsUp className="h-3 w-3" />
          Bueno
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => handleThumbClick("bad")}
          title={verdict === "bad" ? "Quitar marca de malo" : "Marcar combo como incorrecto / malo"}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-50 ${
            verdict === "bad"
              ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
              : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
          }`}
        >
          <ThumbsDown className="h-3 w-3" />
          Malo
        </button>

        {verdict && (
          <button
            type="button"
            onClick={() => {
              setDraftNote(existing?.note ?? draftNote);
              setNoteOpen((v) => !v);
            }}
            title="Agregar o editar nota opcional"
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] transition ${
              existing?.note
                ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200"
            }`}
          >
            <MessageSquare className="h-3 w-3" />
            {existing?.note ? "Editar nota" : "Nota"}
          </button>
        )}
      </div>

      {noteOpen && verdict && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSaveNote();
              }
            }}
            placeholder={
              verdict === "bad"
                ? "¿Por qué está mal? (opcional, ej. solo aplica a coste 4+)"
                : "Comentario opcional..."
            }
            className="h-7 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveNote}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 text-[11px] font-semibold text-amber-300 transition hover:bg-slate-700"
          >
            <Check className="h-3 w-3" />
            {savedPing ? "Listo" : "Guardar"}
          </button>
        </div>
      )}

      {!noteOpen && existing?.note && (
        <p className="text-[11px] italic text-amber-200/80">Nota: “{existing.note}”</p>
      )}
    </div>
  );
}
