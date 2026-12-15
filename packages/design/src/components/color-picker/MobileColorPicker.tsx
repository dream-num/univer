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

import { ColorWheelMultiIcon } from '@univerjs/icons';
import { memo, useContext, useRef, useState } from 'react';
import type { IColorPickerProps } from './ColorPicker';
import { borderClassName } from '../../helper/class-utilities';
import { clsx } from '../../helper/clsx';
import { isBrowser } from '../../helper/is-browser';
import { MobileActionRowGroup } from '../action-row/MobileActionRowGroup';
import { Button } from '../button/Button';
import { ConfigContext } from '../config-provider/ConfigProvider';
import { MobileDialog } from '../dialog/MobileDialog';
import { MobileDropdownCloseContext } from '../dropdown/MobileDropdown';
import { AlphaSlider } from './AlphaSlider';
import {
    CHECKERBOARD_BACKGROUND_STYLE,
    hexToHsv,
    hsvToHex,
    hsvToRgba,
    parseRgba,
    rgbToHsv,
} from './color-conversion';
import { ColorInput } from './ColorInput';
import { ColorSpectrum } from './ColorSpectrum';
import { HueSlider } from './HueSlider';
import { MobileColorPresets } from './MobileColorPresets';

const MemoizedColorSpectrum = memo(ColorSpectrum);
const MemoizedHueSlider = memo(HueSlider);
const MemoizedAlphaSlider = memo(AlphaSlider);
const MemoizedColorInput = memo(ColorInput);
const MemoizedMobileColorPresets = memo(MobileColorPresets);

export type IMobileColorPickerProps = IColorPickerProps;

interface IPickerColor {
    hsv: [number, number, number];
    alpha: number;
}

const DEFAULT_COLOR: IPickerColor = { hsv: [0, 0, 0], alpha: 1 };

export function MobileColorPicker({ format = 'hex', value, onChange }: IMobileColorPickerProps) {
    const { direction, locale } = useContext(ConfigContext);
    const closeMobileDropdown = useContext(MobileDropdownCloseContext);
    const [selection, setSelection] = useState<{ value?: string; format?: IColorPickerProps['format']; color?: IPickerColor }>({});
    const [draft, setDraft] = useState<IPickerColor>();
    const moreButtonRef = useRef<HTMLButtonElement>(null);

    if (selection.value !== value || selection.format !== format) {
        let color: IPickerColor | undefined;
        try {
            if (value) {
                if (format === 'hex') {
                    color = { hsv: hexToHsv(value), alpha: 1 };
                } else {
                    const rgba = parseRgba(value);
                    if (rgba) {
                        const [r, g, b, alpha] = rgba;
                        color = { hsv: rgbToHsv(r, g, b), alpha };
                    } else {
                        color = selection.color;
                    }
                }
            }
        } catch (error) {
            color = selection.color;
            console.error('Invalid value:', error);
        }
        setSelection({ value, format, color });
        if (draft) {
            setDraft(color ?? DEFAULT_COLOR);
        }
    }

    if (!isBrowser) {
        return null;
    }

    const selected = selection.color;
    function applyColor(color: IPickerColor) {
        setSelection({ value, format, color });
        setDraft(undefined);
        onChange?.(format === 'hex' ? hsvToHex(...color.hsv) : hsvToRgba(...color.hsv, color.alpha));
        closeMobileDropdown?.();
    }

    const { hsv, alpha } = draft ?? selected ?? DEFAULT_COLOR;
    function handleColorChange(h: number, s: number, v: number, a = alpha) {
        setDraft({ hsv: [h, s, v], alpha: a });
    }

    const previewColor = format === 'hex' ? hsvToHex(...hsv) : hsvToRgba(...hsv, alpha);

    return (
        <div
            data-u-comp="color-picker"
            data-presentation="mobile"
            dir={direction}
            className="univer-cursor-default univer-space-y-2.5 univer-rounded-lg"
            onClick={(event) => event.stopPropagation()}
        >
            <MemoizedMobileColorPresets
                value={selected?.alpha === 1 ? hsvToHex(...selected.hsv) : undefined}
                onSelect={(color) => applyColor({ hsv: hexToHsv(color), alpha: 1 })}
            />

            <div className="univer-flex univer-items-center">
                <Button
                    ref={moreButtonRef}
                    size="middle"
                    type="button"
                    className="
                      univer-w-full univer-cursor-pointer univer-rounded-xl univer-border-0 univer-bg-gray-100
                      univer-font-medium univer-text-gray-900
                      active:univer-bg-gray-200
                      dark:!univer-bg-gray-800 dark:!univer-text-gray-0
                      dark:active:!univer-bg-gray-700
                    "
                    onClick={() => setDraft(selected ?? DEFAULT_COLOR)}
                >
                    <ColorWheelMultiIcon aria-hidden="true" className="univer-size-4 univer-shrink-0" />
                    {locale?.ColorPicker.more}
                </Button>
            </div>

            <MobileDialog
                className="!univer-z-[1420] !univer-p-3"
                overlayClassName="!univer-z-[1410]"
                closable={false}
                maskClosable={false}
                open={!!draft}
                onClose={() => setDraft(undefined)}
                onCloseAutoFocus={(event) => {
                    if (moreButtonRef.current?.isConnected) {
                        event.preventDefault();
                        moreButtonRef.current.focus();
                    }
                }}
            >
                <div data-u-comp="mobile-color-picker-custom" className="univer-grid univer-w-full univer-gap-3">
                    <div className="univer-h-44 univer-w-full univer-rounded-md">
                        <MemoizedColorSpectrum hsv={hsv} onChange={handleColorChange} />
                    </div>

                    <div className="univer-flex univer-items-center univer-gap-3">
                        <div
                            aria-hidden="true"
                            className={clsx(
                                `
                                  univer-relative univer-box-border univer-size-9 univer-flex-shrink-0
                                  univer-overflow-hidden univer-rounded-md univer-bg-gray-0
                                  dark:!univer-bg-gray-700
                                `,
                                borderClassName
                            )}
                            style={CHECKERBOARD_BACKGROUND_STYLE}
                        >
                            <span
                                className="univer-block univer-size-full"
                                style={{ backgroundColor: previewColor }}
                            />
                        </div>
                        <div className="univer-flex-1 univer-space-y-2.5">
                            <MemoizedHueSlider hsv={hsv} onChange={handleColorChange} />
                            {format === 'rgba' && (
                                <MemoizedAlphaSlider hsv={hsv} alpha={alpha} onChange={(a) => setDraft({ hsv, alpha: a })} />
                            )}
                        </div>
                    </div>

                    <MemoizedColorInput
                        size="small"
                        hsv={hsv}
                        alpha={alpha}
                        format={format}
                        onChange={handleColorChange}
                    />

                    <MobileActionRowGroup>
                        <Button onClick={() => setDraft(undefined)} size="middle">{locale?.ColorPicker.cancel}</Button>
                        <Button variant="primary" onClick={() => applyColor({ hsv, alpha })} size="middle">{locale?.ColorPicker.confirm}</Button>
                    </MobileActionRowGroup>
                </div>
            </MobileDialog>
        </div>
    );
}
