import React, { useRef, useState } from 'react';
import {
  LooseStickyNote,
  StickyColor,
  StrokePath,
  StrokePoint,
} from '../types';
import { buildSmoothPath, getNormalizedPointerCoords } from '../utils/ink';
import { hasStickyContent } from '../utils/stickySort';
import { WebSourcesFooter } from './WebSourcesFooter';

interface LooseStickiesWorkspaceProps {
  stickies: LooseStickyNote[];
  hasNotebooks: boolean;
  isSorting: boolean;
  errorMessage: string | null;
  stickyCardRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  onAddSticky: () => void;
  onUpdateSticky: (
    id: string,
    updates: Partial<LooseStickyNote>
  ) => void;
  onDeleteSticky: (id: string) => void;
  onSortStickies: () => void;
}

const STICKY_CARD_BG: Record<StickyColor, string> = {
  butter: 'bg-sticky-butter border-shelf-oak-edge/50',
  mint: 'bg-sticky-mint border-notebook-sage/30',
  blush: 'bg-sticky-blush border-light-outline-variant',
};

const COLOR_CYCLE: StickyColor[] = ['butter', 'mint', 'blush'];

const STYLUS_INKS = [
  { hex: '#241916', label: 'Encre brune' },
  { hex: '#98391D', label: 'Terre cuite' },
  { hex: '#00616B', label: 'Bleu pétrole' },
];

export const LooseStickiesWorkspace: React.FC<LooseStickiesWorkspaceProps> = ({
  stickies,
  hasNotebooks,
  isSorting,
  errorMessage,
  stickyCardRefs,
  onAddSticky,
  onUpdateSticky,
  onDeleteSticky,
  onSortStickies,
}) => {
  const [inkColorsById, setInkColorsById] = useState<Record<string, string>>({});
  const [activeDraft, setActiveDraft] = useState<{
    stickyId: string;
    points: StrokePoint[];
    color: string;
  } | null>(null);
  const svgRefs = useRef<Record<string, SVGSVGElement | null>>({});

  const readyCount = stickies.filter(hasStickyContent).length;

  const getInkColor = (id: string) => inkColorsById[id] || STYLUS_INKS[0].hex;

  const cycleInkColor = (id: string) => {
    const current = getInkColor(id);
    const idx = STYLUS_INKS.findIndex((i) => i.hex === current);
    const next = STYLUS_INKS[(idx + 1) % STYLUS_INKS.length].hex;
    setInkColorsById((prev) => ({ ...prev, [id]: next }));
  };

  const handlePadPointerDown = (
    e: React.PointerEvent<SVGSVGElement>,
    sticky: LooseStickyNote
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const svg = svgRefs.current[sticky.id];
    if (!svg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPointerCoords(e.clientX, e.clientY, svg, 360, 220);
    setActiveDraft({
      stickyId: sticky.id,
      points: [pt],
      color: getInkColor(sticky.id),
    });
  };

  const handlePadPointerMove = (
    e: React.PointerEvent<SVGSVGElement>,
    stickyId: string
  ) => {
    if (!activeDraft || activeDraft.stickyId !== stickyId) return;
    const svg = svgRefs.current[stickyId];
    if (!svg) return;
    const pt = getNormalizedPointerCoords(e.clientX, e.clientY, svg, 360, 220);
    setActiveDraft((prev) =>
      prev && prev.stickyId === stickyId
        ? { ...prev, points: [...prev.points, pt] }
        : prev
    );
  };

  const finishPadStroke = (sticky: LooseStickyNote) => {
    if (!activeDraft || activeDraft.stickyId !== sticky.id) return;
    const points = activeDraft.points;
    const color = activeDraft.color;
    setActiveDraft(null);
    if (points.length === 0) return;

    const d =
      points.length === 1
        ? `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 0.5).toFixed(1)} ${(points[0].y + 0.5).toFixed(1)}`
        : buildSmoothPath(points);

    const newStroke: StrokePath = {
      id: `lst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      d,
      points,
      color,
      width: 3,
    };

    onUpdateSticky(sticky.id, {
      strokes: [...sticky.strokes, newStroke],
    });
  };

  return (
    <section
      aria-label="Ranger mes Post-it"
      className="rounded-xl bg-light-surface-container-low/95 backdrop-blur-xs border border-light-outline-variant shadow-xs p-3.5 sm:p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sticky-butter border border-shelf-oak-edge/60 text-light-on-surface flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">
              sticky_note_2
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-title-md text-light-on-surface truncate">
                Post-its en vrac
              </h2>
              {stickies.length > 0 && (
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  ({stickies.length})
                </span>
              )}
            </div>
            <p className="font-body text-xs text-light-on-surface-variant">
              Notez au clavier ou au stylet, puis laissez l&apos;IA ranger dans le bon carnet.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddSticky}
            disabled={isSorting}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm transition-colors disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[17px] text-light-primary">
              add
            </span>
            <span>Nouveau Post-it</span>
          </button>

          {stickies.length > 0 && (
            <button
              type="button"
              onClick={onSortStickies}
              disabled={isSorting || readyCount === 0 || !hasNotebooks}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container shadow-xs font-label text-label-sm transition-all disabled:opacity-45"
            >
              <span
                className={`material-symbols-outlined text-[17px] ${
                  isSorting ? 'animate-spin' : ''
                }`}
              >
                {isSorting ? 'progress_activity' : 'auto_awesome'}
              </span>
              <span>
                {isSorting ? 'Classement en cours...' : 'Classer dans mes carnets'}
              </span>
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container px-3.5 py-2 font-body text-xs flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[16px] shrink-0">
            error
          </span>
          <span>{errorMessage}</span>
        </div>
      )}

      {stickies.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {stickies.map((sticky) => {
            const nextColor =
              COLOR_CYCLE[
                (COLOR_CYCLE.indexOf(sticky.color) + 1) % COLOR_CYCLE.length
              ];
            const isStylus = sticky.inputMode === 'stylus';
            const currentDraft =
              activeDraft && activeDraft.stickyId === sticky.id
                ? activeDraft
                : null;

            return (
              <div
                key={sticky.id}
                ref={(el) => {
                  stickyCardRefs.current[sticky.id] = el;
                }}
                className={`rounded-lg border p-3 shadow-xs flex flex-col gap-2 transition-shadow ${
                  STICKY_CARD_BG[sticky.color]
                }`}
              >
                {/* Sticky Top Controls */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSticky(sticky.id, { color: nextColor })
                      }
                      title="Changer la couleur du Post-it"
                      aria-label="Changer la couleur du Post-it"
                      className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-on-surface-variant"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        palette
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSticky(sticky.id, {
                          inputMode: isStylus ? 'text' : 'stylus',
                        })
                      }
                      title={
                        isStylus
                          ? 'Passer au clavier'
                          : 'Écrire au stylet sur ce Post-it'
                      }
                      aria-label={
                        isStylus
                          ? 'Passer au clavier'
                          : 'Écrire au stylet sur ce Post-it'
                      }
                      className={`inline-flex items-center gap-1 px-2 h-6 rounded-full font-label text-[11px] transition-colors ${
                        isStylus
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-black/8 text-light-on-surface hover:bg-black/15'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[13px]">
                        {isStylus ? 'draw' : 'keyboard'}
                      </span>
                      <span>{isStylus ? 'Stylet' : 'Texte'}</span>
                    </button>

                    {isStylus && (
                      <>
                        <button
                          type="button"
                          onClick={() => cycleInkColor(sticky.id)}
                          title="Changer la couleur d'encre"
                          aria-label="Changer la couleur d'encre"
                          className="w-5 h-5 rounded-full border border-black/25 ml-0.5"
                          style={{ backgroundColor: getInkColor(sticky.id) }}
                        />
                        {sticky.strokes.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSticky(sticky.id, { strokes: [] })
                            }
                            title="Effacer le tracé"
                            aria-label="Effacer le tracé"
                            className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-on-surface-variant"
                          >
                            <span className="material-symbols-outlined text-[14px]">
                              ink_eraser
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteSticky(sticky.id)}
                    title="Supprimer ce Post-it"
                    aria-label="Supprimer ce Post-it"
                    className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 hover:text-light-error text-light-on-surface-variant"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      close
                    </span>
                  </button>
                </div>

                {isStylus ? (
                  <div className="relative rounded-md border border-dashed border-black/20 bg-white/35 overflow-hidden">
                    <svg
                      ref={(el) => {
                        svgRefs.current[sticky.id] = el;
                      }}
                      viewBox="0 0 360 220"
                      onPointerDown={(e) => handlePadPointerDown(e, sticky)}
                      onPointerMove={(e) => handlePadPointerMove(e, sticky.id)}
                      onPointerUp={() => finishPadStroke(sticky)}
                      onPointerCancel={() => finishPadStroke(sticky)}
                      style={{ touchAction: 'none' }}
                      className="w-full h-32 cursor-crosshair block"
                    >
                      {sticky.strokes.map((st) => (
                        <path
                          key={st.id}
                          d={st.d}
                          fill="none"
                          stroke={st.color}
                          strokeWidth={st.width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}
                      {currentDraft && currentDraft.points.length > 0 && (
                        <path
                          d={buildSmoothPath(currentDraft.points)}
                          fill="none"
                          stroke={currentDraft.color}
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </svg>
                    {sticky.strokes.length === 0 && !currentDraft && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] text-light-on-surface-variant/75">
                        Écrire ou dessiner au stylet ici
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <input
                      type="text"
                      value={sticky.title}
                      onChange={(e) =>
                        onUpdateSticky(sticky.id, { title: e.target.value })
                      }
                      placeholder="Titre rapide (facultatif)..."
                      aria-label="Titre du Post-it"
                      className="w-full bg-transparent border-0 p-0 font-title text-title-md text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={sticky.body}
                      onChange={(e) =>
                        onUpdateSticky(sticky.id, { body: e.target.value })
                      }
                      placeholder="Idée en vrac, liste de courses, rappel..."
                      aria-label="Contenu du Post-it"
                      className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/65 focus:outline-none"
                    />
                  </div>
                )}

                <WebSourcesFooter sources={sticky.webSources} compact />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
