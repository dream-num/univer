import type { LocaleService } from '@univerjs/core';
import { Button, clsx, DropdownMenu, Input, KBD, scrollbarClassName, Select, Switch, Tooltip } from '@univerjs/design';
import {
    CheckMarkIcon,
    CloseIcon,
    CodeIcon,
    ColumnIcon,
    EyeIcon,
    GridOutlineIcon,
    MenuIcon,
    MoreDownIcon,
    RestoreIcon,
    SearchIcon,
    ViewSettingsIcon,
} from '@univerjs/icons';
import { useEffect, useRef, useState } from 'react';
import type { ISample } from './catalog';
import type { LocaleKey, Values } from './playground-state';
import { groups, samples } from './catalog';
import { readSampleState, sampleHash, sampleSource } from './playground-state';
import { CopyButton, Source } from './Source';

interface IPlaygroundProps {
    localeService: LocaleService;
}

export function Playground({ localeService }: IPlaygroundProps) {
    const [hash, setHash] = useState(location.hash);
    const [filter, setFilter] = useState('');
    const [showIndex, setShowIndex] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const contentRef = useRef<HTMLElement>(null);
    const [path, query = ''] = hash.split('?');
    const current = samples.find(({ name }) => path === `#design/${name}`) ?? samples[0];
    const match = filter.toLowerCase().replace(/\s+/g, '');
    const visibleGroups = groups.map((group) => ({
        title: group.title,
        Icon: group.Icon,
        samples: group.samples.filter(({ name }) => name.toLowerCase().includes(match)),
    })).filter(({ samples }) => samples.length > 0);

    useEffect(() => {
        function onNavigate() {
            setHash(location.hash);
            setShowIndex(false);
        }

        function onKeyDown(event: KeyboardEvent) {
            const target = event.target;
            if (event.key !== '/' || event.metaKey || event.altKey || event.ctrlKey || event.defaultPrevented) return;
            if (target instanceof HTMLElement && (
                target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], [role="menu"]')
            )) {
                return;
            }

            event.preventDefault();
            if (toggleRef.current?.offsetWidth) {
                setShowIndex(true);
            } else {
                searchRef.current?.focus();
            }
        }

        window.addEventListener('hashchange', onNavigate);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('hashchange', onNavigate);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, []);

    useEffect(() => {
        if (showIndex) searchRef.current?.focus();
    }, [showIndex]);

    useEffect(() => {
        contentRef.current?.scrollTo(0, 0);
        document.title = `${current.name} · Univer Design`;
        document.querySelector('.design-index [aria-current]')?.scrollIntoView({ block: 'nearest' });
    }, [current]);

    function closeIndex() {
        setShowIndex(false);
        if (showIndex) toggleRef.current?.focus();
    }

    const searchLabel = localeService.t<LocaleKey>('playground.search');
    const title = localeService.t<LocaleKey>('playground.components');
    return (
        <div className="design-playground" data-index={showIndex}>
            <Button
                ref={toggleRef}
                className="design-toggle"
                variant="text"
                aria-expanded={showIndex}
                aria-controls="design-index"
                onClick={() => setShowIndex((visible) => !visible)}
            >
                {showIndex ? <CloseIcon /> : <MenuIcon />}
                {title}
            </Button>
            <aside
                id="design-index"
                className="design-index"
                onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                        if (filter) {
                            setFilter('');
                            searchRef.current?.focus();
                        } else {
                            closeIndex();
                        }
                    }
                }}
            >
                <div className="design-search">
                    <Input
                        ref={searchRef}
                        aria-label={searchLabel}
                        aria-keyshortcuts="/"
                        placeholder={searchLabel}
                        value={filter}
                        onChange={setFilter}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing && visibleGroups.length) {
                                // Keep Enter from activating the menu toggle when focus returns to it.
                                event.preventDefault();
                                location.hash = `design/${visibleGroups[0].samples[0].name}`;
                                closeIndex();
                            }
                        }}
                        allowClear
                        inputClass="!univer-px-8"
                        slot={!filter && <KBD keyboard="/" />}
                    />
                    <SearchIcon aria-hidden="true" />
                </div>
                <nav aria-label={title} className={scrollbarClassName}>
                    {visibleGroups.map((group) => (
                        <section key={group.title}>
                            <h2>
                                <group.Icon aria-hidden="true" />
                                {localeService.t<LocaleKey>(group.title)}
                            </h2>
                            {group.samples.map(({ name }) => (
                                <a
                                    key={name}
                                    href={`#design/${name}`}
                                    aria-current={current.name === name ? 'page' : undefined}
                                    onClick={closeIndex}
                                >
                                    <bdi>{name}</bdi>
                                    {current.name === name && <CheckMarkIcon aria-hidden="true" />}
                                </a>
                            ))}
                        </section>
                    ))}
                    {!visibleGroups.length && (
                        <div className="design-empty" role="status">
                            {localeService.t<LocaleKey>('playground.empty')}
                            <Button
                                variant="link"
                                onClick={() => {
                                    setFilter('');
                                    searchRef.current?.focus();
                                }}
                            >
                                {localeService.t<LocaleKey>('playground.clear')}
                            </Button>
                        </div>
                    )}
                </nav>
            </aside>
            <article ref={contentRef} className={clsx('design-content', scrollbarClassName)}>
                <SampleView
                    key={current.name}
                    sample={current}
                    query={hash === '#design' ? 'compare=variant' : query}
                    localeService={localeService}
                    onUpdate={(hash) => {
                        history.replaceState(null, '', hash);
                        setHash(hash);
                    }}
                />
            </article>
        </div>
    );
}

interface ISampleViewProps extends IPlaygroundProps {
    sample: ISample;
    query: string;
    onUpdate: (hash: string) => void;
}

function SampleView({ localeService, sample, query, onUpdate }: ISampleViewProps) {
    const [grid, setGrid] = useState(true);
    const [revision, setRevision] = useState(0);
    const { controls, name } = sample;
    const { axes, compare, examples, values } = readSampleState(controls, query);
    const source = sampleSource(name, sample.source, examples.map(({ props }) => props));
    const preview = localeService.t<LocaleKey>('playground.preview');
    const gridLabel = localeService.t<LocaleKey>('playground.grid');
    const compareLabel = localeService.t<LocaleKey>('playground.compare');

    function update(next: Values, axis = compare) {
        onUpdate(sampleHash(name, controls, next, axis));
    }

    return (
        <div className="design-page">
            <header className="design-heading">
                <h1><bdi>{name}</bdi></h1>
                <CopyButton localeService={localeService} kind="link" text={location.href} />
            </header>
            <div className="design-lab">
                <section className="design-preview">
                    <header className="design-tools">
                        <h2>
                            <EyeIcon aria-hidden="true" />
                            {preview}
                        </h2>
                        <div className="design-actions">
                            {axes.length > 0 && (
                                <DropdownMenu
                                    align="end"
                                    items={[{
                                        type: 'radio',
                                        options: [
                                            { label: preview, value: '' },
                                            ...axes.map((value) => ({ label: value, value })),
                                        ],
                                        value: compare,
                                        onSelect: (value) => update(values, value),
                                    }]}
                                >
                                    <Button variant="text" aria-label={compare ? `${compareLabel} · ${compare}` : compareLabel}>
                                        <ColumnIcon aria-hidden="true" />
                                        {compare || compareLabel}
                                        <MoreDownIcon aria-hidden="true" />
                                    </Button>
                                </DropdownMenu>
                            )}
                            <Tooltip title={gridLabel}>
                                <Button
                                    size="icon"
                                    variant="text"
                                    aria-label={gridLabel}
                                    aria-pressed={grid}
                                    onClick={() => setGrid((value) => !value)}
                                >
                                    <GridOutlineIcon aria-hidden="true" />
                                </Button>
                            </Tooltip>
                        </div>
                    </header>
                    <div
                        key={revision}
                        className="design-stage"
                        data-grid={grid}
                        data-compare={compare}
                        data-sample={name}
                    >
                        {examples.map(({ label, props }) => (
                            <div className="design-specimen" key={label} lang="en">
                                {label && <code>{label}</code>}
                                <div className="design-demo">{sample.render(props)}</div>
                            </div>
                        ))}
                    </div>
                </section>
                <section className="design-inspector">
                    <header className="design-tools">
                        <h2>
                            <ViewSettingsIcon aria-hidden="true" />
                            {localeService.t<LocaleKey>('playground.controls')}
                        </h2>
                        <Button
                            variant="text"
                            onClick={() => {
                                onUpdate(`#design/${name}`);
                                setRevision((index) => index + 1);
                            }}
                        >
                            <RestoreIcon aria-hidden="true" />
                            {localeService.t<LocaleKey>('playground.reset')}
                        </Button>
                    </header>
                    <div className="design-fields">
                        {Object.entries(controls).map(([key, control]) => {
                            const value = values[key];
                            const onChange = (next: string | boolean) => {
                                update({ ...values, [key]: next }, key === compare ? '' : compare);
                            };
                            const id = `design-prop-${key}`;
                            return (
                                <div key={key} className="design-field">
                                    <label htmlFor={id}><code>{key}</code></label>
                                    {typeof control === 'boolean' && (
                                        <Switch id={id} checked={Boolean(value)} onChange={onChange} />
                                    )}
                                    {typeof control === 'string' && (
                                        <Input id={id} maxLength={100} value={String(value)} onChange={onChange} />
                                    )}
                                    {Array.isArray(control) && (
                                        <Select
                                            id={id}
                                            aria-label={key}
                                            value={key === compare ? '' : String(value)}
                                            placeholder={compareLabel}
                                            options={control.map((item) => ({ label: item, value: item }))}
                                            onChange={onChange}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>
            <section className="design-code">
                <header className="design-tools">
                    <h2>
                        <CodeIcon aria-hidden="true" />
                        {localeService.t<LocaleKey>('playground.source')}
                    </h2>
                    <CopyButton localeService={localeService} kind="copy" text={source} />
                </header>
                <Source text={source} />
            </section>
        </div>
    );
}
