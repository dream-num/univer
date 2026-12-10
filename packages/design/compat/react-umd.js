/* React UMD builds expose the renderer and React on the global object. */
(function (global) {
    'use strict';

    const { React, ReactDOM } = global;
    if (!ReactDOM.createRoot) {
        ReactDOM.createRoot = (container) => ({
            render(element) {
                ReactDOM.render(element, container);
            },
            unmount: () => ReactDOM.unmountComponentAtNode(container),
        });
    }
    if (!React.jsx || !React.jsxs) {
        const jsx = (type, props, key) => React.createElement(type, key === undefined ? props : { key, ...props });
        React.jsx = jsx;
        React.jsxs = jsx;
    }
})(this);
