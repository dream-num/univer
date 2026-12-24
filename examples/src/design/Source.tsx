import type { LocaleService } from '@univerjs/core';
import { Button, scrollbarClassName } from '@univerjs/design';
import { CheckMarkIcon, CopyIcon, LinkIcon } from '@univerjs/icons';
import { useEffect, useState } from 'react';
import type { LocaleKey } from './playground-state';

interface ICopyButtonProps {
    localeService: LocaleService;
    text: string;
    kind: 'link' | 'copy';
}

export function CopyButton({ localeService, text, kind }: ICopyButtonProps) {
    const [feedback, setFeedback] = useState<'copied' | 'failed'>();
    const Icon = kind === 'link' ? LinkIcon : CopyIcon;
    useEffect(() => {
        if (!feedback) return;
        const timer = setTimeout(() => setFeedback(undefined), 2500);
        return () => clearTimeout(timer);
    }, [feedback]);

    async function copy() {
        try {
            await navigator.clipboard.writeText(text);
            setFeedback('copied');
        } catch {
            setFeedback('failed');
        }
    }

    return (
        <div className="design-copy">
            <Button onClick={copy} variant={kind === 'copy' ? 'text' : 'default'}>
                {feedback === 'copied' ? <CheckMarkIcon aria-hidden="true" /> : <Icon aria-hidden="true" />}
                <span aria-live="polite">
                    {localeService.t<LocaleKey>(feedback === 'copied' ? 'playground.copied' : `playground.${kind}`)}
                </span>
            </Button>
            {feedback === 'failed' && <span role="alert">{localeService.t<LocaleKey>('playground.failed')}</span>}
        </div>
    );
}

// Keep the original TSX selectable. No HTML parsing or code evaluation is needed.
const tokens = /('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\b(?:import|from|type|export|interface|function|const|default|return|true|false|undefined)\b|\b[A-Z]\w*\b)/g;

export function Source({ text }: { text: string }) {
    const parts = [];
    let end = 0;
    for (const match of text.matchAll(tokens)) {
        const part = match[0];
        let color = 'keyword';
        if (/^['"]/.test(part)) color = 'string';
        else if (/^[A-Z]/.test(part)) color = 'symbol';
        parts.push(text.slice(end, match.index), <span key={match.index} data-token={color}>{part}</span>);
        end = match.index + part.length;
    }
    return (
        <pre dir="ltr" className={scrollbarClassName} tabIndex={0}>
            <code>
                {parts}
                {text.slice(end)}
            </code>
        </pre>
    );
}
