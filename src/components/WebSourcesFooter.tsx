import React from 'react';
import { WebSourceLink } from '../types';

function toSafeHttpUri(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface WebSourcesFooterProps {
  sources?: WebSourceLink[];
  compact?: boolean;
  className?: string;
}

export const WebSourcesFooter: React.FC<WebSourcesFooterProps> = ({
  sources,
  compact = false,
  className = '',
}) => {
  if (!sources || sources.length === 0) return null;

  const validSources = sources
    .map((s) => {
      const safeUri = toSafeHttpUri(s.uri);
      if (!safeUri) return null;
      return { title: (s.title || '').trim(), uri: safeUri };
    })
    .filter((s): s is { title: string; uri: string } => s !== null)
    .slice(0, 4);

  if (validSources.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? 'pt-1.5' : 'pt-2.5 border-t border-light-outline-variant/45'
      } ${className}`}
    >
      {validSources.map((src, idx) => (
        <a
          key={`${src.uri}-${idx}`}
          href={src.uri}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={src.title ? `${src.title} (${src.uri})` : src.uri}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container/75 hover:bg-light-surface-container-high border border-light-outline-variant/60 text-light-on-surface-variant hover:text-light-primary transition-colors text-[11px] max-w-full"
        >
          <span className="material-symbols-outlined text-[12px] shrink-0" aria-hidden="true">
            public
          </span>
          <span className="font-label shrink-0">
            Source web{validSources.length > 1 ? ` ${idx + 1}` : ''}
          </span>
          {!compact && src.title && (
            <span className="font-body opacity-75 truncate max-w-[140px]">
              · {src.title}
            </span>
          )}
          <span className="material-symbols-outlined text-[11px] opacity-70 shrink-0" aria-hidden="true">
            open_in_new
          </span>
        </a>
      ))}
    </div>
  );
};
