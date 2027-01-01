import createConfig from '@univerjs-infra/shared/vitest';

// Node environment: the converter uses DecompressionStream/Blob/Response and ExcelJS's Node build; happy-dom would replace those globals.
export default createConfig({
    test: {
        environment: 'node',
    },
});
