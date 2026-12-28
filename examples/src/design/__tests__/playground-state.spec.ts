import { describe, expect, it } from 'vitest';
import { readSampleState, sampleHash, sampleSource } from '../playground-state';

describe('design playground links', () => {
    const controls = {
        size: ['small', 'large'],
        label: 'Export',
        disabled: false,
    };

    it('restores edits across every compared example, including punctuation and non-Latin text', () => {
        const values = { size: 'large', disabled: true, label: '表格 #1? A+B & C' };
        const hash = sampleHash('Button', controls, values, 'size');
        const { examples } = readSampleState(controls, hash.split('?')[1]);

        expect(examples.map(({ props }) => props)).toEqual([{ ...values, size: 'small' }, values]);
    });

    it('drops unknown props and unsupported comparison axes from pasted links', () => {
        const state = readSampleState(controls, 'size=huge&disabled=no&label=&compare=label&custom=extra');
        expect(state.examples.map(({ props }) => props)).toEqual([{ size: 'small', disabled: false, label: '' }]);
    });

    it('keeps user text literal in copied JSX without interpreting replacement tokens', () => {
        const label = '"$&" + {value}';
        const source = sampleSource('Button', 'import { Button } from "@univerjs/design";\n\nexport function ButtonDemo() {}', [{ label }]);
        expect(source).toContain(`label={${JSON.stringify(label)}}`);
    });
});
