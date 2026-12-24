import type enUS from './locale/en-US';

export type LocaleKey = `playground.${keyof typeof enUS.playground}`;
type Control = boolean | string | readonly string[];
export type Controls = Record<string, Control>;
export type Values = Record<string, string | boolean>;

function readValues(controls: Controls, params: URLSearchParams): Values {
    return Object.fromEntries(Object.entries(controls).map(([key, control]) => {
        const value = params.get(key);
        if (typeof control === 'boolean') {
            return [key, value === 'true' || value === 'false' ? value === 'true' : control];
        }
        if (typeof control === 'string') {
            return [key, value?.slice(0, 100) ?? control];
        }
        return [key, value !== null && control.includes(value) ? value : control[0]];
    }));
}

export function readSampleState(controls: Controls, query: string) {
    const params = new URLSearchParams(query);
    const values = readValues(controls, params);
    const axes = Object.keys(controls).filter((key) => Array.isArray(controls[key]));
    const requested = params.get('compare');
    const compare = requested && axes.includes(requested) ? requested : '';
    const options = controls[compare];
    const examples = Array.isArray(options)
        ? options.map((option: string) => ({ label: option, props: { ...values, [compare]: option } }))
        : [{ label: '', props: values }];
    return { axes, compare, examples, values };
}

export function sampleHash(name: string, controls: Controls, values: Values, compare = ''): string {
    const params = new URLSearchParams();
    const defaults = readValues(controls, params);
    for (const [key, value] of Object.entries(values)) {
        if (value !== defaults[key]) params.set(key, String(value));
    }
    if (compare) params.set('compare', compare);
    const query = params.toString();
    return `#design/${name}${query ? `?${query}` : ''}`;
}

export function sampleSource(name: string, source: string, examples: Values[]): string {
    const instances = examples.map((values) => {
        const props = Object.entries(values).map(([key, value]) => `${key}={${JSON.stringify(value)}}`);
        return `<${name}Demo ${props.join(' ')} />`;
    });
    const body = instances.length === 1
        ? instances[0]
        : `(\n        <>\n            ${instances.join('\n            ')}\n        </>\n    )`;

    // Put the active settings directly after the import block, above the reusable demo.
    const example = `export default function Example() {\n    return ${body};\n}`;
    return source.trim().replace('\n\n', () => `\n\n${example}\n\n`);
}
