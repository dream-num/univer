/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import 'react';

type HostElement = JSX.Element;
type HostElementClass = JSX.ElementClass;
type HostElementAttributesProperty = JSX.ElementAttributesProperty;
type HostElementChildrenAttribute = JSX.ElementChildrenAttribute;
type HostIntrinsicAttributes = JSX.IntrinsicAttributes;
type HostIntrinsicElements = JSX.IntrinsicElements;
type HostIntrinsicClassAttributes<T> = JSX.IntrinsicClassAttributes<T>;
type HostLibraryManagedAttributes<C, P> = JSX.LibraryManagedAttributes<C, P>;

declare module 'react' {
    type ComponentRef<C extends ElementType> = ComponentPropsWithRef<C> extends RefAttributes<infer Instance>
        ? Instance
        : never;

    namespace JSX {
        type Element = HostElement;
        type ElementClass = HostElementClass;
        type ElementAttributesProperty = HostElementAttributesProperty;
        type ElementChildrenAttribute = HostElementChildrenAttribute;
        type IntrinsicAttributes = HostIntrinsicAttributes;
        type IntrinsicElements = HostIntrinsicElements;
        type IntrinsicClassAttributes<T> = HostIntrinsicClassAttributes<T>;
        type LibraryManagedAttributes<C, P> = HostLibraryManagedAttributes<C, P>;
    }
}
