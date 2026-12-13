import { Check, MessageSquare, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { ComboFeedbackItem, ComboFeedbackVerdict } from "../types/myl";

interface ComboFeedbackControlsProps {
  existing?: ComboFeedbackItem;
  busy?: boolean;
  goodLabel?: string;
  badLabel?: string;
  notePlaceholder?: string;
  badPlaceholder?: string;
  defaultNoteOpen?: boolean;
  onVote: (verdict: ComboFeedbackVerdict, note?: string) => void;
  onClear: () => void;
}

export function ComboFeedbackControls({
  existing,
  busy = false,
  goodLabel = "Bueno",
  badLabel = "Malo",
  notePlaceholder = "Escribe una nota o comentario para revisar después...",
  badPlaceholder = "¿Por qué está mal? (opcional, ej. habilidad incorrecta o solo coste 4+)",
  defaultNoteOpen = false,
  onVote,
  onClear,
}: ComboFeedbackControlsProps) {
  const [noteOpen, setNoteOpen] = useState(defaultNoteOpen);
  const [draftNote, setDraftNote] = useState(existing?.note ?? "");
  const [savedPing, setSavedPing] = useState(false);

  useEffect(() => {
    setDraftNote(existing?.note ?? "");
    setNoteOpen(defaultNoteOpen);
    setSavedPing(false);
  }, [existing?.feedbackKey, existing?.note, defaultNoteOpen]);

  const verdict = existing?.verdict;

  const handleThumbClick = (clicked: "good" | "bad") => {
    if (verdict === clicked) {
      if (existing?.note) {
        // Si tenía una nota guardada, pasa a solo nota en vez de perder el texto
        onVote("note", existing.note);
      } else {
        setNoteOpen(false);
        onClear();
      }
      return;
    }
    const nextNote = draftNote.trim() || existing?.note || "";
    onVote(clicked, nextNote);
    if (clicked === "bad") {
      setDraftNote(nextNote);
      setNoteOpen(true);
    } else if (!defaultNoteOpen) {
      setNoteOpen(false);
    }
  };

  const handleSaveNote = () => {
    const clean = draftNote.trim();
    if (!clean && (!verdict || verdict === "note")) {
      if (existing) onClear();
      if (!defaultNoteOpen) setNoteOpen(false);
      return;
    }
    const targetVerdict: ComboFeedbackVerdict = verdict ?? "note";
    onVote(targetVerdict, clean);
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
          title={verdict === "good" ? `Quitar marca de ${goodLabel.toLowerCase()}` : `Marcar como ${goodLabel.toLowerCase()}`}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-50 ${
            verdict === "good"
              ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
              : "border-slate-700 bg-slate-900 text-slate-400 hover:border-emerald-500/50 hover:text-emerald-300"
          }`}
        >
          <ThumbsUp className="h-3 w-3" />
          {goodLabel}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => handleThumbClick("bad")}
          title={verdict === "bad" ? `Quitar marca de ${badLabel.toLowerCase()}` : `Marcar como ${badLabel.toLowerCase()}`}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-50 ${
            verdict === "bad"
              ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
              : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
          }`}
        >
          <ThumbsDown className="h-3 w-3" />
          {badLabel}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setDraftNote(existing?.note ?? draftNote);
            setNoteOpen((v) => !v);
          }}
          title="Agregar o editar nota para análisis posterior"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-50 ${
            existing?.note || verdict === "note"
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
              : "border-slate-700 bg-slate-900/80 text-slate-400 hover:border-amber-500/40 hover:text-amber-200"
          }`}
        >
          <MessageSquare className="h-3 w-3" />
          {existing?.note ? "Editar nota" : "Nota"}
        </button>

        {existing && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraftNote("");
              if (!defaultNoteOpen) setNoteOpen(false);
              onClear();
            }}
            title="Borrar feedback y nota guardados"
            className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-slate-500 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      {noteOpen && (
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
            placeholder={verdict === "bad" ? badPlaceholder : notePlaceholder}
            className="h-7 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveNote}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 text-[11px] font-semibold text-amber-300 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <Check className="h-3 w-3" />
            {savedPing ? "Listo" : "Guardar"}
          </button>
        </div>
      )}

      {!noteOpen && existing?.note && (
        <p className="text-[11px] italic text-amber-200/85">Nota: “{existing.note}”</p>
      )}
    </div>
  );
}
